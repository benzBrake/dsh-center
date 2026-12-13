# DSH Center Git 分支工作台

## 能力

DSH Center 提供工作区菜单与会话页签入口：查看当前分支、上下游、远端分支及工作区改动；切换/新建分支、fetch、提交或提交并推送、合并、stash 管理、工作区差异与按用户消息查看 turn 前后差异。

提交区底部是分裂按钮：主按钮执行当前模式，默认「提交」；右侧小三角展开「提交」「提交并推送」，选中即执行，并把该模式记为当前仓库的默认。记忆以仓库根目录为键保存在浏览器 `localStorage['dsh-hub.git.commit-action']`，同一仓库从工作区菜单或会话页签打开都读取同一设置。

DSH Center 使用 DSH subprocess 的 shell-free Git 调用。工作区菜单将稳定 workspaceId 传给 Host；会话页签用 sessionId 解析该会话目录。分支与 stash 是仓库级状态，同一个 Git 工作树下的会话共享它们。切换分支前会提示有未提交文件。

新建分支时记录 Git 配置 `branch.<name>.dsh-base`，保存该分支的合并基线。

## 能力边界

消息前后快照由 DSH Center 进程内存维护，保存 HEAD 相对工作树的 patch 文本。DSH 重启或插件重载会清空当前快照列表；既有快照的差异展示为前后 patch。工作区差异中的文件清单包含未跟踪文件，patch 内容来自 Git 对已跟踪文件的 diff。
