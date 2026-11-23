function createGitPanel(ctx, h, React, callHub, t, getStartSession) {
  const { useEffect, useId, useRef, useState } = React;
  const ACTION_MEMORY = 'dsh-hub.git.commit-action';
  const COMMIT_ACTIONS = [['commit', 'commit', 'commit'], ['push', 'commitPush', 'push']];
  const CSS = `
.dhgp{container-type:inline-size;position:relative;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.5;min-width:0;--gp-border:var(--dsw-alias-border-l2);--gp-muted:var(--dsw-alias-label-secondary);--gp-bg:var(--dsw-alias-bg-module-platform);--gp-layer:var(--dsw-alias-bg-layer-1);--gp-accent:var(--dsw-alias-state-business-primary)}
.dhgp *{box-sizing:border-box}
.dhgp button,.dhgp input,.dhgp select,.dhgp textarea{font:inherit}
.dhgp button{cursor:pointer}
.dhgp button:disabled{cursor:default;opacity:.5}
.dhgp button:focus-visible,.dhgp input:focus-visible,.dhgp select:focus-visible,.dhgp textarea:focus-visible{outline:2px solid var(--gp-accent);outline-offset:2px}
.dhgp ::selection{background:var(--dsw-alias-interactive-bg-active);color:var(--dsw-alias-label-primary)}
.dhgp input,.dhgp textarea{caret-color:var(--gp-accent)}
.dhgp svg{flex:none}
.dhgp-top{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px 24px;border-bottom:1px solid var(--gp-border)}
.dhgp-identity{display:flex;align-items:center;gap:12px;min-width:0}
.dhgp-identity>svg{color:var(--gp-accent)}
.dhgp-heading{font-size:18px;line-height:1.4;font-weight:650;margin:0;overflow-wrap:anywhere}
.dhgp-meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--gp-muted);font-size:12px;margin-top:3px}
.dhgp-repo{max-width:32ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dhgp-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dhgp-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:5px 10px;border:1px solid var(--gp-border);border-radius:6px;color:inherit;background:var(--gp-bg);white-space:nowrap}
.dhgp-btn:hover:enabled{background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-btn-primary{background:var(--dsw-alias-button-primary-fill);border-color:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted)}
.dhgp-btn-primary:hover:enabled{background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}
.dhgp-btn-quiet{background:transparent;border-color:transparent}
.dhgp-btn-danger{color:var(--dsw-alias-state-error-primary)}
.dhgp-split{position:relative;display:inline-flex;align-self:center;align-items:stretch}
.dhgp-split-main{border-start-end-radius:0;border-end-end-radius:0}
.dhgp-split-caret{min-width:28px;padding-inline:6px;border-start-start-radius:0;border-end-start-radius:0;border-inline-start:1px solid color-mix(in srgb,var(--dsw-alias-label-primary-inverted) 30%,transparent);background:color-mix(in srgb,var(--dsw-alias-button-primary-fill) 86%,var(--dsw-alias-label-primary));border-color:color-mix(in srgb,var(--dsw-alias-button-primary-fill) 86%,var(--dsw-alias-label-primary))}
.dhgp-split-caret:hover:enabled{background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover)}
.dhgp-menu{position:absolute;right:0;bottom:calc(100% + 6px);z-index:5;min-width:11rem;margin:0;padding:4px;border:1px solid var(--gp-border);border-radius:6px;background:var(--gp-layer);box-shadow:0 8px 24px rgba(0,0,0,.16),0 1px 3px rgba(0,0,0,.12)}
.dhgp-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:32px;padding:6px 8px;border:0;border-radius:4px;background:transparent;color:var(--dsw-alias-label-primary);text-align:start;white-space:nowrap}
.dhgp-menu-item:hover:enabled,.dhgp-menu-item:focus-visible{background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-menu-item[aria-checked=true] .dhgp-menu-item-mark{color:var(--gp-accent)}
.dhgp-menu-item-label{flex:1}
.dhgp-body{display:grid;grid-template-columns:230px minmax(0,1fr);min-height:540px}
.dhgp-sidebar{padding:20px 14px;border-right:1px solid var(--gp-border);background:var(--gp-layer);min-width:0}
.dhgp-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 12px;padding:0 4px}
.dhgp-section-head h3,.dhgp-subhead{margin:0;font-size:13px;font-weight:600}
.dhgp-count{display:inline-flex;align-items:center;justify-content:center;min-width:20px;padding:0 5px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--gp-muted);font-size:11px;font-variant-numeric:tabular-nums}
.dhgp-field{display:grid;gap:5px;min-width:0;color:var(--gp-muted);font-size:12px}
.dhgp-input{width:100%;min-width:0;min-height:34px;padding:7px 9px;border:1px solid var(--gp-border);border-radius:6px;background:var(--gp-bg);color:var(--dsw-alias-label-primary)}
.dhgp-input::placeholder{color:var(--gp-muted)}
.dhgp-search{display:flex;align-items:center;gap:7px;padding:0 9px;border:1px solid var(--gp-border);border-radius:6px;color:var(--gp-muted);background:var(--gp-bg);margin-bottom:16px}
.dhgp-search:focus-within{outline:2px solid var(--gp-accent);outline-offset:2px}
.dhgp-search input{border:0;background:transparent;padding:7px 0;outline:none;min-width:0;width:100%;color:var(--dsw-alias-label-primary)}
.dhgp-search input:focus-visible{outline:none}
.dhgp-group-label{margin:16px 4px 6px;font-size:12px;color:var(--gp-muted)}
.dhgp-branches{display:grid;gap:3px;max-height:310px;overflow:auto}
.dhgp-branch{display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:8px;border:1px solid transparent;border-radius:6px;background:transparent;color:inherit;text-align:start}
.dhgp-branch:hover:enabled{background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-branch[aria-current=true]{background:var(--dsw-alias-interactive-bg-active);border-color:var(--gp-border);color:var(--gp-accent)}
.dhgp-branch-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dhgp-branch-tag{font-size:11px;color:var(--gp-muted)}
.dhgp-tools{display:grid;gap:6px;padding-top:18px;margin-top:18px;border-top:1px solid var(--gp-border)}
.dhgp-tools>.dhgp-btn{justify-content:flex-start}
.dhgp-form{display:grid;gap:12px;padding:12px 2px 4px}
.dhgp-main{min-width:0;display:flex;flex-direction:column;position:relative}
.dhgp-tabs{display:flex;gap:6px;padding:12px 20px;border-bottom:1px solid var(--gp-border);overflow-x:auto}
.dhgp-tab{display:inline-flex;align-items:center;gap:7px;min-height:34px;padding:6px 10px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--gp-muted);white-space:nowrap}
.dhgp-tab:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.dhgp-tab[aria-selected=true]{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-active);border-color:var(--gp-border);font-weight:600}
.dhgp-workspace{display:flex;flex:1;min-height:0;flex-direction:column}
.dhgp-changes{display:grid;grid-template-columns:minmax(180px,32%) minmax(0,1fr);flex:1;min-height:340px}
.dhgp-files{border-right:1px solid var(--gp-border);min-width:0;padding:16px 12px}
.dhgp-files-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;font-size:12px;color:var(--gp-muted)}
.dhgp-check{display:flex;align-items:center;gap:7px;min-width:0;cursor:pointer}
.dhgp-check input{margin:0;accent-color:var(--gp-accent);width:14px;height:14px;flex:none}
.dhgp-file-list{display:grid;align-content:start;max-height:350px;overflow:auto;gap:4px}
.dhgp-file{display:flex;align-items:flex-start;gap:8px;padding:7px 5px;border-radius:4px;min-width:0;cursor:pointer}
.dhgp-file:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-file:has(.dhgp-file-select[aria-pressed=true]){background:var(--dsw-alias-interactive-bg-active)}
.dhgp-file input{margin-top:3px}
.dhgp-file-path{min-width:0;overflow-wrap:anywhere;flex:1;font-size:12px}
.dhgp-file-select{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex:1;min-width:0;padding:0;border:0;background:transparent;color:inherit;text-align:start;cursor:pointer}
.dhgp-file-select[aria-pressed=true]{color:var(--gp-accent);font-weight:600}
.dhgp-file-select:hover{color:var(--gp-accent)}
.dhgp-file-kind{flex:none;font-size:11px;font-weight:600;color:var(--gp-accent)}
.dhgp-preview{min-width:0;display:flex;flex-direction:column;background:var(--gp-bg)}
.dhgp-preview-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;min-height:49px;border-bottom:1px solid var(--gp-border);font-size:12px;color:var(--gp-muted)}
.dhgp-diff{margin:0;padding:12px 0;max-height:420px;overflow:auto;font:12px/1.7 ui-monospace,SFMono-Regular,Consolas,monospace;tab-size:4;scrollbar-color:var(--gp-border) transparent}
.dhgp-diff-line{display:block;min-height:1.7em;padding:0 16px;white-space:pre;min-width:max-content}
.dhgp-diff-add{color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 9%,transparent)}
.dhgp-diff-remove{color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent)}
.dhgp-diff-hunk{color:var(--gp-accent);background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-diff-header{color:var(--gp-muted)}
.dhgp-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;flex:1;min-height:150px;padding:28px 18px;color:var(--gp-muted);text-align:center}
.dhgp-empty svg{margin-bottom:4px}
.dhgp-empty strong{color:var(--dsw-alias-label-primary);font-weight:500}
.dhgp-empty p{margin:0;max-width:34ch;font-size:12px}
.dhgp-commit{padding:16px 20px;border-top:1px solid var(--gp-border);display:grid;gap:10px}
.dhgp-commit textarea{resize:vertical;min-height:64px;max-height:180px}
.dhgp-commit-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.dhgp-model{width:clamp(140px,20cqi,260px);max-width:100%;min-height:32px;padding:5px 8px;text-overflow:ellipsis}
.dhgp-hint{font-size:12px;color:var(--gp-muted)}
.dhgp-model-issue{color:var(--dsw-alias-state-error-primary)}
.dhgp-feedback{position:absolute;inset-inline-start:16px;bottom:16px;z-index:10;display:flex;align-items:center;gap:8px;width:max-content;max-width:min(28rem,calc(100% - 32px));margin:0;padding:10px 12px;border:1px solid var(--gp-border);border-radius:8px;color:var(--dsw-alias-label-primary);background:var(--gp-layer);box-shadow:0 8px 24px rgba(0,0,0,.16),0 2px 6px rgba(0,0,0,.1);overflow-wrap:anywhere;animation:dhgp-toast-in 180ms cubic-bezier(.16,1,.3,1)}
@keyframes dhgp-toast-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.dhgp-feedback-error{color:var(--dsw-alias-state-error-primary)}
.dhgp-feedback>span{flex:1;min-width:0}
.dhgp-records{padding:20px;display:grid;gap:8px;align-content:start;flex:1}
.dhgp-record{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--gp-border);min-width:0}
.dhgp-record-copy{display:grid;gap:3px;min-width:0;flex:1}
.dhgp-record-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.dhgp-record-meta{font-size:12px;color:var(--gp-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dhgp-message-layout{display:grid;grid-template-columns:minmax(180px,32%) minmax(0,1fr);flex:1;min-height:420px}
.dhgp-message-list{padding:12px;border-right:1px solid var(--gp-border);display:grid;align-content:start;gap:4px;max-height:540px;overflow:auto}
.dhgp-message{width:100%;display:grid;gap:4px;padding:10px;text-align:start;border:1px solid transparent;border-radius:6px;background:transparent;color:inherit;min-width:0}
.dhgp-message:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dhgp-message[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-active);border-color:var(--gp-border)}
.dhgp-message-preview{min-width:0}
.dhgp-message-preview .dhgp-diff{max-height:240px}
.dhgp-state{padding:28px 24px;display:grid;gap:12px;justify-items:start}
.dhgp-state p{margin:0;color:var(--gp-muted)}
@container (max-width:820px){.dhgp-body{grid-template-columns:200px minmax(0,1fr)}.dhgp-changes,.dhgp-message-layout{grid-template-columns:minmax(0,1fr)}.dhgp-files,.dhgp-message-list{border-right:0;border-bottom:1px solid var(--gp-border)}.dhgp-file-list{max-height:170px}.dhgp-message-list{max-height:190px}.dhgp-top{padding:16px}.dhgp-tabs{padding:12px}.dhgp-diff{max-height:320px}.dhgp-commit{padding:16px}}
@container (max-width:540px){.dhgp-top{align-items:flex-start;flex-direction:column;gap:12px}.dhgp-body{grid-template-columns:minmax(0,1fr)}.dhgp-sidebar{border-right:0;border-bottom:1px solid var(--gp-border);padding:16px}.dhgp-branches{max-height:150px}.dhgp-tools{padding-top:12px;margin-top:12px}.dhgp-tabs{gap:2px}.dhgp-tab{padding:6px 8px}.dhgp-record{align-items:flex-start;flex-wrap:wrap}.dhgp-record>.dhgp-actions{margin-inline-start:auto}.dhgp-commit-foot{align-items:flex-start;flex-direction:column}.dhgp-commit-foot>.dhgp-actions{width:100%;justify-content:flex-end}.dhgp-repo{max-width:26ch}}
`;
  ctx.effect(() => {
    const previous = document.getElementById('dsh-hub-git-panel-styles');
    const node = document.createElement('style');
    node.id = 'dsh-hub-git-panel-styles';
    node.textContent = CSS;
    if (previous === null) document.head.appendChild(node);
    else previous.replaceWith(node);
    return () => node.remove();
  }, 'dsh-hub git: panel styles');

  function Icon({ name, size = 16 }) {
    const paths = {
      branch: 'M6 7v10M18 17v-2a4 4 0 0 0-4-4h-4a4 4 0 0 1-4-4',
      refresh: 'M20 7v5h-5M4 17v-5h5M6.1 7a7 7 0 0 1 11.5-2L20 8M4 16l2.4 3A7 7 0 0 0 18 17',
      fetch: 'M12 3v12m-5-5 5 5 5-5M5 17v4h14v-4',
      plus: 'M12 5v14M5 12h14',
      merge: 'M6 7v10M18 7v2a6 6 0 0 1-6 6H6m3-3-3 3 3 3',
      search: 'm16 16 5 5',
      file: 'M14 3H5v18h14V8l-5-5v5h5M8 12h8M8 16h6',
      check: 'm5 12 4 4L19 6',
      diff: 'M8 7h8M12 3v8M8 17h8',
      stash: 'M3 7h18v4H3zM5 11v10h14V11M8 3h8l3 4M10 15h4',
      close: 'm6 6 12 12M6 18 18 6',
      sparkle: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5ZM20 2v4m-2-2h4',
      push: 'M12 16V4m-5 5 5-5 5 5M5 17v4h14v-4',
      commit: 'M12 3v6m0 6v6',
      chevron: 'm6 9 6 6 6-6',
    };
    return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      name === 'branch' ? [h('circle', { key: 'a', cx: 6, cy: 5, r: 2 }), h('circle', { key: 'b', cx: 6, cy: 19, r: 2 }), h('circle', { key: 'c', cx: 18, cy: 19, r: 2 })] : null,
      name === 'commit' ? h('circle', { cx: 12, cy: 12, r: 3 }) : null,
      name === 'merge' ? [h('circle', { key: 'a', cx: 6, cy: 5, r: 2 }), h('circle', { key: 'b', cx: 6, cy: 19, r: 2 }), h('circle', { key: 'c', cx: 18, cy: 5, r: 2 })] : null,
      name === 'search' ? h('circle', { cx: 10.5, cy: 10.5, r: 6.5 }) : null,
      h('path', { d: paths[name] }));
  }
  function Button({ children, icon, primary, quiet, danger, className, ...props }) {
    return h('button', { type: 'button', ...props, className: ['dhgp-btn', primary && 'dhgp-btn-primary', quiet && 'dhgp-btn-quiet', danger && 'dhgp-btn-danger', className].filter(Boolean).join(' ') }, icon ? h(Icon, { name: icon, size: 14 }) : null, children);
  }
  function Empty({ icon = 'diff', title, description }) {
    return h('div', { className: 'dhgp-empty' }, h(Icon, { name: icon, size: 24 }), h('strong', null, title), description ? h('p', null, description) : null);
  }
  function FileDiff({ path, text, title }) {
    return path ? h(Diff, { text, title: path }) : h('div', { className: 'dhgp-preview' }, h(Empty, { title, description: t('selectFileHint') }));
  }
  function Diff({ text, title }) {
    return h('section', { className: 'dhgp-preview', 'aria-label': title },
      h('div', { className: 'dhgp-preview-head' }, h('span', null, title)),
      text ? h('pre', { className: 'dhgp-diff', tabIndex: 0 }, h('code', null, ...text.split('\n').map((line, index) => {
        const kind = line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ') || line.startsWith('index ') ? 'header' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'remove' : line.startsWith('@@') ? 'hunk' : '';
        return h('span', { key: index, className: 'dhgp-diff-line' + (kind ? ' dhgp-diff-' + kind : '') }, line || '\n');
      }))) : h(Empty, { title: t('emptyDiff'), description: t('emptyDiffHint') }));
  }
  function Panel({ target }) {
    const panelId = useId();
    const [state, setState] = useState(null);
    const [owner, setOwner] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [tab, setTab] = useState('workspace');
    const [query, setQuery] = useState('');
    const [form, setForm] = useState('');
    const [name, setName] = useState('');
    const [base, setBase] = useState('');
    const [source, setSource] = useState('');
    const [message, setMessage] = useState('');
    const [modelKey, setModelKey] = useState(() => window.localStorage.getItem('dsh-hub.git.commit-model') || '');
    const [modelState, setModelState] = useState({ groups: [], current: null });
    const [generating, setGenerating] = useState(false);
    const routeKey = (route) => route ? route.provider + '\t' + route.model : '';
    const selectedRoute = modelKey ? { provider: modelKey.split('\t')[0], model: modelKey.split('\t')[1] } : modelState.current;
    useEffect(() => {
      if (target.sessionId) {
        const fiber = ctx.inject(['modelDirectories'], (scope) => {
          const directory = scope.modelDirectories.directoryFor(target.sessionId);
          scope.effect(() => {
            const sync = () => setModelState(directory.store.getSnapshot());
            const dispose = directory.store.subscribe(sync);
            sync();
            void directory.load().catch((failure) => setError(failure.message || t('error')));
            return dispose;
          }, 'dsh-hub git: commit model');
        });
        return () => { void fiber.dispose(); };
      }
      const fiber = ctx.inject(['remote', 'remote.session'], (scope) => {
        scope.effect(() => {
          let active = true;
          const load = async () => {
            try {
              const result = await scope.remote.session.modelCatalog();
              if (!result.ok) throw RpcError(result.error);
              if (active) setModelState({
                current: result.value.default,
                groups: result.value.groups,
                failures: result.value.failures,
              });
            } catch (failure) {
              if (active) setError(failure.message || t('error'));
            }
          };
          const refresh = () => { void load(); };
          const dispose = [
            scope.on('connection/reset', refresh),
            ...['llm/adapters-updated', 'llm/models-updated', 'settings/document-updated', 'credentials/record-updated', 'credentials/reference-updated'].map((event) => scope.remote.$on(event, refresh)),
          ];
          refresh();
          return () => { active = false; dispose.forEach((stop) => stop()); };
        }, 'dsh-hub git: workspace commit models');
      });
      return () => { void fiber.dispose(); };
    }, [target.sessionId]);
    const chooseModel = (value) => {
      setModelKey(value);
      if (value) window.localStorage.setItem('dsh-hub.git.commit-model', value);
      else window.localStorage.removeItem('dsh-hub.git.commit-model');
    };
    const generateMessage = async () => {
      setGenerating(true); setBusy(true); setError(''); setNotice('');
      try {
        const result = await callHub(ctx, 'git.generateMessage', { ...target, route: selectedRoute, paths: selectedPaths, language: t('commitLanguage') });
        setMessage(result.message);
      } catch (failure) { setError(failure.message || t('error')); }
      finally { setGenerating(false); setBusy(false); }
    };
    const [changes, setChanges] = useState([]);
    const [selectedPaths, setSelectedPaths] = useState([]);
    const [selectedDiffPath, setSelectedDiffPath] = useState(null);
    const [patch, setPatch] = useState('');
    const [messages, setMessages] = useState([]);
    const [selectedMessage, setSelectedMessage] = useState(null);
    const [messageDiff, setMessageDiff] = useState(null);
    const [stashes, setStashes] = useState([]);
    const [mergeConflict, setMergeConflict] = useState(false);
    const [actions, setActions] = useState(() => JSON.parse(window.localStorage.getItem(ACTION_MEMORY) || '{}'));
    const [menuOpen, setMenuOpen] = useState(false);
    const splitRef = useRef(null);
    const menuRef = useRef(null);
    const loadStashes = async () => {
      const value = await callHub(ctx, 'git.stashList', target);
      setStashes(value.stashes || []);
    };
    const loadWorkspace = async () => {
      const files = await callHub(ctx, 'git.changes', target);
      setChanges(files.files || []);
      setSelectedDiffPath(null);
      setPatch('');
      setSelectedPaths((paths) => paths.filter((path) => files.files.some((item) => item.path === path)));
    };
    const load = async () => {
      const status = await callHub(ctx, 'git.status', target);
      setState(status);
      if (status.repository) {
        await loadWorkspace();
        if (target.sessionId) {
          const value = await callHub(ctx, 'git.messageSnapshots', { sessionId: target.sessionId });
          setMessages(value.messages || []);
        }
        if (tab === 'stashes') await loadStashes();
      }
    };
    const read = async (action) => {
      setBusy(true); setError(''); setNotice('');
      try { await action(); }
      catch (failure) { setError(failure.message || t('error')); }
      finally { setBusy(false); }
    };
    useEffect(() => {
      void callHub(ctx, 'git.owner', {}).then((value) => setOwner(value.active ? 'hub' : 'legacy')).catch((failure) => { setOwner('error'); setError(failure.message || t('error')); });
    }, []);
    useEffect(() => {
      if (owner !== 'hub') return;
      setState(null); setSelectedPaths([]); setSelectedMessage(null); setMessageDiff(null); setMessages([]);
      void read(load);
    }, [owner, target.sessionId, target.workspaceId]);
    useEffect(() => {
      if (!menuOpen) return;
      menuRef.current?.querySelector('[aria-checked=true]')?.focus();
      const onDown = (event) => {
        const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
        if (splitRef.current && path.includes(splitRef.current)) return;
        setMenuOpen(false);
      };
      const onKey = (event) => {
        if (event.key === 'Escape') { event.preventDefault(); setMenuOpen(false); splitRef.current?.querySelector('.dhgp-split-caret')?.focus(); }
        if (event.key === 'Tab') setMenuOpen(false);
      };
      document.addEventListener('mousedown', onDown);
      document.addEventListener('keydown', onKey);
      return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
    }, [menuOpen]);
    const run = async (action, data) => {
      setBusy(true); setError(''); setNotice('');
      try {
        let result = await callHub(ctx, 'git.' + action, { ...target, ...data });
        if (result.requireConfirm) {
          if (!window.confirm(t('confirm'))) return;
          result = await callHub(ctx, 'git.' + action, { ...target, ...data, confirmed: true });
        }
        if (result.conflict) { setMergeConflict(true); setError(result.error || t('error')); }
        else {
          if (action === 'merge' || action === 'mergeAbort') setMergeConflict(false);
          setNotice(t('done_' + action));
          setForm(''); setName(''); setBase(''); setSource('');
          if (action === 'stash' || action === 'commit' || (action === 'push' && data.message.trim())) { setMessage(''); setSelectedPaths([]); }
          if (action === 'checkout' || action === 'create') { setSelectedMessage(null); setMessageDiff(null); }
        }
        await load();
        if (['stash', 'stashApply', 'stashDrop'].includes(action) && tab !== 'stashes') await loadStashes();
      } catch (failure) { setError(failure.message || t('error')); }
      finally { setBusy(false); }
    };
    const pickTab = (next) => {
      setTab(next);
      if (next === 'stashes') void read(loadStashes);
    };
    const tabKeys = ['workspace', 'messages', 'stashes'];
    const navigateTabs = (event, key) => {
      let next;
      const index = tabKeys.indexOf(key);
      if (event.key === 'ArrowRight') next = tabKeys[(index + 1) % tabKeys.length];
      if (event.key === 'ArrowLeft') next = tabKeys[(index + tabKeys.length - 1) % tabKeys.length];
      if (event.key === 'Home') next = tabKeys[0];
      if (event.key === 'End') next = tabKeys[tabKeys.length - 1];
      if (next) {
        event.preventDefault();
        document.getElementById(panelId + '-tab-' + next)?.focus();
        pickTab(next);
      }
    };
    const messageTitle = (item, index) => item.title && item.title !== item.messageId ? item.title : `${t('messageLabel')} ${index + 1}`;
    const selectFile = (item) => {
      setSelectedDiffPath(item.path); setPatch('');
      void read(async () => {
        const diff = await callHub(ctx, 'git.diff', { ...target, from: 'HEAD', to: 'WORKTREE', path: item.path });
        setPatch(diff.patch || '');
      });
    };
    const selectMessage = (item) => {
      setSelectedMessage(item.messageId); setMessageDiff(null);
      void read(async () => setMessageDiff(await callHub(ctx, 'git.diffMessage', { ...target, messageId: item.messageId })));
    };
    useEffect(() => {
      if (!notice) return;
      const timer = window.setTimeout(() => setNotice(''), 3200);
      return () => window.clearTimeout(timer);
    }, [notice]);
    const feedback = error || notice || (busy ? t('working') : '');
    const dismiss = () => { setError(''); setNotice(''); };
    const feedbackToast = feedback ? h('div', { className: 'dhgp-feedback' + (error ? ' dhgp-feedback-error' : ''), role: error ? 'alert' : 'status', 'aria-live': error ? 'assertive' : 'polite' }, h('span', null, feedback), busy ? null : h(Button, { quiet: true, icon: 'close', 'aria-label': t('close'), onClick: dismiss })) : null;
    const emptyState = (text) => h('section', { className: 'dhgp' }, h('div', { className: 'dhgp-state', role: error ? 'alert' : 'status' }, h('h2', { className: 'dhgp-heading' }, t('title')), h('p', null, error || text), owner === 'hub' || owner === 'error' ? h(Button, { icon: 'refresh', disabled: busy, onClick: () => void read(owner === 'error' ? async () => { const value = await callHub(ctx, 'git.owner', {}); setOwner(value.active ? 'hub' : 'legacy'); } : load) }, t('refresh')) : null), feedbackToast);
    if (owner === 'legacy') return emptyState(t('owner'));
    if (owner === 'error') return emptyState(error);
    if (owner === null || state === null) return emptyState(error || t('loading'));
    if (!state.repository) return emptyState(error || t('unavailable'));
    const current = state.current || t('detached');
    const commitAction = actions[state.toplevel] === 'push' ? 'push' : 'commit';
    const commitLocked = busy || !message.trim();
    const submit = (mode) => { if (message.trim()) void run(mode, { message: message.trim(), paths: selectedPaths }); };
    const chooseAction = (mode) => {
      setMenuOpen(false);
      if (state.toplevel) {
        const next = { ...actions, [state.toplevel]: mode };
        setActions(next);
        window.localStorage.setItem(ACTION_MEMORY, JSON.stringify(next));
      }
      submit(mode);
    };
    const menuKeys = (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const items = Array.from(event.currentTarget.querySelectorAll('.dhgp-menu-item'));
      const index = items.indexOf(document.activeElement);
      event.preventDefault();
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    };
    const currentGroup = modelState.groups.find((group) => group.id === modelState.current?.provider);
    const currentModel = currentGroup?.models.find((model) => model.id === modelState.current?.model);
    const followLabel = (target.sessionId ? t('followSession') : t('followDefault')) + (modelState.current ? ' · ' + (currentModel?.name || modelState.current.model) : '');
    const savedMissing = modelKey && !modelState.groups.some((group) => group.models.some((model) => routeKey({ provider: group.id, model: model.id }) === modelKey));
    const modelIssueText = (modelState.failures || []).map((failure) => `${failure.name}: ${failure.message}`).join(' · ');
    const modelControl = h('select', { className: 'dhgp-input dhgp-model', value: modelKey, disabled: busy, 'aria-label': t('commitModel'), title: modelKey ? `${selectedRoute.provider} · ${selectedRoute.model}` : followLabel, onChange: (event) => chooseModel(event.target.value) },
      h('option', { value: '' }, followLabel),
      savedMissing ? h('option', { value: modelKey }, `${selectedRoute.provider} · ${selectedRoute.model}`) : null,
      ...modelState.groups.filter((group) => group.models.length > 0).map((group) => h('optgroup', { key: group.id, label: group.name }, ...group.models.map((model) => h('option', { key: model.id, value: routeKey({ provider: group.id, model: model.id }) }, model.name)))));
    const match = (item) => item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
    const local = state.branches.filter(match);
    const remote = state.remoteBranches.filter(match);
    const allSelected = changes.length > 0 && selectedPaths.length === changes.length;
    const branchRow = (item, isRemote) => h('button', {
      key: (isRemote ? 'r:' : 'l:') + item.name, type: 'button', className: 'dhgp-branch', disabled: busy,
      'aria-current': !isRemote && item.name === state.current ? 'true' : undefined,
      title: `${t('choose')} · ${item.name}`, onClick: () => { if (item.name !== state.current) void run('checkout', { branch: item.name }); },
    }, h(Icon, { name: 'branch', size: 14 }), h('span', { className: 'dhgp-branch-name' }, item.name), !isRemote && item.name === state.current ? h(Icon, { name: 'check', size: 14 }) : null);
    const field = (label, control) => h('label', { className: 'dhgp-field' }, h('span', null, label), control);
    const branchSelect = (value, change, placeholder, items) => h('select', { className: 'dhgp-input', value, disabled: busy, onChange: (event) => change(event.target.value) }, h('option', { value: '' }, placeholder), ...items.map((item) => h('option', { key: item.name, value: item.name }, item.name)));
    const formBody = form === 'create' ? h('form', { className: 'dhgp-form', onSubmit: (event) => { event.preventDefault(); void run('create', { name: name.trim(), base: base }); } },
      field(t('name'), h('input', { autoFocus: true, className: 'dhgp-input', value: name, disabled: busy, placeholder: 'feature/', onChange: (event) => setName(event.target.value) })),
      field(t('base'), branchSelect(base, setBase, t('base'), state.branches)),
      h('div', { className: 'dhgp-actions' }, h(Button, { quiet: true, onClick: () => setForm('') }, t('cancel')), h(Button, { type: 'submit', primary: true, disabled: busy || !name.trim() || !(base) }, t('create'))))
      : form === 'merge' ? h('form', { className: 'dhgp-form', onSubmit: (event) => { event.preventDefault(); if (window.confirm(`${t('merge')} ${source} → ${current}?`)) void run('merge', { source, target: state.current }); } },
        field(t('source'), branchSelect(source, setSource, t('source'), state.branches.filter((item) => item.name !== state.current))),
        h('span', { className: 'dhgp-hint' }, `${t('mergeInto')} ${current}`),
        h('div', { className: 'dhgp-actions' }, h(Button, { quiet: true, onClick: () => setForm('') }, t('cancel')), h(Button, { type: 'submit', primary: true, disabled: busy || !source || !state.current }, t('merge')))) : null;
    return h('section', { className: 'dhgp', 'aria-label': t('title') },
      h('header', { className: 'dhgp-top' },
        h('div', { className: 'dhgp-identity' }, h(Icon, { name: 'branch', size: 24 }), h('div', { style: { minWidth: 0 } }, h('h2', { className: 'dhgp-heading' }, current),
          h('div', { className: 'dhgp-meta' }, h('span', { className: 'dhgp-repo', title: state.toplevel }, state.toplevel?.split(/[\\/]/).filter(Boolean).pop()), h('span', null, '·'), h('span', null, state.upstream || t('noUpstream')), h('span', null, '·'), h('span', null, state.dirtyLines ? `${state.dirtyLines} ${t('changed')}` : t('clean'))))),
        h('div', { className: 'dhgp-actions' }, h(Button, { icon: 'refresh', quiet: true, disabled: busy, onClick: () => void read(load) }, t('refresh')), target.workspaceId && getStartSession() ? h(Button, { onClick: () => getStartSession()(target.workspaceId) }, t('newSession')) : null, h(Button, { icon: 'push', disabled: busy, onClick: () => void run('push', { message: '', paths: [] }) }, t('pushOnly')), h(Button, { icon: 'fetch', disabled: busy, onClick: () => void run('fetch', {}) }, t('fetch')))),
      h('div', { className: 'dhgp-body' },
        h('aside', { className: 'dhgp-sidebar', 'aria-label': t('branches') },
          h('div', { className: 'dhgp-section-head' }, h('h3', null, t('branches')), h('span', { className: 'dhgp-count' }, state.branches.length + state.remoteBranches.length)),
          h('label', { className: 'dhgp-search' }, h(Icon, { name: 'search', size: 14 }), h('input', { type: 'search', value: query, placeholder: t('search'), 'aria-label': t('search'), onChange: (event) => setQuery(event.target.value) })),
          h('p', { className: 'dhgp-group-label' }, t('localBranches')), h('div', { className: 'dhgp-branches' }, ...local.map((item) => branchRow(item, false))),
          remote.length ? h('p', { className: 'dhgp-group-label' }, t('remoteBranches')) : null, h('div', { className: 'dhgp-branches' }, ...remote.map((item) => branchRow(item, true))),
          local.length + remote.length === 0 ? h('p', { className: 'dhgp-hint' }, t('noBranches')) : null,
          h('div', { className: 'dhgp-tools' }, h(Button, { icon: 'plus', disabled: busy, 'aria-expanded': form === 'create', onClick: () => { setBase(state.current || ''); setForm(form === 'create' ? '' : 'create'); } }, t('create')), h(Button, { icon: 'merge', disabled: busy, 'aria-expanded': form === 'merge', onClick: () => setForm(form === 'merge' ? '' : 'merge') }, t('merge')), formBody,
            mergeConflict ? h(Button, { danger: true, disabled: busy, onClick: () => void run('mergeAbort', {}) }, t('abortMerge')) : h('details', null, h('summary', { className: 'dhgp-hint' }, t('mergeActions')), h(Button, { danger: true, disabled: busy, onClick: () => void run('mergeAbort', {}) }, t('abortMerge'))))),
        h('div', { className: 'dhgp-main', 'aria-busy': busy },
          h('div', { className: 'dhgp-tabs', role: 'tablist', 'aria-label': t('views') }, ...[['workspace', 'workspace', changes.length], ['messages', 'messageDiff', messages.length], ['stashes', 'stashes', null]].map(([key, label, count]) => h('button', { key, id: panelId + '-tab-' + key, type: 'button', role: 'tab', 'aria-selected': tab === key, 'aria-controls': panelId + '-view-' + key, tabIndex: tab === key ? 0 : -1, onKeyDown: (event) => navigateTabs(event, key), className: 'dhgp-tab', disabled: busy, onClick: () => pickTab(key) }, t(label), count !== null ? h('span', { className: 'dhgp-count' }, count) : null))),
          feedbackToast,
          tab === 'workspace' ? h('div', { id: panelId + '-view-workspace', role: 'tabpanel', 'aria-labelledby': panelId + '-tab-workspace', className: 'dhgp-workspace' },
            h('div', { className: 'dhgp-changes' },
              h('section', { className: 'dhgp-files', 'aria-label': t('changedFiles') }, h('div', { className: 'dhgp-files-head' }, h('label', { className: 'dhgp-check' }, h('input', { type: 'checkbox', checked: allSelected, disabled: busy || changes.length === 0, ref: (node) => { if (node) node.indeterminate = selectedPaths.length > 0 && !allSelected; }, onChange: (event) => setSelectedPaths(event.target.checked ? changes.map((item) => item.path) : []) }), t('selectAll')), h('span', null, `${selectedPaths.length} / ${changes.length}`)),
                changes.length ? h('div', { className: 'dhgp-file-list' }, ...changes.map((item) => h('div', { key: item.path, className: 'dhgp-file' }, h('input', { type: 'checkbox', disabled: busy, checked: selectedPaths.includes(item.path), 'aria-label': `${t('select')} ${item.path}`, onChange: (event) => setSelectedPaths(event.target.checked ? [...selectedPaths, item.path] : selectedPaths.filter((path) => path !== item.path)) }), h('button', { type: 'button', className: 'dhgp-file-select', disabled: busy, 'aria-pressed': selectedDiffPath === item.path, title: item.path, onClick: () => selectFile(item) }, h('span', { className: 'dhgp-file-path' }, item.path), h('span', { className: 'dhgp-file-kind', title: t(item.kind === 'untracked' ? 'untracked' : 'modified') }, item.kind === 'untracked' ? 'U' : 'M'))))) : h(Empty, { icon: 'check', title: t('clean'), description: t('cleanHint') })),
              h(FileDiff, { path: selectedDiffPath, text: patch, title: changes.length ? t('selectFile') : t('workingDiff') })),
            h('form', { className: 'dhgp-commit', onSubmit: (event) => { event.preventDefault(); submit(commitAction); } },
              field(t('commitMessage'), h('textarea', { className: 'dhgp-input', value: message, disabled: busy, placeholder: t('commitPlaceholder'), onChange: (event) => setMessage(event.target.value) })),
              h('div', { className: 'dhgp-commit-foot' }, h('span', { className: 'dhgp-hint' }, (selectedPaths.length ? `${t('selected')} ${selectedPaths.length} ${t('filesUnit')} · ` : '') + t('selectionHint'), modelIssueText ? h('span', { className: 'dhgp-model-issue', title: modelIssueText }, ' · ' + modelIssueText) : null), h('div', { className: 'dhgp-actions' }, modelControl, h(Button, { icon: 'sparkle', disabled: busy || !selectedRoute, onClick: () => void generateMessage() }, generating ? t('generating') : message.trim() ? t('regenerate') : t('generate')), h(Button, { icon: 'stash', disabled: busy || changes.length === 0, onClick: () => void run('stash', { message: message || t('stashMessage'), paths: selectedPaths, includeUntracked: true }) }, t('stash')),
              h('div', { ref: splitRef, className: 'dhgp-split' },
                h(Button, { type: 'submit', className: 'dhgp-split-main', icon: commitAction === 'push' ? 'push' : 'commit', primary: true, disabled: commitLocked }, t(commitAction === 'push' ? 'commitPush' : 'commit')),
                h('button', { type: 'button', className: 'dhgp-btn dhgp-btn-primary dhgp-split-caret', disabled: commitLocked, 'aria-haspopup': 'menu', 'aria-expanded': menuOpen, 'aria-label': t('commitActions'), title: t('commitActions'), onClick: () => setMenuOpen(!menuOpen) }, h(Icon, { name: 'chevron', size: 14 })),
                menuOpen ? h('div', { ref: menuRef, className: 'dhgp-menu', role: 'menu', 'aria-label': t('commitActions'), onKeyDown: menuKeys },
                  ...COMMIT_ACTIONS.map(([mode, label, icon]) => h('button', { key: mode, type: 'button', role: 'menuitemradio', className: 'dhgp-menu-item', 'aria-checked': mode === commitAction, disabled: commitLocked, onClick: () => chooseAction(mode) },
                    h(Icon, { name: icon, size: 14 }), h('span', { className: 'dhgp-menu-item-label' }, t(label)), mode === commitAction ? h('span', { className: 'dhgp-menu-item-mark' }, h(Icon, { name: 'check', size: 14 })) : null))) : null))))) : null,
          tab === 'messages' ? h('div', { id: panelId + '-view-messages', role: 'tabpanel', 'aria-labelledby': panelId + '-tab-messages', className: messages.length ? 'dhgp-message-layout' : 'dhgp-workspace' },
            messages.length ? [h('div', { key: 'list', className: 'dhgp-message-list' }, ...messages.map((item, index) => h('button', { key: item.messageId, type: 'button', className: 'dhgp-message', disabled: busy, 'aria-pressed': selectedMessage === item.messageId, title: item.messageId, onClick: () => selectMessage(item) }, h('span', { className: 'dhgp-record-title' }, messageTitle(item, index)), h('span', { className: 'dhgp-record-meta' }, item.at ? new Date(item.at).toLocaleString() : t('messageDiff'))))), h('div', { key: 'preview', className: 'dhgp-message-preview' }, messageDiff ? [h(Diff, { key: 'before', text: messageDiff.from || '', title: t('before') }), h(Diff, { key: 'after', text: messageDiff.to || '', title: t('after') })] : h(Empty, { title: t('selectMessage'), description: t('messageHint') }))] : h(Empty, { icon: 'diff', title: t('emptyMessages'), description: t('emptyMessagesHint') })) : null,
          tab === 'stashes' ? h('div', { id: panelId + '-view-stashes', role: 'tabpanel', 'aria-labelledby': panelId + '-tab-stashes', className: 'dhgp-records' },
            h('div', { className: 'dhgp-section-head' }, h('h3', null, t('stashes')), h(Button, { quiet: true, icon: 'refresh', disabled: busy, onClick: () => void read(loadStashes) }, t('refresh'))),
            stashes.length ? stashes.map((item) => h('div', { key: item.ref, className: 'dhgp-record' }, h(Icon, { name: 'stash' }), h('div', { className: 'dhgp-record-copy' }, h('span', { className: 'dhgp-record-title', title: item.message }, item.message), h('span', { className: 'dhgp-record-meta' }, item.ref)), h('div', { className: 'dhgp-actions' }, h(Button, { disabled: busy, onClick: () => void run('stashApply', { ref: item.ref }) }, t('applyStash')), h(Button, { danger: true, disabled: busy, onClick: () => void run('stashDrop', { ref: item.ref }) }, t('dropStash'))))) : h(Empty, { icon: 'stash', title: t('emptyStashes'), description: t('emptyStashesHint') })) : null)));
  }
  return function TargetPanel({ target }) {
    return h(Panel, { key: JSON.stringify([target.workspaceId, target.sessionId]), target });
  };
}
