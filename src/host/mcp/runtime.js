/**
 * 运行时：全局挂载 + 每会话的项目挂载 + 文件热更新。
 *
 * 全局清单 → 挂在本插件自己的 root 作用域（等价于 profile 补丁里的一条顶层
 * mcp-client 行）；项目清单 → 挂进**该会话自己的 Agent 作用域**，所以 A 项目的
 * 会话看不见 B 项目的 MCP，也不需要“切项目时把别人的条目 disabled”那种合成补丁。
 *
 * 代价写在这里，避免以后当 bug 修：同一个项目开着 N 个会话，就是 N 份 MCP 子进程。
 */

import { mkdirSync, unwatchFile, watchFile as watchStatFile, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { createTree, stopTree, toEntryRow, updateWithRetry } from './entries.js'
import { samePath } from './paths.js'
import { readServersFile } from './servers.js'
import { errorText } from './util.js'

/** 全局挂载 + 每个会话的项目挂载 + 文件监视。 */
export function createRuntime(ctx, paths, logger) {
  const runtime = {
    ctx,
    paths,
    global: { tree: undefined, file: paths.globalFile, status: 'missing', servers: [], error: undefined, warnings: [], mountError: undefined, ready: false },
    agents: new Map(),
    watchers: new Map(),
    timers: new Map(),
    closed: false,
    lastDumpAt: 0,
  }

  const baseUrl = ctx.baseUrl

  /** 调试：把面板看到的状态写到 debugFile（排查"为什么没挂上"用）。 */
  function dumpState(reason) {
    if (typeof paths.debugFile !== 'string' || paths.debugFile === '') return
    const now = Date.now()
    if (now - runtime.lastDumpAt < 150) return
    runtime.lastDumpAt = now
    try {
      const snapshot = {
        at: new Date(now).toISOString(),
        reason,
        paths: runtime.paths,
        global: {
          file: runtime.global.file,
          status: runtime.global.status,
          servers: runtime.global.servers.map((s) => s.name),
          mountError: runtime.global.mountError === undefined ? undefined : 'mount-failed',
          tree: runtime.global.tree !== undefined,
          visibleTools: (() => {
            try {
              const tools = ctx.get('tools')
              if (tools === undefined) return []
              return [...tools.view(undefined).visible.keys()].filter((name) => name.startsWith('mcp__'))
            } catch {
              return []
            }
          })(),
        },
        agents: [...runtime.agents.entries()].map(([id, state]) => ({
          id,
          dir: state.dir,
          file: state.file,
          status: state.status,
          servers: state.servers.map((s) => s.name),
          mountError: state.mountError === undefined ? undefined : 'mount-failed',
          tree: state.tree !== undefined,
          visibleTools: (() => {
            const agent = liveAgents().find((item) => item.id === id)
            return agent === undefined ? [] : mcpToolsFor(agent)
          })(),
          entries: state.tree === undefined ? [] : [...state.tree.entries()].map((entry) => ({
            id: entry.id,
            name: entry.options.name,
            fiber: entry.fiber === undefined ? 'none' : entry.fiber.state,
            disabled: entry.disabled,
          })),
        })),
      }
      mkdirSync(dirname(paths.debugFile), { recursive: true })
      writeFileSync(paths.debugFile, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8')
    } catch {
      /* 调试输出失败不影响主流程 */
    }
  }

  function projectFileOf(dir) {
    return join(dir, paths.projectFile)
  }

  function projectDirOf(agent) {
    try {
      const workingDirectory = ctx.get('workingDirectory')
      if (workingDirectory !== undefined) return workingDirectory.get(agent.session)
    } catch {
      /* 服务不在或会话已销毁 */
    }
    try {
      const cwd = agent.session?.header?.cwd
      if (typeof cwd === 'string' && cwd !== '') return cwd
    } catch {
      /* ignore */
    }
    return undefined
  }

  function liveAgents() {
    try {
      const agents = ctx.get('agents')
      if (agents === undefined) return []
      const list = agents.list?.() ?? []
      return Array.isArray(list) ? list : []
    } catch {
      return []
    }
  }

  /** dsh-scope 的 scope tag（Symbol("dsh.scope")），用于读取该会话可见的工具。 */
  function scopeKeyOf(scopedCtx) {
    try {
      for (const symbol of Object.getOwnPropertySymbols(scopedCtx)) {
        if (symbol.description === 'dsh.scope') return scopedCtx[symbol]
      }
    } catch {
      /* ignore */
    }
    return undefined
  }

  function mcpToolsFor(agent) {
    try {
      const tools = ctx.get('tools')
      const key = scopeKeyOf(agent.ctx)
      if (tools === undefined || key === undefined) return []
      const view = tools.view(key)
      return [...view.visible.keys()].filter((name) => name.startsWith('mcp__'))
    } catch {
      return []
    }
  }

  let globalPending = Promise.resolve()

  function syncGlobal() {
    const pending = globalPending.catch(() => {}).then(syncGlobalNow)
    globalPending = pending
    return pending
  }

  async function syncGlobalNow() {
    if (runtime.closed) return
    const read = await readServersFile(paths.globalFile)
    if (runtime.closed) return
    runtime.global.file = read.file
    runtime.global.status = read.status
    runtime.global.servers = read.servers
    runtime.global.warnings = read.warnings
    runtime.global.error = read.error
    if (read.status === 'invalid') {
      // 坏文件不动正在跑的挂载，避免一个手抖把可用的 MCP 全掐了。
      dumpState('global-invalid')
      return
    }
    const rows = read.servers.map(toEntryRow)
    try {
      if (runtime.global.tree === undefined) {
        if (rows.length === 0) {
          runtime.global.mountError = undefined
          dumpState('global-empty')
          return
        }
        runtime.global.tree = createTree(ctx, baseUrl)
      }
      const tree = runtime.global.tree
      await updateWithRetry(tree, rows, 3, () => !runtime.closed)
      if (runtime.closed) { stopTree(tree); return }
      runtime.global.mountError = undefined
      runtime.global.ready = true
    } catch (error) {
      runtime.global.mountError = errorText(error)
      logger?.warn?.('全局 MCP 挂载失败，请在 DSH Center 中查看状态')
      if (rows.length === 0) {
        stopTree(runtime.global.tree)
        runtime.global.tree = undefined
      }
    }
    dumpState('global')
  }

  function agentStateOf(agent) {
    const dir = projectDirOf(agent)
    if (dir === undefined) return undefined
    let state = runtime.agents.get(agent.id)
    if (state !== undefined && !samePath(state.dir, dir)) {
      dropAgent(agent.id)
      state = undefined
    }
    if (state === undefined) {
      state = { dir, file: projectFileOf(dir), status: 'missing', servers: [], warnings: [], error: undefined, mountError: undefined, tree: undefined }
      runtime.agents.set(agent.id, state)
    }
    return state
  }

  function syncAgent(agent) {
    if (runtime.closed) return Promise.resolve()
    const state = agentStateOf(agent)
    if (state === undefined) return Promise.resolve()
    const pending = (state.pending ?? Promise.resolve()).catch(() => {}).then(() => syncAgentNow(agent, state))
    state.pending = pending
    return pending
  }

  async function agentMountContext(agent, state) {
    if (state.mountContext !== undefined) return state.mountContext
    // AgentLoop scopes inherit its dependency declarations, which do not include loader.
    // An injected child keeps the Agent scope tag and owns the runtime tree.
    if (typeof agent.ctx.inject !== 'function') return agent.ctx
    const fiber = agent.ctx.inject(['loader'], (scoped) => {
      if (runtime.closed || runtime.agents.get(agent.id) !== state) return
      state.mountContext = scoped
      scoped.effect(() => () => {
        stopTree(state.tree)
        state.tree = undefined
        state.mountContext = undefined
      }, 'dsh-hub: project MCP tree')
    })
    state.mountFiber = fiber
    await fiber
    if (runtime.closed || runtime.agents.get(agent.id) !== state) {
      void fiber.dispose()
      return undefined
    }
    if (state.mountContext === undefined) throw new Error('Project MCP loader dependency is unavailable')
    return state.mountContext
  }

  async function syncAgentNow(agent, state) {
    if (runtime.closed || runtime.agents.get(agent.id) !== state) return
    watchProjectFile(state.dir)
    const read = await readServersFile(state.file)
    if (runtime.closed || runtime.agents.get(agent.id) !== state) return
    state.file = read.file
    state.status = read.status
    state.servers = read.servers
    state.warnings = read.warnings
    state.error = read.error
    if (read.status === 'invalid') {
      dumpState('agent-invalid')
      return
    }
    const rows = read.servers.map(toEntryRow)
    if (rows.length === 0) {
      stopTree(state.tree)
      state.tree = undefined
      state.mountError = undefined
      dumpState('agent-empty')
      return
    }
    try {
      const mountContext = await agentMountContext(agent, state)
      if (mountContext === undefined || runtime.closed || runtime.agents.get(agent.id) !== state) return
      const tree = state.tree ?? createTree(mountContext, mountContext.baseUrl ?? baseUrl)
      state.tree = tree
      await updateWithRetry(tree, rows, 3, () => !runtime.closed && runtime.agents.get(agent.id) === state)
      if (runtime.closed || runtime.agents.get(agent.id) !== state) { stopTree(tree); return }
      state.mountError = undefined
      watchProjectFile(state.dir)
    } catch (error) {
      state.mountError = errorText(error)
      logger?.warn?.('项目 MCP 挂载失败，请在 DSH Center 中查看状态')
    }
    dumpState('agent')
  }

  function dropAgent(agentId) {
    const state = runtime.agents.get(agentId)
    if (state === undefined) return
    stopTree(state.tree)
    state.tree = undefined
    const mountFiber = state.mountFiber
    state.mountFiber = undefined
    state.mountContext = undefined
    if (mountFiber) void Promise.resolve(mountFiber.dispose()).catch(() => {})
    runtime.agents.delete(agentId)
    if (![...runtime.agents.values()].some((item) => samePath(item.dir, state.dir))) {
      const listener = runtime.watchers.get(state.file)
      if (listener) unwatchFile(state.file, listener)
      runtime.watchers.delete(state.file)
      clearTimeout(runtime.timers.get(state.file))
      runtime.timers.delete(state.file)
    }
  }

  function syncAllAgents() {
    for (const agent of liveAgents()) {
      void syncAgent(agent).catch(() => logger?.warn?.('项目 MCP 同步失败，请在 DSH Center 中查看状态'))
    }
  }

  // 文件热更新：改文件立刻生效（坏文件保留上一份可用挂载）
  function watchFile(file, label, onChange) {
    if (runtime.closed || runtime.watchers.has(file)) return
    const listener = () => {
      if (runtime.closed || !runtime.watchers.has(file)) return
      clearTimeout(runtime.timers.get(file))
      runtime.timers.set(file, setTimeout(() => {
        runtime.timers.delete(file)
        if (runtime.closed || !runtime.watchers.has(file)) return
        void Promise.resolve().then(() => onChange(label)).catch(() => {
          logger?.warn?.('MCP 文件同步失败，请在 DSH Center 中查看状态')
        })
      }, 250))
    }
    try {
      watchStatFile(file, { interval: 900, persistent: false }, listener)
      runtime.watchers.set(file, listener)
    } catch {
      /* 下一次同步可以重试创建监听 */
    }
  }

  function unwatchAll() {
    for (const [file, listener] of runtime.watchers) unwatchFile(file, listener)
    runtime.watchers.clear()
    for (const timer of runtime.timers.values()) clearTimeout(timer)
    runtime.timers.clear()
  }

  function watchProjectFile(dir) {
    watchFile(projectFileOf(dir), `project:${dir}`, () => {
      const pending = []
      for (const [agentId, state] of runtime.agents) {
        if (!samePath(state.dir, dir)) continue
        const agent = liveAgents().find((a) => a.id === agentId)
        if (agent === undefined) {
          dropAgent(agentId)
          continue
        }
        pending.push(syncAgent(agent))
      }
      return Promise.all(pending)
    })
  }

  return {
    ctx,
    runtime,
    paths,
    syncGlobal,
    syncAgent,
    syncAllAgents,
    dropAgent,
    projectDirOf,
    projectFileOf,
    liveAgents,
    dump: dumpState,
    watchGlobal: () => watchFile(paths.globalFile, 'global', () => syncGlobal()),
    watchProjectFile,
    close() {
      runtime.closed = true
      unwatchAll()
      stopTree(runtime.global.tree)
      runtime.global.tree = undefined
      for (const id of [...runtime.agents.keys()]) dropAgent(id)
    },
  }
}
