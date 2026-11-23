import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { createRuntime } from '../src/host/mcp/runtime.js'
import { createTree } from '../src/host/mcp/entries.js'

class EntryTree {
  constructor(ctx) {
    this.ctx = ctx
    this.rows = []
    this.stopped = false
    this.root = {
      update: async (rows) => { await ctx.onUpdate?.(rows); this.rows = rows },
      stop: () => { this.stopped = true },
    }
    ctx.trees.push(this)
    if (ctx.fiber?.entry) {
      ctx.fiber.entry.subtree = this
      ctx.fiber.entry.subgroup = this.root
    }
  }

  *entries() {}
}

async function setup(t, logger) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-hub-runtime-'))
  const project = join(root, 'project')
  await mkdir(project)
  const loader = Object.create(EntryTree.prototype)
  const globalCtx = { loader, trees: [], get: (key) => key === 'agents' ? { list: () => agents } : undefined }
  const agentCtx = { loader, trees: [] }
  const agents = [{ id: 'a', session: { header: { cwd: project } }, ctx: agentCtx }]
  const paths = { globalFile: join(root, 'mcp.yml'), projectFile: join('.dsh', 'mcp.yml'), debugFile: '' }
  const runtime = createRuntime(globalCtx, paths, logger)
  t.after(async () => { runtime.close(); await rm(root, { recursive: true, force: true }) })
  return { root, project, agents, globalCtx, agentCtx, runtime }
}

async function until(predicate) {
  const deadline = Date.now() + 5000
  while (!predicate() && Date.now() < deadline) await delay(20)
  assert.ok(predicate(), 'watcher did not observe the file change')
}

const yaml = (name) => `servers:\n  - name: ${name}\n    command: unused-test-command\n`

test('runtime tree implements rc.5 commit and restores the owner subtree/group', () => {
  const subtree = {}
  const subgroup = {}
  const owner = { subtree, subgroup }
  const ctx = { loader: Object.create(EntryTree.prototype), trees: [], fiber: { entry: owner } }
  const tree = createTree(ctx)
  assert.equal(typeof tree.commit, 'function')
  assert.equal(tree.commit({}), undefined)
  assert.equal(owner.subtree, subtree)
  assert.equal(owner.subgroup, subgroup)
  delete owner.subtree
  delete owner.subgroup
  createTree(ctx)
  assert.equal(Object.hasOwn(owner, 'subtree'), false)
  assert.equal(Object.hasOwn(owner, 'subgroup'), false)
})

test('missing project config is watched before creation; invalid YAML preserves mount and close releases listeners', async (t) => {
  const { project, agents, runtime } = await setup(t)
  await runtime.syncAgent(agents[0])
  const file = runtime.projectFileOf(project)
  assert.equal(runtime.runtime.agents.get('a').status, 'missing')
  assert.equal(typeof runtime.runtime.watchers.get(file), 'function')
  await mkdir(join(project, '.dsh'))
  await writeFile(file, yaml('later'))
  await until(() => runtime.runtime.agents.get('a')?.tree?.rows[0]?.config.serverName === 'later')
  const tree = runtime.runtime.agents.get('a').tree
  await writeFile(file, 'servers: [\n')
  await until(() => runtime.runtime.agents.get('a')?.status === 'invalid')
  assert.equal(runtime.runtime.agents.get('a').tree, tree)
  assert.equal(tree.stopped, false)
  runtime.close()
  assert.equal(tree.stopped, true)
  assert.equal(runtime.runtime.watchers.size, 0)
  assert.equal(runtime.runtime.timers.size, 0)
  assert.equal(runtime.runtime.agents.size, 0)
})

test('existing agents use separate trees; changing project releases the old tree and watch', async (t) => {
  const { root, project, agents, runtime, globalCtx, agentCtx } = await setup(t)
  await mkdir(join(project, '.dsh'))
  await writeFile(runtime.paths.globalFile, yaml('global'))
  await writeFile(runtime.projectFileOf(project), yaml('project'))
  await runtime.syncGlobal()
  runtime.syncAllAgents()
  await until(() => runtime.runtime.agents.get('a')?.tree !== undefined)
  const first = runtime.runtime.agents.get('a').tree
  assert.equal(globalCtx.trees[0].rows[0].config.serverName, 'global')
  assert.equal(agentCtx.trees[0].rows[0].config.serverName, 'project')
  const other = join(root, 'other')
  await mkdir(other)
  agents[0].session.header.cwd = other
  await runtime.syncAgent(agents[0])
  assert.equal(first.stopped, true)
  assert.equal(runtime.runtime.watchers.has(runtime.projectFileOf(project)), false)
  assert.equal(runtime.runtime.watchers.has(runtime.projectFileOf(other)), true)
  runtime.dropAgent('a')
  assert.equal(runtime.runtime.watchers.has(runtime.projectFileOf(other)), false)
})

test('downstream connection details stay out of runtime logs and debug snapshots', async (t) => {
  const warnings = []
  const { root, project, agents, runtime, agentCtx } = await setup(t, { warn: (text) => warnings.push(text) })
  await mkdir(join(project, '.dsh'))
  await writeFile(runtime.projectFileOf(project), yaml('project'))
  runtime.paths.debugFile = join(root, 'debug.json')
  const secret = 'fixture-secret-token'
  agentCtx.onUpdate = () => { throw new Error(`https://user:${secret}@example.test/mcp`) }
  await runtime.syncAgent(agents[0])
  assert.match(runtime.runtime.agents.get('a').mountError, /fixture-secret-token/)
  assert.equal(warnings.length, 1)
  assert.equal(warnings.join('').includes(secret), false)
  assert.equal((await readFile(runtime.paths.debugFile, 'utf8')).includes(secret), false)
})

test('global and per-agent sync serialize overlapping reads and tree updates', async (t) => {
  for (const scope of ['global', 'project']) {
    const { project, agents, runtime, globalCtx, agentCtx } = await setup(t)
    await mkdir(join(project, '.dsh'))
    const ctx = scope === 'global' ? globalCtx : agentCtx
    const file = scope === 'global' ? runtime.paths.globalFile : runtime.projectFileOf(project)
    const sync = () => scope === 'global' ? runtime.syncGlobal() : runtime.syncAgent(agents[0])
    let entered
    const started = new Promise((resolve) => { entered = resolve })
    let release
    const blocked = new Promise((resolve) => { release = resolve })
    let calls = 0
    ctx.onUpdate = async () => { if (++calls === 1) { entered(); await blocked } }
    await writeFile(file, yaml('old'))
    const first = sync()
    await started
    await writeFile(file, yaml('new'))
    const second = sync()
    await delay(20)
    assert.equal(calls, 1)
    release()
    await Promise.all([first, second])
    assert.equal(ctx.trees[0].rows[0].config.serverName, 'new')
    runtime.close()
  }
})

test('closing during an asynchronous tree update stops late resources and does not restore watches', async (t) => {
  const { project, agents, runtime, agentCtx } = await setup(t)
  await mkdir(join(project, '.dsh'))
  await writeFile(runtime.projectFileOf(project), yaml('project'))
  let entered
  const started = new Promise((resolve) => { entered = resolve })
  let release
  const blocked = new Promise((resolve) => { release = resolve })
  agentCtx.onUpdate = async () => { entered(); await blocked }
  const pending = runtime.syncAgent(agents[0])
  await started
  runtime.close()
  release()
  await pending
  assert.equal(agentCtx.trees[0].stopped, true)
  assert.equal(runtime.runtime.watchers.size, 0)
})

test('close or agent disposal while a config read awaits never creates a late mount', async (t) => {
  const { project, agents, runtime, agentCtx } = await setup(t)
  await mkdir(join(project, '.dsh'))
  await writeFile(runtime.projectFileOf(project), yaml('project'))
  const pending = runtime.syncAgent(agents[0])
  runtime.dropAgent('a')
  await pending
  assert.deepEqual(agentCtx.trees, [])
  const another = runtime.syncAgent(agents[0])
  runtime.close()
  await another
  assert.deepEqual(agentCtx.trees, [])
  assert.equal(runtime.runtime.watchers.size, 0)
})
