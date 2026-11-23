import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (!process.versions.electron && process.env.DSH_NODE_EXECUTABLE) {
  const child = spawnSync(process.env.DSH_NODE_EXECUTABLE, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  if (child.error) throw child.error
  process.exit(child.status ?? 1)
}
assert.ok(process.env.DSH_INSTALL_DIR)
const anchor = join(process.env.DSH_INSTALL_DIR, 'package.json')
assert.equal(JSON.parse(readFileSync(anchor)).version, '0.2.2-rc.5')
const requireInstalled = createRequire(anchor)
const load = id => import(pathToFileURL(requireInstalled.resolve(id)).href)
const parent = join(workspace, '.test-profile')
mkdirSync(parent, { recursive: true })
const root = mkdtempSync(join(parent, 'agent-lifecycle-'))
const home = join(root, 'home'), profileDir = join(home, 'profiles', 'agent-lifecycle')
process.env.DSH_HOME = home
process.env.DSH_PROFILE = 'agent-lifecycle'
process.env.DSH_PROFILE_DIR = profileDir
const report = { version: '0.2.2-rc.5', node: process.versions.node, electron: process.versions.electron, root, checks: [], limitations: ['Real Agent/AgentLoop/session registry lifecycle; idle agents only, no model request or provider credentials, no next-round request assertion.', 'No HTTP server/browser/current GUI or daily profile data access. Hub full apply, not direct createRuntime.'] }
const observedPids = new Set()
const observePids = () => { for (const file of pidFiles) if (existsSync(file)) observedPids.add(Number(readFileSync(file, 'utf8'))) }
const check = (name, data = {}) => { observePids(); report.checks.push({ name, ...data }); console.log(`PASS ${name}`) }
const until = async (fn, label, ms = 15000) => { const end = Date.now() + ms; while (!fn()) { assert.ok(Date.now() < end, `Timed out: ${label}`); await delay(40) } }
const boot = await load('@deepseek-ai/dsh-app-boot')
boot.initProfile(profileDir, [])
const patchFile = join(profileDir, 'cordis.patch.yml'), patchBefore = readFileSync(patchFile, 'utf8')
const profile = boot.loadProfileDirectory('agent-lifecycle', profileDir, anchor)
const resolution = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home })
const config = join(profileDir, 'runtime.yml'); writeFileSync(config, '[]\n')
const fixture = join(workspace, 'tests', 'fixtures', 'mcp-server.mjs')
const command = process.env.DSH_INTEGRATION_NODE ?? process.execPath
const pidFiles = []
const row = name => { const pidFile = join(root, `${name}.pid`); pidFiles.push(pidFile); return { name, enabled: true, transport: 'stdio', command, args: [fixture, 'normal', pidFile], env: { ELECTRON_RUN_AS_NODE: '1' } } }
const save = (file, rows) => writeFileSync(file, JSON.stringify({ servers: rows }) + '\n')
const dirs = ['a', 'b'].map(name => join(root, `project-${name}`))
for (const dir of dirs) mkdirSync(join(dir, '.dsh'), { recursive: true })
const globalFile = join(profileDir, 'mcp.yml'), files = dirs.map(dir => join(dir, '.dsh', 'mcp.yml'))
const globalRow = row('lifeglobal'), rowA = row('lifea'), rowB = row('lifeb')
save(globalFile, [globalRow]); save(files[0], [rowA]); save(files[1], [rowB])
let app, hubFiber
const handles = [], created = [], disposed = []
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { if (e.code === 'ESRCH') return false; throw e } }
try {
  app = await boot.boot('hub-agent-lifecycle', config, [], async ctx => {
    await ctx.plugin(boot.PluginPackages, { resolution })
    for (const id of ['dsh-session', 'dsh-session-projection', 'dsh-agent', 'dsh-llm', 'dsh-system-prompt', 'dsh-tools', 'dsh-agent-loop']) {
      const mod = await load(`@deepseek-ai/${id}`)
      await ctx.plugin(mod.default ?? mod)
    }
    const credentials = await load('@deepseek-ai/dsh-credentials-local')
    await ctx.plugin(credentials.default ?? credentials, { path: join(home, 'empty-credentials.yml'), watch: false })
    const connection = await load('@deepseek-ai/dsh-client-connection'); await ctx.plugin(connection.default ?? connection)
    ctx.on('agent/created', ({ agent }) => { created.push(agent.id) })
    ctx.on('agent/disposed', ({ agent }) => { disposed.push(agent.id) })
    hubFiber = ctx.plugin(await import('../src/host/index.js'), { profileDir })
    await hubFiber
  })
  assert.ok(app.agents && app.agentLoop && app.sessions)
  for (let i = 0; i < dirs.length; i++) handles.push(await app.agents.create({ sessionId: `lifecycle-${i}`, meta: { cwd: dirs[i] } }))
  const [a, b] = handles.map(h => h.agent)
  assert.notEqual(a.constructor, Object)
  assert.equal(a.session.header.cwd, dirs[0]); assert.equal(b.session.header.cwd, dirs[1])
  assert.equal(app.agents.get(a.id), a); assert.equal(app.agents.get(b.id), b)
  const names = agent => [...app.tools.view(agent).visible.keys()].filter(x => x.startsWith('mcp__')).sort()
  const handler = app.connection.createSharedFetchHandler('/api')
  const res = await handler.fetch(new Request('http://fixture.invalid/api/dsh-hub', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({type:'client-request',rpcId:'state',payload:{action:'mcp.state',data:{session:a.id}}}) }), app.connection.browserPeer)
  const stateText = await res.text()
  const stateResult = JSON.parse(stateText)
  report.initialState = { a: names(a), b: names(b), projectMountError: stateResult.result.value.project.mountError, globalMountError: stateResult.result.value.global.mountError }
  assert.equal(stateResult.result.value.project.mountError, undefined, 'Hub project mount failed on native Agent context')
  await until(() => names(a).length === 2 && names(b).length === 2, 'real Agent created MCP mounts')
  assert.deepEqual(names(a), ['mcp__lifea__echo', 'mcp__lifeglobal__echo'])
  assert.deepEqual(names(b), ['mcp__lifeb__echo', 'mcp__lifeglobal__echo'])
  assert.deepEqual(created.sort(), [a.id, b.id].sort())
  check('full Hub apply agent/created wiring mounts isolated MCP tools onto real Agent/AgentLoop sessions', { a: names(a), b: names(b), agentClass: a.constructor.name })
  async function echo(agent, name, text) { const tool = app.tools.executable(name, agent); assert.ok(tool); const result = await tool.execute({ text }, { agent, signal: AbortSignal.timeout(5000) }); assert.deepEqual(result.content, [{ type: 'text', text }]) }
  await echo(a, 'mcp__lifea__echo', 'actual agent A'); await echo(b, 'mcp__lifeb__echo', 'actual agent B')
  assert.equal(app.tools.executable('mcp__lifeb__echo', a), undefined)
  check('real Agent scoped ToolDefinitions execute actual stdio calls; opposite project tool absent')
  const next = row('lifea2'); save(files[0], [next])
  await until(() => names(a).includes('mcp__lifea2__echo') && !names(a).includes('mcp__lifea__echo'), 'existing Agent watcher update')
  assert.deepEqual(names(b), ['mcp__lifeb__echo', 'mcp__lifeglobal__echo'])
  await echo(a, 'mcp__lifea2__echo', 'existing Agent updated')
  check('external project file update reaches an existing real Agent without replacing its identity')
  await handles[0].dispose()
  assert.equal(app.agents.get(a.id), undefined)
  await until(() => disposed.includes(a.id), 'real Agent disposed event')
  await echo(b, 'mcp__lifeb__echo', 'B survives A disposal')
  check('real handle.dispose emits agent/disposed, detaches A and leaves B callable')
  await hubFiber.dispose()
  await until(() => names(b).length === 0, 'Hub unload removes MCP mounts from live Agent')
  assert.equal(app.agents.get(b.id), b)
  observePids()
  const hubUnloadPids = [...observedPids]
  await until(() => hubUnloadPids.every(pid => !alive(pid)), 'Hub unload closes global and project MCP children')
  report.hubUnloadChildren = hubUnloadPids.map(pid => ({ pid, normalExit: !alive(pid) }))
  check('Hub unload closes global and project MCP children before app cleanup', { children: report.hubUnloadChildren })
  check('full Hub unload removes registrations while real B Agent remains alive')
} catch (error) {
  report.status = 'failed'
  report.errors = [{ message: error.message, stack: error.stack }]
  throw error
} finally {
  observePids()
  const cleanupErrors = []
  for (const handle of handles) { try { await handle.dispose() } catch (error) { cleanupErrors.push(error.message) } }
  if (app) {
    try { await app.fiber.dispose(); while (app.fiber.inertia !== undefined) await app.fiber.inertia }
    catch (error) { cleanupErrors.push(error.message) }
  }
  observePids()
  const pids = [...observedPids]
  let leak
  try { await until(() => pids.every(pid => !alive(pid)), 'test MCP children exit', 10000) } catch (error) { leak = error }
  report.children = pids.map(pid => ({ pid, normalExit: !alive(pid), forcedCleanup: false }))
  if (leak) for (const child of report.children) if (!child.normalExit) {
    try { process.kill(child.pid); child.forcedCleanup = true } catch (error) { cleanupErrors.push(error.message) }
  }
  if (leak) cleanupErrors.push(leak.message)
  report.cleanupErrors = cleanupErrors
  if (cleanupErrors.length) { report.status = 'failed'; (report.errors ??= []).push(...cleanupErrors.map(message => ({ message }))) }
  writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  if (cleanupErrors.length && !report.errors?.some(x => x.stack)) throw new Error(`Lifecycle cleanup failed: ${cleanupErrors.join('; ')}`)
}
assert.equal(readFileSync(patchFile, 'utf8'), patchBefore)
report.status = 'passed'
check('cleanup preserves isolated user patch and closes recorded test subprocesses', { children: report.children })
writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
