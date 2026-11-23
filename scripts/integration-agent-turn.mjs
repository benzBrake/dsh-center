import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

// Real rc.5 AgentLoop requests, controlled local adapter only; no provider/network credentials.
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (!process.versions.electron && process.env.DSH_NODE_EXECUTABLE) {
  const child = spawnSync(process.env.DSH_NODE_EXECUTABLE, [fileURLToPath(import.meta.url)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 100000 })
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
const root = mkdtempSync(join(parent, 'agent-turn-'))
const home = join(root, 'home'), profileDir = join(home, 'profiles', 'agent-turn')
process.env.DSH_HOME = home
process.env.DSH_PROFILE = 'agent-turn'
process.env.DSH_PROFILE_DIR = profileDir
const report = { version: '0.2.2-rc.5', node: process.versions.node, electron: process.versions.electron, root, checks: [], requests: [], limitations: ['Real AgentLoop/ReactLoopAgent/Session and model steps, but provider is a controllable local LlmAdapter fixture; no external model quality/credentials/network tested.', 'Captures actual adapter stream GenerateOptions.tools; fixture returns text+stop, so native executor/permission pipeline/model-initiated tool calls are not exercised.', 'No HTTP server/browser/current GUI or daily profile data access. Hub full apply, not direct createRuntime.'] }
const pidFiles = [], observedPids = new Set(), handles = [], agentErrors = []
const observePids = () => { for (const file of pidFiles) if (existsSync(file)) observedPids.add(Number(readFileSync(file, 'utf8'))) }
const check = (name, data = {}) => { observePids(); report.checks.push({ name, ...data }); console.log(`PASS ${name}`) }
const until = async (fn, label, ms = 15000) => { const end = Date.now() + ms; while (!fn()) { assert.ok(Date.now() < end, `Timed out: ${label}`); await delay(30) } }
const bounded = (promise, label, ms = 15000) => {
  let timer
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out: ${label}`)), ms) })]).finally(() => clearTimeout(timer))
}
const boot = await load('@deepseek-ai/dsh-app-boot')
const llmModule = await load('@deepseek-ai/dsh-llm')
boot.initProfile(profileDir, [])
const patchFile = join(profileDir, 'cordis.patch.yml'), patchBefore = readFileSync(patchFile, 'utf8')
const profile = boot.loadProfileDirectory('agent-turn', profileDir, anchor)
const resolution = await boot.createRuntimeResolution({ installAnchor: anchor, profile, home })
const config = join(profileDir, 'runtime.yml'); writeFileSync(config, '[]\n')
const fixture = join(workspace, 'tests', 'fixtures', 'mcp-server.mjs')
const command = process.env.DSH_INTEGRATION_NODE ?? process.execPath
const row = name => { const pidFile = join(root, `${name}-${pidFiles.length}.pid`); pidFiles.push(pidFile); return { name, enabled: true, transport: 'stdio', command, args: [fixture, 'normal', pidFile], env: { ELECTRON_RUN_AS_NODE: '1' } } }
const save = (file, rows) => writeFileSync(file, JSON.stringify({ servers: rows }) + '\n')
const dirs = ['a', 'b'].map(name => join(root, `project-${name}`))
for (const dir of dirs) mkdirSync(join(dir, '.dsh'), { recursive: true })
const globalFile = join(profileDir, 'mcp.yml'), files = dirs.map(dir => join(dir, '.dsh', 'mcp.yml'))
save(globalFile, [row('turnglobal')]); save(files[0], [row('turna')]); save(files[1], [row('turnb')])
let app, hubFiber, activeRequest
const alive = pid => { try { process.kill(pid, 0); return true } catch (error) { if (error.code === 'ESRCH') return false; throw error } }
class ControlledAdapter extends llmModule.LlmAdapter {
  listModels() { return Promise.resolve([{ id: 'turn-fixture-model', name: 'Controlled turn fixture' }]) }
  async *stream(options) {
    options.signal?.throwIfAborted()
    assert.ok(activeRequest, 'Only a driven real Agent turn may invoke this fixture')
    assert.equal(options.sessionId, activeRequest.sessionId, 'Adapter request sessionId must match the real Agent session')
    const tools = (options.tools ?? []).map(tool => tool.name).sort()
    assert.ok(tools.length > 0, 'Model request tool declarations must be nonempty')
    const lastUser = [...(options.messages ?? [])].reverse().find(message => message.role === 'user')
    const userText = lastUser?.content?.filter(block => block.type === 'text').map(block => block.text).join('') ?? ''
    assert.ok(userText.includes(activeRequest.label), 'Actual AgentLoop request must contain this turn input')
    report.requests.push({ sessionId: options.sessionId, turn: activeRequest.turn, label: activeRequest.label, provider: options.provider, model: options.model, userText, tools })
    const block = { type: 'text', text: 'Controlled fixture completed.' }
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: block.text }
    yield { type: 'block-end', index: 0, block }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}
try {
  app = await boot.boot('hub-agent-turn', config, [], async ctx => {
    await ctx.plugin(boot.PluginPackages, { resolution })
    for (const id of ['dsh-session', 'dsh-session-projection', 'dsh-agent', 'dsh-llm', 'dsh-system-prompt', 'dsh-tools', 'dsh-agent-loop']) {
      const mod = await load(`@deepseek-ai/${id}`); await ctx.plugin(mod.default ?? mod)
    }
    const executor = await load('@deepseek-ai/dsh-tool-executor-native'); await ctx.plugin(executor.default ?? executor)
    await ctx.plugin({ name: 'controlled-turn-adapter', inject: ['llm'], apply(adapterCtx) { adapterCtx.llm.registerAdapter(['hub-turn-fixture'], new ControlledAdapter()) } })
    const credentials = await load('@deepseek-ai/dsh-credentials-local')
    await ctx.plugin(credentials.default ?? credentials, { path: join(home, 'empty-credentials.yml'), watch: false })
    const connection = await load('@deepseek-ai/dsh-client-connection'); await ctx.plugin(connection.default ?? connection)
    ctx.on('agent/error', ({ agent, error }) => { agentErrors.push({ sessionId: agent.id, message: error?.message ?? String(error) }) })
    hubFiber = ctx.plugin(await import('../src/host/index.js'), { profileDir }); await hubFiber
  })
  for (let i = 0; i < dirs.length; i++) handles.push(await app.agents.create({ sessionId: `turn-${i}`, meta: { cwd: dirs[i] }, agentOptions: { provider: 'hub-turn-fixture', model: 'turn-fixture-model' } }))
  const [a, b] = handles.map(handle => handle.agent)
  assert.equal(a.constructor.name, 'ReactLoopAgent'); assert.equal(b.constructor.name, 'ReactLoopAgent')
  const names = agent => [...app.tools.view(agent).visible.keys()].filter(x => x.startsWith('mcp__')).sort()
  const expectedA = ['mcp__turna__echo', 'mcp__turnglobal__echo'], expectedB = ['mcp__turnb__echo', 'mcp__turnglobal__echo']
  await until(() => names(a).length === 2 && names(b).length === 2, 'MCP tool registrations before first request')
  assert.deepEqual(names(a), expectedA); assert.deepEqual(names(b), expectedB)
  check('real AgentLoop sessions mount global plus isolated project MCP before model steps')
  async function turn(agent, turnNumber, label) {
    assert.equal(agent.status, 'idle')
    const previous = report.requests.length
    activeRequest = { sessionId: agent.id, turn: turnNumber, label }
    agent.send(llmModule.createUserMessage({ content: [{ type: 'text', text: label }], source: { kind: 'user' } }), 'next-turn', true)
    await bounded(agent.whenIdle(), `real turn ${label}`)
    activeRequest = undefined
    assert.deepEqual(agentErrors, [])
    assert.equal(report.requests.length, previous + 1, 'Exactly one adapter request for each driven turn')
    const boundary = app.agents.turnBoundaryOf(agent.session)
    assert.equal(boundary.lastTurn, turnNumber)
    assert.equal(boundary.openTurnStartSeq, null)
    assert.equal(agent.status, 'idle')
    return report.requests.at(-1)
  }
  assert.deepEqual((await turn(a, 1, 'A first turn')).tools, expectedA)
  assert.deepEqual((await turn(b, 1, 'B first turn')).tools, expectedB)
  check('actual adapter stream requests from real A/B turns declare global plus only their own project tools')
  save(files[0], [row('turna2')])
  const updatedA = ['mcp__turna2__echo', 'mcp__turnglobal__echo']
  await until(() => names(a).includes('mcp__turna2__echo') && !names(a).includes('mcp__turna__echo'), 'project A watcher replacement before next turn')
  assert.equal(report.requests.length, 2, 'Watcher alone must not synthesize model requests')
  assert.deepEqual(names(b), expectedB)
  assert.deepEqual((await turn(a, 2, 'A next turn after external config edit')).tools, updatedA)
  assert.equal(report.requests.length, 3)
  assert.deepEqual(report.requests.map(({ sessionId, turn }) => ({ sessionId, turn })), [{ sessionId: a.id, turn: 1 }, { sessionId: b.id, turn: 1 }, { sessionId: a.id, turn: 2 }])
  assert.ok(!report.requests[2].tools.includes('mcp__turna__echo'))
  check('next real A model request observes watched config replacement and excludes the removed tool', { requests: report.requests })
  await hubFiber.dispose()
  await until(() => names(a).length === 0 && names(b).length === 0, 'Hub unload releases live Agent MCP registrations')
  assert.equal(app.agents.get(a.id), a); assert.equal(app.agents.get(b.id), b)
  assert.equal(a.status, 'idle'); assert.equal(b.status, 'idle')
  observePids(); const pids = [...observedPids]
  await until(() => pids.every(pid => !alive(pid)), 'Hub unload closes MCP children before host cleanup')
  report.hubUnloadChildren = pids.map(pid => ({ pid, normalExit: true }))
  check('Hub unload stops all recorded MCP subprocesses while real idle Agent sessions remain alive')
} catch (error) {
  report.status = 'failed'; report.errors = [{ message: error.message, stack: error.stack }]; throw error
} finally {
  activeRequest = undefined; observePids()
  const cleanupErrors = []
  for (const handle of handles) { try { await bounded(handle.dispose(), 'Agent dispose') } catch (error) { cleanupErrors.push(error.message) } }
  if (app) { try { await bounded((async () => { await app.fiber.dispose(); while (app.fiber.inertia !== undefined) await app.fiber.inertia })(), 'Host dispose') } catch (error) { cleanupErrors.push(error.message) } }
  observePids(); const pids = [...observedPids]
  try { await until(() => pids.every(pid => !alive(pid)), 'test subprocess cleanup', 10000) } catch (error) { cleanupErrors.push(error.message) }
  report.children = pids.map(pid => ({ pid, normalExit: !alive(pid), forcedCleanup: false }))
  for (const child of report.children) if (!child.normalExit) { try { process.kill(child.pid); child.forcedCleanup = true } catch (error) { cleanupErrors.push(error.message) } }
  report.cleanupErrors = cleanupErrors
  if (cleanupErrors.length) { report.status = 'failed'; (report.errors ??= []).push(...cleanupErrors.map(message => ({ message }))) }
  writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  if (cleanupErrors.length && !report.errors?.some(error => error.stack)) throw new Error(`Turn cleanup failed: ${cleanupErrors.join('; ')}`)
}
assert.equal(readFileSync(patchFile, 'utf8'), patchBefore)
assert.equal(report.requests.length, 3)
report.status = 'passed'
check('cleanup preserves isolated profile patch and all recorded subprocesses exit normally', { children: report.children })
writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
