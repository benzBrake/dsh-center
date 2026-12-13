/* Inserted into the existing ModuleLoader factory by scripts/build.mjs. */
/**
 * Session rename (AI) — browser half of the DSH Center module.
 *
 * Sidebar menu "根据对话重新命名（DSH Center）" (id `dsh-hub-rename.session`): the
 * Host generates a title from the session's own messages and this half applies
 * it through the built-in Session rename path, so the sidebar updates exactly
 * like a manual rename. The title model is chosen in the DSH Center settings page; a
 * session without any usable route gets a picker dialog for that one rename.
 * Menu id and label carry the DSH Center name so `dsh-ai-session-rename` stays
 * enabled side by side without a registration clash.
 */
function mountRename(ctx, h, React, callHub) {
  const { useState, useEffect, useRef, useSyncExternalStore } = React

  const NS = 'dshHubRename'
  const MENU_ICON_KEY = 'dsh-hub-rename.menu'
  const SECTION_ID = 'dsh-hub-rename'
  const SECTION_ORDER = 21
  const PICKER_SLOT_ID = 'dsh-hub-rename.picker'
  const ROUTE_SEP = '\u001f'

  const zh = {
    nav: '会话重命名',
    title: '会话重命名（AI）',
    hint: '为「根据对话重新命名（DSH Center）」指定生成标题的模型。默认跟随会话自身的模型；会话缺少可用模型时，重命名会弹窗让你选一个。',
    'menu.renameFromConversation': '根据对话重新命名（DSH Center）',
    'notice.generating': '正在根据对话生成标题…',
    'notice.renamed': '已重命名为「{title}」',
    'notice.pickerClosed': '已取消，标题保持原样',
    'failure.generate': '生成标题失败',
    'failure.rename': '重命名失败，会话可能已被关闭',
    'failure.load': '读取模型目录失败',
    'failure.save': '保存标题模型失败',
    'picker.title': '选择生成标题的模型',
    'picker.hint': '这个会话还没有可用的模型。选一个用于本次重命名，或取消。',
    'picker.confirm': '生成标题',
    'picker.cancel': '取消',
    'picker.loading': '正在读取模型目录…',
    'picker.empty': '模型目录为空，请先在设置里添加模型服务。',
    'picker.pickModel': '选择模型',
    'model.label': '标题模型',
    'model.follow': '跟随会话模型（默认）',
    'model.unavailable': '{provider} · {model}（目录中暂缺）',
    'effort.label': '推理强度',
    'effort.lowest': '最低（默认）',
    reload: '重载',
    reloadConfirm: '有尚未保存的修改，重载会丢弃这些修改，继续？',
    save: '保存',
    saved: '已保存',
    'status.configured': '当前：{provider} · {model} · 推理强度 {effort}',
    'status.follow': '当前：跟随会话自身的模型，其次使用全局默认模型。',
  }

  const en = {
    nav: 'Session rename',
    title: 'Session rename (AI)',
    hint: 'Pick the model that writes titles for "Rename from conversation (DSH Center)". By default it follows the session model; when a session has no usable model, the rename opens a picker.',
    'menu.renameFromConversation': 'Rename from conversation (DSH Center)',
    'notice.generating': 'Generating a title from the conversation…',
    'notice.renamed': 'Renamed to "{title}"',
    'notice.pickerClosed': 'Cancelled; the title stays as it was',
    'failure.generate': 'Could not generate a title',
    'failure.rename': 'Rename failed; the session may have been closed',
    'failure.load': 'Could not read the model catalog',
    'failure.save': 'Could not save the title model',
    'picker.title': 'Pick a model for the title',
    'picker.hint': 'This session has no usable model yet. Pick one for this rename, or cancel.',
    'picker.confirm': 'Generate title',
    'picker.cancel': 'Cancel',
    'picker.loading': 'Loading the model catalog…',
    'picker.empty': 'The model catalog is empty; add a model provider in Settings first.',
    'picker.pickModel': 'Pick a model',
    'model.label': 'Title model',
    'model.follow': 'Follow the session model (default)',
    'model.unavailable': '{provider} · {model} (missing from the catalog)',
    'effort.label': 'Reasoning effort',
    'effort.lowest': 'Lowest (default)',
    reload: 'Reload',
    reloadConfirm: 'There are unsaved changes; reloading discards them. Continue?',
    save: 'Save',
    saved: 'Saved',
    'status.configured': 'Active: {provider} · {model} · effort {effort}',
    'status.follow': 'Active: follows the session model, then the global default model.',
  }

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-hub rename: locale')
  const t = (key, params) => ctx.locale.bind(NS)(key, params)

  const errorCode = (error) => (error && typeof error.code === 'string' ? error.code : '')
  const errorMessage = (error) => (error instanceof Error ? error.message : String(error))
  const routeKey = (route) => route.provider + ROUTE_SEP + route.model
  const parseKey = (key) => {
    const index = key.indexOf(ROUTE_SEP)
    return index < 0 ? undefined : { provider: key.slice(0, index), model: key.slice(index + 1) }
  }
  const flatten = (catalog) => {
    const list = []
    for (const provider of catalog?.providers ?? []) {
      for (const model of provider.models ?? []) {
        list.push({ provider: provider.id, providerName: provider.name, model: model.id, modelName: model.name, key: provider.id + ROUTE_SEP + model.id })
      }
    }
    return list
  }
  const providerGroups = (catalog) => (catalog?.providers ?? []).map((provider) => h('optgroup', { key: provider.id, label: provider.name },
    (provider.models ?? []).map((model) => h('option', { key: model.id, value: provider.id + ROUTE_SEP + model.id }, model.name))))

  function MenuIcon() {
    return h('svg', { viewBox: '0 0 16 16', width: 16, height: 16, fill: 'currentColor', 'aria-hidden': true },
      h('path', { d: 'M8 1.4 L9.6 6.4 L14.6 8 L9.6 9.6 L8 14.6 L6.4 9.6 L1.4 8 L6.4 6.4 Z' }),
      h('path', { d: 'M12.6 11.6 l0.75 1.85 1.85 0.75 -1.85 0.75 -0.75 1.85 -0.75 -1.85 -1.85 -0.75 1.85 -0.75 Z' }))
  }

  function NavIcon() {
    return h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z' }),
      h('path', { d: 'M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z' }))
  }

  function Failure({ error, title }) {
    return h('div', { className: 'mp-warn', role: 'alert' },
      h('div', null, title),
      h('p', { className: 'mp-note' }, errorMessage(error)))
  }

  function RenameSettings() {
    const [saved, setSaved] = useState(null)
    const [key, setKey] = useState('')
    const [effort, setEffort] = useState('')
    const [catalog, setCatalog] = useState(null)
    const [efforts, setEfforts] = useState(null)
    const [error, setError] = useState(null)
    const [busy, setBusy] = useState(false)
    const [notice, setNotice] = useState('')
    const job = useRef(null)

    const load = async () => {
      job.current?.abort()
      const controller = new AbortController()
      job.current = controller
      setBusy(true)
      setError(null)
      setNotice('')
      try {
        const [config, list] = await Promise.all([
          callHub(ctx, 'rename.config.read', {}, controller.signal),
          callHub(ctx, 'rename.models', {}, controller.signal),
        ])
        if (controller.signal.aborted) return
        setCatalog(list)
        setSaved(config)
        setKey(config.provider && config.model ? routeKey(config) : '')
        setEffort(config.reasoningEffort ?? '')
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure)
      } finally {
        if (!controller.signal.aborted) setBusy(false)
      }
    }

    useEffect(() => {
      void load()
      return () => job.current?.abort()
    }, [])

    // Effort options follow the selected model; a stale effort falls back to the lowest.
    useEffect(() => {
      const route = parseKey(key)
      if (route === undefined) {
        setEfforts(null)
        return
      }
      const controller = new AbortController()
      callHub(ctx, 'rename.modelInfo', route, controller.signal).then(
        (info) => {
          if (controller.signal.aborted) return
          const list = info.efforts ?? []
          setEfforts(list)
          setEffort((current) => (list.some((item) => item.id === current) ? current : ''))
        },
        (failure) => {
          if (!controller.signal.aborted) setEfforts([])
        },
      )
      return () => controller.abort()
    }, [key])

    const savedKey = saved && saved.provider && saved.model ? routeKey(saved) : ''
    const savedEffort = saved?.reasoningEffort ?? ''
    const dirty = saved !== null && (key !== savedKey || effort !== savedEffort)

    const save = async () => {
      const route = parseKey(key)
      const draft = route === undefined ? {} : { ...route, ...(effort === '' ? {} : { reasoningEffort: effort }) }
      setBusy(true)
      setError(null)
      setNotice('')
      try {
        const config = await callHub(ctx, 'rename.config.save', draft)
        setSaved(config)
        setNotice(t('saved'))
      } catch (failure) {
        setError(failure)
      } finally {
        setBusy(false)
      }
    }

    const reload = () => {
      if (!dirty || window.confirm(t('reloadConfirm'))) void load()
    }

    const options = flatten(catalog)
    const savedMissing = saved !== null && savedKey !== '' && !options.some((option) => option.key === savedKey)
    const status = saved === null ? ''
      : savedKey === '' ? t('status.follow')
        : t('status.configured', { provider: saved.provider, model: saved.model, effort: savedEffort === '' ? t('effort.lowest') : savedEffort })

    return h('div', { className: 'mp-root mp-settings dhr' },
      h('header', { className: 'mp-head' },
        h('h2', null, t('title')),
        h('p', null, t('hint'))),
      error ? h(Failure, { error, title: errorCode(error) === 'config-unavailable' ? t('failure.save') : t('failure.load') }) : null,
      h('section', { className: 'mp-panel', 'aria-busy': busy },
        h('div', { className: 'mp-fields' },
          h('label', { htmlFor: 'dsh-hub-rename-model' }, t('model.label')),
          h('div', { className: 'mp-row' },
            h('select', { className: 'mp-select', id: 'dsh-hub-rename-model', value: key, disabled: busy || saved === null,
              onChange: (event) => { setKey(event.target.value); setNotice('') } },
              h('option', { value: '' }, t('model.follow')),
              savedMissing ? h('option', { value: savedKey }, t('model.unavailable', { provider: saved.provider, model: saved.model })) : null,
              providerGroups(catalog)),
            h('button', { className: 'mp-btn', type: 'button', disabled: busy, onClick: reload }, t('reload'))),
          efforts && efforts.length > 0 ? [
            h('label', { htmlFor: 'dsh-hub-rename-effort' }, t('effort.label')),
            h('select', { className: 'mp-select', id: 'dsh-hub-rename-effort', value: effort, disabled: busy,
              onChange: (event) => { setEffort(event.target.value); setNotice('') } },
              h('option', { value: '' }, t('effort.lowest')),
              efforts.map((item) => h('option', { key: item.id, value: item.id }, item.name))),
          ] : null),
        h('p', { className: 'mp-note', role: 'status' }, status),
        notice ? h('p', { className: 'mp-success', role: 'status' }, notice) : null,
        h('div', { className: 'mp-actions' },
          h('button', { className: 'mp-btn primary', type: 'button', disabled: busy || saved === null || !dirty, onClick: () => void save() }, t('save')))))
  }

  let picker = null
  const pickerListeners = new Set()
  const publishPicker = (next) => {
    picker = next
    pickerListeners.forEach((notify) => notify())
  }
  const pickModel = (sessionId) => new Promise((resolve) => publishPicker({ sessionId, resolve }))

  function PickerOverlay() {
    const current = useSyncExternalStore((notify) => {
      pickerListeners.add(notify)
      return () => pickerListeners.delete(notify)
    }, () => picker)
    return current ? h(PickerDialog, { key: current.sessionId, request: current }) : null
  }

  function PickerDialog({ request }) {
    const dialog = useRef(null)
    const [catalog, setCatalog] = useState(null)
    const [error, setError] = useState(null)
    const [key, setKey] = useState('')

    useEffect(() => {
      const element = dialog.current
      const previous = document.activeElement
      element.showModal()
      const controller = new AbortController()
      callHub(ctx, 'rename.models', {}, controller.signal).then(setCatalog, (failure) => {
        if (!controller.signal.aborted) setError(failure)
      })
      return () => {
        controller.abort()
        if (element.open) element.close()
        if (previous && typeof previous.focus === 'function') previous.focus()
      }
    }, [])

    const close = (route) => {
      publishPicker(null)
      request.resolve(route ?? null)
    }
    const route = parseKey(key)
    const options = flatten(catalog)

    return h('dialog', { ref: dialog, className: 'mp-project-dialog dhr', 'aria-labelledby': 'dsh-hub-rename-picker-title',
      onCancel: (event) => { event.preventDefault(); close() } },
      h('header', { className: 'mp-project-dialog-head' },
        h('div', { className: 'mp-head' },
          h('h2', { id: 'dsh-hub-rename-picker-title' }, t('picker.title')),
          h('p', null, t('picker.hint'))),
        h('button', { className: 'mp-btn', type: 'button', autoFocus: true, onClick: () => close() }, t('picker.cancel'))),
      h('div', { className: 'mp-project-dialog-body mp-root' },
        error ? h(Failure, { error, title: t('failure.load') }) : null,
        catalog === null && error === null ? h('p', { className: 'mp-empty', role: 'status' }, t('picker.loading')) : null,
        catalog !== null && options.length === 0 ? h('p', { className: 'mp-empty', role: 'status' }, t('picker.empty')) : null,
        options.length > 0 ? h('div', { className: 'mp-fields' },
          h('label', { htmlFor: 'dsh-hub-rename-picker-model' }, t('model.label')),
          h('select', { className: 'mp-select', id: 'dsh-hub-rename-picker-model', value: key, autoFocus: true,
            onChange: (event) => setKey(event.target.value) },
            h('option', { value: '' }, t('picker.pickModel')),
            providerGroups(catalog))) : null,
        h('div', { className: 'mp-actions' },
          h('button', { className: 'mp-btn', type: 'button', onClick: () => close() }, t('picker.cancel')),
          h('button', { className: 'mp-btn primary', type: 'button', disabled: route === undefined, onClick: () => close(route) }, t('picker.confirm')))))
  }

  ctx.slots.inject('contextMenu.icon', () => ctx.slots.register({ name: 'contextMenu.icon', key: MENU_ICON_KEY }, MenuIcon))
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: SECTION_ID, order: SECTION_ORDER, label: () => t('nav') }, RenameSettings))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: SECTION_ID, order: SECTION_ORDER }, NavIcon))

  const applyTitle = (sessionId, title) => ctx.sessions.using(sessionId, { source: 'dshHubRename' }, async (reference) => {
    const result = await reference.binding.session.rename(title)
    if (!result.ok) throw new Error(result.error.message)
  })

  const report = (summary, error) => ctx.contextMenus.notify(`${summary} — ${errorMessage(error)}`)

  ctx.inject(['shell.overlay'], (scope) => scope.slots.register({ name: 'shell.overlay', id: PICKER_SLOT_ID }, PickerOverlay))

  // Generate on the configured or session route; a session without any route gets the picker.
  const generate = async (sessionId) => {
    try {
      return await callHub(ctx, 'rename.generate', { sessionId })
    } catch (error) {
      if (errorCode(error) !== 'no-route') throw error
      const route = await pickModel(sessionId)
      if (route === null) return null
      return callHub(ctx, 'rename.generate', { sessionId, route })
    }
  }

  ctx.effect(() => ctx.contextMenus.register({
    id: 'dsh-hub-rename.session',
    target: 'session',
    order: 210,
    resolve(target) {
      const sessionId = target.sessionId
      return [{
        id: 'rename-from-conversation',
        label: t('menu.renameFromConversation'),
        icon: { key: MENU_ICON_KEY },
        failureLabel: t('failure.rename'),
        async run() {
          ctx.contextMenus.notify(t('notice.generating'))
          let result
          try {
            result = await generate(sessionId)
          } catch (error) {
            report(t('failure.generate'), error)
            return
          }
          if (result === null) {
            ctx.contextMenus.notify(t('notice.pickerClosed'))
            return
          }
          try {
            await applyTitle(sessionId, result.title)
          } catch (error) {
            report(t('failure.rename'), error)
            return
          }
          ctx.contextMenus.notify(t('notice.renamed', { title: result.title }), true)
        },
      }]
    },
  }), 'dsh-hub rename: session menu')
}
