# Splitspace 开发日志

## 2026-07-01

### 当前阶段

Splitspace 已从架构文档和 Pencil 原型推进到可运行的 Electron + React 功能原型。当前重点是验证桌面端基础布局、会话输入、Claude Code 调用链和 Markdown 预览能力，为后续 workspace、文件上下文、任务持久化和多引擎支持打基础。

### 已完成功能

- 搭建 Electron、Vite、React、TypeScript 工程骨架，提供 `npm run dev`、`npm run electron:dev`、`npm run build` 和 `npm run typecheck`。
- 按 Pencil 原型实现主布局：左侧导航、顶部标签页、中间会话区、右侧 Markdown 文档预览。
- 左侧栏已支持新建任务、搜索会话、我的空间列表和基础会话切换；自动化入口保留为禁用占位。
- 新建任务页已按 `Splitspace新任务` 原型实现居中 Hero、大尺寸 Composer 和空白会话状态。
- 普通会话区已清理默认占位内容；无消息时保持空白，仅保留底部 Composer。
- 右侧栏使用 `react-markdown`、`remark-gfm`、`rehype-sanitize` 实现 AGENTS.md 风格的 Markdown 预览。
- Preload 暴露 `window.splitspace`，Renderer 通过 typed IPC 调用主进程，避免直接使用 Node API。
- Claude Code 调用链已参考 ccgui 优化为：Renderer 发送请求 → Main spawn `claude` CLI → 逐行读取 `stream-json` → 转换为统一事件 → IPC 推回 Renderer → React 更新消息流。

### Claude Code 调用进展

- 主进程使用 `claude -p "" --input-format stream-json --output-format stream-json --verbose --include-partial-messages`。
- Prompt 通过 stdin 写入 user message JSON，避免 `--add-dir <directories...>` 吞掉 prompt 或 shell 参数转义问题。
- 设置 `CLAUDE_NON_INTERACTIVE=1`，并将 `stdin/stdout/stderr` 全部管道化。
- 支持 `permissionMode`、`model`、`effort`、`claudeSessionId` 和 `continueSession` 参数，为后续模型选择、权限模式、多轮 resume 做准备。
- 已增加轻量事件类型：`started`、`turn_started`、`status`、`tool_started`、`tool_completed`、`chunk`、`done`、`error`。
- 前端按会话保存 `claudeSessionId` 和运行中的 `runId`，避免单个全局运行状态阻塞所有会话。

### 已验证

- `npm run typecheck` 通过。
- `npm run build` 通过。
- Electron 生产构建已能通过 `file://` 正常加载；`vite.config.ts` 已设置 `base: './'`。
- 已在 Electron 窗口中实测发送消息，Claude Code 状态和回复能显示到会话区。

### 待办事项

- 会话、消息和 Claude session ID 仍为内存状态，需要落地到本地存储。
- Workspace 文件树、文件引用、附件和上下文选择尚未真正接入 Claude 输入。
- 工具调用事件目前以文本提示展示，后续应拆成独立 tool block，与 ccgui 的 `EngineEvent`/消息块模型对齐。
- 需要补充主进程 path 校验、workspace 边界检查、IPC payload runtime validation。
- 需要增加自动化测试，覆盖 Claude args 构造、stream-json 解析、消息流更新和 Markdown sanitize。

## 2026-07-03

### 当前阶段

本阶段重点从“可运行原型”推进到更接近 ccgui 交互体验的工作台界面：优化 Agent 会话流、Composer 输入能力、顶部多标签、右侧 Markdown 文档预览批注，以及左右侧栏收放后的布局自适应。

### 已完成功能

- 会话区已替换为参考 ccgui Agent session 的消息流组件：用户消息、Claude Code 回合卡片、状态块、工具块和 Markdown 正文分层展示。
- Composer 已支持 `Enter` 发送、`Shift+Enter` 换行，并新增 `/` 斜杠菜单，可插入命令或技能，如 `/plan`、`/review`、`/skill frontend-design`。
- `/` 下拉框已支持长列表滚动条，方便后续加载更多命令和技能。
- 顶部会话栏已支持真正的多标签：左侧会话打开为 tab，可切换、关闭，新建任务会自动创建并激活新 tab。
- 右侧文档栏已支持多文档 tab、关闭按钮和激活态切换，并与右侧栏左边界对齐。
- 右侧 Markdown 预览已改为 ccgui 风格的文件预览结构：文件头部、块级 Markdown 渲染、行号范围和内联批注区域。
- Markdown 预览支持块级“批注”按钮，可创建批注草稿、确认批注、展示批注 marker，并支持删除批注。
- 左侧栏和右侧栏均支持收放；折叠后会隐藏对应内容，顶部按钮图标会切换为展开状态。
- 右侧栏收起后，展开按钮保持可见；中间会话流和 Composer 会自动扩展到更宽布局，避免仍停留在窄栏宽度。

### 技术实现要点

- Renderer 中新增 `openSessionTabIds`、`openPreviewTabIds`、`isLeftSidebarCollapsed`、`isRightSidebarCollapsed` 等 UI 状态，当前仍为内存态。
- 右侧预览新增 `PreviewAnnotation` 与 `PreviewAnnotationDraft` 模型，批注按 `tabId` 绑定到对应文档。
- Markdown 预览按空行切分为可批注块，并通过 `data-source-line-start` / `data-source-line-end` 保留块级行号范围。
- 布局层通过 `left-collapsed` / `right-collapsed` 类切换 CSS Grid 列宽；会话区使用 `--conversation-width` 和 `--conversation-max-width` 实现折叠态响应式宽度。

### 已验证

- `npm run typecheck` 多轮通过。
- `npm run build` 多轮通过。
- Electron 界面已完成基础烟测：Agent session 卡片、Markdown 预览、tab 切换和侧栏折叠均可正常渲染。

### 待办事项

- 将会话 tab、文档 tab、侧栏折叠状态和批注数据持久化到本地存储。
- 将右侧 Markdown 文档内容从 fixture 占位升级为真实 workspace 文件读取，并接入安全 path 校验。
- 将 Markdown 批注作为上下文引用发送给 Claude Code，而不只是 UI 内存标记。
- 继续对齐 ccgui 的工具块、文件引用、批注上下文和消息块生命周期模型。
- 为斜杠菜单、tab 管理、批注创建/删除和侧栏折叠补充前端组件测试。
