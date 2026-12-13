function mountGit(ctx, h, React, callHub) {
  const { useEffect, useState, useRef } = React;
  const NS = 'dshHubGit';
  const zh = {
    title: 'Git 分支', menu: 'Git 分支', open: '打开 Git 分支面板', refresh: '刷新', current: '当前分支', upstream: '跟踪远端',
    choose: '切换分支', create: '新建分支', name: '分支名', base: '起点分支', apply: '执行',
    fetch: '拉取远端更新', unavailable: '当前目录尚未关联 Git 仓库。', owner: '旧版 Git 分支切换器正在运行，DSH Center 已暂停 Git 功能。请在 DSH 插件管理器停用旧插件后重载。',
    error: '操作失败', confirm: '工作区有未提交更改。继续切换？', workspace: '工作区', newSession: '在此工作区新建会话',
    chip: '切换分支', search: '筛选分支', detached: '游离 HEAD', changed: '项更改', cancel: '取消', remoteTag: '远端',
    commit: '提交', commitPush: '提交并推送', commitActions: '选择提交方式', commitMessage: '提交说明', stash: '暂存更改', stashMessage: '暂存说明', stashes: '暂存列表', applyStash: '应用', dropStash: '删除',
    merge: '合并分支', source: '来源分支', diff: '查看工作区差异', messageDiff: '消息差异', before: '消息前', after: '消息后', close: '关闭',
    branches: '分支', localBranches: '本地分支', remoteBranches: '远端分支', noBranches: '暂无匹配的分支',
    noUpstream: '待设置远端跟踪', clean: '工作区干净', cleanHint: '文件改动会显示在这里。', loading: '正在读取仓库…', working: '正在处理…',
    views: 'Git 视图', changedFiles: '改动文件', selectAll: '全选', select: '选择', selected: '已选择', filesUnit: '个文件',
     selectFile: '选择文件查看差异', selectFileHint: '从左侧改动列表中选择一个文件，查看其工作区差异。',
    workingDiff: '工作区差异', emptyDiff: '暂无差异内容', emptyDiffHint: '此处展示已跟踪文件相对 HEAD 的改动；新增文件可在左侧选择并提交。',
    commitModel: '提交说明模型', followSession: '跟随会话', followDefault: '跟随默认模型', generate: '自动生成', regenerate: '重新生成', generating: '生成中…', commitLanguage: 'zh',
    commitPlaceholder: '描述这次改动…', pushOnly: '推送已有提交', selectionHint: '已有暂存内容与勾选文件一起提交；空选时仅提交已有暂存内容。',
    untracked: '新增文件', modified: '已修改', mergeInto: '合并到', abortMerge: '终止合并', mergeActions: '合并操作',
    messageLabel: '消息', selectMessage: '选择一条消息查看差异', messageHint: '对照消息执行前后的工作区内容。',
    emptyMessages: '暂无消息差异', emptyMessagesHint: '会话执行产生的消息差异会显示在这里。',
    emptyStashes: '暂无暂存记录', emptyStashesHint: '在工作区暂存更改后，可在这里应用或删除。',
    done_checkout: '已切换分支', done_create: '已创建并切换分支', done_fetch: '已获取远端更新', done_commit: '已提交', done_push: '已完成推送',
    done_stash: '已暂存更改', done_stashApply: '已应用暂存', done_stashDrop: '已删除暂存', done_merge: '已完成合并', done_mergeAbort: '已终止合并',
  };
  const en = {
    title: 'Git branches', menu: 'Git branches', open: 'Open Git branch panel', refresh: 'Refresh', current: 'Current branch', upstream: 'Upstream',
    choose: 'Switch branch', create: 'Create branch', name: 'Branch name', base: 'Base branch', apply: 'Apply',
    fetch: 'Fetch updates', unavailable: 'This directory is not a Git repository.', owner: 'The legacy Git branch switcher is active, so DSH Center Git is paused. Disable the legacy plugin in DSH Plugin Manager, then reload.',
    error: 'Operation failed', confirm: 'The workspace has uncommitted changes. Continue switching?', workspace: 'Workspace', newSession: 'Start a session in this workspace',
    chip: 'Switch branch', search: 'Filter branches', detached: 'Detached HEAD', changed: 'changed', cancel: 'Cancel', remoteTag: 'remote',
    commit: 'Commit', commitPush: 'Commit and push', commitActions: 'Choose commit action', commitMessage: 'Commit message', stash: 'Stash changes', stashMessage: 'Stash message', stashes: 'Stashes', applyStash: 'Apply', dropStash: 'Drop',
    merge: 'Merge branch', source: 'Source branch', diff: 'View working tree diff', messageDiff: 'Message diff', before: 'Before message', after: 'After message', close: 'Close',
    branches: 'Branches', localBranches: 'Local branches', remoteBranches: 'Remote branches', noBranches: 'No matching branches',
    noUpstream: 'Upstream pending', clean: 'Working tree clean', cleanHint: 'File changes will appear here.', loading: 'Loading repository…', working: 'Working…',
    views: 'Git views', changedFiles: 'Changed files', selectAll: 'Select all', select: 'Select', selected: 'Selected', filesUnit: 'files',
     selectFile: 'Select a file to view its diff', selectFileHint: 'Choose a changed file from the list to view its working tree diff.',
    workingDiff: 'Working tree diff', emptyDiff: 'No diff content', emptyDiffHint: 'Tracked changes against HEAD appear here. Select new files in the list to include them in your commit.',
    commitModel: 'Commit message model', followSession: 'Follow session', followDefault: 'Follow default model', generate: 'Auto-generate', regenerate: 'Regenerate', generating: 'Generating…', commitLanguage: 'en',
    commitPlaceholder: 'Describe this change…', pushOnly: 'Push existing commits', selectionHint: 'Existing staged content joins the selected files in this commit. An empty selection commits only staged content.',
    untracked: 'New file', modified: 'Modified', mergeInto: 'Merge into', abortMerge: 'Abort merge', mergeActions: 'Merge actions',
    messageLabel: 'Message', selectMessage: 'Select a message to view its diff', messageHint: 'Compare the working tree before and after a message.',
    emptyMessages: 'No message diffs yet', emptyMessagesHint: 'Message diffs from this session will appear here.',
    emptyStashes: 'No stashes yet', emptyStashesHint: 'Stash changes in the working tree to apply or drop them here.',
    done_checkout: 'Branch switched', done_create: 'Branch created and checked out', done_fetch: 'Remote updates fetched', done_commit: 'Committed', done_push: 'Push completed',
    done_stash: 'Changes stashed', done_stashApply: 'Stash applied', done_stashDrop: 'Stash dropped', done_merge: 'Merge completed', done_mergeAbort: 'Merge aborted',
  };
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-hub git: locale');
  const t = ctx.locale.bind(NS);
  let startWorkspaceSession;
  ctx.inject(['uiWorkspace'], (scope) => { startWorkspaceSession = (workspaceId) => scope.uiWorkspace.startSession(workspaceId); });
  const root = { workspaceId: null, sessionId: null };
  const Panel = createGitPanel(ctx, h, React, callHub, t, () => startWorkspaceSession);
  const STYLE_ID = 'dsh-hub-git-styles';
  const CSS = [
    '.dhg{display:inline-flex;min-width:0}',
    '.dhg-chip{display:inline-flex;align-items:center;gap:.3rem;max-width:10rem;height:1.75rem;padding:0 .45rem;color:var(--dsw-alias-label-secondary);background:transparent;border:1px solid transparent;border-radius:.5rem;cursor:pointer;font:inherit;font-size:.8125rem;line-height:1}',
    '.dhg-chip:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
    '.dhg-chip[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}',
    '.dhg-chip:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:1px}',
    '.dhg-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dhg-dot{width:.375rem;height:.375rem;border-radius:50%;background:var(--dsw-alias-state-warn-label);flex:none}',
    '.dhg-menu{position:fixed;z-index:60;pointer-events:auto;display:flex;flex-direction:column;gap:.5rem;overflow:hidden;padding:.6rem;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:.65rem;box-shadow:0 10px 28px rgba(0,0,0,.18);font-size:.8125rem}',
    '.dhg-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}',
    '.dhg-empty{margin:0;color:var(--dsw-alias-label-secondary)}',
    '.dhg-head-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
    '.dhg-input{box-sizing:border-box;min-width:0;width:100%;padding:.35rem .5rem;color:inherit;background:var(--dsw-alias-bg-module-platform);border:1px solid var(--dsw-alias-border-l2);border-radius:.4rem;font:inherit;font-size:.8125rem}',
    '.dhg-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary)}',
    '.dhg-list{display:grid;gap:.1rem;align-content:start;flex:1 1 auto;min-height:6rem;overflow:auto;padding:.1rem}',
    '.dhg-row{display:flex;align-items:center;gap:.35rem;width:100%;padding:.3rem .4rem;color:inherit;background:transparent;border:0;border-radius:.4rem;cursor:pointer;font:inherit;font-size:.8125rem;text-align:start}',
    '.dhg-row:hover{background:var(--dsw-alias-interactive-bg-hover)}',
    '.dhg-row:disabled{opacity:.55;cursor:default}',
    '.dhg-row-mark{width:.9rem;flex:none;color:var(--dsw-alias-state-business-primary)}',
    '.dhg-row-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dhg-row-tag{margin-inline-start:auto;flex:none;font-size:.75rem;color:var(--dsw-alias-label-secondary)}',
    '.dhg-create{display:flex;align-items:center;gap:.4rem}',
    '.dhg-btn{padding:.3rem .55rem;color:inherit;background:var(--dsw-alias-bg-module-platform);border:1px solid var(--dsw-alias-border-l2);border-radius:.4rem;cursor:pointer;font:inherit;font-size:.8125rem;white-space:nowrap}',
    '.dhg-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
    '.dhg-btn:disabled{opacity:.55;cursor:default}',
    '.dhg-btn-primary{color:var(--dsw-alias-label-primary-inverted);background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill)}',
    '.dhg-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}',
    '.dhg-confirm{display:grid;gap:.45rem}',
    '.dhg-confirm-text{margin:0;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
    '.dhg-actions{display:flex;justify-content:flex-end;gap:.4rem}',
    '.dhg-error{margin:0;color:var(--dsw-alias-state-error-primary)}',
  ].join('\n');
  function mountGitStyles() {
    const previous = document.getElementById(STYLE_ID);
    const node = document.createElement('style');
    node.id = STYLE_ID;
    node.textContent = CSS;
    if (previous === null) document.head.appendChild(node);
    else previous.replaceWith(node);
    return () => { node.remove(); };
  }
  ctx.effect(() => mountGitStyles(), 'dsh-hub git: styles');

  function BranchGlyph() {
    return h('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('circle', { cx: 6, cy: 5, r: 2 }), h('circle', { cx: 18, cy: 19, r: 2 }), h('circle', { cx: 6, cy: 19, r: 2 }),
      h('path', { d: 'M6 7v10M18 17v-2a4 4 0 0 0-4-4H10a4 4 0 0 1-4-4' }));
  }

  let branchAnchor = null;
  const branchStore = {
    data: { sessionId: '', open: false, status: null, busy: false, error: '', query: '', name: '', dirty: null },
    listeners: new Set(),
  };
  function branchSet(patch) {
    branchStore.data = Object.assign({}, branchStore.data, patch);
    branchStore.listeners.forEach((listener) => listener());
  }
  function branchSubscribe(listener) {
    branchStore.listeners.add(listener);
    return () => { branchStore.listeners.delete(listener); };
  }
  function branchGet() { return branchStore.data; }
  function useBranch() {
    const [snapshot, setSnapshot] = useState(branchGet);
    useEffect(() => branchSubscribe(() => setSnapshot(branchGet())), []);
    return snapshot;
  }
  async function loadBranchStatus(sessionId) {
    try {
      const status = await callHub(ctx, 'git.status', { sessionId });
      if (branchStore.data.sessionId === sessionId) branchSet({ status });
    } catch {
      if (branchStore.data.sessionId === sessionId) branchSet({ status: null });
    }
  }
  async function runBranch(action, data) {
    const sessionId = branchStore.data.sessionId;
    branchSet({ busy: true, error: '' });
    try {
      const result = await callHub(ctx, 'git.' + action, Object.assign({ sessionId }, data));
      if (branchStore.data.sessionId !== sessionId) return;
      if (result.requireConfirm) { branchSet({ busy: false, dirty: { action, data, files: result.dirtyFiles } }); return; }
      const status = result.repository === true ? result : await callHub(ctx, 'git.status', { sessionId });
      branchSet({ status, busy: false, dirty: null, open: false, query: '', name: '' });
    } catch (failure) {
      branchSet({ busy: false, error: failure.message || t('error') });
    }
  }
  function ComposerBranch({ sessionId }) {
    const branch = useBranch();
    const trigger = useRef(null);
    useEffect(() => {
      branchAnchor = trigger.current;
      return () => { branchAnchor = null; };
    }, []);
    useEffect(() => {
      const id = String(sessionId ?? '');
      if (branchStore.data.sessionId === id) return;
      branchSet({ sessionId: id, open: false, status: null, busy: false, error: '', query: '', name: '', dirty: null });
      if (id) void loadBranchStatus(id);
    }, [sessionId]);
    const status = branch.status;
    const ready = status !== null && status.repository === true;
    const current = ready ? (status.current || t('detached')) : t('chip');
    const toggle = () => {
      const open = !branch.open;
      branchAnchor = trigger.current;
      branchSet({ open, error: '', query: '', name: '', dirty: null });
      if (open && branch.sessionId !== '') void loadBranchStatus(branch.sessionId);
    };
    return h('div', { className: 'dhg' },
      h('button', { ref: trigger, type: 'button', className: 'dhg-chip', 'aria-expanded': branch.open, title: t('chip') + ' · ' + (branch.error || current), onClick: toggle },
        h(BranchGlyph, null),
        h('span', { className: 'dhg-name' }, current),
        ready && status.dirtyLines > 0 ? h('span', { className: 'dhg-dot', title: status.dirtyLines + ' ' + t('changed') }) : null),
      h(BranchPopover, null));
  }
  function BranchPopover() {
    const branch = useBranch();
    const menu = useRef(null);
    const [frame, setFrame] = useState(0);
    const open = branch.open;
    useEffect(() => {
      if (!open) return;
      const measure = () => setFrame((value) => value + 1);
      window.addEventListener('resize', measure);
      window.addEventListener('scroll', measure, true);
      return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true); };
    }, [open]);
    useEffect(() => {
      if (!open) return;
      const onDown = (event) => {
        const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
        if (menu.current && path.includes(menu.current)) return;
        if (branchAnchor && path.includes(branchAnchor)) return;
        branchSet({ open: false });
      };
      const onKey = (event) => { if (event.key === 'Escape') branchSet({ open: false }); };
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
      return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [open]);
    useEffect(() => {
      if (!open) return;
      const node = menu.current && menu.current.querySelector('input');
      if (node) node.focus();
    }, [open]);
    useEffect(() => {
      const el = menu.current;
      if (!open || el === null || branchAnchor === null) return;
      const anchorRect = branchAnchor.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 16);
      const left = Math.max(8, Math.min(anchorRect.left, window.innerWidth - width - 8));
      const above = anchorRect.top - 8;
      const below = window.innerHeight - anchorRect.bottom - 8;
      const height = el.offsetHeight;
      const up = above >= height || above >= below;
      const maxHeight = Math.max(180, (up ? above : below) - 4);
      const top = up ? anchorRect.top - 8 - Math.min(height, maxHeight) : anchorRect.bottom + 8;
      el.style.width = width + 'px';
      el.style.maxHeight = maxHeight + 'px';
      el.style.left = left + 'px';
      el.style.top = Math.max(8, top) + 'px';
      el.style.visibility = 'visible';
      const painted = el.getBoundingClientRect();
      el.style.left = (left + (left - painted.left)) + 'px';
      el.style.top = (Number.parseFloat(el.style.top) + (Number.parseFloat(el.style.top) - painted.top)) + 'px';
    }, [open, frame, branch.status, branch.dirty]);
    if (!open) return null;
    const status = branch.status;
    if (status === null || status.repository !== true) {
      return h('div', { ref: menu, className: 'dhg-menu', role: 'dialog', style: { visibility: 'hidden' } },
        h('div', { className: 'dhg-head' },
          h('span', { className: 'dhg-head-text' }, t('current') + ' · ' + t('detached'))),
        h('p', { className: 'dhg-empty' }, '…'));
    }
    const busy = branch.busy;
    const error = branch.error;
    const dirty = branch.dirty;
    const query = branch.query;
    const name = branch.name;
    const keyword = query.trim().toLowerCase();
    const match = (item) => keyword === '' || item.name.toLowerCase().includes(keyword);
    const row = (item, remote) => h('button', {
      key: (remote ? 'r:' : 'l:') + item.name, type: 'button', className: 'dhg-row', disabled: busy,
      onClick: () => void runBranch('checkout', { branch: item.name }),
    },
      h('span', { className: 'dhg-row-mark', 'aria-hidden': true }, remote === false && item.current === true ? '✓' : ''),
      h('span', { className: 'dhg-row-name', title: item.name }, item.name),
      remote ? h('span', { className: 'dhg-row-tag' }, t('remoteTag')) : null);
    const body = dirty
      ? h('div', { className: 'dhg-confirm' },
        h('p', { className: 'dhg-confirm-text' }, `${t('confirm')} · ${dirty.files} ${t('changed')}`),
        h('div', { className: 'dhg-actions' },
          h('button', { type: 'button', className: 'dhg-btn', onClick: () => branchSet({ dirty: null }) }, t('cancel')),
          h('button', { type: 'button', className: 'dhg-btn dhg-btn-primary', disabled: busy, onClick: () => void runBranch(dirty.action, Object.assign({}, dirty.data, { confirmed: true })) }, t('apply'))))
      : [
        h('input', { key: 'search', className: 'dhg-input', placeholder: t('search'), value: query, onChange: (event) => branchSet({ query: event.target.value }) }),
        h('div', { key: 'list', className: 'dhg-list' },
          ...status.branches.filter(match).map((item) => row(item, false)),
          ...status.remoteBranches.filter(match).map((item) => row(item, true))),
        h('div', { key: 'create', className: 'dhg-create' },
          h('input', { className: 'dhg-input', placeholder: t('name'), value: name, onChange: (event) => branchSet({ name: event.target.value }), onKeyDown: (event) => { if (event.key === 'Enter' && name.trim() !== '' && status.current) void runBranch('create', { name: name.trim(), base: status.current }); } }),
          h('button', { type: 'button', className: 'dhg-btn dhg-btn-primary', disabled: busy || name.trim() === '' || !status.current, onClick: () => void runBranch('create', { name: name.trim(), base: status.current }) }, t('create'))),
      ];
    return h('div', {
      ref: menu, className: 'dhg-menu', role: 'dialog',
      style: { visibility: 'hidden' },
    },
      h('div', { className: 'dhg-head' },
        h('span', { className: 'dhg-head-text' }, t('current') + ' · ' + (status.current || t('detached'))),
        h('button', { type: 'button', className: 'dhg-btn', disabled: busy, onClick: () => void runBranch('fetch', {}) }, t('fetch'))),
      ...(Array.isArray(body) ? body : [body]),
      error ? h('p', { className: 'dhg-error', role: 'alert' }, error) : null);
  }

  ctx.effect(() => {
    let alive = true;
    void callHub(ctx, 'git.owner', {}).then((owner) => {
      if (!alive || !owner.active) return;
      ctx.slots.inject('conversation.input.left', () => ctx.slots.register({ name: 'conversation.input.left', id: 'dsh-hub-git-branch', order: 30, inject: (sessionId) => ({ sessionId: String(sessionId ?? '') }) }, (props) => h(ComposerBranch, props)));
      ctx.slots.inject('conversation.view', () => ctx.slots.register({ name: 'conversation.view', id: 'dsh-hub-git', order: 25, label: () => t('title'), inject: (sessionId) => ({ target: { sessionId: String(sessionId ?? '') } }) }, (props) => h(Panel, props)));
      ctx.inject(['contextMenus'], (scope) => {
        function GitDialog({ target, close }) {
          const dialog = useRef(null);
          useEffect(() => {
            const element = dialog.current;
            const previous = document.activeElement;
            element.showModal();
            return () => { if (element.open) element.close(); if (previous && typeof previous.focus === 'function') previous.focus(); };
          }, []);
          return h('dialog', { ref: dialog, className: 'mp-project-dialog', 'aria-modal': true, 'aria-labelledby': 'dsh-hub-git-dialog-title', style: { width: 'min(52rem, calc(100vw - 2rem))' }, onCancel: (event) => { event.preventDefault(); close(); } },
            h('header', { className: 'mp-project-dialog-head' },
              h('div', { className: 'mp-head' }, h('h2', { id: 'dsh-hub-git-dialog-title' }, t('workspace') + ': ' + target.title)),
              h('button', { className: 'mp-btn', type: 'button', onClick: close }, t('close'))),
            h('div', { className: 'mp-project-dialog-body' }, h(Panel, { target: { workspaceId: target.workspaceId } })));
        }
        scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'dsh-hub-git.workspace-overlay' }, function GitOverlay() {
          const [target, setTarget] = useState(null);
          useEffect(() => {
            const listener = (event) => { if (event.detail) setTarget(event.detail); };
            window.addEventListener('dsh-hub-git-open', listener);
            return () => window.removeEventListener('dsh-hub-git-open', listener);
          }, []);
          if (!target) return null;
          return h(GitDialog, { target, close: () => setTarget(null) });
        }));
      scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key: 'dsh-hub-git.workspace' }, function GitIcon() { return h('span', { 'aria-hidden': true }, '⑂'); }));
      scope.effect(() => scope.contextMenus.register({ id: 'dsh-hub-git.workspace', target: 'workspace', order: 252, resolve(workspace) {
        if (typeof workspace?.workspaceId !== 'string' || !workspace.workspaceId) return [];
        const captured = { workspaceId: workspace.workspaceId, title: workspace.displayTitle || workspace.workspaceId };
        return [{ id: 'open', label: t('menu'), icon: { key: 'dsh-hub-git.workspace' }, run: () => window.dispatchEvent(new CustomEvent('dsh-hub-git-open', { detail: captured })) }];
      } }), 'dsh-hub git: workspace menu');
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, 'dsh-hub git: owner arbitration');
}
