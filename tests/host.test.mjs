/**
 * 自底向上的功能测试：不依赖 cordis / DSH 运行时，用 stub runtime 覆盖 RPC 动作。
 *
 * 覆盖点：
 *   - 文件头常量与 entryId 净化
 *   - validateServerInput 的字段级报错
 *   - init / save / toggle / remove 的落盘与错误码
 *   - invalid 文件的两条分支（拒绝写 / 覆盖重建）
 *   - migrate：旧 cordis.patch.yml 顶层 mcp-client 行搬进 mcp.yml
 */

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { GLOBAL_FILE_HEADER, PROTOCOL_REVISION, PROJECT_FILE_HEADER, SERVER_NAME_RE } from '../src/host/mcp/constants.js'
import { entryIdOf } from '../src/host/mcp/entries.js'
import { collectPatchMcpRows, splitHeader } from '../src/host/mcp/migrate.js'
import { homeDir, samePath } from '../src/host/mcp/paths.js'
import { dispatch } from '../src/host/mcp/rpc.js'
import { readServersFile, validateServerInput } from '../src/host/mcp/servers.js'

/** 只实现 rpc 层实际用到的那些方法，挂载动作全部 noop。 */
function stubRuntime(root) {
  const projectDir = join(root, 'proj')
  const otherDir = join(root, 'other')
  const agent = { id: 'agent-1', status: 'running', session: { header: { id: 'agent-1', cwd: projectDir } } }
  // 只存在于 sessions 服务里的会话：模拟「页签先开、agent 还没建」
  const sessions = new Map([['session-9', { header: { id: 'session-9', cwd: otherDir } }]])
  return {
    paths: {
      profileDir: root,
      globalFile: join(root, 'mcp.yml'),
      projectFile: join('.dsh', 'mcp.yml'),
      patchFile: join(root, 'cordis.patch.yml'),
      debugFile: '',
      // 侧边栏工作区落盘文件：指到临时目录，别读到开发机上真实那份
      workspaceFile: join(root, 'storages', 'workspace.json'),
    },
    runtime: { global: { tree: undefined, mountError: undefined, servers: [] }, agents: new Map(), paths: {} },
    ctx: { get: (name) => (name === 'sessions' ? { get: (id) => sessions.get(id) } : undefined) },
    // 一个“正在跑”的会话，这样 guessProjectDir 会落到 projectDir 而不是 process.cwd()
    liveAgents: () => [agent],
    projectDirOf: () => projectDir,
    projectFileOf: (dir) => join(dir, '.dsh', 'mcp.yml'),
    syncGlobal: async () => {},
    syncAgent: async () => {},
    syncAllAgents: () => {},
    dropAgent: () => {},
    dump: () => {},
    watchGlobal: () => {},
    watchProjectFile: () => {},
    close: () => {},
    projectDir,
    otherDir,
  }
}

async function inTemp(name, fn) {
  const root = mkdtempSync(join(tmpdir(), `dsh-mcp-management-${name}-`))
  try {
    return await fn(root, stubRuntime(root))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test('文件头常量：首行说明作用域，字段提示齐全', () => {
  assert.match(GLOBAL_FILE_HEADER, /^# 全局 MCP/)
  assert.match(PROJECT_FILE_HEADER, /^# 项目级 MCP/)
  for (const header of [GLOBAL_FILE_HEADER, PROJECT_FILE_HEADER]) {
    for (const field of ['name', 'transport', 'command/args/cwd', 'url/headers', 'env', 'toolCallTimeoutMs', 'enabled: false']) {
      assert.ok(header.includes(field), `${field} missing in header`)
    }
    assert.equal(header.endsWith('\n'), true)
  }
})

test('entryIdOf: 非法字符折成下划线，保持 loader id 稳定', () => {
  assert.equal(entryIdOf('ida'), 'mcp-ida')
  assert.equal(entryIdOf('a b/c:d'), 'mcp-a_b_c_d')
  assert.equal(entryIdOf('中文'), 'mcp-__')
})

test('homeDir：按 rc.5 展开 DSH_HOME 波浪号，空白覆盖退回默认目录', () => {
  const previous = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = '~/.dsh-test'
    assert.equal(homeDir(), join(homedir(), '.dsh-test'))
    process.env.DSH_HOME = '~'
    assert.equal(homeDir(), homedir())
    process.env.DSH_HOME = '   '
    assert.equal(homeDir(), join(homedir(), '.dsh'))
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previous
  }
})

test('samePath: 分隔符与大小写不敏感，undefined 直接 false', () => {
  assert.equal(samePath('D:\\work\\ida-env', 'd:/work/ida-env/'), true)
  assert.equal(samePath('D:\\a', 'D:\\b'), false)
  assert.equal(samePath(undefined, 'D:\\a'), false)
  if (process.platform !== 'win32') assert.equal(samePath('/projects/A', '/projects/a'), false)
})

test('splitHeader: 只保留第一行条目之前的注释块', () => {
  const text = '# a\n# b\n- id: x\n  name: y\n'
  assert.equal(splitHeader(text), '# a\n# b')
  assert.equal(splitHeader('- id: x\n'), '')
})

test('validateServerInput: 字段级报错', () => {
  assert.deepEqual(validateServerInput({ name: 'ida', transport: 'stdio', command: 'x.exe' }), {})
  assert.deepEqual(validateServerInput({ name: 'ida', transport: 'stdio', command: '  ' }), { command: 'stdio 需要可执行命令' })
  assert.deepEqual(validateServerInput({ name: '带 空格', transport: 'stdio', command: 'x' }), { name: 'name 需要匹配 [A-Za-z0-9_-]{1,32}' })
  assert.deepEqual(validateServerInput({ name: 'web', transport: 'streamable-http', url: 'ftp://x' }), { url: 'streamable-http 需要 http(s):// URL' })
  assert.deepEqual(validateServerInput({ name: 'ida', transport: 'stdio', command: 'x', headers: { A: 1 } }), { headers: 'headers 必须是字符串映射' })
  assert.deepEqual(validateServerInput(null), { _: '请求内容不合法' })
  assert.equal(SERVER_NAME_RE.test('a'.repeat(33)), false)
})

test('init → save → toggle → remove：全局作用域全流程', async () => {
  await inTemp('global-flow', async (root, runtime) => {
    const init = await dispatch(runtime, 'init', { scope: 'global' })
    assert.equal(init.ok, true)
    assert.equal(existsSync(runtime.paths.globalFile), true)
    assert.equal(readFileSync(runtime.paths.globalFile, 'utf8'), GLOBAL_FILE_HEADER + 'servers: []\n')

    const saved = await dispatch(runtime, 'save', {
      scope: 'global',
      server: { name: 'ida', transport: 'stdio', command: '  D:\\tools\\ida\\idalib-mcp.exe ', args: ['--stdio', 1], env: { IDADIR: 'D:\\tools\\ida' }, toolCallTimeoutMs: '300000' },
    })
    assert.equal(saved.ok, true)
    assert.equal(saved.value.saved, 'ida')

    const read = await readServersFile(runtime.paths.globalFile)
    assert.equal(read.status, 'ok')
    assert.deepEqual(read.servers[0], {
      name: 'ida',
      transport: 'stdio',
      command: 'D:\\tools\\ida\\idalib-mcp.exe',
      args: ['--stdio', '1'],
      env: { IDADIR: 'D:\\tools\\ida' },
      toolCallTimeoutMs: 300000,
    })

    const dupe = await dispatch(runtime, 'save', { scope: 'global', server: { name: 'ida', transport: 'stdio', command: 'x.exe' } })
    assert.equal(dupe.ok, false)
    assert.equal(dupe.error.code, 'duplicate-name')

    const bad = await dispatch(runtime, 'save', { scope: 'global', server: { name: 'bad', transport: 'stdio' } })
    assert.equal(bad.ok, false)
    assert.equal(bad.error.code, 'invalid-config')
    assert.deepEqual(bad.error.details.fields, { command: 'stdio 需要可执行命令' })

    const toggled = await dispatch(runtime, 'toggle', { scope: 'global', name: 'ida', enabled: false })
    assert.equal(toggled.ok, true)
    let after = await readServersFile(runtime.paths.globalFile)
    assert.equal(after.servers[0].enabled, false)

    const missing = await dispatch(runtime, 'toggle', { scope: 'global', name: 'ghost', enabled: true })
    assert.equal(missing.error.code, 'not-found')

    const removed = await dispatch(runtime, 'remove', { scope: 'global', name: 'ida' })
    assert.equal(removed.ok, true)
    after = await readServersFile(runtime.paths.globalFile)
    assert.deepEqual(after.servers, [])
    assert.equal(after.status, 'empty')

    const ghost = await dispatch(runtime, 'remove', { scope: 'global', name: 'ida' })
    assert.equal(ghost.error.code, 'not-found')
  })
})

test('项目作用域：写到指定 <dir>/.dsh/mcp.yml，缺少目标时提示选择', async () => {
  await inTemp('project-flow', async (root, runtime) => {
    mkdirSync(runtime.projectDir)
    assert.equal((await dispatch(runtime, 'init', { scope: 'project' })).error.code, 'workspace-required')
    // 表单里 transport 是必填的：只给 url 不给 transport 会被当成 stdio
    // （2.0.0 的行为，这里保持一致，别“顺手优化”成自动推断）。
    const noTransport = await dispatch(runtime, 'save', {
      scope: 'project',
      dir: runtime.projectDir,
      server: { name: 'web', url: 'https://example.test/mcp' },
    })
    assert.equal(noTransport.ok, false)
    assert.equal(noTransport.error.code, 'invalid-config')

    const saved = await dispatch(runtime, 'save', {
      scope: 'project',
      dir: runtime.projectDir,
      server: { name: 'web', transport: 'streamable-http', url: 'https://example.test/mcp', headers: { Authorization: 'Bearer T' } },
    })
    assert.equal(saved.ok, true)
    assert.equal(saved.value.file, join(runtime.projectDir, '.dsh', 'mcp.yml'))
    const text = readFileSync(saved.value.file, 'utf8')
    assert.equal(text.startsWith(PROJECT_FILE_HEADER), true)

    const read = await readServersFile(saved.value.file)
    assert.equal(read.servers[0].transport, 'streamable-http')
    assert.deepEqual(read.servers[0].headers, { Authorization: 'Bearer T' })
  })
})

test('invalid 文件：默认拒绝写入，overwrite 才覆盖重建', async () => {
  await inTemp('invalid-flow', async (root, runtime) => {
    writeFileSync(runtime.paths.globalFile, 'servers: [\n  - name: x\n', 'utf8')
    const refused = await dispatch(runtime, 'save', { scope: 'global', server: { name: 'ida', transport: 'stdio', command: 'x.exe' } })
    assert.equal(refused.ok, false)
    assert.equal(refused.error.code, 'file-invalid')
    assert.equal(readFileSync(runtime.paths.globalFile, 'utf8'), 'servers: [\n  - name: x\n')

    const overwritten = await dispatch(runtime, 'save', {
      scope: 'global',
      overwrite: true,
      server: { name: 'ida', transport: 'stdio', command: 'x.exe' },
    })
    assert.equal(overwritten.ok, true)
    const read = await readServersFile(runtime.paths.globalFile)
    assert.equal(read.status, 'ok')
    assert.equal(read.servers[0].name, 'ida')
    assert.equal(existsSync(`${runtime.paths.globalFile}.bak`), true)
  })
})

test('state：返回两个作用域、项目清单与路径', async () => {
  await inTemp('state', async (root, runtime) => {
    const value = await dispatch(runtime, 'state', { dir: runtime.projectDir })
    assert.equal(value.ok, true)
    assert.equal(value.value.global.scope, 'global')
    assert.equal(value.value.global.status, 'missing')
    assert.equal(value.value.project.scope, 'project')
    assert.equal(value.value.project.dir, runtime.projectDir)
    assert.deepEqual(value.value.legacy, { count: 0, names: [] })
    assert.equal(value.value.paths.globalFile, runtime.paths.globalFile)
    assert.equal(value.value.revision, PROTOCOL_REVISION, 'state 要报接口版本，面板靠它判断宿主是不是旧版')
    assert.deepEqual(value.value.projects, [{ dir: runtime.projectDir, title: '', sessions: 1, running: 1 }])
  })
})

test('state：项目清单写侧边栏名字，顺序跟着侧边栏走', async () => {
  await inTemp('projects-sidebar', async (root, runtime) => {
    // 侧边栏顺序（workspaceRegistry.list）是 other → proj，名字是用户改过的。
    runtime.ctx.get = (name) =>
      name === 'workspaceRegistry'
        ? {
          list: () => [
            { id: 'w1', path: runtime.otherDir, title: '改名后的工作区', sessionIds: ['s1', 's2'] },
            { id: 'w2', path: runtime.projectDir, title: 'proj', sessionIds: ['s3'] },
          ],
        }
        : name === 'sessions'
          ? { get: () => undefined }
          : undefined
    const value = await dispatch(runtime, 'state', { dir: runtime.projectDir })
    assert.deepEqual(
      value.value.projects.map((item) => [item.dir, item.title]),
      [
        [runtime.otherDir, '改名后的工作区'],
        [runtime.projectDir, 'proj'],
      ],
    )
    assert.equal(value.value.projects[1].running, 1, '活着的 agent 仍算在这个目录头上')
  })
})

test('state：服务不在时退回 storages/workspace.json 取名字', async () => {
  await inTemp('projects-file', async (root, runtime) => {
    mkdirSync(join(root, 'storages'), { recursive: true })
    writeFileSync(
      runtime.paths.workspaceFile,
      JSON.stringify({
        global: { workspaceIds: ['b', 'a'] },
        tables: {
          workspaces: {
            a: { path: runtime.projectDir, title: 'proj', sessionIds: ['1'] },
            b: { path: 'D:\\WorkSpace\\AI', title: 'AI', sessionIds: ['1', '2'] },
          },
        },
      }),
      'utf8',
    )
    const value = await dispatch(runtime, 'state', { dir: runtime.projectDir })
    assert.deepEqual(value.value.projects.map((item) => item.title), ['AI', 'proj'], '按 global.workspaceIds 排序')
  })
})

test('state：没登记成工作区的目录也留在清单里，名字退回目录末段', async () => {
  await inTemp('projects-extra', async (root, runtime) => {
    const outside = join(root, 'scratch-dir')
    runtime.liveAgents = () => [
      { id: 'agent-1', status: 'running', session: { header: { id: 'agent-1', cwd: runtime.projectDir } } },
      { id: 'agent-2', status: 'idle', session: { header: { id: 'agent-2', cwd: outside } } },
    ]
    runtime.projectDirOf = (agent) => agent.session.header.cwd
    const value = await dispatch(runtime, 'state', { dir: runtime.projectDir })
    assert.deepEqual(
      value.value.projects.map((item) => item.dir),
      [runtime.projectDir, outside], // 没有侧边栏条目时按路径排
    )
    assert.deepEqual(value.value.projects.map((item) => item.title), ['', ''], '清单只给 dir，名字由面板退回目录末段')
  })
})

test('state：只给 session 时按会话反查项目目录（agent 与 sessions 服务两条路）', async () => {
  await inTemp('session-dir', async (root, runtime) => {
    // 1. 活着的 agent 命中（agent.id === sessionId）→ 走 projectDirOf
    const byAgent = await dispatch(runtime, 'state', { session: 'agent-1' })
    assert.equal(byAgent.value.project.dir, runtime.projectDir)

    // 2. agent 还没建、只有会话头 → 走 sessions 服务里的 cwd
    const bySession = await dispatch(runtime, 'state', { session: 'session-9' })
    assert.equal(bySession.value.project.dir, runtime.otherDir)
    assert.equal(bySession.value.project.file, join(runtime.otherDir, '.dsh', 'mcp.yml'))

    // 3. 显式 dir 依旧优先（设置页选的目录盖过会话）
    const explicit = await dispatch(runtime, 'state', { dir: runtime.projectDir, session: 'session-9' })
    assert.equal(explicit.value.project.dir, runtime.projectDir)

    // 4. 认不出的 session 落回旧行为：当前会话目录
    const unknown = await dispatch(runtime, 'state', { session: 'nope' })
    assert.equal(unknown.value.project.dir, runtime.projectDir)
  })
})

test('save / toggle：页签里只给 session 也能写对该会话项目的文件', async () => {
  await inTemp('session-write', async (root, runtime) => {
    mkdirSync(runtime.otherDir)
    const saved = await dispatch(runtime, 'save', {
      scope: 'project',
      session: 'session-9',
      server: { name: 'web', transport: 'streamable-http', url: 'https://example.test/mcp' },
    })
    assert.equal(saved.ok, true)
    assert.equal(saved.value.file, join(runtime.otherDir, '.dsh', 'mcp.yml'))

    const toggled = await dispatch(runtime, 'toggle', { scope: 'project', session: 'session-9', name: 'web', enabled: false })
    assert.equal(toggled.ok, true)
    const read = await readServersFile(join(runtime.otherDir, '.dsh', 'mcp.yml'))
    assert.equal(read.servers[0].enabled, false)
  })
})

test('workspace：按点击的 ID 读写和重载，与当前会话及全局隔离', async () => {
  await inTemp('workspace-isolation', async (root, runtime) => {
    const a = runtime.projectDir
    const b = runtime.otherDir
    mkdirSync(a)
    mkdirSync(b)
    const workspaces = [
      { id: 'a', path: a, title: '当前会话项目' },
      { id: 'b', path: b, title: '点开的项目' },
    ]
    runtime.ctx.get = (name) => name === 'workspaceRegistry' ? { list: () => workspaces } : undefined
    const synced = []
    runtime.liveAgents = () => [{ id: 'a1', status: 'running', dir: a }, { id: 'b1', dir: b }, { id: 'b2', dir: b }]
    runtime.projectDirOf = (agent) => agent.dir
    runtime.syncAgent = async (agent) => { synced.push(agent.id) }
    runtime.syncGlobal = async () => { synced.push('global') }
    runtime.syncAllAgents = () => { synced.push('all') }
    const server = (name) => ({ name, transport: 'stdio', command: 'unused-test-command', enabled: false })
    await dispatch(runtime, 'save', { scope: 'global', server: server('global-only') })
    await dispatch(runtime, 'save', { scope: 'project', dir: a, server: server('project-a') })
    const baseline = new Map([runtime.paths.globalFile, runtime.projectFileOf(a)].map((file) => [file, readFileSync(file, 'utf8')]))
    synced.length = 0
    const rpc = (action, fields) => dispatch(runtime, 'workspace', {
      ...fields, workspaceId: 'b', action, scope: 'global', dir: a, session: 'a1',
    })
    const initial = await rpc('state')
    assert.equal(initial.ok, true)
    assert.deepEqual(initial.value.workspace, { id: 'b', title: '点开的项目' })
    assert.equal(initial.value.project.dir, b)
    assert.equal(initial.value.project.status, 'missing')
    assert.equal(Object.hasOwn(initial.value, 'global'), false)
    assert.equal(Object.hasOwn(initial.value, 'projects'), false)
    const text = JSON.stringify({ mcpServers: { imported: { command: 'unused-test-command', disabled: true } } })
    const source = 'claude'
    const preview = await rpc('import', { text, source, dryRun: true })
    assert.deepEqual(preview.value.imported, ['imported'])
    assert.equal(existsSync(runtime.projectFileOf(b)), false)
    assert.deepEqual(synced, [])
    assert.equal((await rpc('init')).value.file, runtime.projectFileOf(b))
    assert.equal((await rpc('save', { server: server('project-b') })).value.file, runtime.projectFileOf(b))
    assert.deepEqual((await rpc('import', { text, source })).value.imported, ['imported'])
    assert.equal((await rpc('toggle', { name: 'project-b', enabled: true })).ok, true)
    assert.equal((await rpc('remove', { name: 'imported' })).ok, true)
    const probe = await rpc('probe', { name: 'project-a', server: server('project-a') })
    assert.equal(probe.error.code, 'not-found')
    assert.equal((await rpc('migrate')).error.code, 'unknown-workspace-action')
    const reloaded = await rpc('reload')
    assert.deepEqual(reloaded.value.project.servers.map(({ name, enabled }) => [name, enabled !== false]), [['project-b', true]])
    assert.deepEqual(synced, Array.from({ length: 6 }, () => ['b1', 'b2']).flat())
    for (const [file, before] of baseline) assert.equal(readFileSync(file, 'utf8'), before)
  })
})

test('workspace：拒绝缺失 ID、已移除项目和不可用目录', async () => {
  await inTemp('workspace-unavailable', async (root, runtime) => {
    const workspaces = [{ id: 'b', path: runtime.otherDir, title: '项目 B' }]
    runtime.ctx.get = (name) => name === 'workspaceRegistry' ? { list: () => workspaces } : undefined
    mkdirSync(runtime.projectDir)
    const init = (workspaceId) => dispatch(runtime, 'workspace', { action: 'init', workspaceId, dir: runtime.projectDir })
    assert.equal((await init(undefined)).error.code, 'workspace-unavailable')
    assert.equal((await init('b')).error.code, 'workspace-unavailable')
    assert.equal(existsSync(runtime.otherDir), false)
    mkdirSync(runtime.otherDir)
    assert.equal((await init('b')).ok, true)
    workspaces.length = 0
    assert.equal((await init('b')).error.code, 'workspace-unavailable')
    assert.equal(existsSync(runtime.projectFileOf(runtime.projectDir)), false)
    assert.equal(existsSync(runtime.paths.globalFile), false)
  })
})

test('workspace：拒绝指向其他项目的配置目录链接', async () => {
  await inTemp('workspace-config-link', async (root, runtime) => {
    const project = runtime.projectDir
    const otherConfigDir = join(runtime.otherDir, '.dsh')
    mkdirSync(project)
    mkdirSync(otherConfigDir, { recursive: true })
    symlinkSync(otherConfigDir, join(project, '.dsh'), process.platform === 'win32' ? 'junction' : 'dir')
    runtime.ctx.get = (name) => name === 'workspaceRegistry'
      ? { list: () => [{ id: 'project', path: project, title: '项目' }] }
      : undefined
    const request = (action) => dispatch(runtime, 'workspace', { workspaceId: 'project', action })
    assert.equal((await request('state')).error.code, 'workspace-file-outside-project')
    assert.equal((await request('init')).error.code, 'workspace-file-outside-project')
    assert.equal(existsSync(runtime.projectFileOf(runtime.otherDir)), false)
  })
})

test('state：报告全局项目同名冲突且忽略已停用条目', async () => {
  await inTemp('state-name-conflicts', async (root, runtime) => {
    mkdirSync(runtime.projectDir)
    runtime.ctx.get = (name) => name === 'workspaceRegistry'
      ? { list: () => [{ id: 'one', path: runtime.projectDir }] } : undefined
    const server = (name, enabled = true) => ({ name, command: 'unused-test-command', enabled })
    for (const scope of ['global', 'project']) {
      for (const item of [server('shared'), server('disabled', scope === 'global')]) {
        assert.equal((await dispatch(runtime, 'save', { scope, dir: runtime.projectDir, server: item })).ok, true)
      }
    }
    for (const result of [
      await dispatch(runtime, 'state', { dir: runtime.projectDir }),
      await dispatch(runtime, 'workspace', { workspaceId: 'one', action: 'state' }),
    ]) {
      assert.equal(result.ok, true)
      assert.ok(result.value.project.warnings.some((warning) => warning.includes('shared')))
      assert.ok(result.value.project.warnings.every((warning) => !warning.includes('disabled')))
    }
  })
})

test('migrate：仅识别旧 mcp-client 行，保持补丁与清单原样', async () => {
  await inTemp('migrate', async (root, runtime) => {
    const patch = [
      '# 手写的补丁',
      '- id: llm-newapi',
      '  name: dsh-llm-newapi',
      '  config:',
      '    baseURL: https://example.test/v1',
      '- insert:',
      '    - id: dsh-purge',
      "      name: dsh-purge",
      '    - name: "@deepseek-ai/dsh-mcp-client"',
      '      config:',
      '        serverName: ida',
      '        transport: stdio',
      '        command: D:\\tools\\ida\\idalib-mcp.exe',
      '        args: ["--stdio"]',
      '',
    ].join('\n')
    writeFileSync(runtime.paths.patchFile, patch, 'utf8')

    const state = await dispatch(runtime, 'state', {})
    assert.equal(state.value.legacy.count, 1)
    assert.deepEqual(state.value.legacy.names, ['ida'])

    const migrated = await dispatch(runtime, 'migrate', {})
    assert.equal(migrated.error.code, 'migration-required')
    assert.equal(existsSync(runtime.paths.globalFile), false)
    assert.equal(readFileSync(runtime.paths.patchFile, 'utf8'), patch)
    assert.equal(existsSync(`${runtime.paths.patchFile}.bak-migrate`), false)
  })
})
