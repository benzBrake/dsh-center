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
	id: "dsh-center",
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


    async function callHub(ctx, action, data, options) {
      const result = await ctx.connection.rpc.call('/api', 'dsh-hub', { action, data }, options);
      if (result?.ok) return result.value;
      throw RpcError(result?.error ?? { code: 'internal', message: 'Empty DSH Center response' });
    }
    module.exports = {
      inject,
      apply(ctx) {
        apply(ctx);
        mountRules(ctx, h, React, callHub);
        mountGit(ctx, h, React, callHub);
        mountSkills(ctx, h, React, callHub);
      },
    };
		return module.exports;
	},
});
