import { readFile, writeFile } from 'node:fs/promises'
const path = new URL('../src/client/mcp.js', import.meta.url)
let s = await readFile(path, 'utf8')
function replace(a,b) { if(!s.includes(a)) throw Error('Missing marker: '+a.slice(0,100)); s=s.replace(a,b) }
replace(' * dsh-mcp-management — 浏览器端（设置 → MCP）。',' * DSH Center — MCP client, derived from dsh-mcp-management 1.1.0 (MIT).')
s=s.replace('（Bootstrap 5 那套观感）','（DSH 主题）')
s=s.replace('color:#fff}', 'color:var(--mp-primary-text)}').replace('background:rgba(127,127,127,.12);','background:var(--mp-hover-bg);').replace('var(--dsw-alias-bg-module-platform, #f2f3f5)','var(--dsw-alias-bg-module-platform)')
s=s.replace(/"\.mp-form select,\.mp-select\{appearance:none;[^\n]+/, '".mp-form select,.mp-select{appearance:auto;padding-right:.5rem}",')
replace('var SECTION_ID = "mcp-management";', 'var SECTION_ID = "dsh-hub-mcp";')
replace('cmdSearch: "搜索 MCP…",', 'cmdSearch: "选择 MCP 以切换启用状态…",')
// Match both locales without coupling to their other copy.
replace('emptyName: "名称必填",', 'emptyName: "请输入名称",\n\t\t\tcommandRequired: "请输入启动命令", urlRequired: "请输入 http(s) URL", timeoutInvalid: "超时须为大于 0 的数字（毫秒）",\n\t\t\tdraftLeave: "有未保存的 MCP 草稿。继续切换或关闭？草稿将保留在当前页面内存中，返回相同目标可继续编辑。刷新页面会清除草稿。",\n\t\t\tdraftKept: "草稿已暂存在当前页面内存，保存前请核对目标路径。",')
replace('emptyName: "Name is required",', 'emptyName: "Name is required",\n\t\t\tcommandRequired: "Command is required", urlRequired: "An http(s) URL is required", timeoutInvalid: "Timeout must be a number greater than 0 (milliseconds)",\n\t\t\tdraftLeave: "There is an unsaved MCP draft. Continue switching or closing? The draft stays in this page’s memory; return to the same target to resume. Reloading the page clears drafts.",\n\t\t\tdraftKept: "Draft kept in this page’s memory. Check the target path before saving.",')
replace('\t\t// ── server form', `\t\t// Drafts remain in memory only: credentials are never put into localStorage.
\t\tvar mcpDrafts = new Map();
\t\tvar activeMcpDrafts = new Map();
\t\tvar fieldSequence = 0;
\t\tfunction allowMcpLeave(t) {
\t\t\treturn !Array.from(activeMcpDrafts.values()).some(Boolean) || window.confirm(t("draftLeave"));
\t\t}
\t\tfunction useMcpDraft(key, initial) {
\t\t\tvar pair = useState(function () { return mcpDrafts.has(key) ? mcpDrafts.get(key) : (typeof initial === "function" ? initial() : initial); });
\t\t\treturn [pair[0], function (next) {
\t\t\t\tpair[1](function (prev) { var value = typeof next === "function" ? next(prev) : next; mcpDrafts.set(key, value); return value; });
\t\t\t}];
\t\t}
\t\tfunction useMcpGuard(key, dirty) {
\t\t\tuseEffect(function () {
\t\t\t\tactiveMcpDrafts.set(key, dirty);
\t\t\t\tvar guard = function (event) { if (!dirty) return; event.preventDefault(); event.returnValue = ""; };
\t\t\t\twindow.addEventListener?.("beforeunload", guard);
\t\t\t\treturn function () { activeMcpDrafts.delete(key); window.removeEventListener?.("beforeunload", guard); };
\t\t\t}, [key, dirty]);
\t\t}
\t\t// ── server form`)
replace('var [draft, setDraft] = useState(function () {', 'var [draft, setDraft] = useMcpDraft(props.draftKey, function () {')
replace('var [fields, setFields] = useState({});', `var [fields, setFields] = useState({});
\t\t\tvar fieldPrefix = useRef("hub-mcp-field-" + (++fieldSequence)).current;
\t\t\tvar draftDirty = mcpDrafts.has(props.draftKey);
\t\t\tuseMcpGuard(props.draftKey, draftDirty);
\t\t\tvar fieldProps = function (name) { return { id: fieldPrefix + "-" + name, "aria-invalid": !!fields[name], "aria-describedby": fields[name] ? fieldPrefix + "-error-" + name : undefined }; };`)
replace('localFields.command = "command required"','localFields.command = t("commandRequired")')
replace('localFields.url = "http(s) URL required"','localFields.url = t("urlRequired")')
replace('if (Object.keys(localFields).length > 0) {', `if (draft.toolCallTimeoutMs.trim() !== "" && (!Number.isFinite(Number(draft.toolCallTimeoutMs)) || Number(draft.toolCallTimeoutMs) <= 0)) localFields.toolCallTimeoutMs = t("timeoutInvalid");
\t\t\t\tif (Object.keys(localFields).length > 0) {`)
replace('setFields(localFields);\n\t\t\t\t\treturn;', 'setFields(localFields);\n\t\t\t\t\tdocument.getElementById?.(fieldPrefix + "-" + Object.keys(localFields)[0])?.focus();\n\t\t\t\t\treturn;')
replace('h("div", { className: "err" }, fields[name])','h("div", { className: "err", id: fieldPrefix + "-error-" + name, role: "alert" }, fields[name])')
// Give each generated field an associated label and accessible error.
for (const name of ['name','transport','command','args','cwd','url','headers','env','timeout','enabled']) {
  const key = name === 'timeout' ? 'toolCallTimeoutMs' : name
  replace(`{ key: "l-${name}" }`, `{ key: "l-${name}", htmlFor: fieldPrefix + "-${key}" }`)
  if (name !== 'enabled') {
    const re = new RegExp('\\{ key: "i-'+name+'", ([^\\n]*?) \\}')
    if (!re.test(s)) throw Error('field '+name)
    s=s.replace(re, `Object.assign(fieldProps("${key}"), { key: "i-${name}", $1 })`)
  }
}
replace('type: "checkbox", checked: draft.enabled', 'id: fieldPrefix + "-enabled", type: "checkbox", checked: draft.enabled')
replace('fieldsRow.push(h("label", { key: "l-enabled"', 'if (fields.toolCallTimeoutMs) fieldsRow.push(field("toolCallTimeoutMs"));\n\n\t\t\tfieldsRow.push(h("label", { key: "l-enabled"')
replace('var [text, setText] = useState("");','var [text, setText] = useMcpDraft(props.draftKey + "/text", "");\n\t\t\tuseMcpGuard(props.draftKey, text.trim() !== "");')
replace('var [replace, setReplace] = useState(false);','var [replace, setReplace] = useMcpDraft(props.draftKey + "/replace", false);')
replace('var [sourceChoice, setSource] = useState("claude");','var [sourceChoice, setSource] = useMcpDraft(props.draftKey + "/source", "claude");')
replace('var [adding, setAdding] = useState(false);\n\t\t\tvar [editing, setEditing] = useState(null);\n\t\t\tvar [importing, setImporting] = useState(false);', `var draftBase = "mcp/" + scope + "/" + (props.targetKey || (data && data.file) || "loading");
\t\t\tvar [adding, setAdding] = useMcpDraft(draftBase + "/adding", false);
\t\t\tvar [editing, setEditing] = useMcpDraft(draftBase + "/editing", null);
\t\t\tvar [importing, setImporting] = useMcpDraft(draftBase + "/importing", false);
\t\t\tvar leave = function () { return allowMcpLeave(t); };
\t\t\tvar formKey = function (name) { return draftBase + "/server/" + name; };
\t\t\tvar clearDraft = function (key) { mcpDrafts.delete(key); activeMcpDrafts.delete(key); };
\t\t\tvar closeForm = function (key, done) { if (!leave()) return; clearDraft(key); done(); };`)
replace('if (ok) {\n\t\t\t\t\t\t\tsetAdding(false);','if (ok) {\n\t\t\t\t\t\t\tclearDraft(formKey(originalName));\n\t\t\t\t\t\t\tsetAdding(false);')
replace('setNotice({ line: line, warnings: value.warnings });', 'clearDraft(draftBase + "/import/" + importing);\n\t\t\t\t\tmcpDrafts.delete(draftBase + "/import/" + importing + "/text");\n\t\t\t\t\tsetNotice({ line: line, warnings: value.warnings });')
replace('onClick: function () { setOverwrite(true); setAdding(true); setImporting(false); }', 'onClick: function () { if (!leave()) return; setOverwrite(true); setAdding(true); setImporting(false); }')
replace('onClick: function () { setImporting(false); setAdding(false); setEditing(editingThis ? null : server); }', 'onClick: function () { if (!leave()) return; setImporting(false); setAdding(false); setEditing(editingThis ? null : server); }')
replace('initial: server,\n\t\t\t\t\t\t\tonCancel: function () { setEditing(null); },', 'initial: server,\n\t\t\t\t\t\t\tdraftKey: formKey(server.name),\n\t\t\t\t\t\t\tonCancel: function () { closeForm(formKey(server.name), function () { setEditing(null); }); },')
// All three toolbar editor switches share the same guard.
s=s.replace(/onClick: function \(\) \{\n(\s*)setNotice\(null\);/g,'onClick: function () {\n$1if (!leave()) return;\n$1setNotice(null);')
replace('onCancel: function () { setAdding(false); setOverwrite(false); },','draftKey: formKey(""),\n\t\t\t\t\t\tonCancel: function () { closeForm(formKey(""), function () { setAdding(false); setOverwrite(false); }); },')
replace('key: importing,\n\t\t\t\t\t\texternal:', 'key: importing,\n\t\t\t\t\t\tdraftKey: draftBase + "/import/" + importing,\n\t\t\t\t\t\texternal:')
replace('onCancel: function () { setImporting(false); setOverwrite(false); },','onCancel: function () { closeForm(draftBase + "/import/" + importing, function () { mcpDrafts.delete(draftBase + "/import/" + importing + "/text"); setImporting(false); setOverwrite(false); }); },')
replace('if (busy) return;\n\t\t\t\tsetDirDraft(value);','if (busy || !allowMcpLeave(t)) return;\n\t\t\t\tsetDirDraft(value);')
replace('onClick: function () { setTab("global"); }', 'onClick: function () { if (!busy && allowMcpLeave(t)) setTab("global"); }')
replace('onClick: function () { setTab("project"); }', 'onClick: function () { if (!busy && allowMcpLeave(t)) setTab("project"); }')
replace('key: tab === "project" ? JSON.stringify([projectDir, shownDir]) : "global",','key: tab === "project" ? JSON.stringify([projectDir, shownDir]) : "global",\n\t\t\t\t\ttargetKey: tab === "global" ? "settings-global" : pathKey(projectDir || shownDir),')
replace('var close = function () {\n\t\t\t\tif (dialog.current', 'var close = function () {\n\t\t\t\tif (working.current || !allowMcpLeave(t)) return;\n\t\t\t\tif (dialog.current')
replace('var setTarget = function (next) {\n\t\t\t\t\ttarget = next;', 'var setTarget = function (next) {\n\t\t\t\t\tif (next !== null && target && target.workspaceId !== next.workspaceId && !allowMcpLeave(t)) return;\n\t\t\t\t\ttarget = next;')
// Returning to an editor shows retained drafts, including after an outer settings navigation.
replace('cardHead,\n\t\t\t\tstatusRow,', 'cardHead,\n\t\t\t\tstatusRow,\n\t\t\t\tadding || editing || importing ? h("div", { className: "mp-note", role: "status" }, t("draftKept")) : null,')
await writeFile(path,s)
