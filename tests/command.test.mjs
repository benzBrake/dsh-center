/**
 * `/mcp` 指令的功能测试：不依赖 cordis / DSH 运行时，用 stub runtime 直接跑。
 *
 * 覆盖点：
 *   - 分词与参数解析（引号、`--`、重复 flag、未知参数、互斥作用域）
 *   - list 的四种文件状态与首行摘要
 *   - add / rm / on / off / init / reload 的落盘与文案
 *   - auto 作用域：项目优先、找不到再退全局、flag 强制
 *   - 没有项目目录时不猜 process.cwd()
 *   - test 走注入的假探测（不真起进程）
 */

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { parseMcpArgs, runMcpCommand, targetOf, tokenize } from '../src/host/mcp/command.js'
import { PROJECT_FILE_HEADER } from '../src/host/mcp/constants.js'
import { readServersFile, writeServersFile } from '../src/host/mcp/servers.js'

const PROJECT_HEADER_START = '# 项目级 MCP'

/**
 * 只实现指令层实际用到的那些方法：落盘走真的文件，挂载动作全部 noop。
 * @param {string} root - 临时目录
 * @param {{ dirless?: boolean }} [options] - dirless: 会话没有工作目录（测作用域降级）
 */
function stubRuntime(root, options = {}) {
  const projectDir = join(root, 'proj')
  mkdirSync(projectDir, { recursive: true })
  const agent = {
    id: 'agent-1',
    status: 'running',
    session: { header: options.dirless === true ? { id: 'agent-1' } : { id: 'agent-1', cwd: projectDir } },
  }
  const runtime = {
    paths: {
      profileDir: root,
      globalFile: join(root, 'mcp.yml'),
      projectFile: join('.dsh', 'mcp.yml'),
      patchFile: join(root, 'cordis.patch.yml'),
      debugFile: '',
      workspaceFile: join(root, 'storages', 'workspace.json'),
    },
    runtime: { global: { tree: undefined, mountError: undefined, servers: [] }, agents: new Map(), paths: {} },
    ctx: { get: () => undefined },
    liveAgents: () => [agent],
    projectDirOf: options.dirless === true ? () => undefined : () => projectDir,
    projectFileOf: (dir) => join(dir, '.dsh', 'mcp.yml'),
    syncGlobal: async () => {},
    syncAgent: async () => {},
    syncAllAgents: () => {},
    dropAgent: () => {},
    dump: () => {},
    watchGlobal: () => {},
    watchProjectFile: () => {},
    close: () => {},
    agent,
    projectDir,
  }
  return runtime
}

async function inTemp(name, fn, options = {}) {
  const root = mkdtempSync(join(tmpdir(), `dsh-mcp-command-${name}-`))
  try {
    return await fn(root, stubRuntime(root, options))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** 跑一条指令，默认带上有项目目录的会话。 */
function run(runtime, rawInput, extra = {}) {
  return runMcpCommand(runtime, { rawInput, agent: runtime.agent, ...extra })
}

function lines(text) {
  return String(text).split('\n')
}

// ── 分词与解析 ──────────────────────────────────────────────────────────────
test('tokenize: 引号分组、双引号内转义', () => {
  assert.deepEqual(tokenize('a b').tokens, ['a', 'b'])
  assert.deepEqual(tokenize('  a   b  ').tokens, ['a', 'b'])
  assert.deepEqual(tokenize('"node ./my server.js" --stdio').tokens, ['node ./my server.js', '--stdio'])
  assert.deepEqual(tokenize("'a b' c").tokens, ['a b', 'c'])
  assert.deepEqual(tokenize('"a\\"b"').tokens, ['a"b'])
  assert.deepEqual(tokenize('').tokens, [])
  assert.equal(tokenize('"unterminated').error !== undefined, true)
})

test('parseMcpArgs: verb / 位置参数 / 开关', () => {
  const empty = parseMcpArgs('')
  assert.equal(empty.verb, 'list')
  assert.deepEqual(empty.positional, [])
  assert.deepEqual(empty.flags, { global: false, project: false, force: false, env: {}, header: {}, cwd: undefined, timeout: undefined })

  assert.equal(parseMcpArgs('ls').verb, 'list')
  assert.equal(parseMcpArgs('disable x').verb, 'off')
  assert.equal(parseMcpArgs('probe x').verb, 'test')
  assert.equal(parseMcpArgs('remove x').verb, 'rm')

  const get = parseMcpArgs('load x')
  assert.equal(get.error !== undefined, true, '拼错的子命令要报错')

  const quoted = parseMcpArgs('add local "node ./my server.js" --project')
  assert.equal(quoted.verb, 'add')
  assert.deepEqual(quoted.positional, ['local', 'node ./my server.js'])
  assert.equal(quoted.flags.project, true)

  const envs = parseMcpArgs('add x node --env A=1 --env B=2')
  assert.deepEqual(envs.flags.env, { A: '1', B: '2' })

  const header = parseMcpArgs('add x https://e.test/mcp --header "Authorization: Bearer t"')
  assert.deepEqual(header.flags.header, { Authorization: 'Bearer t' })

  const dashed = parseMcpArgs('add x node -- --stdio --global')
  assert.deepEqual(dashed.positional, ['x', 'node', '--stdio', '--global'])
  assert.equal(dashed.flags.global, false, '`--` 之后的 --global 是位置参数')

  // 服务器参数本来就长这样：过了目标那一格就不再当开关
  const passthrough = parseMcpArgs('add x node --stdio --port 8080 --global')
  assert.deepEqual(passthrough.positional, ['x', 'node', '--stdio', '--port', '8080'])
  assert.equal(passthrough.flags.global, true, '认识的长开关仍旧生效')

  const timeout = parseMcpArgs('add x node --timeout 300000')
  assert.equal(timeout.flags.timeout, 300000)
})

test('parseMcpArgs: 非法输入的报错', () => {
  assert.equal(parseMcpArgs('off x --nope').error.includes('未知参数'), true)
  assert.equal(parseMcpArgs('add x node --env').error.includes('缺一个值'), true)
  assert.equal(parseMcpArgs('add x node --env NOVALUE').error.includes('K=V'), true)
  assert.equal(parseMcpArgs('--global --project ls').error.includes('只能给一个'), true)
  assert.equal(parseMcpArgs('add x node --timeout abc').error.includes('正整数'), true)
  assert.equal(parseMcpArgs('"oops').error.includes('引号'), true)
})

test('targetOf: stdio 拼成命令行，http 只留 URL', () => {
  assert.equal(targetOf({ transport: 'stdio', command: 'node', args: ['a', 'b'] }), 'node a b')
  assert.equal(targetOf({ transport: 'stdio', command: 'node' }), 'node')
  assert.equal(targetOf({ transport: 'streamable-http', url: 'https://e.test/mcp' }), 'https://e.test/mcp')
})

// ── list ────────────────────────────────────────────────────────────────────
test('list: 两个文件都不存在时给出建文件的路', async () => {
  await inTemp('list-missing', async (root, runtime) => {
    const result = await run(runtime, '')
    assert.equal(result.kind, 'success')
    const all = lines(result.text)
    assert.match(all[0], /^MCP：全局 0 个（0 启用） · 项目 0 个（0 启用）/u)
    assert.ok(result.text.includes('文件不存在'), result.text)
    assert.ok(result.text.includes('/mcp init'), result.text)
    assert.ok(result.text.includes('mcp.yml'), result.text)
    assert.ok(all[all.length - 1].includes('/mcp help'), '最后一行给下一步')
  })
})

test('list: 已配置的服务器带启用标记、传输与目标', async () => {
  await inTemp('list-ok', async (root, runtime) => {
    await run(runtime, 'add github https://api.githubcopilot.com/mcp/ --global')
    await run(runtime, 'add ida "D:\\tools\\ida\\idalib-mcp.exe" --stdio --global')
    await run(runtime, 'off ida --global')

    const result = await run(runtime, 'list')
    assert.equal(result.kind, 'success')
    assert.match(lines(result.text)[0], /全局 2 个（1 启用）/u)
    assert.ok(result.text.includes('● github'), result.text)
    assert.ok(result.text.includes('○ ida'), result.text)
    assert.ok(result.text.includes('streamable-http'), result.text)
    assert.ok(result.text.includes('https://api.githubcopilot.com/mcp/'), result.text)
    assert.ok(result.text.includes('idalib-mcp.exe --stdio'), result.text)
  })
})

test('list: 只看一个作用域', async () => {
  await inTemp('list-scope', async (root, runtime) => {
    await run(runtime, 'add g https://e.test/mcp --global')
    await run(runtime, 'add p node .\\p.js')

    const onlyGlobal = await run(runtime, 'list --global')
    assert.ok(onlyGlobal.text.includes('[全局]'), onlyGlobal.text)
    assert.equal(onlyGlobal.text.includes('[项目]'), false, '--global 时不再列项目段')
    assert.ok(onlyGlobal.text.includes('g '), onlyGlobal.text)

    const onlyProject = await run(runtime, 'list --project')
    assert.ok(onlyProject.text.includes('[项目]'), onlyProject.text)
    assert.equal(onlyProject.text.includes('[全局]'), false)
  })
})

// ── add / rm / on / off ─────────────────────────────────────────────────────
test('add: 默认写项目清单，stdio 的剩余 token 进 args', async () => {
  await inTemp('add-project', async (root, runtime) => {
    const result = await run(runtime, 'add ida "D:\\tools\\ida\\idalib-mcp.exe" --stdio --cwd D:\\work')
    assert.equal(result.kind, 'success', result.text)
    assert.ok(result.text.includes('项目作用域'), result.text)

    const read = await readServersFile(join(runtime.projectDir, '.dsh', 'mcp.yml'))
    assert.equal(read.status, 'ok')
    assert.deepEqual(read.servers, [
      { name: 'ida', transport: 'stdio', command: 'D:\\tools\\ida\\idalib-mcp.exe', args: ['--stdio'], cwd: 'D:\\work' },
    ])
    const text = readFileSync(join(runtime.projectDir, '.dsh', 'mcp.yml'), 'utf8')
    assert.ok(text.startsWith(PROJECT_HEADER_START), '项目清单用自己的文件头')
  })
})

test('add: URL → streamable-http，env / header / timeout 落到文件里', async () => {
  await inTemp('add-http', async (root, runtime) => {
    const result = await run(
      runtime,
      'add web https://example.test/mcp --global --header "Authorization: Bearer t" --env MODE=prod --timeout 120000',
    )
    assert.equal(result.kind, 'success', result.text)
    const read = await readServersFile(runtime.paths.globalFile)
    assert.deepEqual(read.servers[0], {
      name: 'web',
      transport: 'streamable-http',
      url: 'https://example.test/mcp',
      headers: { Authorization: 'Bearer t' },
      env: { MODE: 'prod' },
      toolCallTimeoutMs: 120000,
    })
  })
})

test('add: 重名报 duplicate-name，缺参数报用法', async () => {
  await inTemp('add-dupe', async (root, runtime) => {
    await run(runtime, 'add a https://e.test/mcp')
    const dupe = await run(runtime, 'add a https://f.test/mcp')
    assert.equal(dupe.kind, 'error')
    assert.ok(dupe.text.includes('duplicate-name'), dupe.text)

    const missing = await run(runtime, 'add only-name')
    assert.equal(missing.kind, 'error')
    assert.ok(missing.text.includes('/mcp add'), missing.text)
  })
})

test('add: 非法名字由 opSave 的字段校验挡下', async () => {
  await inTemp('add-bad-name', async (root, runtime) => {
    const result = await run(runtime, 'add "带 空格" node .\\x.js')
    assert.equal(result.kind, 'error')
    assert.ok(result.text.includes('invalid-config'), result.text)
    assert.ok(result.text.includes('name'), result.text)
  })
})

test('on / off: 项目里没有这个名字就自动落到全局', async () => {
  await inTemp('toggle-auto', async (root, runtime) => {
    await run(runtime, 'add github https://api.githubcopilot.com/mcp/ --global')

    const off = await run(runtime, 'off github')
    assert.equal(off.kind, 'success', off.text)
    assert.ok(off.text.includes('全局作用域'), off.text)
    const read = await readServersFile(runtime.paths.globalFile)
    assert.equal(read.servers[0].enabled, false)

    const on = await run(runtime, 'enable github')
    assert.equal(on.kind, 'success', on.text)
    const again = await readServersFile(runtime.paths.globalFile)
    assert.notEqual(again.servers[0].enabled, false)
  })
})

test('on / off: 同名两份时项目优先，--global 指全局那份', async () => {
  await inTemp('toggle-same-name', async (root, runtime) => {
    await run(runtime, 'add dup https://global.test/mcp --global')
    // 同名两份现在过不了 add 的跨作用域检查（会撞 serverName），这里直接写文件模拟手改
    await writeServersFile(
      join(runtime.projectDir, '.dsh', 'mcp.yml'),
      [{ name: 'dup', transport: 'streamable-http', url: 'https://project.test/mcp' }],
      PROJECT_FILE_HEADER,
    )

    const project = await run(runtime, 'off dup')
    assert.ok(project.text.includes('项目作用域'), project.text)
    assert.equal((await readServersFile(join(runtime.projectDir, '.dsh', 'mcp.yml'))).servers[0].enabled, false)
    assert.notEqual((await readServersFile(runtime.paths.globalFile)).servers[0].enabled, false)

    const global = await run(runtime, 'off dup --global')
    assert.ok(global.text.includes('全局作用域'), global.text)
    assert.equal((await readServersFile(runtime.paths.globalFile)).servers[0].enabled, false)
  })
})

test('add: 另一侧作用域已有同名时拒绝（同一会话会撞 serverName）', async () => {
  await inTemp('add-cross-scope', async (root, runtime) => {
    await run(runtime, 'add dup https://global.test/mcp --global')
    const toProject = await run(runtime, 'add dup https://project.test/mcp')
    assert.equal(toProject.kind, 'error')
    assert.ok(toProject.text.includes('已经在全局作用域里'), toProject.text)
    assert.ok(toProject.text.includes('/mcp rm dup --global'), toProject.text)

    const added = await run(runtime, 'add other https://p.test/mcp')
    assert.equal(added.kind, 'success', added.text)
    const toGlobal = await run(runtime, 'add other https://g.test/mcp --global')
    assert.equal(toGlobal.kind, 'error')
    assert.ok(toGlobal.text.includes('已经在项目作用域里'), toGlobal.text)
  })
})

test('on / off / rm: 找不到的名字给 not-found 文案', async () => {
  await inTemp('toggle-missing', async (root, runtime) => {
    const off = await run(runtime, 'off nope')
    assert.equal(off.kind, 'error')
    assert.ok(off.text.includes('找不到 "nope"'), off.text)

    const rm = await run(runtime, 'rm nope')
    assert.equal(rm.kind, 'error')
    assert.ok(rm.text.includes('找不到'), rm.text)
  })
})

test('rm: 删掉后清单里就没有了', async () => {
  await inTemp('remove', async (root, runtime) => {
    await run(runtime, 'add a https://e.test/mcp')
    await run(runtime, 'add b https://f.test/mcp')
    const result = await run(runtime, 'rm a')
    assert.equal(result.kind, 'success', result.text)
    assert.ok(result.text.includes('已删除 MCP「a」'), result.text)
    const read = await readServersFile(join(runtime.projectDir, '.dsh', 'mcp.yml'))
    assert.deepEqual(read.servers.map((server) => server.name), ['b'])
  })
})

// ── init / reload / help ────────────────────────────────────────────────────
test('init: 建空清单，重复 init 不报错', async () => {
  await inTemp('init', async (root, runtime) => {
    const first = await run(runtime, 'init --global')
    assert.equal(first.kind, 'success', first.text)
    assert.equal(readFileSync(runtime.paths.globalFile, 'utf8').includes('servers: []'), true)

    const second = await run(runtime, 'init --global')
    assert.equal(second.kind, 'success', second.text)
  })
})

test('reload: 重读文件后返回最新清单', async () => {
  await inTemp('reload', async (root, runtime) => {
    await run(runtime, 'add a https://e.test/mcp')
    const result = await run(runtime, 'reload')
    assert.equal(result.kind, 'success', result.text)
    assert.match(lines(result.text)[0], /^MCP：/u)
    assert.ok(result.text.includes('● a'), result.text)
  })
})

test('help: 一条成功结果，带全部子命令', async () => {
  await inTemp('help', async (root, runtime) => {
    const result = await run(runtime, 'help')
    assert.equal(result.kind, 'success')
    for (const verb of ['/mcp list', '/mcp add', '/mcp rm', '/mcp on|off', '/mcp test', '/mcp init', '/mcp reload']) {
      assert.ok(result.text.includes(verb), `${verb} missing`)
    }
  })
})

// ── 作用域降级 ──────────────────────────────────────────────────────────────
test('没有项目目录：list 只列全局，add 要求 --global', async () => {
  await inTemp(
    'no-project',
    async (root, runtime) => {
      const fail = await run(runtime, 'add a node .\\x.js')
      assert.equal(fail.kind, 'error')
      assert.ok(fail.text.includes('--global'), fail.text)

      const viaGlobal = await run(runtime, 'add a node .\\x.js --global')
      assert.equal(viaGlobal.kind, 'success', viaGlobal.text)

      const list = await run(runtime, 'list')
      assert.ok(list.text.includes('项目作用域不可用'), list.text)
      assert.ok(list.text.includes('全局 1 个'), list.text)
      assert.equal(list.text.includes('[项目]'), false)

      const forced = await run(runtime, 'list --project')
      assert.equal(forced.kind, 'error')
      assert.ok(forced.text.includes('--global'), forced.text)
    },
    { dirless: true },
  )
})

// ── 坏文件 ──────────────────────────────────────────────────────────────────
test('坏文件：list 报损坏但不抛，add 需要 --force 才覆盖', async () => {
  await inTemp('invalid', async (root, runtime) => {
    writeFileSync(runtime.paths.globalFile, 'servers: [\n  - name: x\n', 'utf8')

    const list = await run(runtime, 'list')
    assert.equal(list.kind, 'success')
    assert.ok(list.text.includes('文件损坏'), list.text)
    assert.ok(list.text.includes('正在跑的挂载'), '坏文件要说明不影响已有挂载')

    const rejected = await run(runtime, 'add a https://e.test/mcp --global')
    assert.equal(rejected.kind, 'error')
    assert.ok(rejected.text.includes('file-invalid'), rejected.text)
    assert.ok(rejected.text.includes('--force'), rejected.text)

    const forced = await run(runtime, 'add a https://e.test/mcp --global --force')
    assert.equal(forced.kind, 'success', forced.text)
    const read = await readServersFile(runtime.paths.globalFile)
    assert.deepEqual(read.servers.map((server) => server.name), ['a'])
  })
})

// ── test ────────────────────────────────────────────────────────────────────
test('test: 注入假探测，成功报工具数与延迟', async () => {
  await inTemp('probe-ok', async (root, runtime) => {
    await run(runtime, 'add ida node .\\ida.js --global')
    const calls = []
    const probe = async (server) => {
      calls.push(server.name)
      return { ok: true, toolCount: 7, latencyMs: 42 }
    }
    const result = await runMcpCommand(runtime, { rawInput: 'test ida', agent: runtime.agent }, { probe })
    assert.deepEqual(calls, ['ida'])
    assert.equal(result.kind, 'success', result.text)
    assert.ok(result.text.includes('7 个工具'), result.text)
    assert.ok(result.text.includes('42ms'), result.text)
    assert.ok(result.text.includes('全局作用域'), result.text)
  })
})

test('test: 探测失败把原因带回来，找不到名字直接报错', async () => {
  await inTemp('probe-fail', async (root, runtime) => {
    await run(runtime, 'add ida node .\\ida.js')
    const probe = async () => ({ ok: false, error: 'spawn ENOENT', latencyMs: 3 })
    const result = await runMcpCommand(runtime, { rawInput: 'test ida', agent: runtime.agent }, { probe })
    assert.equal(result.kind, 'error')
    assert.ok(result.text.includes('spawn ENOENT'), result.text)

    const missing = await runMcpCommand(runtime, { rawInput: 'test nope', agent: runtime.agent }, { probe })
    assert.equal(missing.kind, 'error')
    assert.ok(missing.text.includes('找不到'), missing.text)
  })
})

// ── 兜底 ────────────────────────────────────────────────────────────────────
test('runMcpCommand: 未知子命令返回用法而不是抛', async () => {
  await inTemp('unknown-verb', async (root, runtime) => {
    const result = await run(runtime, 'nonsense')
    assert.equal(result.kind, 'error')
    assert.ok(result.text.includes('/mcp help'), result.text)
  })
})
