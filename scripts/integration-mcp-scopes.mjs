import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

// Run: node scripts/integration-mcp-scopes.mjs (Desktop requires DSH_NODE_EXECUTABLE).
// These are real Cordis scopes with agent-shaped fixture records, NOT Agent sessions.
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (!process.versions.electron && process.env.DSH_NODE_EXECUTABLE) {
  const child = spawnSync(process.env.DSH_NODE_EXECUTABLE, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  if (child.error) throw child.error
  process.exit(child.status ?? 1)
}
assert.ok(process.env.DSH_INSTALL_DIR, 'Set DSH_INSTALL_DIR to installed @deepseek-ai/dsh')
const anchor = join(process.env.DSH_INSTALL_DIR, 'package.json')
const installed = JSON.parse(readFileSync(anchor, 'utf8'))
assert.equal(installed.name, '@deepseek-ai/dsh')
assert.equal(installed.version, '0.2.2-rc.5')
if (anchor.includes('app.asar')) assert.ok(process.versions.electron, 'ASAR requires the installed Electron runtime')
const requireInstalled = createRequire(anchor)
const load = id => import(pathToFileURL(requireInstalled.resolve(id)).href)
const parent = join(workspace, '.test-profile')
mkdirSync(parent, { recursive: true })
const root = mkdtempSync(join(parent, 'mcp-scopes-'))
assert.ok(root.startsWith(parent + sep))
const home = join(root, 'home')
const profileDir = join(home, 'profiles', 'scope-integration')
process.env.DSH_HOME = home
process.env.DSH_PROFILE = 'scope-integration'
process.env.DSH_PROFILE_DIR = profileDir
const report = {
  version: installed.version, electron: process.versions.electron ?? null, node: process.versions.node, root,
  boundary: 'Real rc.5 Loader, tools, systemPrompt, MCP client and createScope; agent-shaped scoped context fixtures, NOT real Agent/session instances.',
  checks: [], limitations: [
    'No real Agent/session/model step, native tool executor, permission pipeline, browser or current GUI is exercised.',
    'Fixture agents.list() exposes the two scoped context fixture records solely for Hub project-watch lookup.',
    'No real desktop profile or DSH_HOME data is read or written; no HTTP server is started.',
    'Integration loads Hub createRuntime directly; full Hub Agent event wiring is not covered here.',
  ],
}
const observedPids = new Set()
const observePids = () => {
  for (const file of pidFiles) if (existsSync(file)) observedPids.add(Number(readFileSync(file, 'utf8')))
}
const check = (name, evidence = {}) => { observePids(); report.checks.push({ name, ...evidence }); console.log(`PASS ${name}`) }
async function until(test, label, timeout = 15000) {
  const deadline = Date.now() + timeout
  while (!test()) {
    assert.ok(Date.now() < deadline, `Timed out: ${label}`)
    await delay(40)
  }
}
const boot = await load('@deepseek-ai/dsh-app-boot')
const { createScope } = await load('@deepseek-ai/dsh-scope')
const toolsPlugin = await load('@deepseek-ai/dsh-tools')
const promptPlugin = await load('@deepseek-ai/dsh-system-prompt')
const { createRuntime } = await import('../src/host/mcp/runtime.js')
const { resolvePaths } = await import('../src/host/mcp/paths.js')
boot.initProfile(profileDir, [])
const patchFile = join(profileDir, 'cordis.patch.yml')
const originalPatch = readFileSync(patchFile, 'utf8')
const profile = boot.loadProfileDirectory('scope-integration', profileDir, anchor)
const resolution = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home })
const config = join(profileDir, 'scopes.cordis.yml')
writeFileSync(config, '[]\n')
const projectA = join(root, 'project-a')
const projectB = join(root, 'project-b')
for (const dir of [projectA, projectB]) mkdirSync(join(dir, '.dsh'), { recursive: true })
const paths = resolvePaths({ profileDir })
const fileA = join(projectA, paths.projectFile)
const fileB = join(projectB, paths.projectFile)
const fixture = join(workspace, 'tests', 'fixtures', 'mcp-server.mjs')
assert.ok(existsSync(fixture), 'Existing real MCP stdio fixture is required')
const command = process.env.DSH_INTEGRATION_NODE ?? process.execPath
const pidFiles = []
function server(name, enabled = true) {
  const pidFile = join(root, `${name}-${pidFiles.length}.pid`)
  pidFiles.push(pidFile)
  return { name, enabled, transport: 'stdio', command, args: [fixture, 'normal', pidFile], env: { ELECTRON_RUN_AS_NODE: '1' }, toolCallTimeoutMs: 5000 }
}
const save = (file, servers) => writeFileSync(file, JSON.stringify({ servers }, null, 2) + '\n')
const globalRow = server('scopeglobal')
const rowA = server('scopea')
const rowB = server('scopeb')
save(paths.globalFile, [globalRow]); save(fileA, [rowA]); save(fileB, [rowB])
const keys = {
  global: 'mcp__scopeglobal__echo', a: 'mcp__scopea__echo', b: 'mcp__scopeb__echo', next: 'mcp__scopea2__echo',
}
const records = []
let app, runtime, owner
const scopes = []
const alive = pid => { try { process.kill(pid, 0); return true } catch (error) { if (error.code === 'ESRCH') return false; throw error } }
try {
  app = await boot.boot('hub-mcp-scope-integration', config, [], async ctx => {
    await ctx.plugin(boot.PluginPackages, { resolution })
    await ctx.plugin(promptPlugin.default ?? promptPlugin)
    await ctx.plugin(toolsPlugin.default ?? toolsPlugin)
    ctx.provide('agents', { list: () => [...records] })
    await ctx.plugin({ name: 'hub-scope-integration-owner', inject: ['loader', 'tools', 'agents'], apply(ctx) { owner = ctx } })
  })
  assert.ok(owner && app.tools, 'Real ToolRuntime and runtime owner must be active')
  for (const [id, cwd] of [['scope-fixture-A', projectA], ['scope-fixture-B', projectB]]) {
    const record = { id, session: { header: { cwd } } }
    const scope = createScope(owner, record)
    record.ctx = scope.ctx
    records.push(record); scopes.push(scope)
  }
  runtime = createRuntime(owner, paths, console)
  await runtime.syncGlobal()
  await Promise.all(records.map(record => runtime.syncAgent(record)))
  runtime.watchGlobal()
  const names = scope => [...app.tools.view(scope).visible.keys()].filter(name => name.startsWith('mcp__')).sort()
  const expectedA = [keys.global, keys.a].sort()
  const expectedB = [keys.global, keys.b].sort()
  assert.equal(runtime.runtime.global.mountError, undefined)
  for (const state of runtime.runtime.agents.values()) assert.equal(state.mountError, undefined)
  await until(() => names(records[0]).length === 2 && names(records[1]).length === 2, 'real MCP registrations')
  assert.deepEqual(names(undefined), [keys.global])
  assert.deepEqual(names(records[0]), expectedA)
  assert.deepEqual(names(records[1]), expectedB)
  assert.equal(app.tools.executable(keys.b, records[0]), undefined)
  assert.equal(app.tools.executable(keys.a, records[1]), undefined)
  check('real Loader + MCP client register global/A/B tools into separate real scoped views', { global: names(undefined), a: names(records[0]), b: names(records[1]) })
  async function echo(record, name, text) {
    const definition = app.tools.executable(name, record)
    assert.ok(definition, `${record?.id ?? 'global'} must see ${name}`)
    const result = await definition.execute({ text }, { agent: record, signal: AbortSignal.timeout(6000) })
    assert.deepEqual(result.content, [{ type: 'text', text }])
  }
  await echo(records[0], keys.a, 'A actual MCP call')
  await echo(records[1], keys.b, 'B actual MCP call')
  await echo(records[0], keys.global, 'global visible from A')
  await echo(records[1], keys.global, 'global visible from B')
  check('visible ToolDefinition executors make real stdio MCP calls (outside native execution pipeline)')

  const nextA = server('scopea2')
  save(fileA, [nextA])
  await until(() => names(records[0]).includes(keys.next) && !names(records[0]).includes(keys.a), 'project A file watcher reload')
  assert.deepEqual(names(records[1]), expectedB)
  assert.deepEqual(names(undefined), [keys.global])
  await echo(records[0], keys.next, 'A watcher replaced server')
  check('actual project file watcher replaces only A tools and leaves B/global unchanged')

  writeFileSync(fileA, 'servers: [\n')
  await until(() => runtime.runtime.agents.get(records[0].id).status === 'invalid', 'project bad YAML observed')
  assert.deepEqual(names(records[0]), [keys.global, keys.next].sort())
  await echo(records[0], keys.next, 'project bad YAML retains serving transport')
  writeFileSync(paths.globalFile, 'servers: [\n')
  await until(() => runtime.runtime.global.status === 'invalid', 'global bad YAML observed')
  await echo(records[1], keys.global, 'global bad YAML retains serving transport')
  assert.deepEqual(names(records[1]), expectedB)
  check('real project/global watchers preserve prior callable registrations after bad YAML')

  save(fileA, [{ ...nextA, enabled: false }])
  await until(() => !names(records[0]).includes(keys.next), 'project disable watcher')
  assert.deepEqual(names(records[0]), [keys.global])
  assert.deepEqual(names(records[1]), expectedB)
  save(fileA, [nextA])
  await until(() => names(records[0]).includes(keys.next), 'project re-enable watcher')
  await echo(records[0], keys.next, 'project re-enabled')
  check('file disable/re-enable removes and restores only A registrations')

  save(paths.globalFile, [{ ...globalRow, enabled: false }])
  await until(() => names(undefined).length === 0, 'global disable watcher')
  assert.deepEqual(names(records[0]), [keys.next])
  assert.deepEqual(names(records[1]), [keys.b])
  save(paths.globalFile, [globalRow])
  await until(() => names(undefined).includes(keys.global), 'global restore watcher')
  check('global file disable/restore changes both inherited views while preserving each project')

  runtime.dropAgent(records[0].id)
  await scopes[0].dispose()
  await until(() => names(records[0]).every(name => name === keys.global), 'A scope disposal')
  assert.deepEqual(names(records[1]), expectedB)
  await echo(records[1], keys.b, 'B survives A disposal')
  check('disposing A runtime tree/scope leaves B project callable')
} finally {
  runtime?.close()
  for (const scope of scopes) await scope.dispose()
  if (app) {
    await app.fiber.dispose()
    while (app.fiber.inertia !== undefined) await app.fiber.inertia
  }
  // PID files name only test-owned children. Normal closure is asserted; kill is failure cleanup only.
  observePids()
  const pids = [...observedPids]
  let leak
  try { await until(() => pids.every(pid => !alive(pid)), 'all actual MCP serving subprocesses exit', 10000) }
  catch (error) { leak = error; for (const pid of pids) if (alive(pid)) process.kill(pid) }
  report.children = pids.map(pid => ({ pid, exited: !alive(pid) }))
  report.cleanupError = leak?.message
  writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  if (leak) throw leak
}
assert.equal(readFileSync(patchFile, 'utf8'), originalPatch)
check('cleanup leaves profile user patch byte-identical and all recorded MCP children exited', { children: report.children })
writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
