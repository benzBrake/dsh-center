/**
 * DSH Center — MCP 运行时装配。
 *
 * 这里只做装配：解析路径 → 建 runtime → 接事件 → 注册 RPC 通道。
 * 具体实现分散在：
 *   paths.js    三个配置文件的路径解析
 *   servers.js  mcp.yml 的读 / 规范化 / 写
 *   import.js   别人给的 MCP JSON → server 对象（面板的「导入 JSON」）
 *   entries.js  「服务器 → loader 行」，以及内存 EntryTree
 *   runtime.js  全局 + 每会话挂载、文件热更新、调试快照
 *   migrate.js  识别旧 cordis.patch.yml 顶层 mcp-client 行
 *   probe.js    「测试」按钮的真连通探测
 *   rpc.js      MCP 动作实现与分发
 *   command.js  `/mcp` 指令：同一批动作的输入框入口
 *
 * 挂载模型见 docs/architecture.md；面板行为见 README.md。
 */

import { registerMcpCommand, runMcpCommand, parseMcpArgs } from './command.js'
import { PLUGIN_NAME } from './constants.js'
import { toEntryRow } from './entries.js'
import { parseMcpJson } from './import.js'
import { collectPatchMcpRows } from './migrate.js'
import { resolvePaths } from './paths.js'
import { probeServer } from './probe.js'
import { dispatch } from './rpc.js'
import { createRuntime } from './runtime.js'
import { normalizeServerRow, readServersFile, writeServersFile } from './servers.js'

export const name = PLUGIN_NAME
export const inject = ['connection', 'loader']

/** 只给测试 / 排错用：不做任何副作用，重复 import 安全。 */
export const __internals = {
  readServersFile,
  writeServersFile,
  normalizeServerRow,
  parseMcpJson,
  toEntryRow,
  collectPatchMcpRows,
  resolvePaths,
  probeServer,
  dispatch,
  createRuntime,
  parseMcpArgs,
  runMcpCommand,
  registerMcpCommand,
}

export function createMcp(ctx, rawConfig) {
  const paths = resolvePaths(rawConfig)
  const logger = ctx.logger(name)
  const runtime = createRuntime(ctx, paths, logger)

  ctx.effect(() => () => runtime.close(), `${name}: runtime`)

  ctx.on('agent/created', ({ agent }) => {
    try {
      const pending = runtime.syncAgent(agent)
      // 不在创建阶段卡住会话：最多等 1.2s，连上了就顺手赶上第一轮。
      return Promise.race([pending.catch(() => undefined), new Promise((r) => setTimeout(r, 1200))])
    } catch (error) {
      logger.warn('项目 MCP 挂载失败，请在 DSH Center 中查看状态')
      return undefined
    }
  })

  ctx.on('agent/disposed', ({ agent }) => {
    runtime.dropAgent(agent.id)
  })

  ctx.inject(['agents'], () => {
    runtime.syncAllAgents()
  })

  void runtime.syncGlobal().catch(() => logger.warn('全局 MCP 同步失败，请在 DSH Center 中查看状态'))
  runtime.watchGlobal()
  runtime.syncAllAgents()
  if (paths.debugFile !== '') {
    setTimeout(() => runtime.dump('boot'), 1500).unref?.()
    setTimeout(() => runtime.dump('boot+'), 4000).unref?.()
  }

  // `/mcp` 指令：commands 服务是 base bundle 的一行，取不到就静默降级（面板 / RPC 照旧）。
  ctx.inject(['commands'], (cmdCtx) => {
    cmdCtx.effect(() => registerMcpCommand(cmdCtx, runtime, logger), `${name}: /mcp command`)
  })

  logger.info('%s active (global: %s, project: %s)', name, paths.globalFile, paths.projectFile)
  return { dispatch: (action, data) => dispatch(runtime, action, data) }
}
