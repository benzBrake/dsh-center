[简体中文](README.md) | [English](README.en.md)

# DSH Center

DeepSeek Harness（DSH）的**功能补全中心**：DSH 本体留有空缺的实用功能，在这里以模块形式逐个补齐。当前提供 MCP 管理、AGENTS.md 规则、Git 分支工作台和 Skills 管理；计划任务管理等模块继续规划。装一个 DSH Center，得到一整组设置面板、工作区入口与会话功能。

所有模块沿用 DSH 原生文件布局：数据仍写在 DSH 既有位置，卸载或回滚 DSH Center 后文件照常可用。

## 功能

### MCP 管理

在 DSH 的 Web 界面里管理 MCP 服务器：添加本地命令或远程服务、从 JSON 导入配置、在会话里测试连接或启停项目 MCP。详细操作与数据位置见 [MCP 管理](docs/MCP.md)。

![MCP 管理](docs/images/mcp.png)

### AGENTS.md 规则

直接编辑全局与项目的 `AGENTS.md`，保存带版本检查与自动备份。详细操作与数据位置见 [AGENTS.md 规则](docs/AGENTS_RULES.md)。

![AGENTS.md 规则](docs/images/agents-md.png)

### Git 分支工作台

在输入框分支按钮、会话页签与工作区菜单里查看分支状态、切换或新建分支、fetch、提交或提交并推送、合并、管理 stash，并查看工作区差异与消息前后快照。详见 [Git 分支工作台](docs/GIT.md)。

![Git 分支工作台](docs/images/git-branch.png)

### Skills 管理

搜索、查看、新建、编辑、删除和启停全局与项目技能；在线发现并安装 ClawHub、skills.sh 与公开 GitHub 仓库中的技能，安装前可预览正文与配套资源。详细操作与数据位置见 [Skills 管理](docs/SKILLS.md)。

![Skills 管理](docs/images/skills.png)

## 安装方法

需要 DeepSeek Harness **0.2.2-rc.5 或更新版本（0.4.0 之前）**。

DSH Center 从本地 Bundle 安装：

1. 在 DSH 侧栏打开 **插件 → 添加插件**，添加本仓库的本地目录；也可以先 `npm pack` 生成 `dsh-center-1.0.3.tgz`，再添加压缩包。
2. 启用后按插件管理器的提示重启 DeepSeek Harness。
3. 打开 **设置**，确认 **MCP**、**AGENTS.md** 与 **技能** 入口已出现。

从 `dsh-mcp-management`、`dsh-agents-md` 与 `@milestone-l/dsh-git-branch-switcher` 切换时，MCP、规则与 Git 数据按各自现有位置沿用。

开发检查：`npm test`、`npm pack --dry-run`，需要 Node 22+。

## FAQ

- **测试成功，会话里还没有工具**：先确认服务器已启用、项目目录选对了，再发起下一轮请求。如果仍缺工具，查看面板里的挂载错误，并确认全局与项目里没有同名服务器。
- **刚更新，`/mcp` 缺失或项目列表缺项**：重启 DeepSeek Harness，再刷新浏览器。重启前也可以在设置页的「项目目录」里填写绝对路径。
- **手动编辑配置后没有生效**：等待片刻或点击 **重新加载**。如果面板显示 YAML 错误，修正后再加载，插件会保留上一份可用挂载。
- **遇到 `already in use`**：检查全局与项目是否有同名服务器。如果全局页提示检测到旧配置，先用旧版 MCP 插件的 **迁移到 mcp.yml**。迁移会先备份原配置。
- **保存规则时提示冲突**：文件已在别处变更。先复制编辑框里的内容，再 **从文件载入** 取得最新版本，合并后重新保存。
- **刷新页面后草稿清空了**：草稿只存当前页面内存，属预期行为；关闭或切换页面前有确认提示，重要内容先保存。

## License

[MIT](LICENSE)。第三方组件的来源与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## Thanks

- [DeepSeek Harness](https://github.com/deepseek-ai) —— DSH Center 面向的宿主平台。
- [dsh-mcp-management](https://github.com/benzBrake/dsh-mcp-management) —— MCP 管理的宿主实现与 Web 界面代码改自该项目。
- [dsh-agents-md](https://github.com/Ytibu/dsh-agents-md) —— 全局与项目规则编辑方式的参考来源，当前实现由 DSH Center 独立开发。
- [dsh-git-branch-switcher](https://github.com/milestone-17/dsh-git-branch-switcher) —— Git 分支工作流与 `branch.<name>.dsh-base` 合并基线约定的参考来源。
- [dsh-skills-manager](https://github.com/MichengAI/dsh-skills-manager) —— 技能管理与在线发现功能的参考来源。

完整来源与许可说明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
