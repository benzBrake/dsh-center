import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

// Desktop packages live in ASAR: only its own Electron runtime can import them.
const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '..')
if (!process.versions.electron && process.env.DSH_NODE_EXECUTABLE) {
  const child = spawnSync(process.env.DSH_NODE_EXECUTABLE, [fileURLToPath(import.meta.url)], {
    stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  if (child.error) throw child.error
  process.exit(child.status ?? 1)
}
assert.ok(process.env.DSH_INSTALL_DIR, 'Set DSH_INSTALL_DIR to the installed @deepseek-ai/dsh directory')
const anchor = join(process.env.DSH_INSTALL_DIR, 'package.json')
const installed = JSON.parse(readFileSync(anchor, 'utf8'))
assert.equal(installed.name, '@deepseek-ai/dsh')
assert.equal(installed.version, '0.2.2-rc.5', 'This integration targets the installed rc.5 APIs')
if (anchor.includes('app.asar')) assert.ok(process.versions.electron, 'ASAR requires DSH_NODE_EXECUTABLE + ELECTRON_RUN_AS_NODE=1')
const requireInstalled = createRequire(anchor)
const load = (id) => import(pathToFileURL(requireInstalled.resolve(id)).href)
const parent = join(workspace, '.test-profile')
mkdirSync(parent, { recursive: true })
const root = mkdtempSync(join(parent, 'rc5-'))
assert.ok(root.startsWith(parent + sep))
const home = join(root, 'home')
const profileDir = join(home, 'profiles', 'integration')
const project = join(root, 'project')
mkdirSync(project, { recursive: true })
const inherited = { home: process.env.DSH_HOME, profile: process.env.DSH_PROFILE, profileDir: process.env.DSH_PROFILE_DIR }
// Process-local redirects happen before any DSH package is imported.
process.env.DSH_HOME = home
process.env.DSH_PROFILE = 'integration'
process.env.DSH_PROFILE_DIR = profileDir
const report = {
  version: installed.version, node: process.versions.node, electron: process.versions.electron ?? null,
  installAnchor: anchor, root, inheritedProfile: inherited.profile,
  profileDir, checks: [], limitations: [
    'No current Desktop profile, real DSH_HOME, browser, GUI, or HTTP server was changed or started.',
    'Client verification covers the real rc.5 Host client graph and bundle transport; browser rendering and Client apply/disposal are not exercised.',
    'MCP entries are disabled fixtures; external MCP subprocess connectivity and real session tool visibility are not exercised.',
  ],
}
const check = (name, evidence = {}) => { report.checks.push({ name, ...evidence }); console.log(`PASS ${name}`) }
const bootApi = await load('@deepseek-ai/dsh-app-boot')
const operations = await load('@deepseek-ai/dsh-plugin-manager/operations')
const connectionPlugin = await load('@deepseek-ai/dsh-client-connection')
const credentialsPlugin = await load('@deepseek-ai/dsh-credentials-local')
const { ClientModuleRegistry } = await load('@deepseek-ai/dsh-client-modules')
bootApi.initProfile(profileDir, [])
const initialPatch = readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')
check('official initProfile creates an isolated empty profile')
const context = { profile: 'integration', dir: profileDir, home, cwd: workspace, installAnchor: anchor }
const packageOptions = {
  execution: 'service', outputBytes: 16000, idleTimeoutMs: 30000,
  env: {
    ELECTRON_RUN_AS_NODE: '1', DSH_HOME: home,
    PNPM_HOME: join(root, 'pnpm-home'),
    XDG_CACHE_HOME: join(root, 'cache'), XDG_STATE_HOME: join(root, 'state'), XDG_DATA_HOME: join(root, 'data'),
    npm_config_store_dir: join(root, 'store'), npm_config_cache: join(root, 'npm-cache'),
    npm_config_cache_dir: join(root, 'pnpm-cache'), npm_config_state_dir: join(root, 'pnpm-state'),
    npm_config_update_notifier: 'false',
  },
  ...(process.env.DSH_INTEGRATION_PNPM ? {
    command: process.env.DSH_INTEGRATION_NODE ?? process.execPath,
    args: [process.env.DSH_INTEGRATION_PNPM],
  } : {}),
}
const archive = process.env.DSH_INTEGRATION_ARCHIVE ? resolve(process.env.DSH_INTEGRATION_ARCHIVE) : null
const install = async (target, expected, fromArchive = false) => {
  const result = await operations.runProfilePnpm(context, ['add', fromArchive ? target : `link:${target}`, '--ignore-scripts', ...(fromArchive ? [] : ['--offline'])], {
    ...packageOptions, ...(expected ? { expected } : {}),
  })
  assert.equal(result.exitCode, 0, JSON.stringify(result))
  return result
}
const packageName = JSON.parse(readFileSync(join(workspace, 'package.json'))).name
const result = await install(archive ?? workspace, { name: packageName, version: JSON.parse(readFileSync(join(workspace, 'package.json'))).version }, Boolean(archive))
check('official runProfilePnpm installs and selects Hub', { logPath: result.logPath, source: archive ?? workspace, mode: archive ? 'archive' : 'link' })
assert.equal(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8'), initialPatch)
const manifest = bootApi.readProfileManifest('integration', profileDir)
assert.ok(manifest.dsh.profile.bundles.includes(packageName))
const profile = bootApi.loadProfileDirectory('integration', profileDir, anchor)
assert.deepEqual(profile.skippedBundles, [])
const installedHubDir = profile.layers.find(layer => layer.packageName === packageName).packageDir
if (archive) {
  assert.notEqual(realpathSync(installedHubDir), realpathSync(workspace))
  assert.deepEqual(readFileSync(join(installedHubDir, 'dist/client.js')), readFileSync(join(workspace, 'dist/client.js')))
  assert.deepEqual(readFileSync(join(installedHubDir, 'src/host/index.js')), readFileSync(join(workspace, 'src/host/index.js')))
} else assert.equal(realpathSync(installedHubDir), realpathSync(workspace))
check('loadProfileDirectory resolves Hub bundle and parses its patch')

// Check engine preflight before starting plugins: incompatible install must leave selection intact.
const incompatible = join(root, 'incompatible')
mkdirSync(incompatible)
writeFileSync(join(incompatible, 'package.json'), JSON.stringify({ name: 'hub-incompatible-fixture', version: '1.0.0', engines: { dsh: '>=99' }, dsh: { bundle: { patch: './cordis.patch.yml' } } }))
writeFileSync(join(incompatible, 'cordis.patch.yml'), '[]\n')
const before = readFileSync(join(profileDir, 'package.json'), 'utf8')
const rejected = await operations.runProfilePnpm(context, ['add', `link:${incompatible}`, '--ignore-scripts', '--offline'], packageOptions)
assert.equal(rejected.exitCode, 1)
assert.ok(rejected.incompatible?.length)
assert.equal(readFileSync(join(profileDir, 'package.json'), 'utf8'), before)
check('official DSH engine preflight preserves the test profile', { incompatible: rejected.incompatible })

const globalMcp = join(profileDir, 'mcp.yml')
const projectMcp = join(project, '.dsh', 'mcp.yml')
mkdirSync(dirname(projectMcp), { recursive: true })
const yaml = (name) => `servers:\n  - name: ${name}\n    transport: stdio\n    command: fixture-never-executed\n    enabled: false\n`
writeFileSync(globalMcp, yaml('integration-global'))
writeFileSync(projectMcp, yaml('integration-project'))
writeFileSync(join(home, 'AGENTS.md'), '# Fixture global rules\n')
writeFileSync(join(project, 'AGENTS.md'), '# Fixture project rules\n')
const dataPaths = [globalMcp, projectMcp, join(home, 'AGENTS.md'), join(project, 'AGENTS.md')]
const originalData = dataPaths.map(path => readFileSync(path, 'utf8'))
const config = join(profileDir, 'integration.cordis.yml')
writeFileSync(config, '[]\n')
const patches = profile.layers.flatMap(layer => layer.patches)
patches.push({ id: 'dsh-center', config: { profileDir } })
let app
try {
  const resolution = await bootApi.createRuntimeResolution({ installAnchor: anchor, profile, home })
  app = await bootApi.boot('hub-integration', config, patches, async (ctx) => {
    await ctx.plugin(bootApi.PluginPackages, { resolution })
    await ctx.plugin(credentialsPlugin.default ?? credentialsPlugin, { path: join(home, 'fixture-credentials.yml'), watch: false })
    await ctx.plugin(connectionPlugin)
    ctx.provide('workspaceRegistry', new Map([['fixture-project', { path: project }]]))
    await ctx.plugin(ClientModuleRegistry)
  })
  const row = [...app.loader.entries()].find(entry => entry.options.id === 'dsh-center')
  assert.ok(row?.fiber?.uid, 'Hub Loader fiber must be active')
  check('real rc.5 boot/Loader activates Hub Host', { fiberState: row.fiber.state })
  const handler = app.connection.createSharedFetchHandler('/api')
  const request = (action, data) => new Request('http://integration.invalid/api/dsh-hub', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'integration-rpc', payload: { action, data } }),
  })
  const call = async (action, data) => {
    const response = await handler.fetch(request(action, data), app.connection.browserPeer)
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.result.ok, true, JSON.stringify(body.result))
    return body.result.value
  }
  const state = await call('mcp.state', { dir: project })
  assert.equal(state.global.servers[0].name, 'integration-global')
  assert.equal(state.project.servers[0].name, 'integration-project')
  assert.equal(state.global.mountError, undefined)
  assert.equal((await call('rules.read', { scope: 'global' })).content, originalData[2])
  assert.equal((await call('rules.read', { scope: 'project', workspaceId: 'fixture-project' })).content, originalData[3])
  check('real Connection RPC reads independent global/project MCP and rules fixtures')
  const graph = app.clientModules.graph()
  const graphText = JSON.stringify(graph)
  assert.ok(graphText.includes('dsh-center'))
  assert.equal(app.clientModules.clientPath('dsh-center'), join(installedHubDir, 'dist', 'client.js'))
  // Graph-derived URL avoids guessing the rc.5 revision/transport contract.
  const urls = []
  const collectUrls = (value) => {
    if (typeof value === 'string' && /^\/?plugins\//.test(value)) urls.push(value)
    else if (Array.isArray(value)) value.forEach(collectUrls)
    else if (value && typeof value === 'object') Object.values(value).forEach(collectUrls)
  }
  collectUrls(graph)
  let served = false
  for (const url of [...new Set(urls)]) {
    const response = await app.clientModules.fetchBundle(new Request(new URL(url, 'http://integration.invalid/')))
    if (response.status === 200 && (await response.text()).includes('dsh-center')) served = true
  }
  assert.equal(served, true, `No graph transport returned Hub: ${graphText}`)
  check('real ClientModuleRegistry composes graph and serves built Hub Client', { graph })
  await bootApi.reconcileProfilePatches(app, [...patches, { id: 'dsh-center', disabled: true }], 'hub-integration')
  assert.equal((await handler.fetch(request('mcp.state', { dir: project }), app.connection.browserPeer)).status, 404)
  assert.ok(!JSON.stringify(app.clientModules.graph()).includes('dsh-center'))
  check('disable disposes Hub RPC and removes Client graph registration')
  await bootApi.reconcileProfilePatches(app, patches, 'hub-integration', ['dsh-center'])
  assert.equal((await call('mcp.state', { dir: project })).global.servers[0].name, 'integration-global')
  check('re-enable restores Hub over unchanged fixture data')
} finally {
  if (app) await app.fiber.dispose()
}
assert.deepEqual(dataPaths.map(path => readFileSync(path, 'utf8')), originalData)
assert.equal(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8'), initialPatch)
check('Host disposal preserves fixture data and profile user patch')
const legacyMcpSource = process.env.DSH_INTEGRATION_LEGACY_MCP
const legacyRulesSource = process.env.DSH_INTEGRATION_LEGACY_RULES
if (legacyMcpSource && legacyRulesSource) {
  // Copy only distribution artifacts; the reference sources remain read-only.
  const legacyRoot = join(root, 'legacy')
  const copyPackage = (source, files) => {
    const metadata = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'))
    const destination = join(legacyRoot, metadata.name)
    mkdirSync(destination, { recursive: true })
    for (const file of ['package.json', 'cordis.patch.yml', ...files]) cpSync(join(source, file), join(destination, file), { recursive: true })
    return { destination, metadata }
  }
  const oldMcp = copyPackage(legacyMcpSource, ['src'])
  const oldRules = copyPackage(legacyRulesSource, ['lib', 'LICENSE'])
  await install(oldMcp.destination, { name: oldMcp.metadata.name, version: oldMcp.metadata.version })
  await install(oldRules.destination, { name: oldRules.metadata.name, version: oldRules.metadata.version })
  check('official installer installs copied real legacy bundles after the empty-profile tests', {
    packages: [oldMcp.metadata, oldRules.metadata].map(({ name, version }) => ({ name, version })),
  })
  const oldProfile = bootApi.loadProfileDirectory('integration', profileDir, anchor)
  assert.deepEqual(oldProfile.skippedBundles, [])
  const allPatches = oldProfile.layers.flatMap(layer => layer.patches)
  const sharedConfig = [
    { id: 'dsh-center', config: { profileDir } },
    { id: 'mcp-management', config: { profileDir } },
  ]
  const oldSelection = [...allPatches, ...sharedConfig, { id: 'dsh-center', disabled: true }]
  const hubSelection = [...allPatches, ...sharedConfig,
    { id: 'mcp-management', disabled: true }, { id: 'agents-md', disabled: true }]
  const resolution = await bootApi.createRuntimeResolution({ installAnchor: anchor, profile: oldProfile, home })
  let oldApp
  try {
    oldApp = await bootApi.boot('hub-legacy-integration', config, oldSelection, async (ctx) => {
      await ctx.plugin(bootApi.PluginPackages, { resolution })
      await ctx.plugin(credentialsPlugin.default ?? credentialsPlugin, { path: join(home, 'fixture-credentials.yml'), watch: false })
      await ctx.plugin(connectionPlugin)
      const workspaces = new Map([['fixture-project', { id: 'fixture-project', title: 'Fixture', path: project }]])
      workspaces.list = () => [...workspaces.values()]
      ctx.provide('workspaceRegistry', workspaces)
      // The old rules plugin declares these providers even for plain file reads.
      // Only file routes are tested; these empty catalog fixtures never call an LLM.
      ctx.provide('llm', { listProviders: () => [], listModels: async () => [] })
      ctx.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'fixture', model: 'fixture' }) })
      await ctx.plugin(ClientModuleRegistry)
    })
    const handler = oldApp.connection.createSharedFetchHandler('/api')
    const fetchRoute = (path, body) => handler.fetch(new Request(`http://integration.invalid${path}`, body ? {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    } : {}), oldApp.connection.browserPeer)
    const oldState = async () => {
      const response = await fetchRoute('/api/mcp-management', {
        type: 'client-request', rpcId: 'legacy-rpc', payload: { action: 'state', data: { dir: project } },
      })
      assert.equal(response.status, 200)
      const body = await response.json()
      assert.equal(body.result.ok, true, JSON.stringify(body))
      assert.equal(body.result.value.global.servers[0].name, 'integration-global')
      assert.equal(body.result.value.project.servers[0].name, 'integration-project')
      const rulesResponse = await fetchRoute('/api/agents-md/global')
      assert.equal(rulesResponse.status, 200)
      assert.equal((await rulesResponse.json()).content, originalData[2])
      const projectRules = await fetchRoute('/api/agents-md/project?workspace=fixture-project')
      assert.equal(projectRules.status, 200)
      assert.equal((await projectRules.json()).content, originalData[3])
    }
    await oldState()
    check('real old MCP and rules Hosts read the shared fixture data on rc.5', {
      serviceFixtures: ['workspaceRegistry', 'empty llm catalog', 'agentDefaultModel selection'],
    })
    await bootApi.reconcileProfilePatches(oldApp, hubSelection, 'hub-legacy-integration')
    assert.equal((await fetchRoute('/api/agents-md/global')).status, 404)
    assert.equal((await fetchRoute('/api/mcp-management', { type: 'client-request', rpcId: 'x', payload: { action: 'state' } })).status, 404)
    const hubResponse = await fetchRoute('/api/dsh-hub', {
      type: 'client-request', rpcId: 'hub-rpc', payload: { action: 'mcp.state', data: { dir: project } },
    })
    assert.equal(hubResponse.status, 200)
    const hubState = await hubResponse.json()
    assert.equal(hubState.result.ok, true)
    assert.equal(hubState.result.value.global.servers[0].name, 'integration-global')
    const hubRules = await fetchRoute('/api/dsh-hub', {
      type: 'client-request', rpcId: 'rules-rpc', payload: { action: 'rules.read', data: { scope: 'project', workspaceId: 'fixture-project' } },
    })
    assert.equal((await hubRules.json()).result.value.content, originalData[3])
    const hubGraph = JSON.stringify(oldApp.clientModules.graph())
    assert.ok(hubGraph.includes('dsh-center'))
    assert.ok(!hubGraph.includes('dsh-mcp-management'))
    assert.ok(!hubGraph.includes('dsh-agents-md'))
    check('disable old bundles and enable Hub hands off the same data and Client graph')
    await bootApi.reconcileProfilePatches(oldApp, oldSelection, 'hub-legacy-integration')
    assert.equal((await fetchRoute('/api/dsh-hub', { type: 'client-request', rpcId: 'x', payload: { action: 'mcp.state' } })).status, 404)
    await oldState()
    const rollbackGraph = JSON.stringify(oldApp.clientModules.graph())
    assert.ok(rollbackGraph.includes('dsh-mcp-management'))
    assert.ok(rollbackGraph.includes('dsh-agents-md'))
    assert.ok(!rollbackGraph.includes('dsh-center'))
    check('rollback disables Hub and restores both real old Hosts and Client graph')
  } finally {
    if (oldApp) await oldApp.fiber.dispose()
  }
  assert.deepEqual(dataPaths.map(path => readFileSync(path, 'utf8')), originalData)
  assert.equal(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8'), initialPatch)
  check('legacy handoff/rollback leaves all fixture data and user patch byte-identical')
  report.limitations.push('Legacy rules file routes use empty LLM/default-selection service fixtures; actual model generation and complete desktop composition remain untested.')
} else {
  report.limitations.push('Set both DSH_INTEGRATION_LEGACY_MCP and DSH_INTEGRATION_LEGACY_RULES to test real old-bundle handoff and rollback.')
}
writeFileSync(join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report, null, 2))
