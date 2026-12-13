/* Inserted into the existing ModuleLoader factory by scripts/build.mjs. */
function mountSkills(ctx, h, React, callHub) {
  const { useEffect, useRef, useState, useSyncExternalStore } = React;
  const NS = 'dshHubSkills';
  const zh = {
    installDirectory: '安装目录', directorySaved: '安装目录已保存，新建和安装将沿用此选择。',
    nav: '技能', title: '技能管理',
    hint: '全局技能对每个项目生效；项目技能只属于当前工作区。改动会在宿主刷新技能后生效。',
    scopeLabel: '作用范围', global: '全局', project: '项目',
    workspace: '当前项目', choose: '选择工作区…', refresh: '刷新',
    workspacePath: '工作区路径', path: '文件路径', root: '根目录',
    search: '搜索技能…', filterLabel: '状态',
    filterAll: '全部状态', filterEnabled: '已启用', filterDisabled: '已停用', filterValid: '合法', filterInvalid: '损坏',
    listLabel: '技能列表', editorLabel: '技能正文',
    create: '新建技能', createAction: '创建', creating: '正在创建…', created: '技能已创建。', createInto: '保存位置',
    name: '名称', desc: '简介', body: '正文（Markdown）',
    namePlaceholder: 'my-skill', namePatternTitle: '名称由小写字母或数字组成，可用单连字符分隔。',
    descPlaceholder: '一句话说明这个技能的用途', bodyPlaceholder: '在这里写完整的技能正文…',
    save: '保存', saving: '正在保存…', saved: '已保存。',
    cancel: '取消', discard: '放弃更改', discardConfirm: '放弃未保存的改动？', discarded: '已放弃未保存的改动。',
    draft: '有未保存的改动', leave: '有未保存的改动。继续切换或关闭将放弃草稿。',
    enable: '启用', disable: '停用',
    enabledChip: '已启用', disabledChip: '已停用', validChip: '合法', invalidChip: '损坏',
    modelOn: '模型可调用', modelOff: '模型调用已关', userOn: '用户可调用', userOff: '用户调用已关',
    invalidHint: '这个技能文件解析失败。可在下方修复正文后保存，或直接删除。',
    invalidToggleHint: '先修复此技能，再进行启停。',
    draftToggleHint: '先保存或放弃草稿，再启停此技能。',
    diagnostic: '诊断信息',
    items: '{count} 项', loading: '加载中…',
    empty: '尚无技能。点击「新建技能」创建第一个。',
    emptyFiltered: '没有匹配的技能。',
    emptyEditor: '在列表中选择技能，即可查看与编辑正文。',
    noWorkspaces: '尚无已登记工作区。请先在 DSH 中打开项目。',
    pickWorkspace: '选择工作区后，即可管理这里的项目技能。',
    open: '查看与编辑',
    remove: '删除', removeConfirm: '删除技能「{name}」？目录式技能会连同资源文件一并移除。', removed: '技能已删除。',
    toggledOn: '技能已启用。', toggledOff: '技能已停用。',
    error: '操作失败', technical: '查看错误详情',
    close: '关闭', menu: '技能管理', dialog: '项目技能',
    local: '本地技能', discover: '发现技能', sourceLabel: '技能来源', clawhub: 'ClawHub 热榜', skillsSh: 'skills.sh', github: 'GitHub 仓库',
    discoverHint: '浏览热门技能、搜索市场或从公开 GitHub 仓库安装完整技能资源。',
    onlineQuery: '搜索在线技能…', repository: '仓库地址', repositoryPlaceholder: 'owner/repo 或 https://github.com/owner/repo',
    browse: '浏览仓库', searchAction: '搜索', more: '加载更多', discoverEmpty: '暂无匹配技能，可调整搜索词或切换来源。',
    searchHint: '输入关键词搜索 skills.sh 技能市场。', repositoryHint: '输入仓库地址，浏览其中的技能。', previewHint: '选择技能，查看正文与资源文件后安装。',
    preview: '技能预览', source: '来源', files: '资源文件', install: '安装技能', installing: '正在下载并安装…', installed: '技能已安装。可在「本地技能」中查看与管理。',
    installedChip: '已安装', destination: '安装到', viewLocal: '查看本地技能', downloads: '次下载', installs: '次安装',
  };
  const en = {
    installDirectory: 'Installation directory', directorySaved: 'Installation directory saved for new and installed skills.',
    nav: 'Skills', title: 'Skills',
    hint: 'Global skills apply to every project; project skills belong to the current workspace. Changes apply when the host reloads skills.',
    scopeLabel: 'Scope', global: 'Global', project: 'Project',
    workspace: 'Current project', choose: 'Select a workspace…', refresh: 'Refresh',
    workspacePath: 'Workspace path', path: 'File path', root: 'Root',
    search: 'Search skills…', filterLabel: 'Status',
    filterAll: 'All statuses', filterEnabled: 'Enabled', filterDisabled: 'Disabled', filterValid: 'Valid', filterInvalid: 'Broken',
    listLabel: 'Skill list', editorLabel: 'Skill body',
    create: 'New skill', createAction: 'Create', creating: 'Creating…', created: 'Skill created.', createInto: 'Saved under',
    name: 'Name', desc: 'Description', body: 'Body (Markdown)',
    namePlaceholder: 'my-skill', namePatternTitle: 'Lowercase letters and digits, joined by single hyphens.',
    descPlaceholder: 'One line describing what this skill does', bodyPlaceholder: 'Write the full skill body here…',
    save: 'Save', saving: 'Saving…', saved: 'Saved.',
    cancel: 'Cancel', discard: 'Discard changes', discardConfirm: 'Discard unsaved changes?', discarded: 'Unsaved changes discarded.',
    draft: 'Unsaved changes', leave: 'Unsaved changes. Switching or closing will discard the draft.',
    enable: 'Enable', disable: 'Disable',
    enabledChip: 'Enabled', disabledChip: 'Disabled', validChip: 'Valid', invalidChip: 'Broken',
    modelOn: 'Model-invocable', modelOff: 'Model invocation off', userOn: 'User-invocable', userOff: 'User invocation off',
    invalidHint: 'This skill file failed to parse. Fix the body below and save, or delete the skill.',
    invalidToggleHint: 'Fix this skill before toggling it.',
    draftToggleHint: 'Save or discard the draft before toggling this skill.',
    diagnostic: 'Diagnostic details',
    items: '{count} shown', loading: 'Loading…',
    empty: 'No skills yet. Create the first one with “New skill”.',
    emptyFiltered: 'No matching skills.',
    emptyEditor: 'Select a skill in the list to view and edit its body.',
    noWorkspaces: 'No registered workspaces. Open a project in DSH first.',
    pickWorkspace: 'Select a workspace to manage its project skills.',
    open: 'View and edit',
    remove: 'Delete', removeConfirm: 'Delete skill “{name}”? Directory skills are removed together with their resource files.', removed: 'Skill deleted.',
    toggledOn: 'Skill enabled.', toggledOff: 'Skill disabled.',
    error: 'Operation failed', technical: 'Show error details',
    close: 'Close', menu: 'Manage skills', dialog: 'Project skills',
    local: 'Local skills', discover: 'Discover skills', sourceLabel: 'Skill source', clawhub: 'ClawHub popular', skillsSh: 'skills.sh', github: 'GitHub repository',
    discoverHint: 'Browse popular skills, search the marketplace, or install complete skills from public GitHub repositories.',
    onlineQuery: 'Search online skills…', repository: 'Repository URL', repositoryPlaceholder: 'owner/repo or https://github.com/owner/repo',
    browse: 'Browse repository', searchAction: 'Search', more: 'Load more', discoverEmpty: 'No matching skills. Try another query or source.',
    searchHint: 'Enter a keyword to search skills.sh.', repositoryHint: 'Enter a repository URL to browse its skills.', previewHint: 'Select a skill to review its instructions and resource files before installing.',
    preview: 'Skill preview', source: 'Source', files: 'Resource files', install: 'Install skill', installing: 'Downloading and installing…', installed: 'Skill installed. Open Local skills to view and manage it.',
    installedChip: 'Installed', destination: 'Install to', viewLocal: 'View local skills', downloads: 'downloads', installs: 'installs',
  };
  const format = (text, params) => params === undefined ? text
    : text.replace(/\{(\w+)\}/g, (match, key) => params[key] === undefined ? '' : String(params[key]));
  const t = (key, params) => format(ctx.locale.bind(NS)(key), params);
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-hub skills: locale');
  // DSH Center mounts MCP's shared theme and controls before this panel; only layout additions live here.
  const css = `
.dhs{container-type:inline-size;display:flex;flex-direction:column;gap:1rem;font-size:var(--mp-fs);line-height:1.5;color:var(--mp-body);min-width:0;max-width:100%}
.dhs .dhs-search{width:auto;flex:1 1 12rem;max-width:22rem;min-width:9rem}
.dhs .dhs-filter{width:auto;flex:0 1 auto;min-width:7rem;max-width:13rem}
.dhs .dhs-picker .mp-select{flex:1 1 12rem;width:auto;max-width:30rem}
.dhs .dhs-body{display:grid;grid-template-columns:minmax(15rem,32%) minmax(0,1fr);gap:.875rem;align-items:start}
.dhs .dhs-list{display:flex;flex-direction:column;gap:.5rem;min-width:0}
.dhs .dhs-list .mp-list{min-width:0}
.dhs .dhs-editor-col{display:flex;flex-direction:column;gap:.875rem;min-width:0}
.dhs .dhs-row{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;padding:.45rem .55rem;border-top:1px solid var(--mp-border);min-width:0;transition:background-color .12s ease-in-out}
.dhs .dhs-row:first-child{border-top:0}
.dhs .dhs-row:hover{background:var(--mp-hover-bg)}
.dhs .dhs-row.on{background:var(--mp-active-bg)}
.dhs .dhs-row.on .dhs-row-name{color:var(--mp-primary)}
.dhs .dhs-row-main{display:flex;flex-direction:column;gap:.1rem;flex:1 1 9rem;min-width:0;margin:0;padding:0;border:0;border-radius:var(--mp-radius-sm);background:none;font:inherit;color:inherit;text-align:start;cursor:pointer}
.dhs .dhs-row-main:focus-visible{outline:0;box-shadow:var(--mp-focus-ring)}
.dhs .dhs-row-name{font-family:var(--mp-mono);font-size:var(--mp-fs);font-weight:600;line-height:1.4;color:var(--mp-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dhs .dhs-row-desc{font-size:var(--mp-fs-xs);line-height:1.5;color:var(--mp-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dhs .dhs-chips{display:flex;align-items:center;gap:.3rem;flex:none;flex-wrap:wrap}
.dhs .dhs-acts{display:flex;align-items:center;gap:.3rem;flex:none;margin-left:auto}
.dhs .dhs-text{display:block;width:100%;min-height:8rem;resize:vertical;font:var(--mp-fs-sm)/1.6 var(--mp-mono)}
.dhs .dhs-text.main{min-height:clamp(11rem,36dvh,20rem);padding:.55rem .7rem;font-size:var(--mp-fs)}
.dhs .dhs-editor-head{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:.25rem .75rem}
.dhs .dhs-status[data-tone=success]{color:var(--mp-success)}
.dhs .dhs-status[data-tone=warning]{color:var(--mp-warning)}
.dhs .dhs-status[data-tone=info]{color:var(--mp-muted)}
.dhs .dhs-status:empty{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.dhs .dhs-diag{white-space:pre-wrap;overflow-wrap:anywhere;font:var(--mp-fs-xs)/1.6 var(--mp-mono)}
.dhs .dhs-discover .mp-actions{align-items:center}
.dhs .dhs-create .mp-actions{align-items:center}
.dhs .dhs-discover{display:flex;flex-direction:column;gap:.875rem;min-width:0}
.dhs .dhs-online-controls{display:flex;flex-direction:column;gap:.65rem}
.dhs .dhs-online-query{flex:1 1 16rem;min-width:9rem;width:auto}
.dhs .dhs-preview-body{display:flex;flex-direction:column;gap:.75rem;max-height:min(32rem,44dvh);overflow:auto;overscroll-behavior:contain;min-width:0}
.dhs .dhs-preview{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:var(--mp-fs-sm)/1.6 var(--mp-mono)}
.dhs .dhs-resource-list{margin:.4rem 0 0;padding-inline-start:1.3rem;max-height:10rem;overflow:auto;font:var(--mp-fs-xs)/1.6 var(--mp-mono);overflow-wrap:anywhere}
.dhs .dhs-online-row .dhs-row-desc{white-space:normal;overflow-wrap:anywhere}
.dhs .dhs-origin{font-size:var(--mp-fs-xs);color:var(--mp-muted);overflow-wrap:anywhere}
.dhs .dhs-destination{display:flex;flex-direction:column;gap:.25rem;min-width:0;flex:1}
@container (max-width:680px){
.dhs .dhs-body{grid-template-columns:minmax(0,1fr)}
.dhs .dhs-list .mp-list{max-height:16rem;overflow:auto}
.dhs .dhs-search{max-width:none}
}
`;
  function Styles() { return h('style', null, css); }
  function SkillsIcon(props) {
    const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 18;
    return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: 'M12 3.5 20.5 8 12 12.5 3.5 8Z' }),
      h('path', { d: 'm3.5 12.5 8.5 4.5 8.5-4.5' }),
      h('path', { d: 'm3.5 17 8.5 4.5L20.5 17' }));
  }
  function Failure({ error }) {
    return h('div', { role: 'alert', className: 'mp-alert' },
      h('strong', null, t('error')), h('p', null, String(error?.message ?? error)),
      error?.details?.path ? h('p', { className: 'mp-path' }, t('path') + ': ' + error.details.path) : null,
      h('details', null, h('summary', null, t('technical')), h('pre', null, String(error?.stack ?? error))));
  }
  function Discover({ data, root, busy, installedSkills, installSkill, viewLocal }) {
    const [provider, setProvider] = useState('clawhub');
    const [query, setQuery] = useState('');
    const [repository, setRepository] = useState('');
    const [results, setResults] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [selected, setSelected] = useState(null);
    const [preview, setPreview] = useState(null);
    const [loading, setLoading] = useState(false);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [error, setError] = useState(null);
    const [previewError, setPreviewError] = useState(null);
    const request = useRef(null);
    const previewRequest = useRef(null);
    const listRef = useRef(null);
    const submittedQuery = useRef('');
    const load = async (append = false, initialQuery) => {
      const searchQuery = append ? submittedQuery.current : initialQuery ?? query.trim();
      if (!append) submittedQuery.current = searchQuery;
      request.current?.abort();
      const controller = new AbortController(); request.current = controller;
      setLoading(true); setError(null);
      if (!append) { previewRequest.current?.abort(); setSelected(null); setPreview(null); setPreviewLoading(false); setPreviewError(null); setResults(null); setCursor(null); }
      try {
        const value = await callHub(ctx, provider === 'github' ? 'skills.repository' : 'skills.catalog', provider === 'github'
          ? { repository: repository.trim() }
          : { provider, query: searchQuery, ...(append && cursor ? { cursor } : {}) }, controller.signal);
        if (controller.signal.aborted) return;
        setResults((previous) => append ? [...(previous ?? []), ...value.skills.filter((item) => !(previous ?? []).some((old) => old.id === item.id))] : value.skills);
        setCursor(value.nextCursor ?? null);
      } catch (failure) { if (!controller.signal.aborted) { setError(failure); if (!append) setResults([]); } }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    useEffect(() => {
      setQuery(''); setRepository(''); setResults(null); setCursor(null); submittedQuery.current = ''; setSelected(null); setPreview(null); setError(null); setPreviewError(null); setPreviewLoading(false);
      previewRequest.current?.abort();
      if (provider === 'clawhub') void load(false, '');
      else { request.current?.abort(); setLoading(false); }
      return () => { request.current?.abort(); previewRequest.current?.abort(); };
    }, [provider]);
    const pick = async (item) => {
      previewRequest.current?.abort();
      const controller = new AbortController(); previewRequest.current = controller;
      setSelected(item); setPreview(null); setPreviewError(null); setPreviewLoading(true);
      try {
        const value = await callHub(ctx, 'skills.preview', { locator: item.locator }, controller.signal);
        if (!controller.signal.aborted) setPreview(value);
      } catch (failure) { if (!controller.signal.aborted) setPreviewError(failure); }
      finally { if (!controller.signal.aborted) setPreviewLoading(false); }
    };
    const onListKeyDown = (event) => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const buttons = Array.from(listRef.current?.querySelectorAll('.dhs-row-main') ?? []);
      if (!buttons.length) return;
      const index = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : event.key === 'ArrowDown' ? (index + 1) % buttons.length : (index + buttons.length - 1) % buttons.length;
      event.preventDefault(); buttons[next].focus();
    };
    const installed = !!preview && installedSkills.some((item) => item.name === preview.name);
    const hasResults = results !== null && results.length > 0;
    return h('section', { className: 'dhs-discover', 'aria-label': t('discover') },
      h('div', { className: 'dhs-online-controls' },
        h('p', { className: 'mp-note' }, t('discoverHint')),
        h('div', { className: 'mp-seg', role: 'group', 'aria-label': t('sourceLabel') },
          [['clawhub', 'clawhub'], ['skills-sh', 'skillsSh'], ['github', 'github']].map(([value, label]) =>
            h('button', { key: value, type: 'button', className: provider === value ? 'on' : undefined, 'aria-pressed': provider === value, disabled: busy, onClick: () => setProvider(value) }, t(label)))),
        h('form', { className: 'mp-bar', onSubmit: (event) => { event.preventDefault(); void load(); } },
          h('input', { type: provider === 'github' ? 'text' : 'search', className: 'mp-control dhs-online-query',
            value: provider === 'github' ? repository : query, 'aria-label': t(provider === 'github' ? 'repository' : 'onlineQuery'),
            placeholder: t(provider === 'github' ? 'repositoryPlaceholder' : 'onlineQuery'), disabled: busy,
            onChange: (event) => provider === 'github' ? setRepository(event.target.value) : setQuery(event.target.value) }),
          h('button', { type: 'submit', className: 'mp-btn', disabled: busy || loading || (provider === 'github' ? !repository.trim() : provider === 'skills-sh' && !query.trim()) }, loading ? t('loading') : t(provider === 'github' ? 'browse' : 'searchAction')))),
      error ? h(Failure, { error }) : null,
      hasResults ? h('div', { className: 'dhs-body' },
        h('section', { className: 'dhs-list', 'aria-label': t('listLabel'), 'aria-busy': loading },
          h('div', { className: 'mp-list', ref: listRef, onKeyDown: onListKeyDown }, results.map((item) =>
              h('div', { key: item.id, className: 'dhs-row dhs-online-row' + (selected?.id === item.id ? ' on' : '') },
                h('button', { type: 'button', className: 'dhs-row-main', disabled: busy, 'aria-current': selected?.id === item.id ? 'true' : undefined, onClick: () => void pick(item) },
                  h('span', { className: 'dhs-row-name' }, item.name),
                  item.description ? h('span', { className: 'dhs-row-desc' }, item.description) : null,
                  h('span', { className: 'dhs-origin' }, item.source),
                  typeof item.downloads === 'number' ? h('span', { className: 'mp-note' }, item.downloads.toLocaleString() + ' ' + t(provider === 'skills-sh' ? 'installs' : 'downloads')) : null)))) ,
          cursor ? h('button', { type: 'button', className: 'mp-btn', disabled: busy || loading, onClick: () => void load(true) }, loading ? t('loading') : t('more')) : null),
        h('div', { className: 'dhs-editor-col' },
          previewError ? h(Failure, { error: previewError }) : null,
          previewLoading ? h('div', { className: 'mp-empty', role: 'status' }, t('loading')) : preview ?
            h('section', { className: 'mp-panel' },
              h('div', { className: 'dhs-editor-head' }, h('span', { className: 'mp-card-title' }, preview.name), installed ? h('span', { className: 'mp-chip ok' }, t('installedChip')) : null),
              h('div', { className: 'mp-actions' },
                h('div', { className: 'dhs-destination' }, h('span', { className: 'mp-note' }, t('destination') + ' · ' + t(data.scope)), h('code', { className: 'mp-path' }, root)),
                h('span', { className: 'mp-chip' }, String(preview.files.length) + ' ' + t('files')),
                installed ? h('button', { type: 'button', className: 'mp-btn', disabled: busy, onClick: viewLocal }, t('viewLocal')) : null,
                h('button', { type: 'button', className: 'mp-btn primary', disabled: busy || installed || !root, onClick: () => installSkill(preview.locator) }, t(busy ? 'installing' : 'install'))),
              h('div', { className: 'dhs-preview-body', role: 'region', 'aria-label': t('preview'), tabIndex: 0 },
                h('p', { className: 'mp-note' }, preview.description),
                h('p', { className: 'dhs-origin' }, t('source') + ': ' + selected.source),
                h('pre', { className: 'dhs-preview' }, preview.content),
                h('details', null, h('summary', null, t('files') + ' (' + preview.files.length + ')'), h('ul', { className: 'dhs-resource-list' }, preview.files.map((file) => h('li', { key: file }, file))))))
            : !previewError && !previewLoading ? h('div', { className: 'mp-empty' }, t('previewHint')) : null))
        : !error ? h('div', { className: 'mp-empty', role: 'status' },
          t(loading ? 'loading' : results !== null ? 'discoverEmpty' : provider === 'skills-sh' ? 'searchHint' : 'repositoryHint')) : null);
  }
  let uidSequence = 0;
  function SkillsManager({ lockedWorkspaceId, showHead = true, registerGuard }) {
    const [view, setView] = useState('local');
    const [scope, setScope] = useState(lockedWorkspaceId ? 'project' : 'global');
    const [workspaceId, setWorkspaceId] = useState(lockedWorkspaceId ?? '');
    const [workspaces, setWorkspaces] = useState(null);
    const [pickerError, setPickerError] = useState(null);
    const [skills, setSkills] = useState(null);
    const [root, setRoot] = useState('');
    const [roots, setRoots] = useState({});
    const [directory, setDirectory] = useState('agents');
    const [listError, setListError] = useState(null);
    const [selectedId, setSelectedId] = useState(null);
    const [editor, setEditor] = useState(null);
    const [creating, setCreating] = useState(false);
    const [form, setForm] = useState({ name: '', description: '', body: '' });
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);
    const [actionError, setActionError] = useState(null);
    const alive = useRef(true);
    const listReq = useRef(null);
    const readReq = useRef(null);
    const opReq = useRef(null);
    const pickerReq = useRef(null);
    const listRef = useRef(null);
    const uid = useRef('dhs-' + (++uidSequence)).current;
    const data = scope === 'global' ? { scope: 'global' } : { scope: 'project', workspaceId };
    const dataKey = scope + '|' + (scope === 'project' ? workspaceId : '');
    const active = !!lockedWorkspaceId || scope === 'global' || workspaceId !== '';
    const editorDirty = !!editor && editor.loaded && editor.content !== editor.base;
    const formDirty = creating && (form.name.trim() !== '' || form.description.trim() !== '' || form.body.trim() !== '');
    // Strict mode double-invokes mount: re-arm `alive` on the second mount.
    useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
        listReq.current?.abort(); readReq.current?.abort(); opReq.current?.abort(); pickerReq.current?.abort();
      };
    }, []);
    // Every mutation owns a controller; only its current owner may publish a result.
    const operate = (work) => {
      if (busy) return;
      opReq.current?.abort();
      // Stop any in-flight refresh so a stale list cannot overwrite the fresh one.
      listReq.current?.abort();
      if (listReq.current) listReq.current = null;
      const controller = new AbortController();
      opReq.current = controller;
      setBusy(true); setNotice(null); setActionError(null);
      (async () => {
        try { await work(controller); }
        catch (failure) {
          if (!controller.signal.aborted && opReq.current === controller && alive.current) setActionError(failure);
        } finally {
          if (opReq.current === controller) opReq.current = null;
          if (alive.current) setBusy(false);
        }
      })();
    };
    const fetchList = () => {
      listReq.current?.abort();
      const controller = new AbortController();
      listReq.current = controller;
      (async () => {
        try {
          const value = await callHub(ctx, 'skills.list', data, controller.signal);
          if (controller.signal.aborted || listReq.current !== controller) return;
          setSkills(Array.isArray(value.skills) ? value.skills : []);
          setRoot(typeof value.root === 'string' ? value.root : '');
          setRoots(value.roots ?? {});
          setDirectory(value.directory ?? 'agents');
          setListError(null);
        } catch (failure) {
          if (!controller.signal.aborted && listReq.current === controller) { setSkills([]); setListError(failure); }
        } finally {
          if (listReq.current === controller) listReq.current = null;
        }
      })();
    };
    useEffect(() => {
      readReq.current?.abort(); if (readReq.current) readReq.current = null;
      opReq.current?.abort(); if (opReq.current) opReq.current = null;
      setSelectedId(null); setEditor(null); setCreating(false);
      setSkills(null); setRoot('');
      setNotice(null); setActionError(null); setListError(null);
      if (!active) return undefined;
      fetchList();
      return () => { listReq.current?.abort(); if (listReq.current) listReq.current = null; };
    }, [dataKey]);
    const loadWorkspaces = async () => {
      pickerReq.current?.abort();
      const controller = new AbortController();
      pickerReq.current = controller;
      try {
        const value = await callHub(ctx, 'workspace.list', {}, controller.signal);
        if (controller.signal.aborted) return;
        setWorkspaces(Array.isArray(value.workspaces) ? value.workspaces : []);
        setPickerError(null);
      } catch (failure) {
        if (!controller.signal.aborted) setPickerError(failure);
      }
    };
    useEffect(() => {
      if (lockedWorkspaceId) return undefined;
      void loadWorkspaces();
      return () => pickerReq.current?.abort();
    }, []);
    const leave = () => {
      if (busy) return false;
      if (editorDirty && !window.confirm(t('leave'))) return false;
      if (formDirty && !window.confirm(t('leave'))) return false;
      return true;
    };
    useEffect(() => registerGuard ? registerGuard(leave) : undefined);
    const applySkill = (value) => {
      setSkills((prev) => {
        const list = Array.isArray(prev) ? [...prev] : [];
        const index = list.findIndex((item) => item.id === value.id);
        if (index >= 0) list[index] = { ...list[index], ...value };
        else list.unshift(value);
        return list.sort((a, b) => a.name.localeCompare(b.name));
      });
    };
    const pick = (skill) => {
      if (busy || (selectedId === skill.id && editor?.loaded)) return;
      if (!leave()) return;
      setCreating(false);
      setSelectedId(skill.id);
      readReq.current?.abort();
      const controller = new AbortController();
      readReq.current = controller;
      setEditor({ id: skill.id, name: skill.name, content: '', base: '', path: '', loaded: false, busy: 'read', error: null,
        valid: skill.valid, diagnostic: skill.diagnostic ?? null, enabled: skill.enabled,
        modelInvocable: skill.modelInvocable, userInvocable: skill.userInvocable });
      (async () => {
        try {
          const value = await callHub(ctx, 'skills.read', { ...data, id: skill.id }, controller.signal);
          if (controller.signal.aborted || readReq.current !== controller) return;
          setEditor((prev) => prev && prev.id === skill.id
            ? { ...prev, content: String(value.content ?? ''), base: String(value.content ?? ''), path: value.path ?? '', loaded: true, busy: null,
                name: value.name ?? prev.name, valid: value.valid, diagnostic: value.diagnostic ?? null, enabled: value.enabled,
                modelInvocable: value.modelInvocable, userInvocable: value.userInvocable }
            : prev);
        } catch (failure) {
          if (!controller.signal.aborted && readReq.current === controller) {
            setEditor((prev) => prev && prev.id === skill.id ? { ...prev, busy: null, error: failure } : prev);
          }
        } finally {
          if (readReq.current === controller) readReq.current = null;
        }
      })();
    };
    const save = () => {
      if (busy || !editor?.loaded || editor.busy || editor.content === editor.base) return;
      const id = editor.id;
      const content = editor.content;
      operate(async (controller) => {
        setEditor((prev) => prev && prev.id === id ? { ...prev, busy: 'save', error: null } : prev);
        try {
          const value = await callHub(ctx, 'skills.save', { ...data, id, content }, controller.signal);
          if (controller.signal.aborted || opReq.current !== controller) return;
          applySkill(value);
          setEditor((prev) => prev && prev.id === id
            ? { ...prev, content: String(value.content ?? content), base: String(value.content ?? content), busy: null,
                name: value.name ?? prev.name, path: value.path ?? prev.path, valid: value.valid,
                diagnostic: value.diagnostic ?? null, enabled: value.enabled,
                modelInvocable: value.modelInvocable, userInvocable: value.userInvocable }
            : prev);
          setNotice({ text: t('saved'), tone: 'success' });
        } catch (failure) {
          setEditor((prev) => prev && prev.id === id ? { ...prev, busy: null, error: failure } : prev);
          throw failure;
        }
      });
    };
    const toggle = (skill) => {
      if (busy || skill.valid === false) return;
      const id = skill.id;
      const nextEnabled = skill.enabled === false;
      operate(async (controller) => {
        const value = await callHub(ctx, 'skills.toggle', { ...data, id, enabled: nextEnabled }, controller.signal);
        if (controller.signal.aborted || opReq.current !== controller) return;
        applySkill(value);
        setEditor((prev) => prev && prev.id === id
          ? { ...prev, content: String(value.content ?? prev.content), base: String(value.content ?? prev.base),
              name: value.name ?? prev.name, path: value.path ?? prev.path, valid: value.valid,
              diagnostic: value.diagnostic ?? null, enabled: value.enabled,
              modelInvocable: value.modelInvocable, userInvocable: value.userInvocable } : prev);
        setNotice({ text: t(value.enabled === false ? 'toggledOff' : 'toggledOn'), tone: 'success' });
      });
    };
    const remove = (skill) => {
      if (busy || !window.confirm(t('removeConfirm', { name: skill.name || skill.id }))) return;
      const id = skill.id;
      operate(async (controller) => {
        await callHub(ctx, 'skills.remove', { ...data, id }, controller.signal);
        if (controller.signal.aborted || opReq.current !== controller) return;
        if (selectedId === id) { setSelectedId(null); setEditor(null); }
        setSkills((prev) => (prev ?? []).filter((item) => item.id !== id));
        setNotice({ text: t('removed'), tone: 'success' });
      });
    };
    const openCreate = () => {
      if (busy || !leave()) return;
      setEditor(null); setSelectedId(null);
      setForm({ name: '', description: '', body: '' });
      setCreating(true);
    };
    const cancelCreate = () => {
      if (formDirty && !window.confirm(t('discardConfirm'))) return;
      setCreating(false);
      setForm({ name: '', description: '', body: '' });
    };
    const submitCreate = () => {
      if (busy) return;
      const payload = { name: form.name.trim(), description: form.description.trim(), body: form.body };
      if (payload.name === '' || payload.body.trim() === '') return;
      operate(async (controller) => {
        const value = await callHub(ctx, 'skills.create', { ...data, ...payload }, controller.signal);
        if (controller.signal.aborted || opReq.current !== controller) return;
        applySkill(value);
        setCreating(false);
        setForm({ name: '', description: '', body: '' });
        setSelectedId(value.id);
        setEditor({ id: value.id, name: value.name, content: String(value.content ?? value.body ?? ''), base: String(value.content ?? value.body ?? ''),
          path: value.path ?? '', loaded: true, busy: null, error: null, valid: value.valid, diagnostic: value.diagnostic ?? null,
          enabled: value.enabled, modelInvocable: value.modelInvocable, userInvocable: value.userInvocable });
        setNotice({ text: t('created'), tone: 'success' });
      });
    };
    const discard = () => {
      if (busy || editor?.busy || !editorDirty || !window.confirm(t('discardConfirm'))) return;
      setEditor((prev) => prev ? { ...prev, content: prev.base, error: null } : prev);
      setNotice({ text: t('discarded'), tone: 'info' });
    };
    const setField = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
    const queryLower = query.trim().toLocaleLowerCase();
    const matchesFilter = (skill, next) => next === 'all' || (next === 'valid' ? skill.valid !== false
      : next === 'invalid' ? skill.valid === false
        : skill.valid !== false && (next === 'enabled' ? skill.enabled !== false : skill.enabled === false));
    const shown = (skills ?? []).filter((skill) => matchesFilter(skill, filter) && (queryLower === ''
      || String(skill.name).toLocaleLowerCase().includes(queryLower)
      || String(skill.description ?? '').toLocaleLowerCase().includes(queryLower)));
    const onListKeyDown = (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
      const rows = Array.from(listRef.current?.querySelectorAll('.dhs-row-main') ?? []);
      if (rows.length === 0) return;
      const index = rows.indexOf(document.activeElement);
      let next = -1;
      if (event.key === 'ArrowDown') next = index < 0 ? 0 : (index + 1) % rows.length;
      if (event.key === 'ArrowUp') next = index < 0 ? 0 : (index + rows.length - 1) % rows.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = rows.length - 1;
      if (next >= 0) { event.preventDefault(); rows[next].focus(); }
    };
    const row = (skill) => {
      const invalid = skill.valid === false;
      const enabled = skill.enabled !== false;
      const current = selectedId === skill.id;
      return h('div', { key: skill.id, className: 'dhs-row' + (current ? ' on' : ''), 'aria-current': current ? 'true' : undefined },
        h('button', { type: 'button', className: 'dhs-row-main', 'aria-label': (skill.name || skill.id) + ' · ' + t('open'), title: skill.path, onClick: () => pick(skill) },
          h('span', { className: 'dhs-row-name' }, skill.name || skill.id),
          skill.description ? h('span', { className: 'dhs-row-desc' }, skill.description) : null),
        h('span', { className: 'dhs-chips' },
          skill.source ? h('span', { className: 'mp-chip', title: skill.path }, '.' + skill.source) : null,
          h('span', { className: 'mp-chip' + (enabled ? ' ok' : '') }, enabled ? t('enabledChip') : t('disabledChip')),
          invalid ? h('span', { className: 'mp-chip bad', title: skill.diagnostic || undefined }, t('invalidChip')) : null),
        h('span', { className: 'dhs-acts' },
          h('button', { type: 'button', className: 'mp-btn sm', disabled: busy || invalid || (selectedId === skill.id && editorDirty),
            title: invalid ? t('invalidToggleHint') : (selectedId === skill.id && editorDirty ? t('draftToggleHint') : undefined),
            onClick: () => toggle(skill) }, enabled ? t('disable') : t('enable')),
          h('button', { type: 'button', className: 'mp-btn sm danger', disabled: busy, onClick: () => remove(skill) }, t('remove'))));
    };
    const editorStatus = editor?.busy === 'read' ? t('loading') : editor?.busy === 'save' ? t('saving') : editorDirty ? t('draft') : '';
    const editorTone = editor?.busy ? undefined : editorDirty ? 'warning' : undefined;
    const editorPanel = creating
      ? h('form', { key: 'create', className: 'mp-form dhs-create', onSubmit: (event) => { event.preventDefault(); submitCreate(); } },
          h('div', { className: 'mp-card-title' }, t('create')),
          h('div', { className: 'mp-fields' },
            h('label', { htmlFor: uid + '-c-name' }, t('name')),
            h('input', { id: uid + '-c-name', className: 'mp-control', value: form.name, autoFocus: true, disabled: busy, required: true, pattern: '[a-z0-9]+(?:-[a-z0-9]+)*', title: t('namePatternTitle'), placeholder: t('namePlaceholder'), spellCheck: false, onChange: setField('name') }),
            h('label', { htmlFor: uid + '-c-desc' }, t('desc')),
            h('input', { id: uid + '-c-desc', className: 'mp-control', value: form.description, disabled: busy, required: true, placeholder: t('descPlaceholder'), onChange: setField('description') }),
            h('label', { htmlFor: uid + '-c-body' }, t('body')),
            h('textarea', { id: uid + '-c-body', className: 'mp-control dhs-text', value: form.body, disabled: busy, placeholder: t('bodyPlaceholder'), spellCheck: false, onChange: setField('body') })),
          h('div', { className: 'mp-actions' },
            h('span', { className: 'mp-note' }, root ? t('createInto') + ': ' + root : t('createInto') + ': ' + t(scope === 'global' ? 'global' : 'project')),
            h('button', { type: 'button', className: 'mp-btn', disabled: busy, onClick: cancelCreate }, t('cancel')),
            h('button', { type: 'submit', className: 'mp-btn primary', disabled: busy || form.name.trim() === '' || form.body.trim() === '' }, busy ? t('creating') : t('createAction'))))
      : editor === null
        ? h('div', { key: 'empty', className: 'mp-empty', role: 'status' }, t('emptyEditor'))
        : h('section', { key: 'editor', className: 'mp-panel', 'aria-label': t('editorLabel'), 'aria-busy': !!editor.busy },
            h('div', { className: 'dhs-editor-head' },
              h('span', { className: 'mp-card-title' }, editor.name || editor.id),
              h('span', { role: 'status', 'aria-live': 'polite', className: 'mp-note dhs-status', 'data-tone': editorTone }, editorStatus || null)),
            editor.path ? h('div', { className: 'mp-file' }, h('span', null, t('path') + ':'), h('code', { className: 'mp-path' }, editor.path)) : null,
            editor.loaded ? h('div', { className: 'dhs-chips' },
              h('span', { className: 'mp-chip' + (editor.enabled !== false ? ' ok' : '') }, editor.enabled !== false ? t('enabledChip') : t('disabledChip')),
              h('span', { className: 'mp-chip' }, editor.modelInvocable === false ? t('modelOff') : t('modelOn')),
              h('span', { className: 'mp-chip' }, editor.userInvocable === false ? t('userOff') : t('userOn'))) : null,
            editor.valid === false && editor.loaded ? h('div', { className: 'mp-warn', role: 'status' },
              h('div', null, t('invalidHint')),
              editor.diagnostic ? h('div', { className: 'dhs-diag' }, String(editor.diagnostic)) : null) : null,
            editor.error ? h(Failure, { error: editor.error }) : null,
            h('textarea', { className: 'mp-control dhs-text main', id: uid + '-text', 'aria-label': t('body'), value: editor.content, spellCheck: false,
              onChange: (event) => setEditor((prev) => prev && prev.id === editor.id ? { ...prev, content: event.target.value, error: null } : prev),
              readOnly: !editor.loaded || !!editor.busy || busy }),
            h('div', { className: 'mp-actions' },
              h('button', { type: 'button', className: 'mp-btn', disabled: busy || !!editor.busy || !editorDirty, onClick: discard }, t('discard')),
              h('button', { type: 'button', className: 'mp-btn primary', disabled: busy || !!editor.busy || !editor.loaded || !editorDirty, onClick: save }, t('save'))));
    const installSkill = (locator) => operate(async (controller) => {
      const value = await callHub(ctx, 'skills.install', { ...data, locator }, controller.signal);
      if (controller.signal.aborted || opReq.current !== controller) return;
      applySkill(value);
      setNotice({ text: t('installed'), tone: 'success' });
      fetchList();
    });
    const changeDirectory = (next) => operate(async (controller) => {
      const value = await callHub(ctx, 'skills.settings', { directory: next }, controller.signal);
      if (controller.signal.aborted || opReq.current !== controller) return;
      setDirectory(value.directory);
      setRoot(roots[value.directory] ?? '');
      setNotice({ text: t('directorySaved'), tone: 'success' });
    });
    const switchView = (next) => { if (next !== view && leave()) { setView(next); setActionError(null); setNotice(null); } };
    return h('div', { className: 'mp-root dhs' }, h(Styles),
      showHead ? h('header', { className: 'mp-head' }, h('h2', null, t('title')), h('p', null, t('hint'))) : null,
      lockedWorkspaceId ? null : h('div', { className: 'mp-bar' },
        h('span', { className: 'mp-card-title' }, t('scopeLabel')),
        h('div', { className: 'mp-seg', role: 'group', 'aria-label': t('scopeLabel') },
          ['global', 'project'].map((next) => h('button', { key: next, type: 'button', className: scope === next ? 'on' : undefined, 'aria-pressed': scope === next, disabled: busy, onClick: () => { if (scope !== next && leave()) setScope(next); } }, t(next))))),
      lockedWorkspaceId || scope === 'global' ? null : h('div', { className: 'mp-panel' },
        h('div', { className: 'mp-dirfieldset dhs-picker' }, h('label', { htmlFor: uid + '-workspace' }, t('workspace')),
          h('div', { className: 'mp-row' },
            h('select', { className: 'mp-select', id: uid + '-workspace', value: workspaceId, disabled: busy, onChange: (event) => { if (leave()) setWorkspaceId(event.target.value); } },
              h('option', { value: '' }, t('choose')),
              (workspaces ?? []).map((item) => h('option', { key: item.id, value: item.id }, (item.title || item.id) + ' · ' + item.path))),
            h('button', { className: 'mp-btn', type: 'button', onClick: () => void loadWorkspaces() }, t('refresh')))),
        pickerError ? h(Failure, { error: pickerError }) : null,
        !pickerError && !workspaces?.length ? h('p', { className: 'mp-empty', role: 'status' }, t(workspaces === null ? 'loading' : 'noWorkspaces')) : null),
      h('div', { className: 'mp-seg', role: 'group', 'aria-label': t('title') },
        ['local', 'discover'].map((next) => h('button', { key: next, type: 'button', className: view === next ? 'on' : undefined, 'aria-pressed': view === next, disabled: busy, onClick: () => switchView(next) }, t(next)))),
      !active ? h('p', { className: 'mp-empty', role: 'status' }, t('pickWorkspace')) : h(React.Fragment, null,
        actionError ? h(Failure, { error: actionError }) : null,
        notice ? h('p', { role: 'status', className: 'mp-note dhs-status', 'data-tone': notice.tone }, notice.text) : null,
        view === 'discover' && listError ? h(Failure, { error: listError }) : null,
        view === 'discover' ? h(Discover, { key: dataKey, data, root, busy, installedSkills: skills ?? [], installSkill, viewLocal: () => switchView('local') }) : h(React.Fragment, null,
        h('div', { className: 'mp-bar' },
          h('input', { type: 'search', className: 'mp-control dhs-search', value: query, placeholder: t('search'), 'aria-label': t('search'), disabled: skills === null, onChange: (event) => setQuery(event.target.value) }),
          h('select', { className: 'mp-select dhs-filter', value: filter, 'aria-label': t('filterLabel'), disabled: skills === null, onChange: (event) => setFilter(event.target.value) },
            [['all', 'filterAll'], ['enabled', 'filterEnabled'], ['disabled', 'filterDisabled'], ['valid', 'filterValid'], ['invalid', 'filterInvalid']]
              .map(([value, key]) => h('option', { key: value, value }, t(key)))),
          h('span', { className: 'mp-spacer' }),
          h('span', { className: 'mp-note', role: 'status' }, skills === null ? t('loading') : t('items', { count: shown.length })),
          h('button', { type: 'button', className: 'mp-btn primary', disabled: busy || skills === null, onClick: openCreate }, t('create')),
          h('button', { type: 'button', className: 'mp-btn', disabled: busy, onClick: fetchList }, t('refresh'))),
        h('div', { className: 'dhs-body' },
          h('section', { className: 'dhs-list', 'aria-label': t('listLabel') },
            root ? h('div', { className: 'mp-file' }, h('span', null, t('root') + ':'), h('code', { className: 'mp-path' }, root)) : null,
            listError ? h(Failure, { error: listError }) : null,
            skills === null ? h('div', { className: 'mp-empty', role: 'status' }, t('loading'))
              : shown.length === 0 ? h('div', { className: 'mp-empty', role: 'status' }, t(skills.length === 0 ? 'empty' : 'emptyFiltered'))
                : h('div', { className: 'mp-list', ref: listRef, onKeyDown: onListKeyDown }, ...shown.map(row))),
          h('div', { className: 'dhs-editor-col' }, editorPanel)))));
  }
  function Settings() { return h(SkillsManager, null); }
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
    useEffect(() => {
      const element = dialog.current;
      const previous = document.activeElement;
      element.showModal();
      return () => { if (element.open) element.close(); previous?.focus?.(); };
    }, []);
    const registerGuard = (next) => {
      guard.current = next;
      overlayGuard = next;
      return () => { if (overlayGuard === next) overlayGuard = null; if (guard.current === next) guard.current = null; };
    };
    // Single guard pass: setOpened already runs the overlay guard once.
    const requestClose = () => setOpened(null);
    return h('dialog', { ref: dialog, className: 'mp-project-dialog', 'aria-modal': true, 'aria-labelledby': 'dsh-hub-skills-dialog-title', style: { width: 'min(56rem, calc(100% - 2rem))' }, onCancel: (event) => { event.preventDefault(); requestClose(); } },
      h('header', { className: 'mp-project-dialog-head' },
        h('div', { className: 'mp-head' }, h('h2', { id: 'dsh-hub-skills-dialog-title' }, t('dialog') + ' · ' + (target.displayTitle || target.workspaceId))),
        h('button', { className: 'mp-btn', type: 'button', onClick: requestClose, autoFocus: true }, t('close'))),
      h('div', { className: 'mp-project-dialog-body' },
        h(SkillsManager, { lockedWorkspaceId: target.workspaceId, showHead: false, registerGuard })));
  }
  ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'dsh-hub-skills', order: 30, label: () => t('nav') }, Settings));
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'dsh-hub-skills', order: 30, label: () => t('nav') }, SkillsIcon));
  ctx.inject(['contextMenus'], (scope) => {
    scope.slots.inject('shell.overlay', () => scope.slots.register({ name: 'shell.overlay', id: 'dsh-hub-skills.workspace-dialog' }, Overlay));
    scope.slots.inject('contextMenu.icon', () => scope.slots.register({ name: 'contextMenu.icon', key: 'dsh-hub-skills.workspace' }, SkillsIcon));
    scope.effect(() => scope.contextMenus.register({ id: 'dsh-hub-skills.workspace', target: 'workspace', order: 252,
      resolve(workspace) {
        if (typeof workspace?.workspaceId !== 'string' || !workspace.workspaceId) return [];
        const captured = { workspaceId: workspace.workspaceId, displayTitle: workspace.displayTitle };
        return [{ id: 'manage', label: t('menu'), icon: { key: 'dsh-hub-skills.workspace' }, run: () => setOpened(captured) }];
      },
    }), 'dsh-hub skills: workspace menu');
  });
}
