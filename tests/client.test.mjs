/**
 * 浏览器半的接线测试：不需要真浏览器，也不需要真 React。
 *
 * 做法：给一个极简的 hooks 实现（useState / useEffect / useCallback 够用），
 * 用 `window.__ModuleLoader__.load` 把 `src/client/client.js` 真跑起来，然后像用户那样
 * 点按钮、往输入框里打字，最后检查 RPC 动作与渲染出来的文案。
 *
 * 锁的是「面板 ↔ 宿主」的约定，不是样式：
 *   - 列表里有「粘贴 JSON 导入」入口，首屏状态走 action=state
 *   - 输入停下来后预览走 action=import + dryRun=true，并显示台数 / 同名冲突
 *   - 点「导入」才发不带 dryRun 的 import，并回显导入了哪几台
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const CLIENT_PATH = fileURLToPath(new URL('../dist/client.js', import.meta.url))
const clientUrl = (tag) => `${pathToFileURL(CLIENT_PATH).href}?case=${tag}`

// ── 极简 React（只够这个面板用） ─────────────────────────────────────────────
function createReact() {
  const instances = new Map()
  const state = { effects: [], scheduled: false, root: null, tree: null, current: null }

  const depsEqual = (a, b) =>
    Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => Object.is(item, b[index]))

  const React = {
    createElement(type, props, ...children) {
      const merged = props ? { ...props } : {}
      if (children.length === 1) merged.children = children[0]
      else if (children.length > 1) merged.children = children
      return { type, props: merged }
    },
    useState(initial) {
      const inst = state.current
      const index = inst.index++
      let slot = inst.hooks[index]
      if (slot === undefined) {
        slot = { value: typeof initial === 'function' ? initial() : initial }
        inst.hooks[index] = slot
      }
      const setValue = (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (Object.is(value, slot.value)) return
        slot.value = value
        schedule()
      }
      return [slot.value, setValue]
    },
    useRef(initial) {
      const inst = state.current
      const index = inst.index++
      return inst.hooks[index] ??= { current: initial }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const [, setSnapshot] = React.useState(getSnapshot)
      React.useEffect(() => subscribe(() => setSnapshot(getSnapshot())), [subscribe, getSnapshot])
      return getSnapshot()
    },
    useEffect(fn, deps) {
      const inst = state.current
      const index = inst.index++
      const existing = inst.hooks[index]
      if (existing !== undefined && deps !== undefined && depsEqual(deps, existing.deps)) return
      inst.hooks[index] = { deps, cleanup: existing?.cleanup }
      state.effects.push(() => {
        const slot = inst.hooks[index]
        if (typeof slot.cleanup === 'function') slot.cleanup()
        const cleanup = fn()
        slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
      })
    },
    useCallback(fn, deps) {
      const inst = state.current
      const index = inst.index++
      const existing = inst.hooks[index]
      if (existing !== undefined && deps !== undefined && depsEqual(deps, existing.deps)) return existing.fn
      inst.hooks[index] = { deps, fn }
      return fn
    },
  }

  function renderNode(node, path) {
    if (node === null || node === undefined || node === false || node === true) return null
    if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${path}/${index}`))
    if (typeof node === 'string' || typeof node === 'number') return { text: String(node) }
    const props = node.props || {}
    if (typeof node.type === 'function') {
      path = `${path}/${node.type.name}:${props.key ?? ''}`
      state.visited.add(path)
      const inst = instances.get(path) ?? { hooks: [], index: 0 }
      inst.index = 0
      instances.set(path, inst)
      const previous = state.current
      state.current = inst
      let out
      try {
        out = node.type(props)
      } finally {
        state.current = previous
      }
      return renderNode(out, `${path}/out`)
    }
    if (node.type === 'dialog' && props.ref && props.ref.current === null) {
      props.ref.current = {
        open: false,
        showModal() { this.open = true },
        close() { this.open = false },
      }
    }
    const kids = props.children === undefined ? [] : Array.isArray(props.children) ? props.children : [props.children]
    return { type: node.type, props, children: kids.map((child, index) => renderNode(child, `${path}/${index}`)) }
  }

  function renderTree() {
    state.effects = []
    state.visited = new Set()
    state.tree = renderNode(state.root, 'root')
    for (const [path, inst] of instances) {
      if (state.visited.has(path)) continue
      for (const hook of inst.hooks) hook?.cleanup?.()
      instances.delete(path)
    }
    const jobs = state.effects
    state.effects = []
    for (const job of jobs) job()
  }

  function schedule() {
    if (state.scheduled) return
    state.scheduled = true
    queueMicrotask(() => {
      state.scheduled = false
      renderTree()
    })
  }

  function* walk(node) {
    if (node === null || node === undefined) return
    if (Array.isArray(node)) {
      for (const child of node) yield* walk(child)
      return
    }
    yield node
    if (node.children) for (const child of node.children) yield* walk(child)
  }

  const textOf = (node) => {
    let out = ''
    for (const item of walk(node)) if (item.text !== undefined) out += item.text
    return out
  }

  return {
    React,
    mount(element) {
      state.root = element
      renderTree()
    },
    text() {
      return textOf(state.tree)
    },
    /** 所有渲染出来的节点（深度优先），给需要“第几个”或按 props 抓节点的用例用。 */
    nodes: [...walk(state.tree)],
    /** exact=false 时按“包含”匹配，方便点「粘贴 JSON 导入」这种长文案。 */
    button(label, exact = false) {
      for (const node of walk(state.tree)) {
        if (node.type !== 'button') continue
        const text = textOf(node)
        if (exact ? text === label : text.includes(label)) return node
      }
      return undefined
    },
    textarea() {
      for (const node of walk(state.tree)) if (node.type === 'textarea') return node
      return undefined
    },
    /** 项目下拉：整页只有一个 select。 */
    select() {
      for (const node of walk(state.tree)) if (node.type === 'select') return node
      return undefined
    },
    inputs() {
      return [...walk(state.tree)].filter((node) => node.type === 'input')
    },
    /** 按 className 里的单个类名找节点（用于锁容器结构，不涉及样式计算）。 */
    byClass(name) {
      const out = []
      for (const node of walk(state.tree)) {
        if (node === null || typeof node !== 'object' || !node.props) continue
        const cls = node.props.className
        if (typeof cls === 'string' && cls.split(/\s+/).includes(name)) out.push(node)
      }
      return out
    },
    /** 快照一份当前树（要在 ui.text() 之类可能重渲染的调用之前先取）。 */
    snapshot() {
      return [...walk(state.tree)]
    },
  }
}

// ── 宿主替身 ────────────────────────────────────────────────────────────────
const STATE = {
  // 宿主接口版本：新版宿主会报，旧宿主（DSH 没重启）不发
  revision: 3,
  global: {
    scope: 'global',
    dir: null,
    file: 'C:\\Users\\demo\\.dsh\\profiles\\desktop\\mcp.yml',
    exists: true,
    status: 'empty',
    servers: [],
    warnings: [],
    agents: 1,
    mounted: 1,
    failed: 0,
  },
  project: {
    scope: 'project',
    dir: 'D:\\work\\demo',
    file: 'D:\\work\\demo\\.dsh\\mcp.yml',
    status: 'missing',
    servers: [],
    warnings: [],
    agents: 1,
    mounted: 0,
    failed: 0,
  },
  projects: [{ dir: 'D:\\work\\demo', sessions: 1, running: 1 }],
  legacy: { count: 0, names: [] },
  paths: { globalFile: 'C:\\mcp.yml', projectFile: '.dsh/mcp.yml', patchFile: 'C:\\p.yml' },
}

const PREVIEW = {
  file: 'C:\\Users\\demo\\.dsh\\profiles\\desktop\\mcp.yml',
  scope: 'global',
  shape: 'mcpServers',
  count: 2,
  imported: ['ida'],
  replaced: [],
  skipped: [{ name: 'web', reason: 'duplicate-name' }],
  warnings: [],
  preview: [
    { name: 'ida', transport: 'stdio', command: 'D:\\tools\\ida\\idalib-mcp.exe', args: ['--stdio'] },
    { name: 'web', transport: 'streamable-http', url: 'https://example.test/mcp' },
  ],
  dryRun: true,
}

const DONE = { ...PREVIEW, dryRun: false, written: true }

/** 起一份面板：注册全局替身 → import client.js（带 cache-busting）→ 挂载组件。 */
async function setup() {
  const boot = await bootClient()
  boot.ui.mount(boot.ui.React.createElement(boot.ctx.__components['settings.section'].Component, { ctx: boot.ctx }))
  await new Promise((resolve) => setTimeout(resolve, 30))
  return { ui: boot.ui, calls: boot.calls }
}

/** 只装配不挂载：两个 slot（设置页签 / 会话页签）都要能拿到自己的组件。 */
async function bootClient({ workspaceRpc, styleDocument } = {}) {
  const ui = createReact()
  let disposeStyles
  const calls = []
  const dict = {}
  const executed = []
  const workspaceMenus = []
  const commandUi = {
    calls: { decorate: [], register: [] },
    register(contribution) {
      commandUi.calls.register.push(contribution)
      return () => {}
    },
    decorate(decoration) {
      commandUi.calls.decorate.push(decoration)
      return () => {}
    },
    execute(session, line) {
      executed.push({ sessionId: session === undefined ? undefined : session.sessionId, line })
      return Promise.resolve({ commandId: 'cmd-1', result: { kind: 'success' } })
    },
  }

  const ctx = {
    __components: {},
    connection: {
      rpc: {
        async call(channel, prefix, payload) {
          // Git 面板挂载时会探测一次 git.owner；这里只关注 MCP 的 RPC 流量。
          if (!payload.action.startsWith('git.')) calls.push({ channel, prefix, action: payload.action.replace(/^mcp\./, ''), data: payload.data ?? {} })
          if (payload.action === 'mcp.workspace') return workspaceRpc?.(payload.data) ?? { ok: false, error: { code: 'unknown-endpoint', message: 'Unknown action workspace' } }
          if (payload.action === 'mcp.state') return { ok: true, value: STATE }
          if (payload.action === 'mcp.import') return { ok: true, value: payload.data?.dryRun === true ? PREVIEW : DONE }
          if (payload.action === 'mcp.probe') return { ok: true, value: { ok: true, toolCount: 3, latencyMs: 12 } }
          return { ok: true, value: {} }
        },
      },
    },
    effect: (fn, label) => {
      const dispose = fn()
      if (label === 'mcp-management: styles') disposeStyles = dispose
      return dispose
    },
    on: () => {},
    inject: (deps, fn) => {
      if (Array.isArray(deps) && deps.includes('commandUi')) fn({ commandUi, effect: (job) => job() })
      if (Array.isArray(deps) && deps.includes('contextMenus')) fn(ctx)
      return () => {}
    },
    contextMenus: {
      register(contribution) {
        workspaceMenus.push(contribution)
        return () => {}
      },
    },
    logger: () => ({ info() {}, warn() {}, debug() {}, error() {} }),
    locale: {
      register(ns, value) {
        dict[ns] = value
        return () => {}
      },
      bind: (ns) => (key) => dict[ns]?.zh?.[key] ?? key,
    },
    slots: {
      inject: (name, fn) => fn(),
      register: (options, Component) => {
        ctx.__components[options.id || options.key] = { options, Component }
        ctx.__components[options.name] ??= { options, Component }
        return () => {}
      },
    },
  }

  let captured
  const listeners = new Map()
  globalThis.window = {
    __ModuleLoader__: { load: (def) => (captured = def) },
    localStorage: { getItem: () => '', setItem() {}, removeItem() {} },
    confirm: () => true,
    addEventListener(name, handler) { const set = listeners.get(name) ?? new Set(); set.add(handler); listeners.set(name, set) },
    removeEventListener(name, handler) { listeners.get(name)?.delete(handler) },
  }
  globalThis.document = styleDocument ?? {
    getElementById: () => null,
    head: { appendChild() {} },
    createElement: () => ({ id: '', textContent: '', remove() {} }),
  }

  await import(clientUrl(`${Date.now()}-${Math.random()}`))
  assert.equal(captured?.id, 'dsh-center', 'client.js 应该注册成 dsh-center ModuleLoader 模块')
  captured
    .factory((id) => {
      if (id === 'react') return ui.React
      throw new Error(`unexpected module: ${id}`)
    })
    .apply(ctx)

  return { ui, calls, ctx, commandUi, executed, workspaceMenus, disposeStyles, listeners }
}

test('样式热重载：替换遗留样式，旧实例退出时保留新样式', async () => {
  const styles = new Map()
  const legacyFor = (id) => {
    if (!styles.has(id)) styles.set(id, { id, textContent: '.mp-btn{display:inline-flex}', replaceWith: (next) => styles.set(id, next) })
    return styles.get(id)
  }
  const styleDocument = {
    getElementById: (id) => legacyFor(id),
    head: { appendChild: () => assert.fail('应替换遗留样式，而不是添加第二份') },
    createElement: () => {
      const style = {
        replaceWith: (next) => { styles.set(style.id, next) },
        remove: () => { if (styles.get(style.id) === style) styles.delete(style.id) },
      }
      Object.defineProperty(style, 'id', { get: () => style.__id, set: (value) => { style.__id = value; styles.set(value, style) } })
      return style
    },
  }

  const first = await bootClient({ styleDocument })
  const firstStyle = styles.get('dsh-hub-mcp-styles')
  assert.equal(firstStyle.id, 'dsh-hub-mcp-styles')
  assert.match(firstStyle.textContent, /\.mp-project-dialog-head\{display:flex/)
  assert.match(firstStyle.textContent, /--mp-page:var\(--dsw-alias-bg-base\)/)
  assert.match(firstStyle.textContent, /--mp-primary-bg:var\(--dsw-alias-button-primary-fill\)/)
  assert.doesNotMatch(firstStyle.textContent, /color-scheme:light[;}]/)

  const second = await bootClient({ styleDocument })
  const secondStyle = styles.get('dsh-hub-mcp-styles')
  assert.notEqual(secondStyle, firstStyle)
  first.disposeStyles()
  assert.equal(styles.get('dsh-hub-mcp-styles'), secondStyle)
  second.disposeStyles()
  assert.equal(styles.get('dsh-hub-mcp-styles'), undefined)
})

async function openWorkspaceMcp(boot, target) {
  const [menu] = boot.workspaceMenus
  assert.equal(menu.target, 'workspace')
  assert.equal(menu.order, 250)
  const result = menu.resolve(target)
  assert.equal(result.length, 1)
  assert.equal(result[0].label, 'MCP 管理')
  const overlay = boot.ctx.__components['shell.overlay']
  assert.equal(overlay.options.id, 'mcp-management.workspace-dialog')
  boot.ui.mount(boot.ui.React.createElement(overlay.Component, overlay.options.inject()))
  target.workspaceId = 'other'
  target.displayTitle = 'Other project'
  result[0].run()
  await new Promise(setImmediate)
}

test('工作区菜单：弹窗固定在点击的工作区，探测与重载仅发送 workspace RPC', async () => {
  const workspaceState = {
    revision: 3,
    workspace: { id: 'demo', title: 'Demo project' },
    project: {
      ...STATE.project,
      status: 'ok',
      servers: [{ name: 'demo-server', transport: 'stdio', command: 'node', enabled: true }],
    },
  }
  const boot = await bootClient({ workspaceRpc: ({ action, dryRun }) => {
    if (action === 'probe') return { ok: true, value: { ok: true, toolCount: 3, latencyMs: 12 } }
    if (action === 'import') return { ok: true, value: dryRun ? PREVIEW : DONE }
    return { ok: true, value: workspaceState }
  } })
  const { ui, calls } = boot
  await openWorkspaceMcp(boot, { workspaceId: 'demo', displayTitle: 'Demo label' })

  assert.deepEqual(calls.map(({ action, data }) => ({ action, data })), [
    { action: 'workspace', data: { workspaceId: 'demo', action: 'state' } },
  ])
  const dialog = ui.snapshot().find((node) => node.type === 'dialog')
  assert.equal(dialog.props.ref.current.open, true)
  assert.equal(dialog.props.role, 'dialog')
  assert.equal(dialog.props['aria-modal'], 'true')
  assert.match(ui.text(), /项目 MCP 管理 · Demo label/)
  assert.ok(ui.text().includes(STATE.project.dir))
  assert.equal(ui.snapshot().some((node) => node.props?.role === 'tablist'), false)
  assert.equal(ui.select(), undefined)
  assert.deepEqual(ui.inputs(), [])

  ui.button('测试', true).props.onClick()
  await new Promise(setImmediate)
  assert.match(ui.text(), /3 个工具/)
  ui.button('重新加载', true).props.onClick()
  await new Promise(setImmediate)
  assert.deepEqual(calls.slice(1).map(({ action, data }) => ({ action, data })), [
    { action: 'workspace', data: { workspaceId: 'demo', action: 'probe', name: 'demo-server' } },
    { action: 'workspace', data: { workspaceId: 'demo', action: 'reload' } },
  ])

  const text = '{"mcpServers":{"demo":{"command":"node"}}}'
  ui.button('从 Claude / Codex 导入', true).props.onClick()
  await new Promise(setImmediate)
  ui.snapshot().find((node) => node.type === 'textarea').props.onChange({ target: { value: text } })
  await new Promise((resolve) => setTimeout(resolve, 450))
  ui.button('导入', true).props.onClick()
  await new Promise(setImmediate)
  assert.deepEqual(calls.filter(({ data }) => data.action === 'import').map(({ data }) => data), [
    { workspaceId: 'demo', action: 'import', source: 'claude', text, replace: false, dryRun: true },
    { workspaceId: 'demo', action: 'import', source: 'claude', text, replace: false, overwrite: false },
  ])

  ui.button('关闭', true).props.onClick()
  await new Promise(setImmediate)
  assert.equal(dialog.props.ref.current.open, false)
  assert.equal(ui.snapshot().some((node) => node.type === 'dialog'), false)
})

test('工作区菜单：旧宿主提示重启，且不回退到全局设置 RPC', async () => {
  const boot = await bootClient()
  await openWorkspaceMcp(boot, { workspaceId: 'demo', displayTitle: 'Demo label' })
  assert.match(boot.ui.text(), /重启 DeepSeek Harness/)
  assert.equal(boot.ui.button('添加 MCP'), undefined)
  assert.deepEqual(boot.calls.map(({ action, data }) => ({ action, data })), [
    { action: 'workspace', data: { workspaceId: 'demo', action: 'state' } },
  ])
})

test('面板：首屏渲染列表与「粘贴 JSON 导入」入口', async () => {
  const { ui, calls } = await setup()
  const shot = ui.text().slice(0, 400)
  assert.ok(ui.button('添加 MCP'), shot)
  assert.ok(ui.button('粘贴 JSON 导入', true), shot)
  assert.equal(calls[0].action, 'state')
  assert.equal(calls[0].channel, '/api')
  assert.equal(calls[0].prefix, 'dsh-hub')
})

test('面板：服务器行只摆 MCP 名字，工具前缀退到 title', async () => {
  // 以前行首写的是 mcp__<name>__*，一屏十台就是十遍同前缀。现在行内只留 name，
  // 完整前缀只在 title 里；这里锁“显示什么”和“前缀还在哪”。
  const saved = STATE.global.servers
  STATE.global.servers = [
    { name: 'github', transport: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/', enabled: true },
  ]
  try {
    const { ui } = await setup()
    const names = ui.byClass('mp-sname')
    assert.equal(names.length, 1, '每台服务器恰好一个名字节点')
    assert.equal(names[0].props.children, 'github', '行内只显示名字')
    assert.equal(names[0].props.title, 'mcp__github__*', '完整工具前缀留在 title')
    assert.equal(ui.text().includes('mcp__github__*'), false, '前缀不该出现在正文里')
  } finally {
    STATE.global.servers = saved
  }
})

test('面板：列表不显示传输方式、目标与静态 pill，目标只在编辑表单里', async () => {
  // 一排 pill 加一列 command/URL 会把清单读成配置文件；这些字段在「编辑」里都能看到。
  // 行里只留名字 + 操作组，pill 只给探针结果用。停用 = 行变暗 + 名字变灰 + 按钮变「启用」。
  const saved = STATE.global.servers
  STATE.global.servers = [
    { name: 'github', transport: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/', enabled: true },
    { name: 'ida', transport: 'stdio', command: 'D:\\tools\\ida\\idalib-mcp.exe', args: ['--stdio'], enabled: false },
  ]
  try {
    const { ui } = await setup()
    const rows = ui.byClass('mp-server')
    assert.equal(rows.length, 2, '两台服务器各一行')
    assert.deepEqual(ui.byClass('mp-service-config').map((node) => node.props.children), ['已启用', '已停用'])
    assert.equal(ui.byClass('mp-service-result').length, 2, '测试结果与启停状态分行呈现')
    assert.equal(ui.byClass('mp-target').length, 0, '目标列已经从行里拿掉')
    assert.equal(ui.byClass('mp-pill').length, 0, '没点测试前不该有 pill')
    const text = ui.text()
    assert.equal(text.includes('streamable-http'), false, '不显示传输方式')
    assert.equal(text.includes('api.githubcopilot.com'), false, '不显示目标 URL')
    assert.equal(ui.byClass('mp-target').length, 0, '没有单独的目标列')
    assert.ok(rows[1].props.className.includes('off'), '停用的行仍然有 .off')
    assert.ok(ui.button('启用'), '停用的行按钮变成「启用」')
    // 编辑表单里这些字段一个都没少，只是不在列表里占位。
    assert.ok(ui.button('编辑'), '编辑入口还在')
  } finally {
    STATE.global.servers = saved
  }
})

test('面板：行尾四个操作是一个整体（同组内，探针结果也跟着走）', async () => {
  // 旧写法把四个按钮当独立 flex item 排在行里，面板一窄就“测试”留在第一行、
  // “停用/编辑/删除”掉到第二行并贴左。修法是把它们收进一个容器（.mp-sacts）整组换行，
  // 这里锁的就是“不再有散落的行内按钮”这条结构约定（不计样式）。
  const saved = STATE.global.servers
  STATE.global.servers = [
    { name: 'github', transport: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/', enabled: true },
  ]
  try {
    const { ui } = await setup()
    const groups = ui.byClass('mp-sacts')
    assert.equal(groups.length, 1, '每台服务器应该恰好有一个操作组容器')
    const group = groups[0]
    const inner = []
    const collect = (node) => {
      if (node === null || typeof node !== 'object') return
      if (Array.isArray(node)) return node.forEach(collect)
      if (node.type === 'button') inner.push(node.props.children)
      if (node.children) node.children.forEach(collect)
    }
    collect(group.children)
    assert.deepEqual(inner, ['测试', '停用', '编辑', '删除'], '四个操作按钮必须同组、顺序不变')
    assert.ok(ui.button('测试'), '按钮仍然可点')
  } finally {
    STATE.global.servers = saved
  }
})

test('编辑表单：草稿能复制成 mcpServers JSON，字段与保存那份一致', async () => {
  // 「复制为 JSON」的目的是把手上这台原样交给别人（或贴回「粘贴 JSON 导入」）。
  // 复制的形状 = 保存要落盘的那一份：键是服务器名，字段名照 mcp.yml（transport /
  // command / args / cwd / env / toolCallTimeoutMs，enabled 只在 false 时出现）。
  // 按钮在表单底栏靠左（保存 / 取消靠右），按 title 抓，别误点列表里那两个「编辑」。
  const saved = STATE.global.servers
  STATE.global.servers = [
    {
      name: 'ida',
      transport: 'stdio',
      command: 'D:\\tools\\ida\\idalib-mcp.exe',
      args: ['--stdio'],
      cwd: 'D:\\work\\ida',
      env: { IDADIR: 'D:\\tools\\ida' },
      toolCallTimeoutMs: 120000,
    },
  ]
  const clipboard = []
  try {
    const { ui, calls } = await setup()
    globalThis.window.navigator = {
      clipboard: {
        writeText(text) {
          clipboard.push(text)
          return Promise.resolve()
        },
      },
    }

    ui.button('编辑').props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    const copy = ui.snapshot().filter((node) => node.type === 'button' && /mcpServers/.test(String(node.props.title))).at(-1)
    assert.ok(copy, `编辑表单里应该有「复制为 JSON」：${ui.text().slice(-300)}`)
    assert.equal(String(copy.props.title).includes('mcpServers'), true, '悬停要说清复制成什么形状')

    copy.props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(clipboard.length, 1, '复制只走一次剪贴板')
    assert.deepEqual(JSON.parse(clipboard[0]), {
      mcpServers: {
        ida: {
          transport: 'stdio',
          command: 'D:\\tools\\ida\\idalib-mcp.exe',
          args: ['--stdio'],
          cwd: 'D:\\work\\ida',
          env: { IDADIR: 'D:\\tools\\ida' },
          toolCallTimeoutMs: 120000,
        },
      },
    })
    assert.ok(ui.button('已复制'), '复制成功时按钮文案换成回执')

    // 1.6s 后回执自己撤回，按钮回到原文案（不然下一次没人知道还能点）
    await new Promise((resolve) => setTimeout(resolve, 1700))
    assert.ok(ui.button('复制为 JSON'), '回执要自动消失')

    // 复制与保存共用一份 payload：保存发出去的 server 只是多了 name 与 enabled
    ui.button('保存').props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    const save = calls.filter((call) => call.action === 'save').at(-1)
    assert.ok(save, '点保存要发 save')
    assert.deepEqual(save.data.server, {
      name: 'ida',
      transport: 'stdio',
      enabled: true,
      command: 'D:\\tools\\ida\\idalib-mcp.exe',
      args: ['--stdio'],
      cwd: 'D:\\work\\ida',
      env: { IDADIR: 'D:\\tools\\ida' },
      toolCallTimeoutMs: 120000,
    })
  } finally {
    delete globalThis.window?.navigator
    STATE.global.servers = saved
  }
})

test('面板：输入 JSON 后走 dryRun 预览，点导入才写', async () => {
  const { ui, calls } = await setup()
  ui.button('粘贴 JSON 导入', true).props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 20))

  const textarea = ui.textarea()
  assert.ok(textarea, '点开后应该出现粘贴框')
  textarea.props.onChange({ target: { value: '{"mcpServers":{"ida":{"command":"x.exe"}}}' } })
  await new Promise((resolve) => setTimeout(resolve, 600))

  const previewCalls = calls.filter((call) => call.action === 'import')
  assert.equal(previewCalls.length, 1, '输入停下后应该只发一次预览')
  assert.equal(previewCalls[0].data.dryRun, true)
  assert.equal(previewCalls[0].data.replace, false)

  const previewText = ui.text()
  assert.ok(previewText.includes('共 2 项'), previewText)
  assert.ok(previewText.includes('ida') && previewText.includes('stdio'), previewText)
  assert.equal(previewText.includes('mcp__'), false, '预览也不再拼工具前缀')
  assert.ok(previewText.includes('同名已存在'), previewText)

  const changedText = '{"mcpServers":{"ida":{"command":"updated.exe"}}}'
  ui.textarea().props.onChange({ target: { value: changedText } })
  await Promise.resolve()
  assert.equal(ui.button('导入', true).props.disabled, true)
  assert.equal(ui.text().includes('同名已存在'), false)
  ui.button('导入', true).props.onClick()
  assert.equal(calls.filter((call) => call.action === 'import' && !call.data.dryRun).length, 0)
  await new Promise((resolve) => setTimeout(resolve, 600))
  assert.equal(ui.button('导入', true).props.disabled, false)

  ui.inputs().find((node) => node.props.type === 'checkbox').props.onChange({ target: { checked: true } })
  await Promise.resolve()
  assert.equal(ui.button('导入', true).props.disabled, true)
  ui.button('导入', true).props.onClick()
  assert.equal(calls.filter((call) => call.action === 'import' && !call.data.dryRun).length, 0)
  await new Promise((resolve) => setTimeout(resolve, 600))
  const latestPreview = calls.filter((call) => call.action === 'import').at(-1)
  assert.equal(latestPreview.data.dryRun, true)
  assert.equal(latestPreview.data.text, changedText)
  assert.equal(latestPreview.data.replace, true)

  const confirm = ui.button('导入', true)
  assert.ok(confirm, '预览有结果时应该能点导入')
  assert.equal(confirm.props.disabled, false)
  confirm.props.onClick()
  await new Promise((resolve) => setTimeout(resolve, 40))

  const writeCalls = calls.filter((call) => call.action === 'import' && call.data.dryRun !== true)
  assert.equal(writeCalls.length, 1)
  assert.equal(writeCalls[0].data.text, changedText)
  assert.equal(writeCalls[0].data.replace, true)
  assert.ok(ui.text().includes('已导入 1 项：ida'), ui.text().slice(-300))
  assert.ok(ui.text().includes('跳过同名 1 项'), ui.text().slice(-300))
})

test('项目设置：选择 Codex 文件后，用已显示的项目目录预览和导入', async () => {
  const { ui, calls } = await setup()
  assert.equal(ui.button('从 Claude / Codex 导入', true), undefined)
  ui.button('项目', true).props.onClick()
  await new Promise(setImmediate)
  ui.button('从 Claude / Codex 导入', true).props.onClick()
  await new Promise(setImmediate)

  const source = ui.snapshot().find((node) => node.type === 'select' && node.props.value === 'claude')
  assert.ok(source)
  source.props.onChange({ target: { value: 'codex' } })
  await new Promise(setImmediate)
  assert.match(ui.text(), /config\.toml/)

  const toml = '[mcp_servers.demo]\ncommand = "node"'
  const file = ui.inputs().find((node) => node.props.type === 'file')
  assert.ok(file)
  await file.props.onChange({ target: { files: [{ name: 'config.toml', text: async () => toml }], value: 'config.toml' } })
  await new Promise((resolve) => setTimeout(resolve, 450))

  const request = { scope: 'project', dir: STATE.project.dir, source: 'codex', text: toml, replace: false }
  assert.deepEqual(calls.filter(({ action }) => action === 'import').map(({ data }) => data), [
    { ...request, dryRun: true },
  ])
  const submit = ui.button('导入', true)
  assert.equal(submit.props.disabled, false)
  submit.props.onClick()
  await new Promise(setImmediate)
  assert.deepEqual(calls.filter(({ action, data }) => action === 'import' && !data.dryRun).map(({ data }) => data), [
    { ...request, overwrite: false },
  ])
})

// ── 设置导航图标 ────────────────────────────────────────────────────────────
/**
 * 宿主的设置导航按 settings.section 的 id 找图标：`settings.section.icon` 里
 * 注册 id 与之相同的那一条会顶掉默认齿轮。本插件注册一条 id=mcp-management 的
 * mark 就够——不能再往导航按钮的 DOM 上贴补丁（会和宿主的图标叠成两个）。
 *
 * 锁三件事：槽位名对、注册 id 与设置页签一致、渲染出来是 currentColor 的 svg。
 */
test('导航图标：注册 settings.section.icon，id 跟着设置页签走', async () => {
  const { ctx } = await bootClient()
  const icon = ctx.__components['settings.section.icon']
  assert.ok(icon, '要给 settings.section.icon 注册一条，宿主才会换掉默认齿轮')
  assert.equal(icon.options.id, 'dsh-hub-mcp', '注册 id 必须等于 settings.section 的 id，否则宿主不认')
  assert.equal(icon.options.id, ctx.__components['settings.section'].options.id, '两个槽共用同一个 id')
})

test('导航图标：画的是 currentColor 的 MCP mark，尺寸跟宿主给的一致', async () => {
  const { ui, ctx } = await bootClient()
  const Icon = ctx.__components['settings.section.icon'].Component
  const svg = Icon({ size: 16, active: true })
  assert.equal(svg.type, 'svg')
  assert.equal(svg.props.width, 16, '尺寸按宿主交过来的 size 走')
  assert.equal(svg.props.height, 16)
  assert.equal(svg.props.stroke, 'currentColor', '颜色交给宿主导航的文字色，不要写死')
  assert.equal(svg.props.viewBox, '0 0 180 180')

  const paths = [].concat(svg.props.children)
  assert.equal(paths.length, 3, 'MCP mark 是三条弧线')
  assert.ok(paths.every((path) => path.type === 'path' && typeof path.props.d === 'string' && path.props.d !== ''))
})

// ── 会话页签（conversation.view） ────────────────────────────────────────────
/**
 * 红框那一排「对话 / 轨迹 / …」是宿主的 conversation.view 槽：插件注册一条就多一个
 * tab。宿主只把 sessionId 交给 inject，项目目录由宿主反查（host/rpc.js 的 sessionDirOf），
 * 所以客户端这边绝不能自己拼 `.dsh/mcp.yml`。
 *
 * 锁三件事：注册形状（name / id / order / label）、首屏按 session 取数、
 * 行内两个动作带出去的 scope + dir + session。
 */
async function setupView(sessionId = 'session-1') {
  const boot = await bootClient()
  const view = boot.ctx.__components['conversation.view']
  assert.ok(view, '应该往 conversation.view 注册页签')
  boot.ui.mount(boot.ui.React.createElement(view.Component, { ctx: boot.ctx, sessionId }))
  await new Promise((resolve) => setTimeout(resolve, 30))
  return { ...boot, view }
}

const VIEW_PROJECT = {
  scope: 'project',
  dir: 'D:\\work\\demo',
  file: 'D:\\work\\demo\\.dsh\\mcp.yml',
  exists: true,
  status: 'ok',
  servers: [
    { name: 'github', transport: 'streamable-http', url: 'https://example.test/mcp', enabled: true },
    { name: 'ida', transport: 'stdio', command: 'D:\\tools\\ida\\idalib-mcp.exe', enabled: false },
  ],
  warnings: [],
  agents: 2,
  mounted: 1,
  failed: 0,
}

const VIEW_GLOBAL = { ...STATE.global, servers: [{ name: 'files', transport: 'stdio', command: 'x.exe', enabled: true }] }

async function withViewState(fn) {
  const savedProject = STATE.project
  const savedGlobal = STATE.global
  STATE.project = VIEW_PROJECT
  STATE.global = VIEW_GLOBAL
  try {
    return await fn()
  } finally {
    STATE.project = savedProject
    STATE.global = savedGlobal
  }
}

test('会话页签：注册成 conversation.view，排在「对话 / 轨迹」之后', async () => {
  const { view } = await setupView()
  assert.equal(view.options.name, 'conversation.view')
  assert.equal(view.options.id, 'mcp')
  assert.equal(view.options.order, 20, '对话=0、轨迹=10，本页签跟在后头')
  assert.equal(view.options.label(), 'MCP', 'tab 文案走 locale，不写死')
})

test('会话页签：只传 session，不自己猜目录，并摊出项目 + 全局清单', async () => {
  await withViewState(async () => {
    const { ui, calls } = await setupView('session-7')
    assert.equal(calls[0].action, 'state')
    assert.equal(calls[0].data.session, 'session-7', '会话目录由宿主反查')
    assert.equal('dir' in calls[0].data, false, '页签不该自己拼路径')

    // 一次性抓树：ui.text() / byClass() 之后可能重渲染，节点的 props 会换新。
    const tree = ui.snapshot()
    const text = tree.filter((node) => node.text !== undefined).map((node) => node.text).join('')
    assert.ok(text.includes('D:\\work\\demo'), text)
    // 名字节点在每行里各一个；用 Set 去重，免得把行里的同名子节点重复数进去。
    const names = [...new Set(ui.byClass('mp-vrow-name').map((node) => node.children.map((child) => child.text).join('')))]
    assert.deepEqual(names.sort(), ['files', 'github', 'ida'], '项目两台 + 全局一台')
    assert.ok(text.includes('files'), '全局清单也列一眼（只读）')
    assert.ok(ui.byClass('mp-rows').length >= 2, '两节各一张清单卡片')
  })
})

test('会话页签：按钮 / 标签走宿主规格，不复用设置页的 .mp-btn', async () => {
  await withViewState(async () => {
    const { ui } = await setupView('session-7')
    assert.equal(ui.byClass('mp-btn').length, 0, '对话区里不该出现设置页的按钮样式')
    assert.ok(ui.byClass('mp-vbtn').length >= 2, '刷新 / 重新加载 / 行内操作统一 .mp-vbtn')
    assert.ok(ui.byClass('mp-vtag').length >= 2, '作用域与状态用 Tag 表达')
    assert.ok(ui.byClass('mp-vrow-body').length >= 2, '名字与停用 Tag 收在一格里，不被按钮挤散')
  })
})

test('会话页签：测试与启停把 scope / dir / session 一起带出去', async () => {
  await withViewState(async () => {
    const { ui, calls } = await setupView('session-7')

    ui.button('测试').props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    const probe = calls.filter((call) => call.action === 'probe').at(-1)
    assert.ok(probe, '点「测试」要发 probe')
    assert.equal(probe.data.server.name, 'github', '探的是这一行那台')
    assert.ok(ui.text().includes('最近测试：连通'))
    assert.ok(ui.button('重新测试', true))

    ui.button('停用').props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))
    const toggle = calls.filter((call) => call.action === 'toggle').at(-1)
    assert.ok(toggle, '点「停用」要发 toggle')
    assert.equal(toggle.data.scope, 'project')
    assert.equal(toggle.data.dir, 'D:\\work\\demo')
    assert.equal(toggle.data.session, 'session-7')
    assert.equal(toggle.data.name, 'github')
    assert.equal(toggle.data.enabled, false, '停用 = enabled:false')
  })
})

// ── 项目下拉 ────────────────────────────────────────────────────────────────
/**
 * 旧写法把 select 的 value 写死成 ""，于是：选完立刻被弹回「选择已知项目…」，
 * 看不出当前是哪个项目；点当前那一条更是毫无反应（本来就是它，界面也不动），
 * 看起来就像「选不了」。现在 value 绑当前目录，选项写侧边栏显示名。
 */
// ── 重启提示 ────────────────────────────────────────────────────────────────
/**
 * 插件热更新只换浏览器那半，宿主那半要等 DSH 重启才换。
 * 两份代码对着跑时，面板看到的现象是“项目下拉少了几个项目”这种莫名其妙的样子，
 * 所以宿主在 state 里报 revision，面板比 REQUIRED_REVISION 小就直说“重启 DeepSeek Harness”。
 */
test('重启提示：宿主没报接口版本（旧版）就提示重启 DeepSeek Harness', async () => {
  const saved = STATE.revision
  delete STATE.revision
  try {
    const { ui } = await setup()
    // 提示框正文是「粗体第一行 + 说明」两段 div。先把树抓下来取字，
    // 免得 ui.text() 触发的重渲染把节点引用换掉再断言。
    const warningText = ui
      .snapshot()
      .filter((node) => node.text !== undefined)
      .map((node) => node.text)
      .join('')
    const warn = ui.byClass('mp-warn')
    assert.equal(warn.length, 1, '旧宿主应该挂一条 warning 出来')
    assert.ok(warningText.includes('重启 DeepSeek-Harness'), warningText.slice(0, 200))
    assert.ok(warningText.includes('项目下拉可能不全'), '顺带说清现象，别让人以为下拉坏了')
    assert.ok(ui.text().includes('重启 DeepSeek-Harness'), '正文里能看到，不用悬停')
    assert.ok(
      String(warn[0].props.title).includes('旧版 / 需要 3'),
      '版本号收进 title：排障要看，正文不用摆出来',
    )
  } finally {
    if (saved === undefined) delete STATE.revision
    else STATE.revision = saved
  }
})

test('重启提示：宿主版本对上就不出现', async () => {
  const { ui } = await setup()
  assert.equal(ui.byClass('mp-warn').length, 0)
  assert.equal(ui.text().includes('重启 DeepSeek Harness'), false, '版本对上时不该多这条提示')
})

test('项目下拉：停当前项目，选项写侧边栏名字', async () => {
  const savedProject = STATE.project
  const savedProjects = STATE.projects
  STATE.project = { ...VIEW_PROJECT, dir: 'G:\\WorkSpace\\AI', file: 'G:\\WorkSpace\\AI\\.dsh\\mcp.yml', servers: [] }
  STATE.projects = [
    { dir: 'G:\\WorkSpace\\AI', title: 'AI', sessions: 3, running: 1 },
    { dir: 'D:\\Data\\Documents\\deepseek-harness\\default-workspace', title: 'default-workspace', sessions: 6, running: 0 },
    { dir: 'G:\\WorkSpace\\JavaScript\\dsh-mcp-management', title: 'dsh-mcp-management', sessions: 16, running: 0 },
  ]
  try {
    const { ui } = await setup()
    ui.button('项目', true).props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))

    const select = ui.select()
    assert.ok(select, '项目页签要有下拉')
    assert.equal(select.props.value, 'G:\\WorkSpace\\AI', '下拉要停在当前项目上，而不是写死的占位项')

    const options = [].concat(select.props.children).flat()
    assert.equal(options[0].props.value, '', '第一项仍是占位项')
    assert.deepEqual(
      options.slice(1).map((option) => option.props.children),
      ['AI', 'default-workspace', 'dsh-mcp-management'],
      '选项写侧边栏名字，不再是一长串路径',
    )
    assert.equal(options[1].props.title, 'G:\\WorkSpace\\AI', '全路径退到 title')
  } finally {
    STATE.project = savedProject
    STATE.projects = savedProjects
  }
})

test('项目下拉：选别的项目就切目录，重复选当前项目不发请求', async () => {
  const savedProject = STATE.project
  const savedProjects = STATE.projects
  STATE.project = { ...VIEW_PROJECT, dir: 'G:\\WorkSpace\\AI', file: 'G:\\WorkSpace\\AI\\.dsh\\mcp.yml', servers: [] }
  STATE.projects = [
    { dir: 'G:\\WorkSpace\\AI', title: 'AI', sessions: 3, running: 1 },
    { dir: 'G:\\WorkSpace\\JavaScript\\dsh-mcp-management', title: 'dsh-mcp-management', sessions: 16, running: 0 },
  ]
  try {
    const { ui, calls } = await setup()
    ui.button('项目', true).props.onClick()
    await new Promise((resolve) => setTimeout(resolve, 30))

    calls.length = 0
    ui.select().props.onChange({ target: { value: 'G:\\WorkSpace\\JavaScript\\dsh-mcp-management' } })
    await new Promise((resolve) => setTimeout(resolve, 30))
    const state = calls.filter((call) => call.action === 'state').at(-1)
    assert.ok(state, '换项目要重新取一次 state')
    assert.equal(state.data.dir, 'G:\\WorkSpace\\JavaScript\\dsh-mcp-management')

    calls.length = 0
    ui.select().props.onChange({ target: { value: 'G:\\WorkSpace\\AI' } })
    await new Promise((resolve) => setTimeout(resolve, 30))
    assert.equal(calls.length, 0, '选回当前项目不该再发一轮 RPC')
  } finally {
    STATE.project = savedProject
    STATE.projects = savedProjects
  }
})

// ── /mcp 选择器 ─────────────────────────────────────────────────────────────
/**
 * 裸 `/mcp` 在 Web 上弹出服务器选择器。锁三件事：
 *   1. 只能用 commandUi.decorate —— 同名 register 会被 ui-commands 当撞车直接抛；
 *   2. 选项来自宿主的 state（项目 + 全局），id 里带作用域与当前启停；
 *   3. onSelect 交给 commandUi.execute 跑一条 /mcp on|off，落盘与文案仍由宿主负责。
 */
test('/mcp：裸调用装饰成服务器选择器，选中即启停', async () => {
  const savedProjectServers = STATE.project.servers
  const savedGlobalServers = STATE.global.servers
  const savedProjectStatus = STATE.project.status
  STATE.project.servers = [
    { name: 'local', transport: 'stdio', command: 'node', args: ['server.js'], enabled: false },
  ]
  STATE.project.status = 'ok'
  STATE.global.servers = [
    { name: 'github', transport: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/' },
  ]
  try {
    const boot = await bootClient()
    assert.deepEqual(boot.commandUi.calls.register, [], '不能用 register：同名宿主命令会撞车')
    assert.equal(boot.commandUi.calls.decorate.length, 1, '装饰恰好注册一次')

    const decoration = boot.commandUi.calls.decorate[0]
    assert.equal(decoration.name, 'mcp', '必须挂在同名的宿主命令上')
    assert.equal(decoration.ui.kind, 'popupSelect')
    assert.equal(decoration.available({ sessionId: 's-1' }), true)

    const options = await decoration.ui.options({ sessionId: 's-1' })
    const stateCall = boot.calls.filter((call) => call.action === 'state').at(-1)
    assert.ok(stateCall, '选项要问宿主要 state')
    assert.equal(stateCall.data.session, 's-1', '只传 session，目录由宿主反查')

    // 宿主 open() 的第一行是 `spec.searchLabels?.()`：必须是函数，传对象会当场 TypeError。
    assert.equal(typeof decoration.ui.searchLabels, 'function', 'searchLabels 必须可调用')
    assert.doesNotThrow(() => decoration.ui.searchLabels(), '宿主 open() 会直接调它')

    assert.deepEqual(
      options.map((option) => [option.id, option.group]),
      [
        ['project|off|local', { name: 'project', label: '项目' }],
        ['global|on|github', { name: 'global', label: '全局' }],
      ],
      'group 必须是 { name, label }：宿主的 groupOptions 读 group?.name / group.label',
    )
    assert.equal(options[0].badge, '已停用', '停用的那台带 badge')
    assert.equal(options[1].badge, undefined, '启用中的不加噪音')
    assert.equal(options[0].detail, 'node server.js', 'detail 是目标：stdio 拼命令行')
    assert.equal(options[1].detail, 'https://api.githubcopilot.com/mcp/', 'http 只留 URL')

    // 选中停用的那台 → 启用它；作用域写死在命令行里，避免同名两份时摸错
    await decoration.ui.onSelect(options[0], { sessionId: 's-1' })
    await decoration.ui.onSelect(options[1], { sessionId: 's-1' })
    assert.deepEqual(boot.executed, [
      { sessionId: 's-1', line: '/mcp on --project local' },
      { sessionId: 's-1', line: '/mcp off --global github' },
    ])
  } finally {
    STATE.project.servers = savedProjectServers
    STATE.global.servers = savedGlobalServers
    STATE.project.status = savedProjectStatus
  }
})

test('/mcp：没有服务器时选项为空，空态文案指向 /mcp add', async () => {
  const savedProjectServers = STATE.project.servers
  const savedGlobalServers = STATE.global.servers
  STATE.project.servers = []
  STATE.global.servers = []
  try {
    const boot = await bootClient()
    const decoration = boot.commandUi.calls.decorate[0]
    assert.deepEqual(await decoration.ui.options({ sessionId: 's-1' }), [])
    const labels = decoration.ui.searchLabels()
    assert.ok(labels.empty.includes('/mcp add'), labels.empty)
    assert.ok(labels.placeholder.length > 0)
    assert.ok(labels.noResults.length > 0)
  } finally {
    STATE.project.servers = savedProjectServers
    STATE.global.servers = savedGlobalServers
  }
})

test('Hub 注册三个同级设置页与三个工作区菜单，各自固定 ID', async () => {
  const { ctx, workspaceMenus } = await bootClient()
  assert.ok(ctx.__components['dsh-hub-mcp'])
  assert.ok(ctx.__components['dsh-hub-rules'])
  assert.ok(ctx.__components['dsh-hub-skills'])
  assert.notEqual(ctx.__components['dsh-hub-mcp'].Component, ctx.__components['dsh-hub-rules'].Component)
  assert.equal(workspaceMenus.length, 3)
  assert.deepEqual(workspaceMenus.map(menu => menu.target), ['workspace', 'workspace', 'workspace'])
  assert.deepEqual(workspaceMenus.map(menu => menu.order), [250, 251, 252])
})

test('MCP 取消和卸载保留草稿与刷新保护，重开后恢复输入', async () => {
  const boot = await bootClient()
  const { ui, ctx, listeners, calls } = boot
  const element = ui.React.createElement(ctx.__components['settings.section'].Component, { ctx })
  ui.mount(element)
  await new Promise(setImmediate)
  const addButton = ui.button('添加')
  assert.ok(addButton, JSON.stringify({ snapshot: ui.snapshot(), names: Object.keys(ctx.__components) }))
  addButton.props.onClick()
  await new Promise(setImmediate)
  const name = ui.inputs().find(node => node.props.id?.endsWith('-name'))
  assert.ok(name)
  name.props.onChange({ target: { value: 'retained-server-draft' } })
  await new Promise(setImmediate)
  ui.button('取消', true).props.onClick()
  await new Promise(setImmediate)
  ui.mount(null)
  let prevented = false
  const event = { preventDefault() { prevented = true } }
  for (const handler of listeners.get('beforeunload') ?? []) handler(event)
  assert.equal(prevented, true, '未挂载表单的草稿仍应触发退出提示')
  ui.mount(element)
  await new Promise(setImmediate)
  const reopenedAdd = ui.button('添加 MCP')
  assert.ok(reopenedAdd, ui.text())
  reopenedAdd.props.onClick()
  await new Promise(setImmediate)
  assert.equal(ui.inputs().find(node => node.props.id?.endsWith('-name'))?.props.value, 'retained-server-draft')
  assert.equal(calls.some(call => call.action === 'save'), false)
})

test('MCP 非正数超时显示字段错误并阻止写入', async () => {
  const { ui, calls } = await setup()
  ui.button('添加').props.onClick()
  await new Promise(setImmediate)
  for (const [field, value] of [['name', 'valid-name'], ['command', 'node'], ['toolCallTimeoutMs', '0']]) {
    ui.inputs().find(node => node.props.id?.endsWith(`-${field}`)).props.onChange({ target: { value } })
    await new Promise(setImmediate)
  }
  ui.button('保存', true).props.onClick()
  await new Promise(setImmediate)
  const timeout = ui.inputs().find(node => node.props.id?.endsWith('-toolCallTimeoutMs'))
  assert.equal(timeout.props['aria-invalid'], true)
  assert.match(ui.text(), /超时须为大于 0/)
  assert.equal(calls.some(call => call.action === 'save'), false)
})
