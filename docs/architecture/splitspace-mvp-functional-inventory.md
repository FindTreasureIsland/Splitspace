# Splitspace 第一期 MVP 功能清单

> 生成日期：2026-06-25  
> 产品方向：Electron 版 AI-native project space。  
> 参考：ccgui 的 AI 引擎与会话、工作区管理、Composer 与消息流、文件系统、会话管理中心。  
> MVP 目标：先做出单机可用、围绕项目空间组织 AI 信息流的最小闭环。

## 1. MVP 一句话定义

Splitspace 第一期是一个本地桌面项目空间：用户添加一个本地项目目录，配置一个 AI CLI/模型运行时，在项目空间内用 Composer 发起 AI 会话，引用文件上下文，查看流式消息，并通过会话管理中心保存、恢复和整理项目相关 AI 信息流。

## 2. 第一期开工范围

| 优先级 | 功能模块 | MVP 结论 |
|---|---|---|
| P0 | AI 引擎与会话 | 必须做，至少打通一个本地 CLI engine，并抽象为可扩展 adapter |
| P0 | 工作区管理 | 必须做，workspace 是产品主容器 |
| P0 | Composer 与消息流 | 必须做，决定核心体验 |
| P0 | 文件系统 | 必须做，只做 workspace-scoped 只读浏览、预览、搜索和上下文引用 |
| P0 | 会话管理中心 | 必须做，承载 Splitspace 的信息流组织能力 |
| P1 | 基础设置 | 必须做最小版，包括 engine profile、主题/语言可后置 |
| P1 | 本地数据存储 | 必须做，不作为 UI 模块但影响所有功能 |
| P2 | Git / 终端 / 项目记忆 / 项目地图 | 不进第一期，保留数据结构扩展点 |

## 3. 功能模块明细

### 3.1 AI 引擎与会话

**目标**：让用户能在工作区里发起 AI 会话，并稳定收到流式输出。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| Engine Profile 创建 | P0 | 配置 provider、命令路径、启动参数、环境变量引用 | 用户可保存、编辑、删除一个 engine profile |
| Engine 可用性检测 | P0 | 检查 command 是否存在、版本是否可读、基础启动是否成功 | UI 显示 available / unavailable / checking / error |
| 新建 AI Session | P0 | 在 active workspace 下创建 session | Session 列表出现新记录，状态为 running 或 idle |
| 发送用户消息 | P0 | 把 composer 内容、context refs 写入 message store 后发送到 runtime | 消息持久化，AI 开始响应 |
| 流式响应 | P0 | stdout/event stream 转为 normalized message parts | UI 能实时追加 assistant 内容 |
| 停止生成 | P0 | 允许用户 cancel 当前 session turn | 子进程或当前 turn 被终止，状态回到 canceled/idle |
| 错误展示 | P0 | CLI 不存在、启动失败、超时、非零退出等 | 消息流和 session status 显示可理解错误 |
| 会话恢复 | P1 | 继续已有 session，带上必要历史摘要或原始消息 | 从会话中心点击继续可回到 Composer |
| 多 provider adapter | P1 | 结构支持后续 Claude/Codex/Gemini 等 | 代码层存在 adapter interface，不要求全部实现 |

**MVP 建议**：第一期不要追求 ccgui 式多引擎完整覆盖。先选择一个最确定的本地 CLI adapter 做通，再把 adapter interface 固化。

### 3.2 工作区管理

**目标**：让用户围绕项目目录组织文件、上下文和会话。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 添加本地工作区 | P0 | 通过系统目录选择器添加项目路径 | 工作区出现在 sidebar/home 列表 |
| 工作区路径校验 | P0 | 检查路径存在、可读、是否目录 | 不合法路径有明确错误 |
| 切换 active workspace | P0 | 切换后刷新文件树、会话列表和 Composer context | UI 状态与当前工作区一致 |
| 工作区基础设置 | P0 | 名称、rootPath、忽略规则、默认 engine | 设置可保存并影响后续读取 |
| 最近打开记录 | P1 | 记录 lastOpenedAt、排序 | 最近工作区优先展示 |
| 工作区移除 | P1 | 从 Splitspace 列表移除，不删除磁盘目录 | 移除前确认，磁盘文件不变 |
| 工作区状态快照 | P1 | 文件计数、session 计数、最近活动 | Home 或 sidebar 可展示摘要 |

**MVP 不做**：clone、worktree、Git root 自动管理、多目录 workspace group。

### 3.3 Composer 与消息流

**目标**：提供 Splitspace 的核心交互：输入意图、附加上下文、观察 AI 信息流。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| Composer 基础输入 | P0 | 多行输入、发送、快捷键、空内容禁发 | 用户可稳定发送文字任务 |
| Context 附加 | P0 | 从文件树选择文件/目录/片段加入上下文 | Composer 展示 context chips |
| Context 预览/移除 | P0 | 查看已选上下文并移除 | 发送前可确认上下文列表 |
| 消息流基础渲染 | P0 | user/assistant/system/error 四类消息 | 不同角色样式清晰 |
| 流式增量渲染 | P0 | assistant 内容实时更新 | 长回答期间 UI 不阻塞 |
| 运行状态条 | P0 | idle/running/canceling/error | 用户知道当前 turn 状态 |
| Markdown 渲染 | P1 | 支持代码块、列表、链接 | 常见 Markdown 可读 |
| 消息复制 | P1 | 复制单条消息或代码块 | 点击后复制成功 |
| 附件拖拽 | P1 | 拖入 workspace 内文件成为 context | 不越权读取 workspace 外文件 |
| 长列表性能 | P1 | 对长会话使用 virtualized list 或增量渲染 | 200+ 消息不卡顿 |

**MVP 不做**：复杂 tool-call UI、图片/音频输入、多模态预览、计划面板、Kanban。

### 3.4 文件系统

**目标**：提供项目上下文来源，不在第一期变成完整 IDE。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 文件树 | P0 | 展示 active workspace 下目录和文件 | 可展开/折叠目录 |
| 忽略规则 | P0 | 默认忽略 `.git`、`node_modules`、build/cache、大文件 | 文件树不被噪音淹没 |
| 文件读取/预览 | P0 | 只读打开文本文件 | 文本可预览，二进制提示不支持 |
| 文件搜索 | P0 | 按文件名或路径搜索 | 能快速定位文件 |
| 内容搜索 | P1 | 简单全文搜索，限制文件大小和数量 | 搜索有进度和结果列表 |
| 文件 ContextRef | P0 | 把文件或选中文本作为上下文引用 | 发送消息时 context refs 被持久化 |
| 文件 watcher | P1 | 监听文件增删改并刷新文件树 | 外部改动后 UI 更新 |
| 安全边界 | P0 | 只能读取 active workspace 下文件 | 越权路径被拒绝并记录错误 |

**MVP 不做**：文件写入、rename/delete、diff、Git status badge、二进制/Office/PDF 深度解析。

### 3.5 会话管理中心

**目标**：把 AI 产生的信息流变成可管理、可恢复、可整理的项目资产。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 会话列表 | P0 | 按 workspace 展示 session | 显示标题、状态、更新时间、engine |
| 会话详情 | P0 | 展示消息历史和基础 metadata | 可只读查看完整会话 |
| 继续会话 | P0 | 从历史 session 回到 Composer | 可追加新消息 |
| 会话重命名 | P0 | 用户可编辑标题 | 列表和详情同步更新 |
| 会话归档 | P0 | 从默认列表隐藏但可恢复 | archived filter 可查看 |
| 会话删除 | P1 | 软删除或移入 Trash | 默认可恢复，需确认 |
| 会话搜索 | P1 | 按标题、消息片段搜索 | 返回匹配 session |
| 会话分组/标签 | P2 | 先不做，保留 schema | 后续支持项目阶段/任务分类 |
| 自动标题 | P1 | 根据首条消息或 AI 摘要生成标题 | 新 session 不再全是 Untitled |

**MVP 建议**：会话中心不要只是“聊天历史”。它应该以 workspace 为维度，服务于“项目空间的信息流整理”。

## 4. 本地存储 MVP

| 表/集合 | 字段方向 | 说明 |
|---|---|---|
| `workspaces` | `id`、`name`、`rootPath`、`settings`、`createdAt`、`lastOpenedAt` | 工作区事实源 |
| `engine_profiles` | `id`、`provider`、`command`、`args`、`envRef`、`status` | AI runtime 配置 |
| `sessions` | `id`、`workspaceId`、`engineProfileId`、`title`、`status`、`archivedAt`、`deletedAt` | 会话目录 |
| `messages` | `id`、`sessionId`、`role`、`content`、`partsJson`、`status`、`createdAt` | 消息历史 |
| `context_refs` | `id`、`sessionId`、`messageId`、`type`、`path`、`rangeJson`、`snapshotHash` | 上下文引用 |
| `session_events` | `id`、`sessionId`、`type`、`payloadJson`、`createdAt` | 流式事件和错误 |
| `file_index` | `workspaceId`、`path`、`type`、`size`、`mtime`、`hash` | 文件树/搜索投影 |

## 5. MVP 用户故事

### 5.1 第一次启动

1. 用户打开 Splitspace。
2. App 提示添加工作区。
3. 用户选择本地项目目录。
4. App 提示配置 AI engine profile。
5. 检测通过后进入项目空间。

### 5.2 发起项目会话

1. 用户在 Composer 输入“帮我理解这个项目结构”。
2. 用户从文件树选择 `README.md` 和 `src/` 作为上下文。
3. 用户发送消息。
4. AI 流式输出结果。
5. 会话自动保存到当前 workspace。

### 5.3 恢复和整理信息流

1. 用户打开会话管理中心。
2. 通过搜索找到之前的项目分析会话。
3. 点击继续，Composer 恢复该 session。
4. 用户追加问题，AI 基于历史与新上下文继续回答。
5. 用户把无用会话归档，把关键会话重命名。

## 6. MVP 页面清单

| 页面/区域 | 必要组件 | 优先级 |
|---|---|---|
| Workspace Home | 工作区列表、添加入口、最近打开 | P0 |
| Main Workspace Shell | Sidebar、文件树、中心消息区、Composer、会话入口 | P0 |
| Engine Settings | Engine profile 列表、创建/编辑、检测状态 | P0 |
| File Panel | 文件树、搜索、文件预览、加入上下文 | P0 |
| Session Center | 会话列表、筛选、详情、继续、归档/删除 | P0 |
| Error/Runtime Toasts | CLI 错误、文件错误、权限错误 | P0 |
| First-run Onboarding | 添加工作区、配置引擎、创建首个会话 | P1 |

## 7. 验收口径

### 7.1 P0 闭环验收

- 新用户能在 5 分钟内完成：添加工作区 → 配置引擎 → 发送第一条 AI 消息 → 收到流式回复 → 在会话中心看到记录。
- 关闭应用再打开后，workspace、engine profile、session、message 仍存在。
- 文件树只展示授权 workspace 内文件，且能把文件加入上下文。
- AI runtime 出错时，错误能落到 session 并被用户理解。
- 会话可以重命名、归档、继续。

### 7.2 工程验收

- Electron renderer 无 Node integration，所有本地能力走 preload typed IPC。
- TypeScript strict，无 `any` 扩散到 IPC 边界。
- Main process service 有单元测试覆盖 path safety、session store、engine adapter event parsing。
- 至少有一个 Playwright Electron smoke test 覆盖首启、添加 workspace、发送消息的 happy path。
- SQLite migration 可重复执行，启动时自动检查 schema version。

## 8. 明确不进入第一期的需求

- 多人协作、团队空间、组织权限、云同步。
- 服务端 Agent 自动执行、任务调度、审批流。
- Git 面板、终端、diff viewer、worktree 管理。
- 项目知识地图、项目记忆、上下文账本、用量统计。
- Browser Agent、Computer Use、语音输入、邮件通知。
- 插件市场、MCP 市场、Skills 市场。
- 移动端、Web SaaS 版。

## 9. 第一期后续演进建议

| 阶段 | 方向 | 说明 |
|---|---|---|
| Phase 1.1 | Git 与 diff | 让 AI 建议和项目变更可审查 |
| Phase 1.2 | 项目记忆 | 沉淀项目约定和关键结论 |
| Phase 1.3 | 项目知识地图 | 从文件树升级为结构化项目理解 |
| Phase 1.4 | 团队同步 | workspace/session 云同步和基础成员权限 |
| Phase 2 | 公司 Agent | 服务端长任务、自动执行、项目状态巡检 |

