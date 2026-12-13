/**
 * DSH Center — MCP client, derived from dsh-mcp-management 1.1.0 (MIT).
 *
 * 这份文件是**单文件** ModuleLoader 模块：宿主只按 package.json 的
 * exports["./client"] 取一个脚本地址，没有打包步骤，所以不能拆成多个文件 import。
 * 改的时候按下面的段落找，别改变缩进风格（tab）与工厂函数签名。
 *
 *   1. rpc        调用 /api/mcp-management，把 envelope 还原成异常
 *   2. locale     zh / en 文案表
 *   3. styles     注入一次 <style id="dsh-mcp-management-styles">（DSH 主题）
 *   4. helpers    args / env / headers 的文本 ↔ 结构互转
 *   5. form       单条服务器的编辑表单
 *   6. import     粘贴别人给的 MCP JSON（预览走 dryRun，导入走同名覆盖开关）
 *   7. panel      一个作用域（全局 / 项目）的列表与操作
 *   8. section    整个设置页签：tab、项目目录选择、旧条目迁移提示
 *   9. workspace  项目菜单、独立弹窗和固定 workspaceId 的管理操作
 *  10. navIcon    设置导航里本页那颗图标（走宿主的 settings.section.icon 槽）
 *  11. mcpPicker  裸 `/mcp` 的选择器：state → option、选中 → 一条 `/mcp on|off`
 *  12. plugin     注册设置页、会话页签及工作区菜单
 */

window.__ModuleLoader__.load({
	id: "dsh-mcp-management",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		"use strict";

		var React = require("react");
		var h = React.createElement;
		var useState = React.useState;
		var useEffect = React.useEffect;
		var useCallback = React.useCallback;
		var useMemo = React.useMemo;
		var useRef = React.useRef;
		var useSyncExternalStore = React.useSyncExternalStore;

		// ── rpc ────────────────────────────────────────────────────────────────
		var CHANNEL = "/api";
		var PREFIX = "dsh-hub";

		function RpcError(error) {
			var err = new Error(error.code + ": " + error.message);
			err.name = "McpPresetsRpcError";
			err.code = error.code;
			err.fields = error.details && error.details.fields ? error.details.fields : undefined;
			err.details = error.details;
			return err;
		}

		async function callRpc(ctx, action, data) {
			var connection = ctx.connection;
			if (connection === undefined) throw new Error("connection service unavailable");
			var raw = await connection.rpc.call(CHANNEL, PREFIX, {
				action: "mcp." + action,
				data: data === undefined ? null : data,
			});
			if (raw && raw.ok) return raw.value;
			throw RpcError((raw && raw.error) || { code: "internal", message: "empty response" });
		}

		function errorMessage(err) {
			if (err && err.name === "McpPresetsRpcError") return err.message;
			return err instanceof Error ? err.message : String(err);
		}

		// ── 宿主版本 ───────────────────────────────────────────────────────────
		/**
		 * 与宿主 constants.js 的 PROTOCOL_REVISION 对齐。
		 *
		 * 插件更新时浏览器那半换了、宿主那半还在跑启动时加载的那份（要重启 DSH 才换），
		 * 于是面板会拿不到新字段（比如项目下拉的 title），看着像“功能坏了”。
		 * 宿主在 state 里回 revision；低于这里的数（旧版干脆不发）就说明对面是旧宿主。
		 */
		var REQUIRED_REVISION = 3;

		function hostRevision(state) {
			var value = state === undefined || state === null ? undefined : state.revision;
			return typeof value === "number" && isFinite(value) ? value : 0;
		}

		/** 只有拿到过 state 才判断：首屏加载中不弹提示，免得闪一下。 */
		function hostStale(state) {
			if (state === undefined || state === null || state.loading === true) return false;
			return hostRevision(state) < REQUIRED_REVISION;
		}

		// ── locale ─────────────────────────────────────────────────────────────
		var NS = "mcpManagement";
		var zh = {
			nav: "MCP",
			title: "MCP 管理",
			workspaceManage: "MCP 管理",
			workspaceTitle: "项目 MCP 管理 · {title}",
			workspaceRestart: "请重启 DeepSeek Harness，加载新版宿主后再打开项目 MCP 管理。",
			workspaceBadState: "宿主返回的项目配置与当前项目不匹配，请刷新后重试。",
			close: "关闭",
			intro: "全局 MCP 任何项目都能用；项目 MCP 只属于某一个工作目录，打开那个目录的会话才会看见。改完立即生效，不用新建会话。",
			scopeLabel: "作用范围", currentProject: "当前项目", otherPath: "输入其他路径", applyPath: "使用路径", tabGlobal: "全局",
			tabProject: "项目",
			globalHint: "写到 profile 的 mcp.yml，所有项目、所有会话共用。",
			projectHint: "写到项目里的 .dsh/mcp.yml，只在这个目录的会话里出现。",
			file: "文件",
			restartTitle: "插件已更新，重启 DeepSeek-Harness 后生效",
			restartBody: "重启前项目下拉可能不全，也可以直接在「项目目录」里填路径。",
			restartDetail: "宿主接口 {revision} / 需要 {required}",
			restartRevisionOld: "旧版",
			statusOk: "正常",
			statusMissing: "文件不存在",
			statusEmpty: "空白文件",
			statusInvalid: "文件损坏",
			refresh: "刷新",
			reload: "重新加载",
			add: "添加 MCP",
			createFile: "创建文件",
			noServers: "还没有 MCP 服务器。",
			missingHint: "这个文件还不存在。第一次添加 MCP（或点「创建文件」）时会自动建好。",
			emptyHint: "文件存在但是空的，往里加一个 MCP 就行。",
			invalidHint: "这个文件解析不了，里面的 MCP 没有挂载。修好文件后点「重新加载」；也可以直接用覆盖写入重建。",
			overwrite: "覆盖重建",
			connectedAgents: "{mounted} 个会话已挂载",
			agentsHint: "当前共 {agents} 个会话看到这份配置",
			mountError: "挂载失败：{error}",
			projectDir: "项目目录",
			projectDirPlaceholder: "D:\\work\\my-project",
			dirPath: "路径",
			dirPending: "按回车或移开焦点后生效",
			useCurrent: "用当前会话目录",
			knownProjects: "已知项目",
			pickProject: "选择已知项目…",
			noProject: "还没有打开过任何项目。可以先填一个绝对路径。",
			name: "名称",
			nameHint: "工具前缀 mcp__<名称>__*，只能用字母数字 _ -",
			transport: "传输方式",
			command: "命令",
			args: "参数（每行一个）",
			argsHint: '空白原样保留；空参数写为 ""；含换行的参数使用 JSON 字符串，如 "line\\nbreak"。',
			argsInvalid: "请检查双引号参数的 JSON 字符串语法。",
			cwd: "工作目录",
			url: "URL",
			env: "环境变量（每行 KEY=VALUE）",
			headers: "请求头（每行 Key: Value）",
			timeout: "调用超时（毫秒）",
			enabled: "启用",
			copyJson: "复制为 JSON",
			copied: "已复制",
			copyJsonFailed: "复制失败",
			copyJsonHint: "把当前表单复制成 mcpServers JSON（字段跟 mcp.yml 一致）：发给别人，或再「粘贴 JSON 导入」回来",
			save: "保存",
			cancel: "取消",
			edit: "编辑",
			remove: "删除",
			test: "测试", retest: "重新测试", serviceEnabled: "已启用", serviceDisabled: "已停用",
			probeIdle: "尚未测试", probeSuccess: "最近测试：连接成功", probeError: "最近测试：连接失败", probeDetails: "查看原因",
			enable: "启用",
			disable: "停用",
			testing: "测试中…",
			okTools: "最近测试：连通 · {count} 个工具 · {ms} ms",
			probeFailed: "连接失败：{error}",
			loading: "加载中…",
			error: "操作失败",
			emptyName: "请输入名称",
			commandRequired: "请输入启动命令", urlRequired: "请输入 http(s) URL", timeoutInvalid: "超时须为大于 0 的数字（毫秒）",
			draftLeave: "有未保存的 MCP 草稿。继续切换或关闭？草稿将保留在当前页面内存中，返回相同目标可继续编辑。刷新页面会清除草稿。",
			draftKept: "草稿已暂存在当前页面内存，保存前请核对目标路径。",
			removeConfirm: "删除 MCP「{name}」？",
			legacyTitle: "检测到 {count} 个旧式全局 MCP",
			legacyBody: "cordis.patch.yml 的顶层还挂着：{names}。请先通过旧版 MCP 管理插件迁移到 mcp.yml。",
			partial: "部分条目被跳过：{text}",
			importJson: "粘贴 JSON 导入",
			importExternal: "从 Claude / Codex 导入",
			importSource: "来源",
			importClaudeHint: "选择或粘贴项目 .mcp.json 或 Claude Desktop 的 claude_desktop_config.json。",
			importCodexHint: "选择或粘贴项目 .codex/config.toml 或用户 ~/.codex/config.toml。",
			importPickFile: "选择配置文件",
			importPaste: "粘贴配置内容",
			importReading: "正在读取文件…",
			importReadError: "读取文件失败：{name}",
			importWarnings: "导入警告：{text}",
			importTitle: "从 JSON 导入 MCP",
			importHint: "把别人给的 MCP 配置整段粘进来就行：mcpServers 映射、服务器数组、单条对象、裸名称映射都能认；尾随逗号、代码围栏、整行注释会自动清掉。",
			importPlaceholder: "{\n  \"mcpServers\": {\n    \"ida\": {\n      \"command\": \"D:\\\\tools\\\\ida\\\\idalib-mcp.exe\",\n      \"args\": [\"--stdio\"]\n    }\n  }\n}",
			importChecking: "解析中…",
			importShape: "识别为 {shape}",
			importPreview: "共 {count} 项",
			importSkipDup: "同名已存在，将被跳过：{names}",
			importReplace: "同名覆盖",
			importReplaceHint: "勾上则用导入配置里的定义替换同名的服务器，不勾则跳过。",
			importDo: "导入",
			importNothing: "还没解析出服务器",
			importDone: "已导入 {count} 项：{names}",
			importDoneSkip: " · 跳过同名 {count} 项",
			importNothingToDo: "没有需要写入的改动",
			viewTab: "MCP",
			viewTitle: "当前项目的 MCP",
			viewProjectTag: "项目",
			viewGlobalTag: "全局",
			viewServerCount: "{count} 个",
			viewNoSession: "还没拿到这个会话的工作目录，换一个会话再看。",
			viewAddProject: "为此项目添加 MCP",
			rowSaved: "已保存",
			viewNoProjectServers: "这个项目还没配 MCP。",
			viewNoGlobalServers: "全局没有 MCP。",
			viewProjectHint: "项目清单写在 {file}，只在这个目录的会话里出现；增删改去 设置 → MCP → 项目。",
			viewGlobalHint: "全局清单在 设置 → MCP → 全局，改完立即生效。",
			// /mcp 指令：裸调用弹出的服务器选择器（选中即启停）
			cmdSearch: "选择 MCP 以切换启用状态…",
			cmdEmpty: "还没有 MCP：用 /mcp add <名字> <命令或 URL> 加一个，或去 设置 → MCP",
			cmdNoResults: "没有匹配的 MCP",
			cmdDisabled: "已停用",
			cmdGroupProject: "项目",
			cmdGroupGlobal: "全局",
		};
		var en = {
			nav: "MCP",
			title: "MCP",
			workspaceManage: "Manage MCP",
			workspaceTitle: "Manage project MCP · {title}",
			workspaceRestart: "Restart DeepSeek Harness to load the updated host, then reopen project MCP management.",
			workspaceBadState: "The host returned configuration for a different project or incomplete data. Refresh to try again.",
			close: "Close",
			intro: "Global MCP servers work in every project; project servers belong to one working directory and only appear in sessions opened there. Edits apply right away — no new session needed.",
			scopeLabel: "Scope", currentProject: "Current project", otherPath: "Enter another path", applyPath: "Use path", tabGlobal: "Global",
			tabProject: "Project",
			globalHint: "Stored in the profile's mcp.yml — shared by all projects and sessions.",
			projectHint: "Stored in the project's .dsh/mcp.yml — only visible in sessions of that directory.",
			file: "File",
			restartTitle: "Plugin updated — restart DeepSeek-Harness to apply it",
			restartBody: "The project list may be incomplete until then; you can also type a path into Project directory.",
			restartDetail: "host wire revision {revision} / needs {required}",
			restartRevisionOld: "old",
			statusOk: "OK",
			statusMissing: "missing",
			statusEmpty: "empty",
			statusInvalid: "broken",
			refresh: "Refresh",
			reload: "Reload",
			add: "Add MCP",
			createFile: "Create file",
			noServers: "No MCP server yet.",
			missingHint: "This file does not exist yet. Adding the first server (or “Create file”) writes it.",
			emptyHint: "The file exists but lists no server.",
			invalidHint: "This file does not parse, so its servers are not mounted. Fix it and press “Reload”, or overwrite it with the form.",
			overwrite: "Overwrite",
			connectedAgents: "{mounted} session(s) mounted",
			agentsHint: "{agents} session(s) see this configuration",
			mountError: "Mount failed: {error}",
			projectDir: "Project directory",
			projectDirPlaceholder: "D:\\work\\my-project",
			dirPath: "Path",
			dirPending: "Press Enter or leave the field to apply",
			useCurrent: "Use current session",
			knownProjects: "Known projects",
			pickProject: "Pick a known project…",
			noProject: "No project opened yet — type an absolute path.",
			name: "Name",
			nameHint: "Tool prefix mcp__<name>__*; letters, digits, _ and - only",
			transport: "Transport",
			command: "Command",
			args: "Args (one per line)",
			argsHint: 'Whitespace is preserved. Use "" for an empty argument and a JSON string such as "line\\nbreak" for embedded newlines.',
			argsInvalid: "Check the JSON string syntax of quoted arguments.",
			cwd: "Working dir",
			url: "URL",
			env: "Env (KEY=VALUE per line)",
			headers: "Headers (Key: Value per line)",
			timeout: "Call timeout (ms)",
			enabled: "Enabled",
			copyJson: "Copy as JSON",
			copied: "Copied",
			copyJsonFailed: "Copy failed",
			copyJsonHint: "Copy this form as mcpServers JSON (same fields as mcp.yml) — share it, or paste it back through “Paste JSON”",
			save: "Save",
			cancel: "Cancel",
			edit: "Edit",
			remove: "Delete",
			test: "Test", retest: "Retest", serviceEnabled: "Enabled", serviceDisabled: "Disabled",
			probeIdle: "Not tested", probeSuccess: "Last test: connected", probeError: "Last test: connection failed", probeDetails: "Show reason",
			enable: "Enable",
			disable: "Disable",
			testing: "Testing…",
			okTools: "Last test: connected · {count} tools · {ms} ms",
			probeFailed: "Connection failed: {error}",
			loading: "Loading…",
			error: "Operation failed",
			emptyName: "Name is required",
			commandRequired: "Command is required", urlRequired: "An http(s) URL is required", timeoutInvalid: "Timeout must be a number greater than 0 (milliseconds)",
			draftLeave: "There is an unsaved MCP draft. Continue switching or closing? The draft stays in this page’s memory; return to the same target to resume. Reloading the page clears drafts.",
			draftKept: "Draft kept in this page’s memory. Check the target path before saving.",
			removeConfirm: "Delete MCP “{name}”?",
			legacyTitle: "{count} legacy global MCP server(s) found",
			legacyBody: "cordis.patch.yml still mounts: {names}. Use the original MCP Management plugin to move them into mcp.yml.",
			partial: "Skipped: {text}",
			importJson: "Paste JSON",
			importExternal: "Import from Claude / Codex",
			importSource: "Source",
			importClaudeHint: "Choose or paste the project's .mcp.json or Claude Desktop's claude_desktop_config.json.",
			importCodexHint: "Choose or paste the project's .codex/config.toml or the user's ~/.codex/config.toml.",
			importPickFile: "Choose configuration file",
			importPaste: "Paste configuration text",
			importReading: "Reading file…",
			importReadError: "Could not read file: {name}",
			importWarnings: "Import warnings: {text}",
			importTitle: "Import MCP from JSON",
			importHint: "Paste any MCP config you were given: mcpServers maps, server arrays, a single server object, or a bare name map. Trailing commas, code fences and full-line comments are cleaned up.",
			importPlaceholder: "{\n  \"mcpServers\": {\n    \"ida\": {\n      \"command\": \"D:\\\\tools\\\\ida\\\\idalib-mcp.exe\",\n      \"args\": [\"--stdio\"]\n    }\n  }\n}",
			importChecking: "Parsing…",
			importShape: "Detected {shape}",
			importPreview: "{count} server(s)",
			importSkipDup: "Same name already exists, will be skipped: {names}",
			importReplace: "Replace same name",
			importReplaceHint: "Replaces servers with the same name; otherwise they are skipped.",
			importDo: "Import",
			importNothing: "No server parsed yet",
			importDone: "Imported {count}: {names}",
			importDoneSkip: " · skipped {count} duplicate(s)",
			importNothingToDo: "Nothing to write",
			viewTab: "MCP",
			viewTitle: "MCP of this project",
			viewProjectTag: "Project",
			viewGlobalTag: "Global",
			viewServerCount: "{count} server(s)",
			viewNoSession: "This session's working directory is not known yet — open another session.",
			viewAddProject: "Add MCP to this project",
			rowSaved: "Saved",
			viewNoProjectServers: "This project has no MCP yet.",
			viewNoGlobalServers: "No global MCP.",
			viewProjectHint: "The project list lives in {file} and only shows up in sessions of this directory; edit it in Settings → MCP → Project.",
			viewGlobalHint: "The global list is in Settings → MCP → Global and applies immediately.",
			// `/mcp` picker shown on a bare invocation
			cmdSearch: "Select an MCP server to toggle it…",
			cmdEmpty: "No MCP yet — add one with /mcp add <name> <command or URL>, or in Settings → MCP",
			cmdNoResults: "No matching MCP",
			cmdDisabled: "disabled",
			cmdGroupProject: "Project",
			cmdGroupGlobal: "Global",
		};

		function format(text, params) {
			if (params === undefined) return text;
			return text.replace(/\{(\w+)\}/g, function (_, key) {
				return params[key] === undefined ? "" : String(params[key]);
			});
		}

		// ── navIcon ────────────────────────────────────────────────────────────
		// MCP 官方 mark（modelcontextprotocol.io 的 favicon 图形：三条圆头弧线拼出的 M 形）。
		// 只留描边、去掉官方图里的黑底方块，颜色交给 currentColor。
		var MCP_MARK_PATHS = [
			"M23.5996 85.2532L86.2021 22.6507C94.8457 14.0071 108.86 14.0071 117.503 22.6507C126.147 31.2942 126.147 45.3083 117.503 53.9519L70.2254 101.23",
			"M70.8789 100.578L117.504 53.952C126.148 45.3083 140.163 45.3083 148.806 53.952L149.132 54.278C157.776 62.9216 157.776 76.9357 149.132 85.5792L92.5139 142.198C89.6327 145.079 89.6327 149.75 92.5139 152.631L104.14 164.257",
			"M101.853 38.3013L55.553 84.6011C46.9094 93.2447 46.9094 107.258 55.553 115.902C64.1966 124.546 78.2106 124.546 86.8543 115.902L133.154 69.6025",
		];

		/**
		 * 导航图标：宿主在 settings.section.icon 里交过来的是 { size, active }。
		 * 描边色用 currentColor，选中态跟着导航按钮的文字色走，不用自己判 active。
		 */
		function McpNavIcon(props) {
			var size = props !== null && props !== undefined && typeof props.size === "number" && props.size > 0 ? props.size : 16;
			return h(
				"svg",
				{
					xmlns: "http://www.w3.org/2000/svg",
					viewBox: "0 0 180 180",
					width: size,
					height: size,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 13,
					strokeLinecap: "round",
					"aria-hidden": "true",
					focusable: "false",
				},
				MCP_MARK_PATHS.map(function (d) {
					return h("path", { key: d, d: d });
				}),
			);
		}

		// Settings, conversation and workspace dialogs inherit the active DSH palette; the subagent menu is a body portal, so each model chip placed inside its rows carries the same variables itself.
		var STYLE_ID = "dsh-hub-mcp-styles";
		var CSS = [
			".mp-root,.mp-view,.mp-project-dialog,.mp-subagent-model-badge{"
			+ "color-scheme:inherit;"
			+ "--mp-fs:var(--dsh-content-font-size-secondary,.8125rem);--mp-fs-sm:.75rem;--mp-fs-xs:.6875rem;"
			+ "--mp-radius:.375rem;--mp-radius-sm:.25rem;--mp-radius-lg:.5rem;"
			+ "--mp-page:var(--dsw-alias-bg-base);--mp-body:var(--dsw-alias-label-primary);--mp-muted:var(--dsw-alias-label-secondary);--mp-subtle:var(--mp-muted);"
			+ "--mp-border:var(--dsw-alias-border-l2);--mp-border-strong:var(--dsw-alias-border-l4);"
			+ "--mp-surface:var(--dsw-alias-bg-layer-1);--mp-surface-2:var(--dsw-alias-bg-module-platform);--mp-surface-3:var(--dsw-alias-bg-overlay);"
			+ "--mp-primary:var(--dsw-alias-state-business-primary);--mp-primary-bg:var(--dsw-alias-button-primary-fill);--mp-primary-border:var(--mp-primary-bg);--mp-primary-text:var(--dsw-alias-label-primary-inverted);"
			+ "--mp-primary-soft:var(--dsw-alias-state-business-tertiary);--mp-primary-softer:var(--dsw-alias-interactive-bg-active);"
			+ "--mp-success:color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--mp-body));--mp-success-soft:var(--dsw-alias-state-success-tertiary);--mp-success-border:color-mix(in srgb,var(--mp-success) 35%,transparent);"
			+ "--mp-danger:color-mix(in srgb,var(--dsw-alias-state-error-primary) 75%,var(--mp-body));--mp-danger-soft:var(--dsw-alias-interactive-bg-hover-danger);--mp-danger-border:color-mix(in srgb,var(--mp-danger) 35%,transparent);"
			+ "--mp-warning:color-mix(in srgb,var(--dsw-alias-state-warn-label) 55%,var(--mp-body));--mp-warning-soft:var(--dsw-alias-state-warn-tertiary);--mp-warning-border:color-mix(in srgb,var(--mp-warning) 35%,transparent);"
			+ "--mp-warn-bg:var(--mp-warning-soft);--mp-warn-border:var(--mp-warning-border);--mp-warn-text:var(--mp-warning);"
			+ "--mp-danger-bg:var(--mp-danger-soft);--mp-danger-text:var(--mp-danger);"
			+ "--mp-info-bg:var(--mp-primary-soft);--mp-info-border:var(--mp-border);--mp-info-text:var(--mp-body);"
			+ "--mp-success-bg:var(--mp-success-soft);--mp-success-text:var(--mp-success);"
			+ "--mp-hover-bg:var(--dsw-alias-interactive-bg-hover);--mp-active-bg:var(--dsw-alias-interactive-bg-active);"
			+ "--mp-focus-ring:0 0 0 var(--dsw-focus-ring-width,2px) var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));--mp-shadow-sm:0 1px 3px var(--dsw-alias-border-l2);--mp-modal-mask:var(--dsw-alias-bg-mask-1);"
			+ "--mp-mono:var(--ds-font-family-code,monospace);"
			+ "}",

			// —— 骨架 ——
			// 宽度约束写在容器上：面板/卡片里的文字、表单栅格会按自己的内容顶宽，
			// 不压住的话整栏能横向滚（窄栏里尤其明显）。长串路径、URL 一律 break-anywhere。
			// 设置页骨架（MCP 管理与 AGENTS.md 规则共用）：head / bar / panel 纵向 1rem 节奏，
			// 字号与行高由根节点下发；宿主 .options 是零间距的普通块级容器，这段节奏完全由这里撑起。
			".mp-root.mp-settings,.mp-root.dhr{display:flex;flex-direction:column;gap:1rem;font-size:var(--mp-fs);line-height:1.5;color:var(--mp-body);-webkit-font-smoothing:antialiased;min-width:0;max-width:100%}.mp-root.mp-settings{background:transparent}",
			// 注意：**不要**给 .mp-view 的后代下发通配规则（body 级通配可以，但这一栏不行）——
			// 对话区里输入框那一条不在本栏里，通配一旦越界把它的 width 改了，输入框就能被拉宽；
			// 这一栏的宽度只由自己的容器和行内元素控制，不需要外部通配。
			".mp-root *{box-sizing:border-box;min-width:0}",
			// 每个会被文字内容撑开的文本节点都给一条兜底：不靠具体类名也能截断/折行。
			".mp-root :is(p,div,span,label,strong,section){overflow-wrap:anywhere}",
			".mp-spacer{flex:1 1 auto;min-width:0;max-width:100%}",
			".mp-mono{font-family:var(--mp-mono)}",
			".mp-muted{color:var(--mp-muted)}",

			// —— 页头：h2 对齐 BS5 的 fs-5 + fw-semibold ——
			".mp-head{display:flex;flex-direction:column;gap:.25rem}",
			".mp-head h2{margin:0;font-size:1rem;line-height:1.4;font-weight:600;color:var(--mp-body)}",
			".mp-head p{margin:0;max-width:76ch;color:var(--mp-muted);font-size:var(--mp-fs-sm);line-height:1.55;overflow-wrap:anywhere}",

			// —— 项目弹窗：原生 dialog 提供模态层、焦点约束与 Escape ——
			".mp-project-dialog{box-sizing:border-box;width:min(48rem,calc(100% - 2rem));max-height:calc(100% - var(--dsh-frame-overlay-top,1.5rem) - 1.5rem);margin:auto;padding:0;overflow:hidden;border:1px solid var(--mp-border);border-radius:.875rem;background:var(--mp-surface);color:var(--mp-body);box-shadow:0 16px 48px var(--mp-modal-mask)}",
			".mp-project-dialog::backdrop{background:var(--mp-modal-mask);clip-path:inset(var(--dsh-frame-chrome-top,0px) 0 0)}",
			".mp-project-dialog[open]{display:flex;flex-direction:column}",
			".mp-project-dialog-head{display:flex;flex:none;align-items:center;justify-content:space-between;gap:.75rem;padding:1rem 1.25rem;border-bottom:1px solid var(--mp-border)}",
			".mp-project-dialog-head .mp-head{min-width:0;overflow-wrap:anywhere}",
			".mp-project-dialog-head>.mp-btn{flex:none;align-self:flex-start}",
			".mp-project-dialog-body{min-height:0;overflow:auto;padding:1rem 1.25rem;overscroll-behavior:contain}",
			"@media(max-width:480px){.mp-project-dialog-head,.mp-project-dialog-body{padding:.75rem}}",

			// —— 按钮：BS5 .btn 的尺寸与 .btn-sm 的内距，四种变体 ——
			".mp-btn{display:inline-flex;align-items:center;justify-content:center;gap:.35em;box-sizing:border-box;height:2rem;padding:.25rem .75rem;border:1px solid var(--mp-border-strong);border-radius:var(--mp-radius);background:var(--mp-surface);color:var(--mp-body);font-family:inherit;font-size:var(--mp-fs);font-weight:500;line-height:1.5;white-space:nowrap;text-decoration:none;cursor:pointer;-webkit-user-select:none;user-select:none;transition:color .12s ease-in-out,background-color .12s ease-in-out,border-color .12s ease-in-out,box-shadow .12s ease-in-out}",
			".mp-btn:hover:not(:disabled){background:var(--mp-surface-2);border-color:var(--mp-border-strong);color:var(--mp-body)}",
			".mp-btn:active:not(:disabled){background:var(--mp-surface-3)}",
			".mp-btn:focus-visible{outline:0;box-shadow:var(--mp-focus-ring)}",
			".mp-btn:disabled{opacity:.55;cursor:not-allowed;box-shadow:none}",
			".mp-btn.primary{background:var(--mp-primary-bg);border-color:var(--mp-primary-border);color:var(--mp-primary-text);box-shadow:var(--mp-shadow-sm)}",
			// hover 时 .mp-btn:hover:not(:disabled) 的特异度 (0,3,0) 高于 .mp-btn.primary (0,2,0)，会把 color 换回 --mp-body，
			// 结果深色 hover 底上压了深色文字；这里在同一层级 (0,4,0) 重新声明主按钮文字色，让 hover 底色与文字始终成对。
			".mp-btn.primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover);border-color:var(--dsw-alias-button-primary-hover);color:var(--mp-primary-text)}",
			".mp-btn.primary:active:not(:disabled){filter:brightness(.94);background:var(--mp-primary-bg)}",
			".mp-btn.danger{color:var(--mp-danger);border-color:var(--mp-danger-border);background:transparent}",
			".mp-btn.danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);border-color:var(--mp-danger);color:var(--mp-danger)}",
			".mp-btn.ghost{border-color:transparent;background:transparent;color:var(--mp-muted)}",
			".mp-btn.ghost:hover:not(:disabled){background:var(--mp-hover-bg);color:var(--mp-body)}",
			".mp-btn.sm{height:1.625rem;padding:.125rem .5rem;font-size:var(--mp-fs-sm);border-radius:var(--mp-radius-sm)}",
			// 「复制为 JSON」的回执直接在按钮文案上换（复制为 JSON → 已复制），
			// 定个最小宽度，免得 1.6s 里旁边两个按钮跟着左右跳一下。
			".mp-btn.copy{min-width:6.5rem}",
			// 按钮组：BS5 .btn-group 的圆角切法（相邻按钮只留外圆角，中间一道分隔线）
			".mp-btngroup{display:inline-flex;align-items:stretch}",
			".mp-btngroup>.mp-btn{border-radius:0;margin-left:-1px}",
			".mp-btngroup>.mp-btn:first-child{border-top-left-radius:var(--mp-radius);border-bottom-left-radius:var(--mp-radius);margin-left:0}",
			".mp-btngroup>.mp-btn:last-child{border-top-right-radius:var(--mp-radius);border-bottom-right-radius:var(--mp-radius)}",
			".mp-btngroup>.mp-btn:hover,.mp-btngroup>.mp-btn:focus-visible{z-index:1;position:relative}",

			// —— 分段控制器（BS5 换成了 btn-group + radio 的样子） ——
			".mp-seg{display:inline-flex;padding:.125rem;border:1px solid var(--mp-border);border-radius:var(--mp-radius);background:var(--mp-surface-2)}",
			".mp-seg>button{border:0;background:transparent;color:var(--mp-muted);font-family:inherit;font-size:var(--mp-fs-sm);font-weight:500;line-height:1.5;padding:.2rem .85rem;border-radius:calc(var(--mp-radius) - 2px);cursor:pointer;transition:background-color .12s ease-in-out,color .12s ease-in-out,box-shadow .12s ease-in-out}",
			".mp-seg>button:hover{color:var(--mp-body)}",
			".mp-seg>button:focus-visible{outline:0;box-shadow:var(--mp-focus-ring)}",
			".mp-seg>button.on{background:var(--mp-surface);color:var(--mp-primary);font-weight:600;box-shadow:var(--mp-shadow-sm)}",

			// —— 工具条 / 行 ——
			".mp-bar{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-height:1.75rem}",
			".mp-row{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-width:0}",

			// —— 卡片：BS5 .card（1px 描边、.5rem 圆角、--bs-card-spacer 内距） ——
			".mp-panel{border:1px solid var(--mp-border);border-radius:var(--mp-radius-lg);background:var(--mp-surface);box-shadow:var(--mp-shadow-sm);padding:.75rem .875rem;display:flex;flex-direction:column;gap:.75rem;min-width:0;max-width:100%;overflow:hidden}",
			".mp-card-head{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-width:0;max-width:100%}",
			".mp-card-head>.err{flex:1 1 100%;font-size:var(--mp-fs-xs);color:var(--mp-danger);line-height:1.4}",
			".mp-card-title{font-size:var(--mp-fs);font-weight:600;color:var(--mp-body)}",
			".mp-card-sub{font-size:var(--mp-fs-sm);color:var(--mp-muted)}",

			// —— 徽章：BS5 .badge（.6875rem / 500 字重 / 999 圆角），变体走 soft 底 ——
			".mp-chip{display:inline-flex;align-items:center;gap:.25rem;padding:.1rem .5rem;border-radius:999px;border:1px solid var(--mp-border);background:var(--mp-surface-2);color:var(--mp-muted);font-size:var(--mp-fs-xs);line-height:1.6;font-weight:500;white-space:nowrap}",
			".mp-subagent-model-badge{margin-inline-start:.375rem}",
			".mp-chip.ok{background:var(--mp-success-soft);border-color:var(--mp-success-border);color:var(--mp-success)}",
			".mp-chip.warn{background:var(--mp-warning-soft);border-color:var(--mp-warning-border);color:var(--mp-warning)}",
			".mp-chip.bad{background:var(--mp-danger-soft);border-color:var(--mp-danger-border);color:var(--mp-danger)}",
			".mp-dot{width:.375rem;height:.375rem;border-radius:50%;background:currentColor;flex:none}",

			// —— 文件行 ——
			".mp-file{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;font-size:var(--mp-fs-sm);color:var(--mp-muted);min-width:0}",
			".mp-path{font-family:var(--mp-mono);font-size:var(--mp-fs-xs);color:var(--mp-muted);word-break:break-all}",
			".mp-note{font-size:var(--mp-fs-sm);color:var(--mp-muted);line-height:1.55}",
			".mp-note.tiny{font-size:var(--mp-fs-xs)}",

			// —— 提示框：BS5 .alert（alert-danger / alert-warning）——
			".mp-alert,.mp-warn{display:flex;flex-direction:column;gap:.35rem;padding:.6rem .85rem;border:1px solid transparent;border-radius:var(--mp-radius);font-size:var(--mp-fs-sm);line-height:1.55}",
			".mp-alert{background:var(--mp-danger-bg);border-color:var(--mp-danger-border);color:var(--mp-danger-text)}",
			".mp-warn{background:var(--mp-warn-bg);border-color:var(--mp-warn-border);color:var(--mp-warn-text)}",
			// 第一行是“结论”（加粗），正文退一档但不再靠透明度硬压 —— 提示框里文字得一视同仁地看得清。
			".mp-alert>div:first-child,.mp-warn>div:first-child{font-weight:600}",
			".mp-alert .mp-note,.mp-warn .mp-note{color:inherit;opacity:.85}",
			".mp-alert .mp-btn,.mp-warn .mp-btn{background:transparent;border-color:currentColor;color:inherit;opacity:.9}",
			".mp-alert .mp-btn:hover:not(:disabled),.mp-warn .mp-btn:hover:not(:disabled){opacity:1;background:var(--mp-hover-bg);color:inherit}",

			// —— 空态：BS5 的虚线占位（border + bg-subtle） ——
			".mp-empty{display:flex;align-items:center;justify-content:center;gap:.4rem;min-height:3.25rem;padding:.85rem 1rem;border:1px dashed var(--mp-border-strong);border-radius:var(--mp-radius);background:var(--mp-surface-2);color:var(--mp-muted);font-size:var(--mp-fs-sm);text-align:center;line-height:1.55}",

			// —— 服务器清单：BS5 list-group 的行语汇（hover 抬一层、行间 1px 分隔） ——
			".mp-list{display:flex;flex-direction:column;border:1px solid var(--mp-border);border-radius:var(--mp-radius);background:var(--mp-surface);overflow:hidden;min-width:0;max-width:100%}",
			".mp-server{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap;padding:.5rem .65rem;border-top:1px solid var(--mp-border);transition:background-color .12s ease-in-out;min-width:0}",
			".mp-server:first-child{border-top:0}",
			".mp-server:hover{background:var(--mp-hover-bg)}",
			".mp-server.off{color:var(--mp-muted)}",
			".mp-server.off .mp-sname{color:var(--mp-muted);text-decoration-color:var(--mp-border-strong)}",
			// 服务器名是这一行的主标识：只显示 mcp.yml 里的 name，工具前缀另放 title。
			// 等宽 + 600 让它比按钮更先被读到；宽度按内容走，状态标签、chip 紧随其后，
			// 右侧操作组由 .mp-sacts 的 margin-left:auto 靠右；真放不下才单行省略。
			".mp-sname{flex:0 1 auto;min-width:4rem;font-family:var(--mp-mono);font-size:var(--mp-fs);font-weight:600;letter-spacing:.01em;line-height:1.4;color:var(--mp-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
			// pill 只留给探针结果（测试中 / 成功 / 失败），列表里不再放传输 / 停用这种静态 badge。
			".mp-pill{display:inline-flex;align-items:center;gap:.35rem;max-width:36ch;padding:.05rem .5rem;border-radius:999px;border:1px solid var(--mp-border);background:var(--mp-surface-2);color:var(--mp-muted);font-size:var(--mp-fs-xs);line-height:1.6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
			".mp-pill.ok{background:var(--mp-success-soft);border-color:var(--mp-success-border);color:var(--mp-success)}",
			".mp-pill.bad{background:var(--mp-danger-soft);border-color:var(--mp-danger-border);color:var(--mp-danger)}",
			// 行尾操作组：作为**一个** flex item 参与换行，所以四个按钮不会被拆到两行；
			// margin-left:auto 让它在当前行靠右，整组被迫换行时在新行依旧靠右。
			".mp-sacts{display:flex;align-items:center;gap:.35rem;flex:0 1 auto;flex-wrap:wrap;justify-content:flex-end;margin-left:auto;min-width:0}",
			".mp-sacts>.mp-pill{margin-right:.1rem}",

			// —— 表单：BS5 .form-label + .form-control + .form-select ——
			".mp-form{display:flex;flex-direction:column;gap:.65rem;border:1px solid var(--mp-border);border-radius:var(--mp-radius);background:var(--mp-surface-2);padding:.75rem .85rem;min-width:0;max-width:100%;overflow:hidden}",
			".mp-form.inline{border:0;background:transparent;padding:0}",
			".mp-form>.mp-card-title{font-size:var(--mp-fs-sm);font-weight:600;color:var(--mp-body);letter-spacing:.02em}",
			".mp-fields{display:grid;grid-template-columns:minmax(6.5rem,max-content) minmax(0,1fr);gap:.5rem .75rem;align-items:start}",
			".mp-fields>label,.mp-label{font-size:var(--mp-fs-sm);font-weight:500;color:var(--mp-muted);line-height:1.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
			// 窄栏下面板只有 300~400px：标签列让位给控件，否则「环境变量（每行 KEY=VALUE）」这种会被截成省略号。
			".mp-fields .err{grid-column:2;margin-top:-.35rem;font-size:var(--mp-fs-xs);color:var(--mp-danger);line-height:1.4}",
			"@media (max-width:560px){.mp-fields{grid-template-columns:minmax(0,1fr);gap:.2rem .75rem}.mp-fields>label{line-height:1.5;margin-top:.3rem;white-space:normal;overflow:visible;text-overflow:clip}.mp-fields .err{grid-column:1}}",
			// 表单控件：.mp-form 里的原生控件 + 显式挂了 .mp-control / .mp-select 的控件
			// （后者给不在 .mp-form 里的地方用，比如项目目录卡）。
			".mp-form input:not([type=checkbox]),.mp-form select,.mp-form textarea,.mp-control,.mp-select{width:100%;box-sizing:border-box;min-width:0;background:var(--mp-surface);border:1px solid var(--mp-border-strong);color:var(--mp-body);border-radius:var(--mp-radius);padding:.3rem .55rem;font-size:var(--mp-fs-sm);font-family:inherit;line-height:1.5;transition:border-color .12s ease-in-out,box-shadow .12s ease-in-out}",
			".mp-form textarea{min-height:2.75rem;resize:vertical;font-family:var(--mp-mono);font-size:var(--mp-fs-xs);line-height:1.6}",
			".mp-form input:not([type=checkbox]):hover,.mp-form select:hover,.mp-form textarea:hover,.mp-control:hover,.mp-select:hover{border-color:var(--mp-border-strong)}",
			".mp-form input:not([type=checkbox]):focus,.mp-form select:focus,.mp-form textarea:focus,.mp-control:focus,.mp-select:focus{outline:0;border-color:var(--mp-primary);box-shadow:var(--mp-focus-ring)}",
			".mp-form input::placeholder,.mp-form textarea::placeholder,.mp-control::placeholder{color:var(--mp-subtle);opacity:1}",
			".mp-form select,.mp-select{appearance:auto;padding-right:.5rem}",
			".mp-form input[type=checkbox]{width:.95rem;height:.95rem;margin:.2rem .4rem 0 0;flex:none;accent-color:var(--mp-primary-bg);cursor:pointer}",
			".mp-switch{display:inline-flex;align-items:center;gap:.35rem;font-size:var(--mp-fs-sm);color:var(--mp-body);cursor:pointer;line-height:1.9}",
			// 启用开关：标签是 .mp-fields 里的一格，声明块必须和别的标签一致，
			// 否则 .mp-switch 的 1.9 行高会把后面那行错误提示往下顶出一截。
			".mp-fields>.mp-switch{margin-top:0;line-height:1.9}",
			".mp-actions{display:flex;gap:.5rem;justify-content:flex-end;flex-wrap:wrap;border-top:1px solid var(--mp-border);padding-top:.65rem;margin-top:.1rem}",

			// —— 项目目录卡：路径控件 + 已知项目 ——
			// 以前这里是个裸 <input>，没有 .mp-form 父级，吃不到上面那套 form-control，
			// 在宿主里就是浏览器默认样式：比旁边的按钮高一截、内距对不上、聚焦也没有环。
			// 现在路径自己一层框（图标 + 等宽文本 + 清空），聚焦环画在框上，input 只留文字。
			".mp-dirfields{display:flex;flex-direction:column;gap:.55rem;min-width:0;max-width:100%}",
			".mp-dirfieldset{display:flex;flex-direction:column;gap:.3rem;min-width:0;max-width:100%}",
			".mp-dirfieldset>label{font-size:var(--mp-fs-xs);font-weight:600;letter-spacing:.02em;color:var(--mp-muted);line-height:1.4}",
			// 已知项目是短列表，别跟着卡片一起拉满：宽栏里一条空下拉看着像没画完。
			".mp-dirfieldset>.mp-select{max-width:30rem}",
			".mp-dirfield{display:flex;align-items:center;gap:.45rem;min-width:0;max-width:100%;padding:.05rem .25rem .05rem .5rem;border:1px solid var(--mp-border-strong);border-radius:var(--mp-radius);background:var(--mp-surface);transition:border-color .12s ease-in-out,box-shadow .12s ease-in-out,background-color .12s ease-in-out}",
			".mp-dirfield:focus-within{border-color:var(--mp-primary);box-shadow:var(--mp-focus-ring)}",
			".mp-dirfield>.mp-diricon{display:inline-flex;flex:none;align-items:center;color:var(--mp-subtle);transition:color .12s ease-in-out}",
			".mp-dirfield:focus-within>.mp-diricon{color:var(--mp-primary)}",
			// 框里那个 input：去掉自己的一整套边框/底色/焦点环，只当一行等宽文本。
			".mp-dirfield>input{flex:1 1 auto;width:100%;min-width:0;margin:0;padding:.35rem 0;border:0;border-radius:0;background:none;box-shadow:none;color:var(--mp-body);font-family:var(--mp-mono);font-size:var(--mp-fs-sm);line-height:1.5}",
			".mp-dirfield>input:focus{outline:0;border:0;box-shadow:none}",
			".mp-dirfield>input::placeholder{color:var(--mp-subtle);opacity:1}",

			// —— 导入面板 ——
			".mp-import{display:flex;flex-direction:column;gap:.6rem;border:1px solid var(--mp-border);border-radius:var(--mp-radius);background:var(--mp-surface-2);padding:.75rem .85rem;min-width:0;max-width:100%;overflow:hidden}",
			".mp-importTitle{display:flex;align-items:center;gap:.5rem;font-size:var(--mp-fs);font-weight:600;color:var(--mp-body)}",
			".mp-import textarea{width:100%;box-sizing:border-box;min-height:9rem;resize:vertical;background:var(--mp-surface);border:1px solid var(--mp-border-strong);color:var(--mp-body);border-radius:var(--mp-radius);padding:.45rem .6rem;font-family:var(--mp-mono);font-size:var(--mp-fs-xs);line-height:1.6}",
			".mp-import textarea:focus{outline:0;border-color:var(--mp-primary);box-shadow:var(--mp-focus-ring)}",
			".mp-import .mp-note{white-space:pre-wrap}",
			".mp-preview{display:flex;flex-direction:column;gap:.35rem;font-size:var(--mp-fs-xs)}",
			".mp-preview .item{font-family:var(--mp-mono);color:var(--mp-body);word-break:break-all;line-height:1.6}",
			".mp-check{display:inline-flex;align-items:center;gap:.4rem;font-size:var(--mp-fs-sm);color:var(--mp-body);cursor:pointer}",

			// ───────────────────────────────────────────────────────────────────
			// 会话页签（conversation.view）：这一栏长在对话区里，跟「轨迹」并列，
			// 背景、文字和操作色随宿主主题切换。
			//
			// **边界红线**：这一栏只许给自己（.mp- 前缀）的东西写样式。
			// 不许出现 `.mp-view *` 之类的后代通配 —— 宿主把对话页签和输入框放在同一棵 DOM 里，
			// 通配一旦命中输入框（改 width / min-width / box-sizing），整页的输入框就能被拽宽。
			// 需要宽度约束就写具体元素：容器 min-width:0;max-width:100%，长文本 overflow-wrap。
			// ───────────────────────────────────────────────────────────────────
			".mp-view{box-sizing:border-box;flex:1;min-height:0;display:flex;flex-direction:column;gap:1.25rem;padding:1rem .875rem 1.75rem;overflow:auto;background:var(--mp-page);color:var(--mp-body);font-size:var(--dsh-content-font-size-secondary, 13px);line-height:calc(20px + var(--dsh-content-font-delta, 0px));min-width:0;max-width:100%}",
			".mp-view-head{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-height:1.75rem;min-width:0;max-width:100%}",
			".mp-view-title{font-size:var(--dsh-content-font-size-secondary, 13px);line-height:calc(20px + var(--dsh-content-font-delta, 0px));font-weight:600;color:var(--mp-body)}",
			".mp-view-section{display:flex;flex-direction:column;gap:.5rem;min-width:0;max-width:100%}",
			".mp-view-caption{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;min-width:0;max-width:100%;font-size:var(--mp-fs-sm);line-height:1.5;color:var(--mp-subtle)}",
			".mp-view-captionLabel{font-size:var(--mp-fs-sm);font-weight:600;color:var(--mp-muted)}",
			// 右侧那点信息（会话数 / 已挂载）用 margin-left:auto 顶到行尾，不靠插入一个弹性占位：
			// 占位符会在换行后被挤到第二行，把这段文字推到更远的地方去。
			".mp-caption-meta{margin-left:auto}",
			".mp-view-dir{font:var(--mp-fs-xs)/1.6 var(--mp-mono);color:var(--mp-muted);word-break:break-all}",
			".mp-view-hint{font-size:var(--mp-fs-xs);line-height:1.6;color:var(--mp-subtle);max-width:86ch;overflow-wrap:anywhere}",
			".mp-view-empty{display:flex;align-items:center;gap:.4rem;padding:.6rem .8rem;border:1px dashed var(--mp-border-strong);border-radius:var(--mp-radius);background:var(--mp-surface-2);font-size:var(--mp-fs-sm);line-height:1.55;color:var(--mp-subtle)}",
			".mp-view-notice{border-radius:var(--mp-radius);padding:.45rem .7rem;font-size:var(--mp-fs-sm);line-height:1.55;border:1px solid transparent;overflow-wrap:anywhere}",
			".mp-view-notice[data-tone=danger]{background:var(--mp-danger-bg);border-color:var(--mp-danger-border);color:var(--mp-danger-text)}",
			".mp-view-notice[data-tone=warning]{background:var(--mp-warn-bg);border-color:var(--mp-warn-border);color:var(--mp-warn-text)}",
			// 清单：BS5 list-group 的观感 —— 1px 描边卡片、行间分隔、hover 抬一层、负 margin 让 hover 底铺满 gutter
			".mp-rows{display:flex;flex-direction:column;min-width:0;max-width:100%;border:1px solid var(--mp-border);border-radius:var(--mp-radius);background:var(--mp-surface);overflow:hidden}",
			".mp-vrow{display:flex;align-items:center;gap:.5rem;min-height:2.125rem;padding:.15rem .55rem;border-top:1px solid var(--mp-border);transition:background-color .12s ease-in-out;min-width:0;max-width:100%}",
			".mp-vrow:first-child{border-top:0}",
			".mp-vrow:hover{background:var(--mp-hover-bg)}",
			".mp-vrow-ico{display:inline-flex;flex:none;align-items:center;color:var(--mp-subtle)}",
			".mp-vrow-body{display:flex;align-items:center;gap:.4rem;min-width:0;flex:1 1 auto;max-width:100%}",
			".mp-vrow-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--mp-mono);font-size:inherit;line-height:inherit;font-weight:600;color:var(--mp-body)}",
			".mp-vrow.off .mp-vrow-name{color:var(--mp-muted)}",
			".mp-vrow-acts{display:flex;align-items:center;gap:.3rem;flex:0 1 auto;flex-wrap:wrap;justify-content:flex-end;margin-left:auto;min-width:0;max-width:100%}",
			// Compact conversation actions share the settings button shape and theme.
			".mp-vbtn{box-sizing:border-box;display:inline-flex;flex:none;align-items:center;justify-content:center;height:1.625rem;padding:.125rem .5rem;border:1px solid var(--mp-border-strong);border-radius:var(--mp-radius-sm);background:var(--mp-surface);color:var(--mp-body);font-family:inherit;font-size:var(--mp-fs-sm);line-height:1.5;white-space:nowrap;cursor:pointer;transition:background-color .12s ease-in-out,color .12s ease-in-out}",
			".mp-vbtn:hover:not(:disabled){background:var(--mp-hover-bg);color:var(--mp-body)}",
			".mp-vbtn:focus-visible{outline:0;box-shadow:var(--mp-focus-ring)}",
			".mp-vbtn:disabled{cursor:not-allowed;opacity:.4}",
			".mp-vpill{display:inline-flex;flex:0 1 auto;align-items:center;gap:.3rem;max-width:32ch;height:1.25rem;padding:0 .5rem;border-radius:999px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--mp-surface-2);color:var(--mp-muted);font-size:var(--mp-fs-xs);line-height:1.5}",
			".mp-vpill[data-tone=success]{background:var(--mp-success-soft);color:var(--mp-success)}",
			".mp-vpill[data-tone=danger]{background:var(--mp-danger-soft);color:var(--mp-danger)}",
			// Tag 照搬 primitives 的 data-tone 规格（11/17、padding 1px 8px、圆角 999）
			".mp-vtag{display:inline-flex;flex:none;align-items:center;border-radius:999px;padding:0 .5rem;font-size:var(--mp-fs-xs);line-height:1.65;font-weight:500;white-space:nowrap;color:var(--mp-muted)}",
			".mp-vtag[data-tone=outline]{border:.5px solid var(--mp-border-strong);color:var(--mp-muted);line-height:1.55}",
			".mp-vtag[data-tone=neutral]{background:var(--mp-surface-2);color:var(--mp-muted)}",
			".mp-vtag[data-tone=success]{background:var(--mp-success-soft);color:var(--mp-success)}",
			".mp-vtag[data-tone=danger]{background:var(--mp-danger-soft);color:var(--mp-danger)}",
			".mp-vchips{display:flex;flex-wrap:wrap;gap:.4rem;min-width:0}",
			// 启停状态走页面已有的 .mp-chip 胶囊词汇：已启用 = .ok 绿、已停用 = 中性灰（见 .mp-chip / .mp-chip.ok）。
			// 圆点用 ::before 画（与 .mp-dot 同尺寸同取色），DOM 里状态节点保持单个文本子节点。
			".mp-service-row{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem 1rem;padding:.55rem .65rem}.mp-service-body{min-width:0;flex:1 1 11rem;display:grid;gap:.15rem}.mp-service-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:.25rem .5rem}.mp-service-line .mp-service-name{min-width:0;white-space:normal;overflow-wrap:anywhere;color:var(--mp-body);font:600 var(--mp-fs)/1.5 var(--mp-mono)}.mp-service-config{font-size:var(--mp-fs-sm);line-height:1.6}.mp-service-config::before{content:\"\";width:.375rem;height:.375rem;border-radius:50%;background:currentColor;flex:none}.mp-service-result{font-size:var(--mp-fs-sm);line-height:1.5;color:var(--mp-muted)}",
			".mp-service-result[data-tone=success]{color:var(--mp-success)}.mp-service-result[data-tone=danger]{color:var(--mp-danger)}.mp-service-reason{min-width:0;font-size:var(--mp-fs-sm);color:var(--mp-body)}.mp-service-reason summary{width:fit-content;cursor:pointer;text-decoration:underline;text-underline-offset:.16em}.mp-service-reason summary:focus-visible{outline:2px solid var(--mp-primary);outline-offset:2px}.mp-service-reason pre{margin:.25rem 0;white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}.mp-service-row .mp-sacts,.mp-service-row .mp-vrow-acts{flex-wrap:wrap;margin-inline-start:auto}.mp-service-row .mp-btngroup{flex-wrap:wrap}",
		].join("\n");

		function mountStyles() {
			// 热重载时旧版本可能已留下同名样式。替换节点，并让每次挂载只清理自己的节点。
			var previous = document.getElementById(STYLE_ID);
			var style = document.createElement("style");
			style.id = STYLE_ID;
			style.textContent = CSS;
			if (previous === null) document.head.appendChild(style);
			else previous.replaceWith(style);
			return function () { style.remove(); };
		}

		// ── helpers ────────────────────────────────────────────────────────────
		function argsToLines(args) {
			return args.map(function (arg) {
				return arg === "" || /[\r\n]/.test(arg) || arg.trimStart().startsWith('"') ? JSON.stringify(arg) : arg;
			}).join("\n");
		}

		function linesToArgs(text) {
			return String(text || "").split(/\r?\n/).filter(function (line) { return line !== ""; }).map(function (line) {
				if (!line.trimStart().startsWith('"')) return line;
				var value = JSON.parse(line);
				if (typeof value !== "string") throw new Error("Expected an argument string");
				return value;
			});
		}

		function linesToMap(text, separator) {
			var out = {};
			String(text || "").split(/\r?\n/).forEach(function (line) {
				var idx = line.indexOf(separator);
				if (idx <= 0) return;
				var key = line.slice(0, idx).trim();
				var value = line.slice(idx + 1).trim();
				if (key !== "") out[key] = value;
			});
			return out;
		}

		function mapToLines(map, separator) {
			if (map === undefined || map === null) return "";
			return Object.keys(map).map(function (k) { return k + separator + map[k]; }).join("\n");
		}

		function targetOf(server) {
			if (server.transport === "stdio") {
				return [server.command || ""].concat(server.args || []).join(" ").trim();
			}
			return server.url || "";
		}

		// ── 剪贴板 ─────────────────────────────────────────────────────────────
		/**
		 * 复制一段文本。优先 navigator.clipboard（安全上下文 + 有权限时才有），
		 * 拿不到或被拒（页面没聚焦、iframe 收紧权限、旧 WebView）就退回
		 * textarea + execCommand("copy")。永远 resolve 成 true / false，不抛。
		 */
		function copyText(text) {
			var clipboard = clipboardOf();
			if (clipboard !== undefined) {
				try {
					return Promise.resolve(clipboard.writeText(text)).then(
						function () { return true; },
						function () { return legacyCopy(text); },
					);
				} catch (error) {
					/* 同步抛（部分 WebView）也走兜底 */
				}
			}
			return Promise.resolve(legacyCopy(text));
		}

		/** 宿主的页面里 window.navigator 就是 navigator；两边都试一遍，测试替身也好挂。 */
		function clipboardOf() {
			var candidates = [];
			try {
				if (typeof window !== "undefined" && window !== null && window.navigator) candidates.push(window.navigator);
			} catch (error) {
				/* ignore */
			}
			try {
				if (typeof navigator !== "undefined" && navigator !== null) candidates.push(navigator);
			} catch (error) {
				/* ignore */
			}
			for (var i = 0; i < candidates.length; i += 1) {
				var nav = candidates[i];
				if (nav.clipboard && typeof nav.clipboard.writeText === "function") return nav.clipboard;
			}
			return undefined;
		}

		function legacyCopy(text) {
			try {
				var area = document.createElement("textarea");
				area.value = text;
				area.setAttribute("readonly", "");
				area.style.position = "fixed";
				area.style.top = "-1000px";
				area.style.opacity = "0";
				document.body.appendChild(area);
				area.select();
				var ok = typeof document.execCommand === "function" && document.execCommand("copy") === true;
				document.body.removeChild(area);
				return ok;
			} catch (error) {
				return false;
			}
		}

		function statusChipClass(status) {
			if (status === "ok") return "ok";
			if (status === "invalid") return "bad";
			if (status === "missing" || status === "empty") return "warn";
			return "warn";
		}

		function statusText(t, status) {
			if (status === "ok") return t("statusOk");
			if (status === "missing") return t("statusMissing");
			if (status === "empty") return t("statusEmpty");
			return t("statusInvalid");
		}

		// ── 项目目录：比路径 + 取侧边栏名字 ────────────────────────────────────
		/** Windows 路径大小写、分隔符都不敏感，比之前先统一。 */
		function pathKey(dir) {
			return String(dir === undefined || dir === null ? "" : dir)
				.replace(/[\\/]+/g, "/")
				.replace(/\/+$/, "")
				.toLowerCase();
		}

		function baseName(dir) {
			var text = String(dir === undefined || dir === null ? "" : dir).replace(/[\\/]+$/, "");
			var parts = text.split(/[\\/]+/);
			return parts[parts.length - 1] || text;
		}

		/** 侧边栏给的名字优先；没名字（只有 agent 在跑的目录）退回目录末段。 */
		function projectTitle(item) {
			if (item && typeof item.title === "string" && item.title.trim() !== "") return item.title.trim();
			return baseName(item && item.dir);
		}

		/** 名字撞了才补上完整路径，免得两个同名工作区分不出来。 */
		function projectLabel(item, projects) {
			var title = projectTitle(item);
			var clash = false;
			for (var i = 0; i < projects.length; i += 1) {
				var other = projects[i];
				if (pathKey(other.dir) === pathKey(item.dir)) continue;
				if (projectTitle(other) === title) { clash = true; break; }
			}
			return clash ? title + " · " + item.dir : title;
		}

		/** 当前目录命中的那一项（下拉要靠它把选中态摆对）。 */
		function matchProject(projects, dir) {
			var key = pathKey(dir);
			if (key === "") return null;
			for (var i = 0; i < projects.length; i += 1) if (pathKey(projects[i].dir) === key) return projects[i];
			return null;
		}

		var LS_KEY = "dsh-mcp-management/project-dir";
		var LS_KEY_LEGACY = "dsh-mcp-presets/project-dir";

		function readStoredDir() {
			try {
				var value = window.localStorage.getItem(LS_KEY) || window.localStorage.getItem(LS_KEY_LEGACY) || "";
				// 改名前的选择搬过来，省得用户重新选一次项目目录
				if (value !== "" && window.localStorage.getItem(LS_KEY) !== value) window.localStorage.setItem(LS_KEY, value);
				return value;
			} catch (error) {
				return "";
			}
		}

		function storeDir(dir) {
			try {
				if (dir) window.localStorage.setItem(LS_KEY, dir);
				else window.localStorage.removeItem(LS_KEY);
				window.localStorage.removeItem(LS_KEY_LEGACY);
			} catch (error) {
				/* ignore */
			}
		}

		// ── 小部件 ─────────────────────────────────────────────────────────────

		/** 状态徽章：一个圆点 + 文案，颜色按 ok / warn / bad 走 BS5 的语义色。 */
		function StatusChip(props) {
			return h(
				"span",
				{ className: "mp-chip " + statusChipClass(props.status), title: props.title || undefined },
				h("span", { className: "mp-dot", "aria-hidden": "true" }),
				props.t(props.textKey, props.params),
			);
		}

		/** 行内小按钮（列表里的 测试 / 停用 / 编辑 / 删除）。 */
		function SmallButton(props) {
			return h(
				"button",
				{
					type: "button",
					className: "mp-btn sm" + (props.tone ? " " + props.tone : ""),
					disabled: props.disabled === true,
					title: props.title || undefined,
					onClick: props.onClick,
				},
				props.children,
			);
		}

		// 16×16 线框小图标：只画描边，颜色跟着 currentColor 走。
		var ICON_FOLDER = ["M1.8 4.2A1.4 1.4 0 0 1 3.2 2.8h2.5c.4 0 .8.2 1 .5l.8 1.1h5.3a1.4 1.4 0 0 1 1.4 1.4v5.4a1.4 1.4 0 0 1-1.4 1.4H3.2a1.4 1.4 0 0 1-1.4-1.4z"];

		function LineIcon(props) {
			return h(
				"svg",
				{
					width: props.size || "1rem",
					height: props.size || "1rem",
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: props.strokeWidth || 1.5,
					strokeLinecap: "round",
					strokeLinejoin: "round",
					"aria-hidden": "true",
					focusable: "false",
				},
				props.paths.map(function (d) {
					return h("path", { key: d, d: d });
				}),
			);
		}

		// Drafts remain in memory only: credentials are never put into localStorage.
		var mcpDrafts = new Map();
		var activeMcpDrafts = new Map();
		var dirtyMcpDrafts = new Set();
		var fieldSequence = 0;
		function allowMcpLeave(t) {
			return !Array.from(activeMcpDrafts.values()).some(Boolean) || window.confirm(t("draftLeave"));
		}
		function useMcpDraft(key, initial) {
			var pair = useState(function () { return mcpDrafts.has(key) ? mcpDrafts.get(key) : (typeof initial === "function" ? initial() : initial); });
			return [pair[0], function (next) {
				pair[1](function (prev) { var value = typeof next === "function" ? next(prev) : next; mcpDrafts.set(key, value); return value; });
			}];
		}
		function useMcpGuard(key, dirty) {
			useEffect(function () {
				activeMcpDrafts.set(key, dirty);
				if (dirty) dirtyMcpDrafts.add(key);
				else dirtyMcpDrafts.delete(key);
				var guard = function (event) { if (!dirty) return; event.preventDefault(); event.returnValue = ""; };
				window.addEventListener?.("beforeunload", guard);
				return function () { activeMcpDrafts.delete(key); window.removeEventListener?.("beforeunload", guard); };
			}, [key, dirty]);
		}
		// ── server form ────────────────────────────────────────────────────────
		function ServerForm(props) {
			var t = props.t;
			var initial = props.initial || {};
			var [draft, setDraft] = useMcpDraft(props.draftKey, function () {
				return {
					name: initial.name || "",
					transport: initial.transport || "stdio",
					command: initial.command || "",
					args: argsToLines(initial.args || []),
					cwd: initial.cwd || "",
					url: initial.url || "",
					env: mapToLines(initial.env, "="),
					headers: mapToLines(initial.headers, ": "),
					toolCallTimeoutMs: initial.toolCallTimeoutMs === undefined ? "" : String(initial.toolCallTimeoutMs),
					enabled: initial.enabled === undefined ? true : initial.enabled,
				};
			});
			var [fields, setFields] = useState({});
			var fieldPrefix = useRef("hub-mcp-field-" + (++fieldSequence)).current;
			var draftDirty = mcpDrafts.has(props.draftKey);
			useMcpGuard(props.draftKey, draftDirty);
			var fieldProps = function (name) { return { id: fieldPrefix + "-" + name, "aria-invalid": !!fields[name], "aria-describedby": fields[name] ? fieldPrefix + "-error-" + name : undefined }; };
			var set = function (key) {
				return function (event) {
					var value = event.target.value;
					setDraft(function (prev) {
						var next = Object.assign({}, prev);
						next[key] = value;
						return next;
					});
				};
			};
			var toggleEnabled = function (event) {
				var checked = event.target.checked;
				setDraft(function (prev) {
					var next = Object.assign({}, prev);
					next.enabled = checked;
					return next;
				});
			};
			// 表单 → server 对象（保存和「复制为 JSON」共用这一份，两处不会漂）。
			var payloadOf = function () {
				var payload = {
					name: draft.name.trim(),
					transport: draft.transport,
					enabled: draft.enabled !== false,
				};
				if (draft.transport === "stdio") {
					payload.command = draft.command.trim();
					var args = linesToArgs(draft.args);
					if (args.length > 0) payload.args = args;
					if (draft.cwd.trim() !== "") payload.cwd = draft.cwd.trim();
				} else {
					payload.url = draft.url.trim();
					var headers = linesToMap(draft.headers, ":");
					if (Object.keys(headers).length > 0) payload.headers = headers;
				}
				var env = linesToMap(draft.env, "=");
				if (Object.keys(env).length > 0) payload.env = env;
				if (draft.toolCallTimeoutMs.trim() !== "") {
					var ms = Number(draft.toolCallTimeoutMs);
					if (Number.isFinite(ms) && ms > 0) payload.toolCallTimeoutMs = ms;
				}
				return payload;
			};
			var submit = function () {
				if (props.busy) return;
				var localFields = {};
				if (draft.name.trim() === "") localFields.name = t("emptyName");
				if (draft.transport === "stdio" && draft.command.trim() === "") localFields.command = t("commandRequired");
				if (draft.transport !== "stdio" && !/^https?:\/\/.+/.test(draft.url.trim())) localFields.url = t("urlRequired");
				if (draft.toolCallTimeoutMs.trim() !== "" && (!Number.isFinite(Number(draft.toolCallTimeoutMs)) || Number(draft.toolCallTimeoutMs) <= 0)) localFields.toolCallTimeoutMs = t("timeoutInvalid");
				if (draft.transport === "stdio") {
					try { linesToArgs(draft.args); } catch { localFields.args = t("argsInvalid"); }
				}
				if (Object.keys(localFields).length > 0) {
					setFields(localFields);
					document.getElementById?.(fieldPrefix + "-" + Object.keys(localFields)[0])?.focus();
					return;
				}
				setFields({});
				props.onSubmit(payloadOf(), setFields);
			};

			// ── 复制为 JSON ────────────────────────────────────────────────────
			// 形状取最常见的 mcpServers 映射（键就是服务器名），字段名照 mcp.yml 走：
			// 既能直接发给别人用，也能原样「粘贴 JSON 导入」回本插件（import.js 认这个外层）。
			// 名字空着也照抄，用 "mcp" 兜住映射的键 —— 保存那一步才拦空名字。
			var [copyState, setCopyState] = useState("");
			useEffect(
				function () {
					if (copyState === "") return undefined;
					var timer = setTimeout(function () { setCopyState(""); }, 1600);
					return function () { clearTimeout(timer); };
				},
				[copyState],
			);
			var jsonText = function () {
				var payload = payloadOf();
				var key = payload.name === "" ? "mcp" : payload.name;
				var row = {};
				Object.keys(payload).forEach(function (name) {
					if (name === "name") return;
					if (name === "enabled" && payload.enabled !== false) return; // 省略即 true，跟落盘一致
					row[name] = payload[name];
				});
				var servers = {};
				servers[key] = row;
				return JSON.stringify({ mcpServers: servers }, null, 2);
			};
			var copyJson = function () {
				var text;
				try { text = jsonText(); } catch { setFields({ args: t("argsInvalid") }); return; }
				copyText(text).then(function (ok) {
					setCopyState(ok ? "ok" : "fail");
				});
			};
			var field = function (name) {
				return fields[name] ? h("div", { className: "err", id: fieldPrefix + "-error-" + name, role: "alert" }, fields[name]) : null;
			};
			var stdio = draft.transport === "stdio";

			// 行式排版：左标签右控件；stdio 才出「命令 / 参数 / 工作目录」，
			// http 才出「URL / 请求头」—— 另一套整行都不渲染，不拿空行占位。
			var fieldsRow = [];
			fieldsRow.push(h("label", { key: "l-name", htmlFor: fieldPrefix + "-name" }, t("name")));
			fieldsRow.push(h("input", Object.assign(fieldProps("name"), { key: "i-name", autoFocus: true, value: draft.name, onChange: set("name"), placeholder: "ida", title: t("nameHint"), spellCheck: false })));
			if (fields.name) fieldsRow.push(field("name"));

			fieldsRow.push(h("label", { key: "l-transport", htmlFor: fieldPrefix + "-transport" }, t("transport")));
			fieldsRow.push(
				h(
					"select",
					Object.assign(fieldProps("transport"), { key: "i-transport", value: draft.transport, onChange: set("transport") }),
					h("option", { value: "stdio" }, "stdio"),
					h("option", { value: "streamable-http" }, "streamable-http"),
				),
			);

			if (stdio) {
				fieldsRow.push(h("label", { key: "l-command", htmlFor: fieldPrefix + "-command" }, t("command")));
				fieldsRow.push(h("input", Object.assign(fieldProps("command"), { key: "i-command", className: "mp-mono", value: draft.command, onChange: set("command"), placeholder: "npx -y some-mcp", spellCheck: false })));
				if (fields.command) fieldsRow.push(field("command"));

				fieldsRow.push(h("label", { key: "l-args", htmlFor: fieldPrefix + "-args" }, t("args")));
				fieldsRow.push(h("textarea", Object.assign(fieldProps("args"), { key: "i-args", value: draft.args, onChange: set("args"), title: t("argsHint"), spellCheck: false })));
				if (fields.args) fieldsRow.push(field("args"));

				fieldsRow.push(h("label", { key: "l-cwd", htmlFor: fieldPrefix + "-cwd" }, t("cwd")));
				fieldsRow.push(h("input", Object.assign(fieldProps("cwd"), { key: "i-cwd", className: "mp-mono", value: draft.cwd, onChange: set("cwd"), placeholder: "D:\\work\\proj", spellCheck: false })));
			} else {
				fieldsRow.push(h("label", { key: "l-url", htmlFor: fieldPrefix + "-url" }, t("url")));
				fieldsRow.push(h("input", Object.assign(fieldProps("url"), { key: "i-url", className: "mp-mono", value: draft.url, onChange: set("url"), placeholder: "http://127.0.0.1:3000/mcp", spellCheck: false })));
				if (fields.url) fieldsRow.push(field("url"));

				fieldsRow.push(h("label", { key: "l-headers", htmlFor: fieldPrefix + "-headers" }, t("headers")));
				fieldsRow.push(h("textarea", Object.assign(fieldProps("headers"), { key: "i-headers", value: draft.headers, onChange: set("headers"), spellCheck: false })));
			}

			fieldsRow.push(h("label", { key: "l-env", htmlFor: fieldPrefix + "-env" }, t("env")));
			fieldsRow.push(h("textarea", Object.assign(fieldProps("env"), { key: "i-env", value: draft.env, onChange: set("env"), placeholder: "TOKEN=xxx", spellCheck: false })));

			fieldsRow.push(h("label", { key: "l-timeout", htmlFor: fieldPrefix + "-toolCallTimeoutMs" }, t("timeout")));
			fieldsRow.push(h("input", Object.assign(fieldProps("toolCallTimeoutMs"), { key: "i-timeout", value: draft.toolCallTimeoutMs, onChange: set("toolCallTimeoutMs"), placeholder: "60000", inputMode: "numeric" })));

			if (fields.toolCallTimeoutMs) fieldsRow.push(field("toolCallTimeoutMs"));

			fieldsRow.push(h("label", { key: "l-enabled", htmlFor: fieldPrefix + "-enabled" }, t("enabled")));
			fieldsRow.push(
				h(
					"label",
					{ key: "i-enabled", className: "mp-switch" },
					h("input", { id: fieldPrefix + "-enabled", type: "checkbox", checked: draft.enabled !== false, onChange: toggleEnabled }),
					h("span", { className: "mp-note" }, draft.enabled !== false ? t("enable") : t("disable")),
				),
			);

			return h(
				"div",
				{ className: "mp-form" },
				h("div", { className: "mp-card-title" }, initial.name ? t("edit") : t("add")),
				h("div", { className: "mp-fields" }, fieldsRow),
				h(
					"div",
					{ className: "mp-actions" },
					h(
						"button",
						{ type: "button", className: "mp-btn copy", title: t("copyJsonHint"), onClick: copyJson },
						// 文案完全受控：外面拼一个零宽空格当占位，按钮节点里永远有两个孩子，
						// 测试替身（只留 children[0]）也不会把文案吞掉。
						"\u200b",
						copyState === "ok" ? t("copied") : copyState === "fail" ? t("copyJsonFailed") : t("copyJson"),
					),
					h("span", { className: "mp-spacer" }),
					h(SmallButton, { onClick: props.onCancel }, t("cancel")),
					h("button", { type: "button", className: "mp-btn primary", disabled: props.busy, onClick: submit }, t("save")),
				),
			);
		}

		// ── json import ────────────────────────────────────────────────────────
		function importWarnings(t, warnings) {
			return Array.isArray(warnings) && warnings.length > 0
				? h("div", { className: "mp-warn", role: "status" }, t("importWarnings", { text: warnings.join("；") }))
				: null;
		}

		function importFields(fields, source) {
			if (source !== undefined) fields.source = source;
			return fields;
		}

		function ImportForm(props) {
			var t = props.t;
			var [text, setText] = useMcpDraft(props.draftKey + "/text", "");
			useMcpGuard(props.draftKey, text.trim() !== "");
			var [replace, setReplace] = useMcpDraft(props.draftKey + "/replace", false);
			var [preview, setPreview] = useState(null);
			var [pending, setPending] = useState(false);
			var [sourceChoice, setSource] = useMcpDraft(props.draftKey + "/source", "claude");
			var source = props.external ? sourceChoice : undefined;
			var [reading, setReading] = useState(false);
			var [fileError, setFileError] = useState(null);
			var fileRead = useRef(0);
			useEffect(function () {
				return function () { fileRead.current += 1; };
			}, []);
			var readFile = async function (event) {
				var file = event.target.files && event.target.files[0];
				if (!file) return;
				event.target.value = "";
				var ticket = ++fileRead.current;
				setPreview(null);
				setText("");
				setFileError(null);
				setReading(true);
				try {
					var content = await file.text();
					if (ticket === fileRead.current) setText(content);
				} catch (err) {
					if (ticket === fileRead.current) setFileError(t("importReadError", { name: file.name }));
				} finally {
					if (ticket === fileRead.current) setReading(false);
				}
			};
			var body = text.trim();
			var currentPreview = preview !== null && preview.text === text && preview.replace === replace && preview.source === source ? preview : null;

			// 输入停下来 400ms 再解析；预览只授权当时的文本和覆盖选项。
			useEffect(
				function () {
					if (body === "") return undefined;
					var alive = true;
					var timer = setTimeout(function () {
						props.onPreview(body, replace, source).then(
							function (value) {
								if (alive) setPreview({ text: text, replace: replace, source: source, ok: true, value: value });
							},
							function (err) {
								if (alive) setPreview({ text: text, replace: replace, source: source, ok: false, error: errorMessage(err), warnings: err && err.details && err.details.warnings });
							},
						);
					}, 400);
					return function () {
						alive = false;
						clearTimeout(timer);
					};
				},
				[text, replace, source],
			);

			var ready = currentPreview !== null && currentPreview.ok && currentPreview.value.preview.length > 0;
			var submit = function () {
				if (!ready || pending || props.busy) return;
				setPending(true);
				props.onImport(body, replace, source).then(
					function (done) {
						setPending(false);
						if (done) props.onDone();
					},
					function () {
						setPending(false);
					},
				);
			};

			var summary = null;
			if (body !== "") {
				if (currentPreview === null) {
					summary = h("div", { className: "mp-note" }, t("importChecking"));
				} else if (!currentPreview.ok) {
					summary = h(React.Fragment, null, h("div", { className: "mp-alert", role: "alert" }, currentPreview.error), importWarnings(t, currentPreview.warnings));
				} else {
					var value = currentPreview.value;
					var duplicates = (value.skipped || []).map(function (item) { return item.name; });
					summary = h(
						"div",
						{ className: "mp-preview" },
						h(
							"div",
							{ className: "mp-note tiny" },
							t("importShape", { shape: value.shape }) + " · " + t("importPreview", { count: value.preview.length }),
						),
						value.preview.length > 0
							? h(
								"div",
								{ className: "mp-list" },
								value.preview.map(function (server) {
									return h(
										"div",
										{ className: "item mp-server", key: server.name, style: { padding: ".3rem .55rem" } },
										h("span", { className: "mp-sname" }, server.name),
										h("span", { className: "mp-chip" }, server.transport),
										server.enabled === false ? h("span", { className: "mp-chip" }, t("cmdDisabled")) : null,
										h("span", { className: "mp-muted", style: { flex: "1 1 8rem", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, targetOf(server)),
									);
								}),
							)
							: h("div", { className: "mp-note" }, t("importNothing")),
						duplicates.length > 0 ? h("div", { className: "mp-warn" }, t("importSkipDup", { names: duplicates.join(", ") })) : null,
						importWarnings(t, value.warnings),
					);
				}
			}

			return h(
				"div",
				{ className: "mp-import" },
				h(
					"div",
					{ className: "mp-importTitle" },
					h("span", null, t(props.external ? "importExternal" : "importTitle")),
					ready ? h("span", { className: "mp-chip ok" }, t("importPreview", { count: currentPreview.value.preview.length })) : null,
				),
				props.external ? h(
					"label", { className: "mp-row mp-label" },
					t("importSource"),
					h("select", {
						value: source, disabled: pending || props.busy,
						onChange: function (event) {
							fileRead.current += 1;
							setReading(false);
							setFileError(null);
							setPreview(null);
							setSource(event.target.value);
						},
					}, h("option", { value: "claude" }, "Claude"), h("option", { value: "codex" }, "Codex")),
				) : null,
				h("div", { className: "mp-note tiny" }, t(source === "codex" ? "importCodexHint" : source === "claude" ? "importClaudeHint" : "importHint")),
				props.external ? h("label", { className: "mp-row mp-label" }, t("importPickFile"), h("input", {
					type: "file", accept: source === "codex" ? ".toml" : ".json,application/json",
					disabled: pending || props.busy, onChange: readFile,
				})) : null,
				reading ? h("div", { className: "mp-note", role: "status" }, t("importReading")) : null,
				fileError ? h("div", { className: "mp-alert", role: "alert" }, fileError) : null,
				h("textarea", {
					value: text,
					"aria-label": t("importPaste"),
					disabled: pending || props.busy || reading,
					onChange: function (event) {
						if (event.target.value === text) return;
						setPreview(null);
						setText(event.target.value);
					},
					placeholder: source === "codex" ? "[mcp_servers.example]\ncommand = \"example-mcp\"" : t("importPlaceholder"),
					spellCheck: false,
				}),
				summary,
				h(
					"div",
					{ className: "mp-row" },
					h(
						"label",
						{ className: "mp-check", title: t("importReplaceHint") },
						h("input", {
							type: "checkbox", checked: replace, disabled: pending || props.busy,
							onChange: function (event) {
								if (event.target.checked === replace) return;
								setPreview(null);
								setReplace(event.target.checked);
							},
						}),
						t("importReplace"),
					),
					h("span", { className: "mp-spacer" }),
					h(SmallButton, { disabled: pending, onClick: props.onCancel }, t("cancel")),
					h("button", { type: "button", className: "mp-btn primary sm", disabled: pending || props.busy || !ready, onClick: submit }, t("importDo")),
				),
			);
		}

		// ── scope panel ────────────────────────────────────────────────────────
		function probeKey(scope, data, server) {
			return JSON.stringify([scope, scope === "project" ? data.dir || data.file : "", server.name]);
		}

		function ServiceIdentity(props) {
			var t = props.t, server = props.server, probe = props.probe;
			var tone = probe && probe.ok === true ? "success" : probe && probe.ok === false ? "danger" : undefined;
			var result = probe === "pending" ? t("testing") : tone === "success" ? t("probeSuccess") : tone === "danger" ? t("probeError") : t("probeIdle");
			if (tone === "success" && Number.isFinite(probe.toolCount) && Number.isFinite(probe.latencyMs)) result = t("okTools", { count: probe.toolCount, ms: probe.latencyMs });
			return h("div", { className: "mp-service-body" },
				h("div", { className: "mp-service-line" + (props.view ? " mp-vrow-body" : "") },
					h("span", { className: "mp-service-name " + (props.view ? "mp-vrow-name" : "mp-sname"), title: "mcp__" + server.name + "__*" }, server.name),
					h("span", { className: "mp-service-config mp-chip" + (server.enabled === false ? "" : " ok") }, t(server.enabled === false ? "serviceDisabled" : "serviceEnabled")), props.saved ? h("span", { className: "mp-note", role: "status" }, t("rowSaved")) : null),
				props.readOnly ? h("div", { className: "mp-service-result" }, props.transport) : h("div", { className: "mp-service-result", "data-tone": tone, role: "status", "aria-atomic": "true" }, result),
				tone === "danger" && probe.error ? h("details", { className: "mp-service-reason" }, h("summary", null, t("probeDetails")), h("pre", null, String(probe.error))) : null);
		}

		function ScopePanel(props) {
			var t = props.t;
			var data = props.data;
			var scope = props.scope;
			var draftBase = "mcp/" + scope + "/" + (props.targetKey || (data && data.file) || "loading");
			var [adding, setAdding] = useMcpDraft(draftBase + "/adding", false);
			var [savedName, setSavedName] = useState("");
			var focusSavedRow = useCallback(function (row) {
				if (row) row.focus();
			}, []);
			useEffect(function () {
				if (props.startAdding && data && data.status !== "invalid") {
					setEditing(null); setImporting(false); setAdding(true);
				}
			}, [props.startAdding]);
			var [editing, setEditing] = useMcpDraft(draftBase + "/editing", null);
			var [importing, setImporting] = useMcpDraft(draftBase + "/importing", false);
			var leave = function () { return allowMcpLeave(t); };
			var formKey = function (name) { return draftBase + "/server/" + name; };
			var clearDraft = function (key) { mcpDrafts.delete(key); activeMcpDrafts.delete(key); dirtyMcpDrafts.delete(key); };
			var closeForm = function (_key, done) { if (!leave()) return; done(); };
			var [notice, setNotice] = useState(null);
			var [overwrite, setOverwrite] = useState(false);
			if (data === undefined || data === null) {
				return h("div", { className: "mp-panel" }, h("div", { className: "mp-empty" }, t("loading")));
			}
			var servers = data.servers || [];
			var status = data.status || "missing";
			var submit = function (originalName) {
				return function (payload, setFields) {
					props.onSave(scope, payload, originalName, setFields, overwrite).then(function (ok) {
						if (ok) {
							clearDraft(formKey(originalName));
							setSavedName(payload.name);
							setAdding(false);
							setEditing(null);
							setOverwrite(false);
						}
					});
				};
			};
			var runImport = function (text, replace, source) {
				return props.onImport(scope, text, replace, overwrite, source).then(function (value) {
					if (!value) return false;
					var names = (value.imported || []).concat(value.replaced || []);
					var line = names.length === 0
						? t("importNothingToDo")
						: t("importDone", { count: names.length, names: names.join(", ") });
					if (value.skipped && value.skipped.length > 0) line += t("importDoneSkip", { count: value.skipped.length });
					clearDraft(draftBase + "/import/" + importing);
					mcpDrafts.delete(draftBase + "/import/" + importing + "/text");
					setNotice({ line: line, warnings: value.warnings });
					setImporting(false);
					setOverwrite(false);
					return true;
				});
			};

			// 卡片头：状态徽章 + 文件路径（等宽小字）+ 会话计数。
			// 路径单独一行放，太长时整段折行而不是把徽章挤走。
			var cardHead = h(
				"div",
				{ className: "mp-card-head" },
				h(StatusChip, { t: t, status: status, textKey: "status" + status.charAt(0).toUpperCase() + status.slice(1) }),
				h("span", { className: "mp-card-title" }, scope === "global" ? t("tabGlobal") : t("tabProject")),
				h("span", { className: "mp-card-sub" }, servers.length > 0 ? t("viewServerCount", { count: servers.length }) : null),
				h("span", { className: "mp-spacer" }),
				data.mounted > 0 ? h("span", { className: "mp-card-sub" }, t("connectedAgents", { mounted: data.mounted })) : null,
			);

			var statusRow = h(
				"div",
				{ className: "mp-file" },
				h("span", { className: "mp-note tiny" }, t("file")),
				h("span", { className: "mp-path" }, data.file),
				h("span", { className: "mp-spacer" }),
				data.agents > 0 ? h("span", { className: "mp-note tiny" }, t("agentsHint", { agents: data.agents })) : null,
			);

			var banner = null;
			if (status === "invalid") {
				banner = h(
					"div",
					{ className: "mp-alert", role: "alert" },
					h("div", null, String(data.error || "")),
					h("div", { className: "mp-note" }, t("invalidHint")),
					h(
						"div",
						{ className: "mp-row" },
						h(SmallButton, { disabled: props.busy, onClick: function () { props.onReload(scope); } }, t("reload")),
						h(SmallButton, { disabled: props.busy, tone: "danger", onClick: function () { if (!leave()) return; setOverwrite(true); setAdding(true); setImporting(false); } }, t("overwrite")),
					),
				);
			} else if (data.mountError) {
				banner = h("div", { className: "mp-alert", role: "alert" }, t("mountError", { error: data.mountError }));
			}

			var warnings = null;
			if (data.warnings && data.warnings.length > 0) {
				warnings = h(
					"div",
					{ className: "mp-warn" },
					h("div", null, t("partial", { text: data.warnings.join("；") })),
				);
			}

			var imported = null;
			if (notice !== null) {
				imported = h(React.Fragment, null,
					h("div", { className: "mp-view-notice", "data-tone": "success", role: "status" }, notice.line),
					importWarnings(t, notice.warnings),
				);
			}

			var empty = null;
			if (servers.length === 0 && !adding && !editing && !importing) {
				var hint = status === "empty" ? t("emptyHint") : status === "invalid" ? "" : t("missingHint");
				empty = h("div", { className: "mp-empty" }, hint || t("noServers"));
			}

			var rows = servers.map(function (server) {
				var key = probeKey(scope, data, server);
				var probe = typeof props.probes[key] === "symbol" ? "pending" : props.probes[key];
				var editingThis = editing !== null && editing.name === server.name;
				return h(
					"div",
					{ key: key, style: { display: "flex", flexDirection: "column", gap: ".5rem", padding: editingThis ? ".4rem .4rem .55rem" : "0" } },
					h(
						"div",
						{ className: "mp-server mp-service-row" + (server.enabled === false ? " off" : ""),
							ref: server.name === savedName ? focusSavedRow : null,
							tabIndex: -1, role: "group", "aria-label": server.name },
						h(ServiceIdentity, { t: t, server: server, probe: probe, saved: server.name === savedName }),
						h(
							"div",
							{ className: "mp-sacts" },
							h(
								"div",
								{ className: "mp-btngroup" },
								h(
									SmallButton,
									{
										disabled: props.busy || probe === "pending",
										title: targetOf(server),
										onClick: function () { props.onProbe(scope, server, key); },
									},
									t(probe === "pending" ? "testing" : probe ? "retest" : "test"),
								),
								h(
									SmallButton,
									{
										disabled: props.busy,
										onClick: function () { props.onToggle(scope, server.name, server.enabled === false); },
									},
									server.enabled === false ? t("enable") : t("disable"),
								),
								h(
									SmallButton,
									{
										disabled: props.busy,
										onClick: function () { if (!leave()) return; setSavedName(""); setImporting(false); setAdding(false); setEditing(editingThis ? null : server); },
									},
									t("edit"),
								),
								h(
									SmallButton,
									{
										tone: "danger",
										disabled: props.busy,
										onClick: function () { props.onRemove(scope, server.name); },
									},
									t("remove"),
								),
							),
						),
					),
					editingThis
						? h(ServerForm, {
							t: t,
							busy: props.busy,
							initial: server,
							draftKey: formKey(server.name),
							onCancel: function () { closeForm(formKey(server.name), function () { setEditing(null); }); },
							onSubmit: submit(server.name),
						})
						: null,
				);
			});

			return h(
				"div",
				{ className: "mp-panel" },
				cardHead,
				statusRow,
				adding || editing || importing ? h("div", { className: "mp-note", role: "status" }, t("draftKept")) : null,
				banner,
				warnings,
				imported,
				h(
					"div",
					{ className: "mp-bar" },
					adding ? null : h(
						"button",
						{
							type: "button",
							className: editing || importing ? "mp-btn" : "mp-btn primary",
							disabled: props.busy || status === "invalid",
							onClick: function () {
								if (!leave()) return;
								setNotice(null);
								setImporting(false);
								setEditing(null);
								setSavedName("");
								setAdding(true);
							},
						},
						t("add"),
					),
					h(
						"button",
						{
							type: "button",
							className: "mp-btn",
							disabled: props.busy || status === "invalid",
							title: t("importHint"),
							onClick: function () {
								if (!leave()) return;
								setNotice(null);
								setAdding(false);
								setEditing(null);
								setImporting(importing === "json" ? false : "json");
							},
						},
						t("importJson"),
					),
					scope === "project" ? h(
						"button",
						{
							type: "button",
							className: "mp-btn",
							disabled: props.busy || props.externalUnavailable || status === "invalid",
							onClick: function () {
								if (!leave()) return;
								setNotice(null);
								setAdding(false);
								setEditing(null);
								setImporting(importing === "external" ? false : "external");
							},
						},
						t("importExternal"),
					) : null,
					status === "missing"
						? h("button", { type: "button", className: "mp-btn", disabled: props.busy, onClick: function () { props.onCreateFile(scope); } }, t("createFile"))
						: null,
					h("span", { className: "mp-spacer" }),
					props.showReload && status !== "invalid" ? h(SmallButton, { disabled: props.busy, onClick: function () { props.onReload(scope); } }, t("reload")) : null,
					h("button", { type: "button", className: "mp-btn ghost sm", disabled: props.busy, onClick: function () { props.onRefresh(scope); } }, t("refresh")),
				),
				adding
					? h(ServerForm, {
						t: t,
						initial: { transport: "stdio", enabled: true },
						busy: props.busy,
						draftKey: formKey(""),
						onCancel: function () { closeForm(formKey(""), function () { setAdding(false); setOverwrite(false); }); },
						onSubmit: submit(""),
					})
					: null,
				importing
					? h(ImportForm, {
						t: t,
						busy: props.busy,
						key: importing,
						draftKey: draftBase + "/import/" + importing,
						external: importing === "external",
						onPreview: function (text, replace, source) { return props.onPreviewImport(scope, text, replace, source); },
						onImport: runImport,
						onDone: function () {},
						onCancel: function () { closeForm(draftBase + "/import/" + importing, function () { setImporting(false); setOverwrite(false); }); },
					})
					: null,
				adding || importing ? null : empty,
				rows.length > 0 ? h("div", { className: "mp-list" }, rows) : null,
			);
		}

		// ── section ────────────────────────────────────────────────────────────
		function McpSection(props) {
			var ctx = props.ctx;
			var t = function (key, params) {
				var text = ctx.locale.bind(NS)(key);
				return format(text, params);
			};
			var [tab, setTab] = useState("global");
			var [projectDir, setProjectDir] = useState(function () { return readStoredDir(); });
			var [dirDraft, setDirDraft] = useState(function () { return readStoredDir(); });
			var [state, setState] = useState({ loading: true });
			var [error, setError] = useState(null);
			var [busy, setBusy] = useState(false);
			var [probes, setProbes] = useState({});

			var refreshId = useRef(0);
			var refresh = useCallback(
				async function (dir) {
					var requestId = ++refreshId.current;
					setState(function (prev) { return Object.assign({}, prev, { loading: true }); });
					try {
						var value = await callRpc(ctx, "state", { dir: dir === undefined || dir === "" ? null : dir });
						if (requestId !== refreshId.current) return;
						setState(Object.assign({ loading: false }, value));
						if (value.project && value.project.dir && value.project.dir !== dir) {
							// 沿用页面展示的项目目录，供后续操作定位目标。
							setProjectDir(value.project.dir);
							setDirDraft(value.project.dir);
							storeDir(value.project.dir);
						}
					} catch (err) {
						if (requestId !== refreshId.current) return;
						setState(function (prev) { return Object.assign({}, prev, { loading: false, project: null }); });
						setError(errorMessage(err));
					}
				},
				[ctx],
			);

			useEffect(function () {
				void refresh(projectDir);
			}, [refresh]);

			var run = function (action) {
				setBusy(true);
				setError(null);
				return action()
					.then(function () { return true; })
					.catch(function (err) {
						setError(errorMessage(err));
						return false;
					})
					.finally(function () {
						setBusy(false);
					});
			};

			var clearProbeResults = function (scope, names) {
				var affected = names || ((scope === "project" ? state.project : state.global)?.servers || []).map(function (server) { return server.name; });
				setProbes(function (prev) {
					var next = Object.assign({}, prev);
					affected.forEach(function (name) { delete next[probeKey(scope, state.project || {}, { name: name })]; });
					return next;
				});
			};
			var save = function (scope, server, originalName, setFields, overwrite) {
				return run(function () {
					return callRpc(ctx, "save", {
						scope: scope,
						dir: projectDir || null,
						server: server,
						originalName: originalName,
						overwrite: overwrite === true,
					});
				}).then(function (okFlag) {
					if (!okFlag) return false;
					clearProbeResults(scope, overwrite ? null : [originalName, server.name]);
					return refresh(projectDir).then(function () { return true; });
				});
			};

			var remove = function (scope, name) {
				if (!window.confirm(t("removeConfirm", { name: name }))) return Promise.resolve();
				return run(function () {
					return callRpc(ctx, "remove", { scope: scope, dir: projectDir || null, name: name });
				}).then(function (ok) { if (ok) clearProbeResults(scope, [name]); return refresh(projectDir); });
			};

			var toggle = function (scope, name, enabled) {
				return run(function () {
					return callRpc(ctx, "toggle", { scope: scope, dir: projectDir || null, name: name, enabled: enabled });
				}).then(function () { return refresh(projectDir); });
			};

			var createFile = function (scope) {
				return run(function () {
					return callRpc(ctx, "init", { scope: scope, dir: projectDir || null });
				}).then(function () { return refresh(projectDir); });
			};

			// 预览和写入都以面板实际展示的目录为准，而非可随时更改的目录输入。
			var shownDir = state.project && state.project.dir;
			var previewImport = function (scope, text, replace, source) {
				return callRpc(ctx, "import", importFields({
					scope: scope,
					dir: scope === "project" ? shownDir : projectDir || null,
					text: text,
					replace: replace === true,
					dryRun: true,
				}, source));
			};

			// 真导入：保留返回值给面板显示「导入了哪几条」
			var importJson = function (scope, text, replace, overwrite, source) {
				var dir = scope === "project" ? shownDir : projectDir || null;
				setBusy(true);
				setError(null);
				return callRpc(ctx, "import", importFields({
					scope: scope,
					dir: dir,
					text: text,
					replace: replace === true,
					overwrite: overwrite === true,
				}, source))
					.then(function (value) {
						clearProbeResults(scope);
						return refresh(dir || "").then(function () { return value; });
					})
					.catch(function (err) {
						setError({ message: errorMessage(err), warnings: err && err.details && err.details.warnings });
						return null;
					})
					.finally(function () {
						setBusy(false);
					});
			};

			var reload = function (scope) {
				return run(function () {
					return callRpc(ctx, "reload", { scope: scope, dir: projectDir || null });
				}).then(function () { return refresh(projectDir); });
			};

			var probe = function (scope, server, key) {
				var pending = Symbol("probe");
				setProbes(function (prev) { return Object.assign({}, prev, { [key]: pending }); });
				var finish = function (result) {
					setProbes(function (prev) { return prev[key] === pending ? Object.assign({}, prev, { [key]: result }) : prev; });
				};
				callRpc(ctx, "probe", { server: server }).then(finish, function (err) { finish({ ok: false, error: errorMessage(err) }); });
			};


			var changeDir = function (value) {
				if (busy || !allowMcpLeave(t)) return;
				setDirDraft(value);
				setProjectDir(value);
				storeDir(value);
				setState(function (prev) { return Object.assign({}, prev, { project: null }); });
				void refresh(value);
			};

			var data = state || {};
			var legacy = data.legacy || { count: 0, names: [] };
			var projects = data.projects || [];
			var scoped = tab === "global" ? data.global : data.project;
			// 下拉要显示「现在选的是哪个」：绑定到当前目录，路径没进候选就落回占位项。
			var activeDir = projectDir || (data.project && data.project.dir) || "";
			var currentProject = matchProject(projects, activeDir);
			var selectValue = currentProject ? currentProject.dir : activeDir;
			var draftPending = !!dirDraft.trim() && pathKey(dirDraft.trim()) !== pathKey(selectValue);

			return h(
				"div",
				{ className: "mp-root mp-settings" },
				h(
					"div",
					{ className: "mp-head" },
					h("h2", null, t("title")),
					h("p", null, t("intro")),
				),
				// 宿主还是启动时那份时先说清楚：否则用户只会看到“下拉少了几个项目”这种怪现象。
				// 正文只说人话，版本号塞进 title —— 排障时要，正常人不用看。
				hostStale(state)
					? h(
						"div",
						{
							className: "mp-warn",
							role: "status",
							title: t("restartDetail", {
								revision: hostRevision(state) === 0 ? t("restartRevisionOld") : hostRevision(state),
								required: REQUIRED_REVISION,
							}),
						},
						h("div", null, t("restartTitle")),
						h("div", { className: "mp-note" }, t("restartBody")),
					) : null,
				h(
					"div",
					{ className: "mp-bar" },
					h("span", { className: "mp-card-title" }, t("scopeLabel")),
					h(
						"div",
						{ className: "mp-seg", role: "group", "aria-label": t("scopeLabel") },
						h(
							"button",
							{
								type: "button",
								"aria-pressed": tab === "global" ? "true" : "false",
								className: tab === "global" ? "on" : "",
								onClick: function () { if (!busy && allowMcpLeave(t)) setTab("global"); },
							},
							t("tabGlobal"),
						),
						h(
							"button",
							{
								type: "button",
								"aria-pressed": tab === "project" ? "true" : "false",
								className: tab === "project" ? "on" : "",
								onClick: function () { if (!busy && allowMcpLeave(t)) setTab("project"); },
							},
							t("tabProject"),
						),
					),
					h("span", { className: "mp-note tiny" }, tab === "global" ? t("globalHint") : t("projectHint")),
					h("span", { className: "mp-spacer" }),
					h("button", { type: "button", className: "mp-btn sm", disabled: busy, onClick: function () { void refresh(projectDir); } }, t("refresh")),
				),
				error !== null ? h(React.Fragment, null,
					h("div", { className: "mp-alert", role: "alert" }, h("div", null, t("error")), h("div", { className: "mp-note" }, error.message || error)),
					importWarnings(t, error.warnings),
				) : null,
				tab === "project"
					? h(
						"div",
						{ className: "mp-panel" },
						h("div", { className: "mp-dirfieldset" },
							h("label", { htmlFor: "mp-project-pick" }, t("currentProject")),
							h("select", { id: "mp-project-pick", className: "mp-select", value: selectValue, disabled: busy, title: selectValue || undefined,
								onChange: function (event) { var next = event.target.value; if (next && pathKey(next) !== pathKey(selectValue)) changeDir(next); } },
								h("option", { value: "", disabled: true }, t("pickProject")),
								...(!currentProject && selectValue ? [h("option", { key: selectValue, value: selectValue }, baseName(selectValue) || selectValue)] : []),
								...projects.map(function (item) { return h("option", { key: item.dir, value: item.dir, title: item.dir }, projectLabel(item, projects)); }))),
						selectValue ? h("div", { className: "mp-file" }, h("span", null, t("dirPath") + ":"), h("code", { className: "mp-path" }, selectValue)) : null,
						h("details", null, h("summary", null, t("otherPath")), h("div", { className: "mp-dirfieldset" },
							h("label", { htmlFor: "mp-project-dir" }, t("dirPath")),
							h("div", { className: "mp-dirfield" }, h("input", { id: "mp-project-dir", className: "mp-mono", value: dirDraft, disabled: busy,
								onChange: function (event) { setDirDraft(event.target.value); },
								onKeyDown: function (event) { if (event.key === "Enter" && draftPending) changeDir(dirDraft.trim()); },
								placeholder: t("projectDirPlaceholder"), spellCheck: false }),
								h(SmallButton, { disabled: busy || !draftPending, onClick: function () { changeDir(dirDraft.trim()); } }, t("applyPath"))))),
					)
					: null,
				tab === "global" && legacy.count > 0
					? h(
						"div",
						{ className: "mp-warn" },
						h("div", null, t("legacyTitle", { count: legacy.count })),
						h("div", { className: "mp-note" }, t("legacyBody", { names: legacy.names.join(", ") })),
					)
					: null,
				h(ScopePanel, {
					key: tab === "project" ? JSON.stringify([projectDir, shownDir]) : "global",
					targetKey: tab === "global" ? "settings-global" : pathKey(projectDir || shownDir),
					t: t,
					scope: tab,
					data: tab === "project" && (!shownDir || (projectDir && pathKey(shownDir) !== pathKey(projectDir))) ? null : scoped,
					busy: busy || (tab === "project" && data.loading),
					externalUnavailable: hostRevision(state) < REQUIRED_REVISION,
					probes: probes,
					onSave: save,
					onRemove: remove,
					onToggle: toggle,
					onProbe: probe,
					onCreateFile: createFile,
					onReload: reload,
					onRefresh: function () { void refresh(projectDir); },
					onPreviewImport: previewImport,
					onImport: importJson,
				}),
			);
		}

		// ── 工作区菜单弹窗 ─────────────────────────────────────────────────────
		function WorkspaceMcpOverlay(props) {
			var target = useSyncExternalStore(props.store.subscribe, props.store.getSnapshot);
			return target === null ? null : h(WorkspaceMcpDialog, {
				key: target.workspaceId,
				ctx: props.ctx,
				target: target,
				onClose: function () { props.store.close(target); },
			});
		}

		function WorkspaceMcpDialog(props) {
			var ctx = props.ctx;
			var workspaceId = props.target.workspaceId;
			var t = function (key, params) { return format(ctx.locale.bind(NS)(key), params); };
			var dialog = useRef(null);
			var working = useRef(false);
			var [busy, setBusy] = useState(true);
			var [state, setState] = useState(null);
			var [error, setError] = useState(null);
			var [probes, setProbes] = useState({});

			useEffect(function () {
				var element = dialog.current;
				element.showModal();
				return function () { if (element.open) element.close(); };
			}, []);

			var close = function () {
				if (working.current || !allowMcpLeave(t)) return;
				if (dialog.current && dialog.current.open) dialog.current.close();
				props.onClose();
			};

			var request = useCallback(function (action, fields) {
				return callRpc(ctx, "workspace", Object.assign({}, fields, { workspaceId: workspaceId, action: action }));
			}, [ctx, workspaceId]);

			var report = useCallback(function (err, setFields) {
				var code = err && err.code;
				if (code === "unknown-endpoint" || code === "workspace-unavailable" || code === "workspace-file-outside-project") {
					setState(null);
					setProbes({});
				}
				if (setFields && err && err.fields) setFields(err.fields);
				setError(err);
			}, []);

			var load = useCallback(async function (action) {
				try {
					var value = await request(action);
					if (!value || !value.workspace || value.workspace.id !== workspaceId || !value.project) {
						throw new Error("workspace-state-mismatch");
					}
					setState(value);
				} catch (err) {
					setState(null);
					report(err);
				}
			}, [report, request, workspaceId]);

			var run = useCallback(async function (operation, setFields) {
				if (working.current) return null;
				working.current = true;
				setBusy(true);
				setError(null);
				try {
					return await operation();
				} catch (err) {
					report(err, setFields);
					return null;
				} finally {
					working.current = false;
					setBusy(false);
				}
			}, [report]);

			useEffect(function () { void run(function () { return load("state"); }); }, [load, run]);

			var mutate = function (action, fields, setFields) {
				return run(async function () {
					var result = await request(action, fields);
					setProbes({});
					await load("state");
					return result;
				}, setFields);
			};
			var refresh = function () { return run(function () { return load("state"); }); };
			var reload = function () {
				return run(function () {
					setProbes({});
					return load("reload");
				});
			};
			var setProbe = function (key, value) {
				setProbes(function (prev) { return Object.assign({}, prev, { [key]: value }); });
			};
			var probe = function (scope, server, key) {
				return run(async function () {
					setProbe(key, "pending");
					try {
						setProbe(key, await request("probe", { name: server.name }));
					} catch (err) {
						setProbe(key, { ok: false, error: errorMessage(err) });
						if (err.code === "unknown-endpoint" || err.code === "workspace-unavailable" || err.code === "workspace-file-outside-project") throw err;
					}
				});
			};
			var previewImport = async function (_scope, text, replace, source) {
				try {
					return await request("import", importFields({ text: text, replace: replace === true, dryRun: true }, source));
				} catch (err) {
					if (err.code === "unknown-endpoint" || err.code === "workspace-unavailable" || err.code === "workspace-file-outside-project") report(err);
					throw err;
				}
			};

			var project = state && state.project;
			var title = props.target.displayTitle || (state && state.workspace.title) || "";
			var restart = error && error.code === "unknown-endpoint";
			var oldHost = state !== null && hostRevision(state) < REQUIRED_REVISION;
			var banner = error === null && oldHost ? h("div", { className: "mp-warn", role: "status" }, t("workspaceRestart")) : error === null ? null : h(
				"div",
				{ className: restart ? "mp-warn" : "mp-alert", role: "alert" },
					restart ? t("workspaceRestart") : error.message === "workspace-state-mismatch" ? t("workspaceBadState") : errorMessage(error),
					importWarnings(t, error.details && error.details.warnings),
			);
			return h(
				"dialog",
				{
					ref: dialog,
					className: "mp-project-dialog",
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": "mp-project-dialog-title",
					onCancel: function (event) { event.preventDefault(); close(); },
				},
				h("div", { className: "mp-project-dialog-head" },
					h("div", { className: "mp-head" },
						h("h2", { id: "mp-project-dialog-title" }, title ? t("workspaceTitle", { title: title }) : t("workspaceManage")),
						project ? h("p", null, t("projectDir"), " · ", h("span", { className: "mp-mono" }, project.dir)) : null,
					),
					h(SmallButton, { onClick: close }, t("close")),
				),
				h("div", { className: "mp-project-dialog-body mp-root" },
					banner,
					project ? h(ScopePanel, {
						t: t,
						scope: "project",
						startAdding: props.target.startAdding,
						data: project,
						busy: busy,
						probes: probes,
						onSave: function (_scope, server, originalName, setFields, overwrite) {
							return mutate("save", { server: server, originalName: originalName, overwrite: overwrite === true }, setFields)
								.then(function (value) { return value !== null; });
						},
						onRemove: function (_scope, name) {
							if (window.confirm(t("removeConfirm", { name: name }))) return mutate("remove", { name: name });
							return Promise.resolve();
						},
						onToggle: function (_scope, name, enabled) { return mutate("toggle", { name: name, enabled: enabled }); },
						onCreateFile: function () { return mutate("init"); },
						onProbe: probe,
						onReload: reload,
						showReload: true,
						onRefresh: refresh,
						onPreviewImport: previewImport,
						externalUnavailable: hostRevision(state) < REQUIRED_REVISION,
						onImport: function (_scope, text, replace, overwrite, source) {
							return mutate("import", importFields({ text: text, replace: replace === true, overwrite: overwrite === true }, source));
						},
					}) : busy ? h("div", { className: "mp-empty", role: "status" }, t("loading"))
						: !restart ? h("div", { className: "mp-row" }, h(SmallButton, { onClick: refresh }, t("refresh"))) : null,
				),
			);
		}

		// ── view ───────────────────────────────────────────────────────────────
		/**
		 * 会话页签（conversation.view）：看当前项目挂了哪些 MCP。
		 *
		 * 设置页那份是「管理」（增删改、导入），这份只做「看一眼 + 就地开关 / 测连通」，
		 * 所以不带表单 —— 两个入口共用 RPC，但不共用交互。
		 * 会话目录由宿主按 sessionId 反查（见 host/rpc.js 的 sessionDirOf）：这里只传
		 * session，不自己拼 `.dsh/mcp.yml` 的路径。
		 *
		 * 排版按「分组卡片」走：每节一张卡，卡头是节名 + 状态徽章 + 计数，
		 * 卡身是 1px 分隔的清单行（BS5 list-group）。空态用虚线占位，不占一张白卡的位置。
		 */
		var ROW_ICON_PATHS = ["M7 4.5h10a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 9V6A1.5 1.5 0 0 1 7 4.5Z", "M7 13.5h10A1.5 1.5 0 0 1 18.5 15v3a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 18v-3A1.5 1.5 0 0 1 7 13.5Z"];

		function RowIcon() {
			return h(
				"span",
				{ className: "mp-vrow-ico", "aria-hidden": "true" },
				h(
					"svg",
					{ viewBox: "0 0 24 24", width: 14, height: 14, fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" },
					ROW_ICON_PATHS.map(function (d, i) { return h("path", { key: i, d: d }); }),
				),
			);
		}

		function McpView(props) {
			var ctx = props.ctx;
			var [dialogTarget, setDialogTarget] = useState(null);
			var sessionId = props.sessionId === undefined ? "" : String(props.sessionId);
			var [state, setState] = useState({ loading: true });
			var [error, setError] = useState(null);
			var [busy, setBusy] = useState(false);
			var [probes, setProbes] = useState({});

			var t = function (key, params) {
				return format(ctx.locale.bind(NS)(key), params);
			};

			var load = useCallback(
				function () {
					return callRpc(ctx, "state", { session: sessionId })
						.then(function (value) {
							setState(Object.assign({ loading: false }, value));
							return value;
						})
						.catch(function (err) {
							setState(function (prev) { return Object.assign({}, prev, { loading: false }); });
							setError(errorMessage(err));
							return null;
						});
				},
				[ctx, sessionId],
			);

			useEffect(function () {
				void load();
			}, [load]);

			var act = function (run) {
				setBusy(true);
				setError(null);
				return Promise.resolve()
					.then(run)
					.catch(function (err) { setError(errorMessage(err)); })
					.then(function () { setBusy(false); });
			};

			var setProbe = function (key, value) {
				setProbes(function (prev) {
					var next = Object.assign({}, prev);
					next[key] = value;
					return next;
				});
			};

			var project = state.project;
			var globalScope = state.global;
			var dir = project && project.dir ? project.dir : "";

			var probeOne = function (server) {
				var key = probeKey("project", project, server);
				setProbe(key, "pending");
				return act(function () {
					return callRpc(ctx, "probe", { server: server }).then(function (value) { setProbe(key, value); }, function (err) { setProbe(key, { ok: false, error: errorMessage(err) }); });
				});
			};

			var toggleOne = function (server) {
				return act(function () {
					return callRpc(ctx, "toggle", {
						scope: "project",
						dir: dir === "" ? null : dir,
						session: sessionId,
						name: server.name,
						enabled: server.enabled === false,
					}).then(function () { return load(); });
				});
			};

			var reloadScope = function () {
				return act(function () {
					return callRpc(ctx, "reload", { dir: dir === "" ? null : dir, session: sessionId }).then(function (value) {
						setState(Object.assign({ loading: false }, value));
					});
				});
			};

			// 状态 → 宿主 Tag 的 data-tone（ok=success，坏文件=danger，其余走描边）
			var toneOf = function (status) {
				if (status === "ok") return "success";
				if (status === "invalid") return "danger";
				return "outline";
			};

			var head = h(
				"div",
				{ className: "mp-view-head" },
				h("span", { className: "mp-view-title" }, t("viewTitle")),
				h("span", { className: "mp-spacer" }),
				busy ? h("span", { className: "mp-view-caption" }, t("loading")) : null,
				h("button", { type: "button", className: "mp-vbtn", disabled: busy, onClick: function () { void act(load); } }, t("refresh")),
				h("button", { type: "button", className: "mp-vbtn", disabled: busy || dir === "", onClick: reloadScope }, t("reload")),
			);

			var notice = error === null ? null : h("div", { className: "mp-view-notice", "data-tone": "danger", role: "alert" }, error);

			if (project === undefined || project === null) {
				return h("div", { className: "mp-view" }, head, notice, h("div", { className: "mp-view-empty" }, state.loading ? t("loading") : error !== null ? t("error") : t("viewNoSession")));
			}

			var caption = function (label, status, note, meta) {
				return h(
					"div",
					{ className: "mp-view-caption" },
					h("span", { className: "mp-view-captionLabel" }, label),
					h("span", { className: "mp-vtag", "data-tone": toneOf(status) }, statusText(t, status)),
					note === null || note === undefined || note === "" ? null : h("span", null, note),
					// 中间不再塞弹性占位：空 div 换行时会被挤到第二行，把右侧那段文字顶偏；
					// 右边那格自己 margin-left:auto 就已经贴住行尾了。
					meta === null || meta === undefined ? null : h("span", { className: "mp-caption-meta" }, meta),
				);
			};

			var servers = project.servers || [];
			var rows = servers.map(function (server) {
				var key = probeKey("project", project, server);
				var probe = probes[key];
				return h(
					"div",
					{ key: key, className: "mp-vrow mp-service-row" + (server.enabled === false ? " off" : "") },
					h(ServiceIdentity, { t: t, server: server, probe: probe, view: true }),
					h(
						"span",
						{ className: "mp-vrow-acts" },
						h("button", { type: "button", className: "mp-vbtn", disabled: busy || probe === "pending", onClick: function () { probeOne(server); } }, t(probe === "pending" ? "testing" : probe ? "retest" : "test")),
						h(
							"button",
							{ type: "button", className: "mp-vbtn", disabled: busy, onClick: function () { toggleOne(server); } },
							server.enabled === false ? t("enable") : t("disable"),
						),
					),
				);
			});

			var emptyHint = project.status === "invalid"
				? t("invalidHint")
				: project.status === "empty"
					? t("emptyHint")
					: dir === ""
						? t("viewNoSession")
						: t("viewNoProjectServers");

			var globalServers = globalScope && globalScope.servers ? globalScope.servers : [];
			var globalStatus = globalScope ? globalScope.status : "missing";

			return h(
				"div",
				{ className: "mp-view" },
				head,
				notice,
				h(
					"section",
					{ className: "mp-view-section" },
					caption(
						t("viewProjectTag"),
						project.status,
						servers.length > 0 ? t("viewServerCount", { count: servers.length }) : null,
						project.agents > 0 ? t("agentsHint", { agents: project.agents }) : null,
					),
					dir === "" ? null : h("div", { className: "mp-view-dir" }, dir),
					project.status === "invalid" ? h("div", { className: "mp-view-notice", "data-tone": "danger", role: "alert" }, String(project.error || "")) : null,
					project.mountError ? h("div", { className: "mp-view-notice", "data-tone": "danger", role: "alert" }, t("mountError", { error: project.mountError })) : null,
					project.warnings && project.warnings.length > 0
						? h("div", { className: "mp-view-notice", "data-tone": "warning" }, t("partial", { text: project.warnings.join("；") }))
						: null,
					servers.length === 0 ? h("div", { className: "mp-view-empty mp-row" }, emptyHint,
						project.workspaceId && project.status !== "invalid" ? h("button", {
							type: "button", className: "mp-btn primary", disabled: busy,
							onClick: function () { setDialogTarget({ workspaceId: project.workspaceId, startAdding: true }); },
						}, t("viewAddProject")) : null) : h("div", { className: "mp-rows" }, rows),
					dialogTarget && dialogTarget.workspaceId === project.workspaceId ? h(WorkspaceMcpDialog, {
						ctx: ctx, target: dialogTarget, onClose: function () { setDialogTarget(null); void act(load); },
					}) : null,
					servers.length === 0 && project.workspaceId && project.status !== "invalid" ? null : h("div", { className: "mp-view-hint" }, t("viewProjectHint", { file: project.file || "" })),
				),
				h(
					"section",
					{ className: "mp-view-section" },
					caption(
						t("viewGlobalTag"),
						globalStatus,
						globalServers.length > 0 ? t("viewServerCount", { count: globalServers.length }) : null,
						globalScope && globalScope.mounted > 0 ? t("connectedAgents", { mounted: globalScope.mounted }) : null,
					),
					globalServers.length === 0
						? h("div", { className: "mp-view-empty" }, t("viewNoGlobalServers"))
						: h(
							"div",
							{ className: "mp-rows" },
							globalServers.map(function (server) {
								return h(
									"div",
									{ key: "global/" + server.name, className: "mp-vrow mp-service-row" + (server.enabled === false ? " off" : "") },
									h(ServiceIdentity, { t: t, server: server, view: true, readOnly: true, transport: server.transport === "streamable-http" ? "HTTP" : "stdio" }),
								);
							}),
						),
					h("div", { className: "mp-view-hint" }, t("viewGlobalHint")),
				),
			);
		}

		// ── /mcp 选择器 ─────────────────────────────────────────────────────────
		/**
		 * state（宿主回来的全局 + 项目）→ popupSelect 的选项。
		 *
		 * id 里带作用域和当前状态（服务器名不会含 |）：选中时据此拼一条 `/mcp on|off`，
		 * 落盘与文案全在宿主那侧 —— 弹窗和手打指令走的是同一条路。
		 */
		function cmdOptions(state, t) {
			var out = [];
			var scopes = [
				{ key: "project", label: t("cmdGroupProject"), scope: state === null || state === undefined ? undefined : state.project },
				{ key: "global", label: t("cmdGroupGlobal"), scope: state === null || state === undefined ? undefined : state.global },
			];
			scopes.forEach(function (item) {
				if (item.scope === undefined || item.scope === null) return;
				var servers = Array.isArray(item.scope.servers) ? item.scope.servers : [];
				servers.forEach(function (server) {
					var enabled = server.enabled !== false;
					out.push({
						id: item.key + "|" + (enabled ? "on" : "off") + "|" + server.name,
						label: server.name,
						detail: server.transport === "streamable-http"
							? String(server.url || "")
							: String(server.command || "") + (Array.isArray(server.args) && server.args.length > 0 ? " " + server.args.join(" ") : ""),
						badge: enabled ? undefined : t("cmdDisabled"),
						// 宿主的 group 是 { name, label }：name 归组，label 做吸顶标题。
						// 写成字符串会让两个作用域合并成一组、标题还是空 —— 别图省事。
						group: { name: item.key, label: item.label },
					});
				});
			});
			return out;
		}

		/** 选中的 option → 要执行的 `/mcp on|off --scope 名字`。 */
		function cmdLineOf(option) {
			var parts = String(option === null || option === undefined ? "" : option.id || "").split("|");
			var scopeFlag = parts[0] === "global" ? "--global" : "--project";
			var verb = parts[1] === "off" ? "on" : "off";
			var name = parts.slice(2).join("|");
			return "/mcp " + verb + " " + scopeFlag + " " + name;
		}

		// ── plugin ─────────────────────────────────────────────────────────────
		var inject = ["slots", "connection", "locale", "sessions"];
		var SECTION_ID = "dsh-hub-mcp";
		var SECTION_ORDER = 19;
		// 对话 / 轨迹 = 0 / 10，本页签排在它们后面（宿主按 order 升序摆 tab）
		var VIEW_ORDER = 20;

		function registerWorkspaceManagement(ctx, t) {
			ctx.inject(["contextMenus"], function (scope) {
				var target = null;
				var listeners = new Set();
				var setTarget = function (next) {
					if (next !== null && target && target.workspaceId !== next.workspaceId && !allowMcpLeave(t)) return;
					target = next;
					listeners.forEach(function (notify) { notify(); });
				};
				var store = {
					getSnapshot: function () { return target; },
					subscribe: function (notify) {
						listeners.add(notify);
						return function () { listeners.delete(notify); };
					},
					close: function (opened) { if (target === opened) setTarget(null); },
				};
				scope.slots.inject("shell.overlay", function () {
					return scope.slots.register({
						name: "shell.overlay",
						id: "mcp-management.workspace-dialog",
						inject: function () { return { ctx: ctx, store: store }; },
					}, WorkspaceMcpOverlay);
				});
				scope.slots.inject("contextMenu.icon", function () {
					return scope.slots.register({ name: "contextMenu.icon", key: "mcp-management.workspace" }, McpNavIcon);
				});
				scope.effect(function () {
					return scope.contextMenus.register({
						id: "mcp-management.workspace",
						target: "workspace",
						order: 250,
						resolve: function (workspace) {
							var workspaceId = workspace && workspace.workspaceId;
							if (typeof workspaceId !== "string" || workspaceId === "") return [];
							var captured = { workspaceId: workspaceId, displayTitle: workspace.displayTitle };
							return [{
								id: "manage",
								label: t("workspaceManage"),
								icon: { key: "mcp-management.workspace" },
								run: function () { setTarget(captured); },
							}];
						},
					});
				}, "mcp-management: workspace menu");
			});
		}

		// The subagent menu is a body portal rendered by the core. The footer slot keeps this plugin mounted while the menu is open; model chips are then placed
		// inside each row by matching tree items (aria-level plus per-level order) to the subagentCatalog order of the sessions snapshot, which the core renders unfiltered.
		function injectSubagentModelBadges(panel, rootSessionId, state) {
			var catalogOf = function (sessionId) {
				var snapshot = state.projectionsBySession[sessionId];
				return snapshot && snapshot.values.subagentCatalog || [];
			};
			var catalogs = { 1: catalogOf(rootSessionId) };
			var counters = {};
			var rows = panel.querySelectorAll('[role="treeitem"]');
			for (var i = 0; i < rows.length; i++) {
				var row = rows[i];
				var level = Number(row.getAttribute("aria-level")) || 1;
				var index = counters.hasOwnProperty(level) ? counters[level] + 1 : 0;
				counters[level] = index;
				delete counters[level + 1];
				var entries = catalogs[level] || [];
				var entry = entries[index];
				catalogs[level + 1] = entry ? catalogOf(entry.id) : [];
				var target = subagentRowTitle(row);
				if (!target) continue;
				var badge = null;
				for (var j = 0; j < target.children.length; j++) {
					if (target.children[j].classList.contains("mp-subagent-model-badge")) badge = target.children[j];
				}
				var snapshot = entry && state.projectionsBySession[entry.id];
				var selection = snapshot && snapshot.values.modelSelection;
				var model = selection && selection.lastUsed && selection.lastUsed.model;
				if (typeof model !== "string" || model === "") {
					if (badge) badge.remove();
					continue;
				}
				if (!badge) {
					badge = document.createElement("span");
					badge.className = "mp-chip mp-subagent-model-badge";
					target.appendChild(badge);
				}
				if (badge.textContent !== model) badge.textContent = model;
				badge.title = model;
			}
		}

		// Core row layout: [disclosure, clickarea > [activity slot, content > [label, secondary label?], metrics?, sidebar space]]; the chip follows the agent name.
		function subagentRowTitle(row) {
			var clickarea = null;
			for (var i = 0; i < row.children.length; i++) {
				if (row.children[i].tagName === "DIV") clickarea = row.children[i];
			}
			var content = clickarea && clickarea.children[1];
			if (!content) return null;
			return content.children.length > 1 ? content.children[1] : content.children[0] || null;
		}

		function SubagentModelBadges(props) {
			var list = props.ctx.sessions.list;
			var state = useSyncExternalStore(
				function (onChange) { return list.subscribe(onChange); },
				function () { return list.getSnapshot(); },
				function () { return list.getSnapshot(); },
			);
			var anchor = useRef(null);
			useEffect(function () {
				var panel = anchor.current && anchor.current.closest("[data-subagent-panel]");
				if (!panel) return;
				var inject = function () { injectSubagentModelBadges(panel, props.sessionId, list.getSnapshot()); };
				inject();
				var observer = new MutationObserver(inject);
				observer.observe(panel, { childList: true, subtree: true });
				return function () { observer.disconnect(); };
			}, [list, props.sessionId, state]);
			return h("span", { ref: anchor, hidden: true });
		}

		function registerSubagentModelBadges(ctx) {
			return ctx.slots.inject("conversation.session.header.actions.subagent.footer", function () {
				return ctx.slots.register({
					name: "conversation.session.header.actions.subagent.footer",
					id: "dsh-hub-subagent-model-badges",
					order: 100,
					inject: function (sessionId) { return { ctx: ctx, sessionId: String(sessionId || "") }; },
				}, SubagentModelBadges);
			});
		}

		function apply(ctx) {
			registerSubagentModelBadges(ctx);
			ctx.effect(function () {
				var guard = function (event) { if (dirtyMcpDrafts.size) { event.preventDefault(); event.returnValue = ""; } };
				window.addEventListener("beforeunload", guard);
				return function () { window.removeEventListener("beforeunload", guard); };
			}, "dsh-hub MCP: protect cached drafts");
			ctx.effect(mountStyles, "mcp-management: styles");
			ctx.effect(function () { return ctx.locale.register(NS, { zh: zh, en: en }); }, "mcp-management: locale");
			var t = ctx.locale.bind(NS);
			registerWorkspaceManagement(ctx, t);
			ctx.slots.inject("settings.section", function () {
				return ctx.slots.register({
					name: "settings.section",
					id: SECTION_ID,
					order: SECTION_ORDER,
					label: function () { return t("nav"); },
					inject: function () { return { ctx: ctx }; },
				}, McpSection);
			});
			// 导航图标：宿主按「注册 id === settings.section 的 id」把默认齿轮换成我们的 mark。
			// 别再往导航按钮的 DOM 上贴补丁——那会和宿主自己的图标叠成两个。
			ctx.slots.inject("settings.section.icon", function () {
				return ctx.slots.register({
					name: "settings.section.icon",
					id: SECTION_ID,
					order: SECTION_ORDER,
					label: function () { return t("nav"); },
				}, McpNavIcon);
			});
			// 会话页签：宿主按 binding.key 把 sessionId 交给 inject，再原样铺进组件 props。
			ctx.slots.inject("conversation.view", function () {
				return ctx.slots.register({
					name: "conversation.view",
					id: "mcp",
					order: VIEW_ORDER,
					label: function () { return t("viewTab"); },
					inject: function (sessionId) {
						return { ctx: ctx, sessionId: sessionId === undefined ? "" : String(sessionId) };
					},
				}, McpView);
			});
			// 裸 `/mcp`：Web 上弹服务器选择器，选中即启停（回执走 /mcp 指令卡片）。
			// 走 ctx.inject 而不是写进 inject 数组：服务不在（旧宿主 / 非 Web）时面板照旧。
			// 注意只能用 decorate —— 同名 register 会被 ui-commands 当成撞车直接抛。
			ctx.inject(["commandUi"], function (scope) {
				scope.effect(function () {
					return scope.commandUi.decorate({
						name: "mcp",
						available: function () { return true; },
						ui: {
							kind: "popupSelect",
							// 宿主是 `spec.searchLabels?.()` —— 每次打开现调。
							// 传对象字面量会在 open() 第一行抛 TypeError，把弹窗和输入框一起带走。
							searchLabels: function () {
								return {
									placeholder: t("cmdSearch"),
									empty: t("cmdEmpty"),
									noResults: t("cmdNoResults"),
								};
							},
							options: function (session) {
								return callRpc(ctx, "state", { session: session === undefined || session === null ? null : session.sessionId }).then(function (state) {
									return cmdOptions(state, t);
								});
							},
							onSelect: function (option, session) {
								return scope.commandUi.execute(session, cmdLineOf(option)).then(function () {
									return undefined;
								});
							},
						},
					});
				}, "mcp-management: /mcp decoration");
			});
		}

		module.exports = { apply: apply, inject: inject };
		return module.exports;
	},
});
