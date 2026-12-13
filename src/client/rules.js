/* Inserted into the existing ModuleLoader factory by scripts/build.mjs. */
function createRulesDraftStore() {
  const entries = new Map();
  const listeners = new Set();
  const keyOf = (target) => target.scope === 'global' ? 'global' : JSON.stringify(['project', target.workspaceId]);
  const initial = () => ({ content: '', base: '', revision: null, path: '', loaded: false, error: null, busy: null, notice: '' });
  const get = (target) => {
    const key = keyOf(target);
    if (!entries.has(key)) entries.set(key, initial());
    return entries.get(key);
  };
  const update = (target, patch) => {
    const value = { ...get(target), ...patch };
    entries.set(keyOf(target), value);
    listeners.forEach((notify) => notify());
    return value;
  };
  const dirty = (entry) => entry.content !== entry.base;
  const jobs = new Map();
  const begin = (target) => {
    const key = keyOf(target);
    jobs.get(key)?.abort();
    const controller = new AbortController();
    jobs.set(key, controller);
    return controller;
  };
  const current = (target, controller) => jobs.get(keyOf(target)) === controller && !controller.signal.aborted;
  const cancel = (target, owner) => {
    const key = keyOf(target);
    const controller = jobs.get(key);
    if (!controller || (owner && controller !== owner)) return false;
    controller.abort();
    jobs.delete(key);
    update(target, { busy: null });
    return true;
  };
  const finish = (target, controller) => {
    if (!current(target, controller)) return false;
    jobs.delete(keyOf(target));
    update(target, { busy: null });
    return true;
  };
  const discard = (target, notice) => update(target, { content: get(target).base, error: null, notice });
  return { get, update, keyOf, dirty, discard, begin, current, cancel, finish,
    hasDrafts: () => [...entries.values()].some((entry) => dirty(entry) || !!entry.busy),
    subscribe(notify) { listeners.add(notify); return () => listeners.delete(notify); } };
}

function reconcileRulesRead(entry, value, replace) {
  const retain = !replace && entry.content !== entry.base;
  return { content: retain ? entry.content : value.content, base: value.content, revision: value.revision, path: value.path,
    exists: value.exists, loaded: true, retained: retain };
}

function rulesErrorCode(error) {
  const code = typeof error?.code === 'string' ? error.code : String(error?.message || '').split(':', 1)[0];
  return /^[a-z][a-z0-9-]*$/.test(code) ? code : 'internal';
}

function rulesErrorSummaryKey(error) {
  const code = rulesErrorCode(error);
  return ({
    'revision-conflict': 'errConflict', 'workspace-unavailable': 'errWorkspace', 'target-unavailable': 'errTarget',
    'invalid-input': 'errInput', 'unknown-action': 'errInput', 'content-too-large': 'errLarge',
    timeout: 'errTimeout', aborted: 'errAbort', 'backup-failed': 'errBackup', 'write-failed': 'errWrite', internal: 'error',
  })[code] || 'error';
}

function mountRules(ctx, h, React, callHub) {
  const { useEffect, useRef, useState, useSyncExternalStore } = React;
  let editorSequence = 0;
  const NS = 'dshHubRules';
  const store = createRulesDraftStore();
  const zh = {
    nav: 'AGENTS.md', title: 'AGENTS.md 规则', global: '全局', project: '项目', scopeLabel: '作用范围', workspace: '当前项目', choose: '选择工作区…',
    empty: '尚无已登记工作区。请先在 DSH 中打开项目。', refresh: '刷新', loading: '读取中…', edit: '规则草稿',
    hint: '编辑后点击保存写入文件。',
    missing: '文件尚不存在，保存时创建。', draft: '有未保存的改动', retained: '已恢复此目标的内存草稿。',
    leave: '有未保存的改动。继续切换或关闭？草稿将保留在当前网页。',
    reload: '从文件载入', loaded: '已从文件载入。', reloadConfirm: '从文件载入会替换当前草稿。继续？',
    cancel: '放弃更改', discardConfirm: '放弃未保存的改动？', discarded: '已放弃未保存的改动。',
    save: '保存', saving: '正在保存…', saved: '已保存。', backup: '备份路径',
    recover: '草稿已保留。若文件已在别处变更，请先复制编辑框中的内容，再从文件载入。',
    error: '操作失败', close: '关闭', menu: 'AGENTS.md', dialog: '项目规则', path: '文件路径', workspacePath: '工作区路径',
    offline: '当前离线，草稿仍保留。', invalidRead: '返回的规则快照不完整，请重试。', technical: '查看错误详情',
    errConflict: '文件已在别处变更。', errWorkspace: '该工作区已移除或暂不可用。', errTarget: '目标文件或目录暂不可用。', errInput: '输入内容或目标参数有误。',
    errLarge: '规则正文超过大小限制，请缩减后重试。',
    errTimeout: '请求超时。', errAbort: '请求已取消。', errBackup: '备份未完成，原文件未覆盖。', errWrite: '写入未完成，请核对文件和备份。',
  };
  const en = {
    nav: 'AGENTS.md', title: 'AGENTS.md rules', global: 'Global', project: 'Project', scopeLabel: 'Scope', workspace: 'Current project', choose: 'Select a workspace…',
    empty: 'No registered workspaces. Open a project in DSH first.', refresh: 'Refresh', loading: 'Loading…', edit: 'Rules draft',
    hint: 'Select Save to write your edits to the file.',
    missing: 'The file does not exist yet. Saving creates it.', draft: 'Unsaved changes', retained: 'Restored this target’s in-memory draft.',
    leave: 'Continue switching or closing with unsaved changes? The draft stays on this page.',
    reload: 'Load from file', loaded: 'Loaded from file.', reloadConfirm: 'Loading from file replaces your draft. Continue?',
    cancel: 'Discard changes', discardConfirm: 'Discard unsaved changes?', discarded: 'Unsaved changes discarded.',
    save: 'Save', saving: 'Saving…', saved: 'Saved.', backup: 'Backup path',
    recover: 'Your draft is still here. If the file changed elsewhere, copy your edits before loading from file.',
    error: 'Operation failed', close: 'Close', menu: 'AGENTS.md', dialog: 'Project rules', path: 'File path', workspacePath: 'Workspace path',
    offline: 'Offline. Your draft is still here.', invalidRead: 'The returned rules snapshot is incomplete. Retry loading.', technical: 'Show error details',
    errConflict: 'The file changed elsewhere.', errWorkspace: 'This workspace was removed or is temporarily unavailable.', errTarget: 'The target file or directory is temporarily unavailable.', errInput: 'The content or target parameters are invalid.',
    errLarge: 'The rules text exceeds the size limit. Shorten it and retry.',
    errTimeout: 'The request timed out.', errAbort: 'The request was canceled.', errBackup: 'The backup could not be completed. The original file is intact.', errWrite: 'The write did not complete. Check the file and backup.',
  };
  const t = (key) => ctx.locale.bind(NS)(key);
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-hub rules: locale');
  // DSH Center mounts MCP's shared theme and controls before the rules panel.
  const css = `
.dhr :is(p,h3,pre){margin:0}
.dhr .dhr-path{overflow-wrap:anywhere;word-break:normal;white-space:pre-wrap}
.dhr .dhr-workspace-picker .mp-select{flex:1 1 12rem;width:auto;max-width:30rem}
.dhr .dhr-draft{display:block;min-height:clamp(11rem,36dvh,18rem);resize:vertical;padding:.55rem .7rem;font:var(--mp-fs)/1.6 var(--mp-mono)}
.dhr .dhr-actions>button:first-child{margin-inline-end:auto}
.dhr .mp-btn{max-width:100%;height:auto;min-height:2rem;white-space:normal;text-align:center;overflow-wrap:anywhere}
.dhr .dhr-editor-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:.25rem .75rem}
.dhr .dhr-status[data-tone=success]{color:var(--mp-success)}
.dhr .dhr-status[data-tone=warning]{color:var(--mp-warning)}
.dhr .dhr-status:empty{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`;
  function Styles() { return h('style', null, css); }
  function RulesIcon(props) {
    return h('svg', { width: props.size || 18, height: props.size || 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, 'aria-hidden': true },
      h('path', { d: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7' }));
  }
  function validSnapshot(value) {
    if (!value || typeof value.content !== 'string' || typeof value.revision !== 'string' || typeof value.path !== 'string') throw new Error(t('invalidRead'));
    return value;
  }
  function errorSummary(error) { return t(rulesErrorSummaryKey(error)); }
  function Failure({ error, hasDraft }) {
    return h('div', { role: 'alert', className: 'mp-alert' },
      h('strong', null, t('error')), h('p', null, errorSummary(error)), hasDraft ? h('p', null, t('recover')) : null,
      error.details?.path ? h('p', { className: 'dhr-path' }, t('path') + ': ' + error.details.path) : null,
      error.details?.backupPath ? h('p', { className: 'dhr-path' }, t('backup') + ': ' + error.details.backupPath) : null,
      h('details', null, h('summary', null, t('technical')), h('pre', null, 'code: ' + rulesErrorCode(error) + '\n' + String(error.message || error))));
  }
  function Editor({ target, registerGuard }) {
    const key = store.keyOf(target);
    const instanceId = useRef(null);
    if (instanceId.current === null) instanceId.current = 'dhr-' + (++editorSequence);
    const entry = useSyncExternalStore(store.subscribe, () => store.get(target));
    const request = useRef(null);
    const [offline, setOffline] = useState(typeof navigator !== 'undefined' && navigator.onLine === false);
    const draftFocus = useRef(null);
    const mounted = useRef(false);
    const latest = () => store.get(target);
    const cancelRequest = () => {
      if (request.current) store.cancel(target, request.current);
      request.current = null;
    };
    const leave = () => {
      const value = latest();
      if (value.busy === 'save') return false;
      if (store.dirty(value) && !window.confirm(t('leave'))) return false;
      cancelRequest();
      return true;
    };
    // Every operation owns a controller; only its current owner may publish a result.
    const run = async (busy, action) => {
      cancelRequest();
      const controller = store.begin(target);
      request.current = controller;
      store.update(target, { busy, error: null, notice: '', detail: '' });
      const current = () => mounted.current && request.current === controller && store.current(target, controller);
      try {
        const patch = await action(controller.signal);
        if (current() && patch) store.update(target, patch);
      } catch (error) {
        if (current()) store.update(target, { error });
      } finally {
        if (request.current === controller) {
          request.current = null;
          store.finish(target, controller);
        }
      }
    };
    const load = (replace) => run('read', async (signal) => {
      const value = validSnapshot(await callHub(ctx, 'rules.read', target, signal));
      const patch = reconcileRulesRead(latest(), value, replace);
      return { ...patch, notice: patch.retained ? t('retained') : replace ? t('loaded') : '' };
    });
    useEffect(() => {
      mounted.current = true;
      const updateNetwork = () => setOffline(navigator.onLine === false);
      window.addEventListener('online', updateNetwork);
      window.addEventListener('offline', updateNetwork);
      return () => {
        mounted.current = false;
        cancelRequest();
        window.removeEventListener('online', updateNetwork);
        window.removeEventListener('offline', updateNetwork);
      };
    }, [key]);
    useEffect(() => {
      const value = latest();
      if (!value.loaded && !value.busy && !value.error) void load(false);
    }, [key, entry.loaded, entry.busy, entry.error]);
    useEffect(() => registerGuard ? registerGuard(leave) : undefined);
    const edit = (content) => {
      if (!latest().loaded || latest().busy) return;
      store.update(target, { content, notice: '', detail: '', error: null });
    };
    const discard = () => {
      if (latest().busy || !store.dirty(latest()) || !window.confirm(t('discardConfirm'))) return;
      store.discard(target, t('discarded'));
      draftFocus.current?.focus();
    };
    const save = () => {
      const draft = latest();
      if (draft.busy || !draft.loaded || (!store.dirty(draft) && draft.exists)) return;
      void run('save', async (signal) => {
        const value = validSnapshot(await callHub(ctx, 'rules.save', { ...target, content: draft.content, expectedRevision: draft.revision }, signal));
        return { content: value.content, base: value.content, revision: value.revision, path: value.path, exists: true, loaded: true,
          notice: t('saved'), detail: value.backupPath ? t('backup') + ': ' + value.backupPath : '' };
      });
    };
    const button = (label, onClick, disabled, variant) => h('button', { type: 'button', className: variant ? 'mp-btn ' + variant : 'mp-btn', onClick, disabled: !!disabled }, t(label));
    const dirty = store.dirty(entry);
    const notice = entry.notice;
    const detail = dirty ? notice : entry.detail;
    const status = entry.busy ? t(entry.busy === 'save' ? 'saving' : 'loading') : dirty ? t('draft') : notice;
    const tone = entry.busy ? undefined : dirty ? 'warning' : notice === t('saved') ? 'success' : undefined;
    return h('section', { className: 'mp-panel', 'aria-label': t('edit'), 'aria-busy': !!entry.busy },
      entry.path ? h('div', { className: 'mp-file' }, h('span', null, t('path') + ':'), h('code', { className: 'mp-path dhr-path' }, entry.path)) : null,
      entry.loaded && !entry.exists ? h('p', { className: 'mp-note' }, t('missing')) : null,
      offline ? h('p', { role: 'status', className: 'mp-warn' }, t('offline')) : null,
      entry.error ? h(Failure, { error: entry.error, hasDraft: dirty }) : null,
      h('div', { className: 'dhr-editor-head' }, h('label', { className: 'mp-card-title', htmlFor: instanceId.current }, t('edit')),
        h('span', { role: 'status', 'aria-live': 'polite', className: 'mp-note dhr-status', 'data-tone': tone }, status || null)),
      h('textarea', { className: 'mp-control dhr-draft', id: instanceId.current, ref: draftFocus, value: entry.content, spellCheck: false,
        onChange: (event) => edit(event.target.value), readOnly: !entry.loaded || !!entry.busy }),
      h('div', { className: 'mp-actions dhr-actions' },
        button('reload', () => { if (!store.dirty(latest()) || window.confirm(t('reloadConfirm'))) void load(true); }, entry.busy || offline),
        button('cancel', discard, entry.busy || !dirty),
        button('save', save, entry.busy || offline || !entry.loaded || (!dirty && entry.exists), 'primary')),
      detail ? h('p', { className: 'mp-note dhr-path' }, detail) : null);
  }
  function Settings() {
    const [scope, setScope] = useState('global');
    const [workspaceId, setWorkspaceId] = useState('');
    const [workspaces, setWorkspaces] = useState(null);
    const [error, setError] = useState(null);
    const guard = useRef(null);
    const registerGuard = (next) => { guard.current = next; return () => { if (guard.current === next) guard.current = null; }; };
    const permitted = () => !guard.current || guard.current();
    const refreshController = useRef(null);
    const refresh = async () => {
      refreshController.current?.abort();
      const controller = new AbortController();
      refreshController.current = controller;
      try {
        const value = await callHub(ctx, 'workspace.list', {}, controller.signal);
        if (!controller.signal.aborted) { setWorkspaces(Array.isArray(value.workspaces) ? value.workspaces : []); setError(null); }
      } catch (failure) { if (!controller.signal.aborted) setError(failure); }
    };
    useEffect(() => { void refresh(); return () => refreshController.current?.abort(); }, []);
    const selected = workspaces?.find((item) => item.id === workspaceId);
    return h('div', { className: 'mp-root dhr' }, h(Styles),
      h('header', { className: 'mp-head' }, h('h2', null, t('title')), h('p', null, t('hint'))),
      h('div', { className: 'mp-bar' }, h('span', { className: 'mp-card-title' }, t('scopeLabel')), h('div', { className: 'mp-seg', role: 'group', 'aria-label': t('scopeLabel') },
        ['global', 'project'].map((next) => h('button', { key: next, className: scope === next ? 'on' : undefined, type: 'button', 'aria-pressed': scope === next, onClick: () => { if (scope !== next && permitted()) setScope(next); } }, t(next))))),
      scope === 'project' ? h('div', { className: 'mp-panel' },
        h('div', { className: 'mp-dirfieldset' }, h('label', { htmlFor: 'dhr-workspace' }, t('workspace')),
          h('div', { className: 'mp-row dhr-workspace-picker' }, h('select', { className: 'mp-select', id: 'dhr-workspace', value: workspaceId, onChange: (event) => { if (permitted()) setWorkspaceId(event.target.value); } },
            h('option', { value: '' }, t('choose')), (workspaces ?? []).map((item) => h('option', { key: item.id, value: item.id }, (item.title || item.id) + ' · ' + item.path))),
            h('button', { className: 'mp-btn', type: 'button', onClick: refresh }, t('refresh')))),
        error ? h(Failure, { error }) : null,
        !error && !workspaces?.length ? h('p', { className: 'mp-empty', role: 'status' }, t(workspaces === null ? 'loading' : 'empty')) : null,
        selected ? h('div', { className: 'mp-file' }, h('span', null, t('workspacePath') + ':'), h('code', { className: 'mp-path dhr-path' }, selected.path)) : null) : null,
      scope === 'global' || selected ? h(Editor, { key: scope === 'global' ? 'global' : workspaceId, target: scope === 'global' ? { scope: 'global' } : { scope: 'project', workspaceId }, registerGuard }) : null);
  }
  let opened = null;
  let overlayGuard = null;
  const overlayListeners = new Set();
  const publish = (next) => { opened = next; overlayListeners.forEach((notify) => notify()); };
  const setOpened = (next) => { if (overlayGuard && !overlayGuard()) return; publish(next); };
  function Overlay() {
    const target = useSyncExternalStore((notify) => { overlayListeners.add(notify); return () => overlayListeners.delete(notify); }, () => opened);
    return target ? h(Dialog, { key: target.workspaceId, target }) : null;
  }
  function Dialog({ target }) {
    const dialog = useRef(null);
    const guard = useRef(null);
    const [workspace, setWorkspace] = useState(null);
    const [error, setError] = useState(null);
    const close = () => setOpened(null);
    useEffect(() => {
      const element = dialog.current;
      const previous = document.activeElement;
      element.showModal();
      const controller = new AbortController();
      callHub(ctx, 'workspace.list', {}, controller.signal).then((value) => {
        if (controller.signal.aborted) return;
        const match = value.workspaces?.find((item) => item.id === target.workspaceId);
        if (match) setWorkspace(match); else setError(new Error(t('empty')));
      }).catch((failure) => { if (!controller.signal.aborted) setError(failure); });
      return () => { controller.abort(); if (element.open) element.close(); previous?.focus?.(); };
    }, []);
    const registerGuard = (next) => {
      guard.current = next;
      overlayGuard = next;
      return () => { if (overlayGuard === next) overlayGuard = null; if (guard.current === next) guard.current = null; };
    };
    return h('dialog', { ref: dialog, className: 'mp-project-dialog dhr', 'aria-modal': true, 'aria-labelledby': 'dhr-dialog-title', onCancel: (event) => { event.preventDefault(); close(); } },
      h(Styles), h('header', { className: 'mp-project-dialog-head' },
        h('div', { className: 'mp-head' }, h('h2', { id: 'dhr-dialog-title' }, t('dialog') + ' · ' + (workspace?.title || target.displayTitle || target.workspaceId)),
          workspace ? h('p', { className: 'mp-path dhr-path' }, t('workspacePath') + ': ' + workspace.path) : null),
        h('button', { className: 'mp-btn', type: 'button', onClick: close, autoFocus: true }, t('close'))),
      h('div', { className: 'mp-project-dialog-body mp-root' },
        h('p', { className: 'mp-note' }, t('hint')),
        error ? h(Failure, { error }) : null,
        h(Editor, { target: { scope: 'project', workspaceId: target.workspaceId }, registerGuard })));
  }
  ctx.effect(() => {
    if (typeof window.addEventListener !== 'function') return;
    const beforeUnload = (event) => { if (store.hasDrafts()) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', beforeUnload);
    return () => { if (typeof window.removeEventListener === 'function') window.removeEventListener('beforeunload', beforeUnload); };
  }, 'dsh-hub rules: protect drafts');
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-hub-rules', order: 20, label: () => t('nav') }, Settings));
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'dsh-hub-rules', order: 20 }, RulesIcon));
  ctx.inject(['contextMenus'], (scope) => {
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'dsh-hub-rules.workspace-dialog' }, Overlay));
    scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key: 'dsh-hub-rules.workspace' }, RulesIcon));
    scope.effect(() => scope.contextMenus.register({ id: 'dsh-hub-rules.workspace', target: 'workspace', order: 251,
      resolve(workspace) {
        if (typeof workspace?.workspaceId !== 'string' || !workspace.workspaceId) return [];
        const captured = { workspaceId: workspace.workspaceId, displayTitle: workspace.displayTitle };
        return [{ id: 'manage', label: t('menu'), icon: { key: 'dsh-hub-rules.workspace' }, run: () => setOpened(captured) }];
      },
    }), 'dsh-hub rules: workspace menu');
  });
}
