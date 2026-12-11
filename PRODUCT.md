# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

在 DSH 会话中管理项目代码的开发者。

## Product Purpose

dsh-center 为 DeepSeek Harness 提供功能扩展。本次工作聚焦 Git 分支面板，让用户在当前工作区完成分支选择、查看改动、提交与推送。

## Operating Context

面板通过会话标签页与工作区菜单打开，继承 DSH 的主题与语言设置。

## Capabilities and Constraints

用户已确认保留现有 Git 能力：本地与远端分支切换、创建分支、获取远端更新、选择改动文件、提交或提交并推送（分裂按钮，按仓库记忆上次选择）、暂存管理、合并与终止合并、工作区差异和消息差异。

本次采用顶部状态栏、分支侧栏、工作区文件与差异预览、底部提交区，以及消息差异和暂存列表视图。窄面板纵向排列。

沿用现有 DSH 主题、字体、插件挂载与 RPC 接口。业务范围聚焦 Git 面板，界面文案支持中文和英文。
