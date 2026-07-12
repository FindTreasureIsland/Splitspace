# Splitspace 第一期 MVP 功能清单

> 更新日期：2026-07-10  
> 产品方向：面向 AI-native 团队的协作空间。  
> 参考：ccgui 的本地多 Agent Runtime Client 能力，以及 Splitspace 对团队共享 Context 与 Agent 协作的差异化定位。  
> MVP 目标：验证团队成员与多个 Agent Runtime 是否能围绕同一个 Workspace Context 协同完成任务。

## 1. MVP 一句话定义

Splitspace 第一期不是单纯的本地多 Agent 客户端，也不是传统项目管理 SaaS，而是一个以 Workspace 为协作边界、以 Task 为协作闭环、以 Context 为共享资产的 AI-native 团队协作空间。

第一期必须证明：

> 团队成员可以在同一个 Workspace 中创建任务、调用本地 Agent Runtime、沉淀输出，并让这些会话、任务、文档、决策和 Agent 结果形成可共享、可复用的 Workspace Context。

## 2. 核心概念

| 概念 | 定义 | MVP 作用 |
|---|---|---|
| `Splitspace` | 开放式 Agent 协作平台，可集成多个本地 Agent Runtime | 连接人、Workspace、Task、Context 和 Agent Runtime |
| `Workspace` | 团队与 Agent 共同工作的空间，对应一个本地目录映射和一个可共享的 Context 边界 | 承载成员、文件、任务、会话、文档、Agent 输出和同步状态 |
| `Task` | 人与 Agent 协作的最小工作单元，不是传统待办事项 | 定义目标、指令、参与者、所选 Agent Runtime、输入 Context 和输出结果 |
| `Context` | Workspace 下所有工作信息形成的共享智能资产 | 让人和 Agent 理解当前工作，包括文件、会话、任务、文档、决策、输出和历史活动 |
| `Agent Runtime` | 本地可运行的 Agent 执行环境，例如 Codex、Claude Code、OpenCode 或自定义 CLI | 执行 Task，并把结果回写到 Workspace Context |

## 3. 产品第一性原理

Splitspace 后续所有功能都要回答两个问题：

1. 它增强了哪一种协作？
2. 它如何促进 Context 的产生、流动和复用？

第一期重点服务三种协作关系：

| 协作关系 | MVP 目标 | 典型功能 |
|---|---|---|
| Human ↔ Human | 团队成员共享工作状态、资料、任务、决策和 Agent 产出 | Workspace 成员、Context Feed、文档、任务、决策记录 |
| Human ↔ Agent | 人能把具体 Task 交给 Agent，并基于共享 Context 审核和继续推进 | Task 创建、Agent Runtime 选择、执行结果、人工确认 |
| Agent ↔ Agent | 为后续多个 Agent 接力、审查、分工预留结构 | Agent Run、Task Output、Context Update、Runtime 抽象 |

## 4. 第一期开工范围

| 优先级 | 功能模块 | MVP 结论 |
|---|---|---|
| P0 | Workspace 管理 | 必须做，Workspace 是团队共享 Context 的边界，且对应本地目录 |
| P0 | Context 采集与展示 | 必须做，Context 是 Splitspace 与 ccgui 的核心差异 |
| P0 | Task 协作闭环 | 必须做，Task 是人和 Agent 协作发生的最小单元 |
| P0 | Agent Runtime 接入 | 必须做，至少打通一个本地 CLI Runtime，并抽象为可扩展 adapter |
| P0 | Context Sync | 必须做最小版，让 Workspace Context 能在团队内共享 |
| P0 | Pi Agent Workspace Summary / QA | 必须做，用来验证服务端 Pi Agent 是否能持续理解团队共享 Context |
| P0 | Inbox / Notification | 必须做最小版，把 Pi Agent 生成的摘要、风险和待决事项推送给相关成员 |
| P1 | Workspace 成员与权限 | 做最小版，只支持邀请/加入、成员角色和基础访问控制 |
| P1 | 文档与决策沉淀 | 做最小版，作为 Context Item 类型进入共享 Context |
| P1 | 会话管理中心 | 保留，但从“聊天历史”改为“Workspace Context 信息流” |
| P2 | Git / 终端 / 多 Agent 编排 / 审批流 | 暂不进入第一期主路径，保留数据结构扩展点 |

## 5. 功能模块明细

### 5.1 Workspace 管理

**目标**：让团队围绕同一个本地目录映射形成共享工作空间。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 创建 Workspace | P0 | 通过本地目录创建 Workspace，并生成稳定 `workspaceId` | Workspace 出现在首页和侧栏，绑定 `rootPath` |
| 工作区路径校验 | P0 | 检查路径存在、可读、是否目录，并 canonicalize | 非法路径有明确错误，Renderer 不直接访问磁盘 |
| 切换 active workspace | P0 | 切换后刷新文件、任务、会话、Context Feed | UI 状态与当前 Workspace 一致 |
| Workspace 基础设置 | P0 | 名称、rootPath、忽略规则、默认 Agent Runtime | 设置可保存并影响后续任务执行 |
| Workspace 成员 | P1 | 最小成员列表、邀请/加入状态、owner/member 角色 | 不做复杂组织、部门、审批 |
| Workspace 移除 | P1 | 从 Splitspace 列表移除，不删除磁盘目录 | 移除前确认，磁盘文件不变 |

**MVP 不做**：复杂企业组织、部门、项目审批、worktree 管理、多目录 workspace group。

### 5.2 Context 采集与展示

**目标**：把 Workspace 中对协作有价值的信息统一沉淀为共享 Context。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 文件 Context | P0 | 文件树、预览、搜索、加入 Context | 只能读取授权 Workspace 内文件 |
| 会话 Context | P0 | 用户与 Agent 的消息、工具调用、错误、摘要进入 Context | 任务执行后可在 Context Feed 看到记录 |
| Task Context | P0 | Task 的目标、状态、参与者、Agent Runtime、输出进入 Context | Agent 可基于历史 Task 回答项目进展 |
| Agent Output Context | P0 | Agent 执行结果、风险、建议、生成文档进入 Context | 其他成员可查看并继续引用 |
| 文档 Context | P1 | Markdown 文档作为 Workspace Context Item | 文档可被 Agent 引用和摘要 |
| 决策 Context | P1 | 记录背景、结论、影响范围 | Agent 能回答“为什么这样做” |
| Context Feed | P0 | 以时间线或信息流展示关键 Context Item | 用户能快速理解 Workspace 最近发生了什么 |

**MVP 建议**：Context 不是一个独立文件，也不是单次 Prompt 附件，而是 Workspace 下持续增长的共享智能资产。

### 5.3 Task 协作闭环

**目标**：让人把具体工作交给 Agent Runtime，并把结果回写到共享 Context。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 创建 Task | P0 | 输入目标、说明、期望输出、参与者 | Task 出现在当前 Workspace |
| 选择 Agent Runtime | P0 | 为 Task 指定本地 Runtime 或默认 Runtime | Task 记录所用 Runtime 和执行状态 |
| 选择 Context 输入 | P0 | 可选择文件、历史会话、文档、其他 Task 作为输入 | Task 发送前展示 Context chips |
| 执行 Task | P0 | 将指令和 Context Snapshot 发给 Runtime | UI 展示 running / success / failed / canceled |
| 流式执行记录 | P0 | Agent stdout/event stream 转为 normalized event | 用户能实时看到 Agent 工作过程 |
| Task Output | P0 | 保存 Agent 输出、生成物、风险和下一步建议 | 输出可被其他成员和 Agent 复用 |
| 人工确认 | P1 | 用户可标记接受、需修改、废弃 | 确认状态进入 Context |

**MVP 建议**：Task 不是 Jira 式待办，而是一次 Human ↔ Agent 协作闭环。

### 5.4 Agent Runtime 接入

**目标**：接入本地 Agent Runtime，但避免产品退化为纯本地多运行时 Client。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| Runtime Profile 创建 | P0 | 配置 provider、命令路径、启动参数、环境变量引用 | 用户可保存、编辑、删除一个 Runtime Profile |
| Runtime 可用性检测 | P0 | 检查 command 是否存在、版本是否可读、基础启动是否成功 | UI 显示 available / unavailable / checking / error |
| Runtime Adapter Interface | P0 | 抽象 stdin/stdout、stream event、cancel、exit code | 第一种 Runtime 不写死在业务逻辑中 |
| 停止执行 | P0 | 允许用户取消当前 Task Run | 子进程或当前 turn 被终止，状态可追踪 |
| 错误展示 | P0 | CLI 不存在、启动失败、超时、非零退出等 | 错误落到 Task 和 Context Feed |
| 多 Runtime 预留 | P1 | 支持 Codex、Claude Code、OpenCode 等扩展 | 代码层存在 adapter interface，不要求全部实现 |

### 5.5 Context Sync

**目标**：让 Workspace Context 成为团队共享资产，这是 Splitspace 与 ccgui 的关键差异。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| 本地 Outbox | P0 | 本地新增/更新 Context Item 写入同步队列 | 离线时不丢事件 |
| Server Context Store | P0 | 服务端保存 Workspace Context Item 和版本 | 其他成员可拉取共享 Context |
| 增量同步 | P0 | 按 workspaceId、version、updatedAt 同步 | 多端能看到任务、会话摘要、Agent 输出 |
| 冲突策略 | P1 | MVP 避免复杂编辑冲突，以 append-only Context Item 为主 | 同一 Context Item 冲突有明确规则 |
| 同步状态 | P1 | 展示 synced / pending / failed | 用户知道 Context 是否已共享 |

**MVP 不要求**：多人实时编辑、复杂 CRDT、完整企业审计。

### 5.6 Pi Agent Workspace Summary / QA

**目标**：验证服务端 Pi Agent 是否真的理解团队共享 Context，并能以 Workspace Agent 的产品角色主动把摘要、风险和待决事项分发给成员。

职责划分：

- `Pi Agent`：作为服务端 Workspace Agent 的实现，负责团队级 Summary、Today Focus、Pending Decisions、风险提醒和可共享 QA，输入是服务端已同步的 Workspace Context。
- `Local Agent Runtime`：负责本机代码、文件、命令环境相关的即时 Task 执行和细粒度本地 QA，输出仍可回写 Workspace Context。
- `Inbox`：负责把 Pi Agent 的重要输出分发给相关成员，成为团队协作入口，而不是普通系统通知。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| Pi Agent Workspace Summary | P0 | Pi Agent 基于共享 Context 生成当前状态、已完成、进行中、风险、下一步 | 团队成员认可摘要可用于站会、交接或异步同步 |
| Pi Agent Context QA | P0 | Pi Agent 回答进展、阻塞、负责人、关键决策等团队级问题 | 回答能引用 Task、文档、会话或决策来源 |
| Inbox 推送 | P0 | Summary、风险、待决事项生成后写入成员 Inbox | 成员能从 Inbox 点击进入对应 Workspace / Task / Context Item |
| Today Focus | P1 | 服务端 Agent 生成今日重点和待处理事项 | 输出可回写为 Context Item，并可推送给相关成员 |
| Pending Decisions | P1 | 汇总未决事项和需要人判断的问题 | 能说明来源、影响范围和建议处理人 |
| Local QA | P1 | 本地 Runtime 基于本地文件和当前 Workspace 回答细粒度问题 | 不替代团队级 Server Context QA，结果可选择性回写 Context |

### 5.7 Inbox / Notification

**目标**：让服务端 Agent 的团队级判断进入成员工作流，避免 Summary 只是一个需要用户主动打开的页面。

| 功能点 | 优先级 | 说明 | 验收标准 |
|---|---|---|---|
| Inbox Item | P0 | 保存 Agent 摘要、风险、待决事项、@成员提醒 | Inbox 中能看到标题、摘要、来源、优先级和状态 |
| 关联 Context | P0 | 每条 Inbox Item 关联 Workspace、Task、Context Item 或 Decision | 点击可跳转到来源上下文 |
| 已读/处理状态 | P0 | 支持 unread / read / resolved / dismissed | 成员能处理或忽略通知 |
| 成员定向推送 | P1 | 根据 owner、参与者、待决事项负责人分发 | 相关成员收到，非相关成员不被打扰 |
| 桌面通知 | P2 | 系统级通知作为补充 | 第一阶段可以只做应用内 Inbox |

## 6. 本地与服务端存储 MVP

| 表/集合 | 字段方向 | 说明 |
|---|---|---|
| `workspaces` | `id`、`name`、`rootPath`、`ownerId`、`settings`、`syncState`、`createdAt`、`lastOpenedAt` | Workspace 本地事实源和同步锚点 |
| `workspace_members` | `workspaceId`、`userId`、`role`、`status` | 最小团队共享能力 |
| `runtime_profiles` | `id`、`provider`、`command`、`args`、`envRef`、`status` | 本地 Agent Runtime 配置 |
| `tasks` | `id`、`workspaceId`、`title`、`goal`、`status`、`runtimeProfileId`、`createdBy`、`createdAt` | Human ↔ Agent 协作单元 |
| `task_runs` | `id`、`taskId`、`runtimeProfileId`、`status`、`startedAt`、`endedAt`、`exitCode` | 单次 Agent 执行记录 |
| `context_items` | `id`、`workspaceId`、`type`、`sourceId`、`summary`、`payloadJson`、`version`、`syncState`、`createdAt` | Workspace Context 的统一载体 |
| `context_refs` | `id`、`workspaceId`、`taskId`、`messageId`、`type`、`path`、`rangeJson`、`snapshotHash` | Task 或消息引用的 Context 输入 |
| `messages` | `id`、`workspaceId`、`taskId`、`role`、`content`、`partsJson`、`status`、`createdAt` | 会话消息，也是 Context Item 来源 |
| `file_index` | `workspaceId`、`path`、`type`、`size`、`mtime`、`hash` | 文件树/搜索投影 |
| `sync_outbox` | `id`、`workspaceId`、`entityType`、`entityId`、`operation`、`payloadJson`、`status` | Context Sync 队列 |
| `inbox_items` | `id`、`workspaceId`、`recipientUserId`、`sourceContextItemId`、`type`、`title`、`status`、`priority`、`createdAt` | 服务端 Agent 推送给成员的团队协作入口 |

## 7. MVP 用户故事

### 7.1 创建共享 Workspace

1. 用户打开 Splitspace。
2. App 提示添加本地目录作为 Workspace。
3. 用户命名 Workspace 并配置默认 Agent Runtime。
4. 用户邀请另一个成员加入 Workspace。
5. 双方看到同一个 Workspace Context Feed。

### 7.2 创建 Agent Task

1. 用户在 Workspace 中创建 Task：“整理当前 MVP 范围并指出风险”。
2. 用户选择 Codex 或 Claude Code Runtime。
3. 用户附加 PRD、功能清单、历史讨论作为 Context 输入。
4. Agent 执行 Task 并流式输出。
5. 输出保存为 Task Output，并进入 Workspace Context。

### 7.3 团队复用 Context

1. 另一个成员进入同一 Workspace。
2. 他查看 Context Feed，看到刚才的 Task、Agent 输出和风险摘要。
3. 他向 Agent 提问：“当前同步模块最大的未决问题是什么？”
4. Agent 基于共享 Context 回答，并标注来源。
5. 团队把回答标记为决策或后续 Task。

### 7.4 接收 Pi Agent 推送

1. Pi Agent 定时或由 Context 更新触发，生成 Workspace Summary。
2. Summary 作为 `summary` 类型 Context Item 写入共享 Context。
3. Server 根据风险、待决事项和成员责任生成 Inbox Item。
4. 成员打开 Inbox，看到“同步模块仍有 2 个未决风险”。
5. 成员点击通知进入对应 Task 或 Context Item，确认、评论或创建后续 Task。

## 8. MVP 页面清单

| 页面/区域 | 必要组件 | 优先级 |
|---|---|---|
| Workspace Home | Workspace 列表、添加入口、同步状态、最近打开 | P0 |
| Main Workspace Shell | Sidebar、文件树、Task 列表、Context Feed、Composer/Task 输入区 | P0 |
| Task Detail | 目标、Context 输入、Runtime、执行记录、输出、人工确认 | P0 |
| Context Feed | 文件、会话、Task、文档、决策、Agent 输出的信息流 | P0 |
| Runtime Settings | Runtime Profile 列表、创建/编辑、检测状态 | P0 |
| File Panel | 文件树、搜索、文件预览、加入 Context | P0 |
| Workspace Summary | 当前状态、风险、下一步、待决事项 | P0 |
| Inbox | Pi Agent 摘要、风险、待决事项、来源跳转、处理状态 | P0 |
| Member Panel | 成员列表、邀请/加入状态、基础角色 | P1 |
| Error/Runtime Toasts | Runtime 错误、文件错误、同步错误、权限错误 | P0 |
| First-run Onboarding | 添加 Workspace、配置 Runtime、创建首个 Task | P1 |

## 9. 验收口径

### 9.1 P0 闭环验收

- 新团队能在 10 分钟内完成：创建 Workspace → 配置 Runtime → 邀请成员 → 创建 Task → Agent 执行 → 输出进入 Context → 另一个成员看到并复用。
- 关闭应用再打开后，Workspace、Runtime Profile、Task、Context Item、Message 和同步状态仍存在。
- 文件树只展示授权 Workspace 内文件，且能把文件加入 Task Context。
- Agent Runtime 出错时，错误能落到 Task、Context Feed 和用户可理解的状态提示。
- Workspace Summary 能基于真实 Context 回答进展、风险、阻塞、关键决策，而不是泛泛总结。
- Pi Agent 生成的 Summary、风险和待决事项能写入 Context Item，并推送到相关成员 Inbox。
- 成员能从 Inbox 跳转回对应 Workspace、Task 或 Context Item，并标记已读、已处理或忽略。
- Context Sync 至少支持 append-only Context Item 的跨成员同步。

### 9.2 工程验收

- Electron renderer 无 Node integration，所有本地能力走 preload typed IPC。
- TypeScript strict，无 `any` 扩散到 IPC 边界。
- Main process service 有单元测试覆盖 path safety、runtime adapter event parsing、task run persistence、context item write。
- 至少有一个 Playwright Electron smoke test 覆盖首启、添加 Workspace、创建 Task、执行 Runtime、写入 Context 的 happy path。
- SQLite migration 可重复执行，启动时自动检查 schema version。
- Context Sync 有可重复的本地 outbox 测试，离线/失败状态不丢数据。
- Inbox Item 的创建、投递、状态更新有单元测试，且不会丢失来源 Context 引用。

## 10. 明确不进入第一期的需求

- 复杂企业组织、部门、审批流、管理后台。
- 多人实时文档编辑、实时光标、复杂 CRDT。
- 完整 Agent ↔ Agent 自动编排和服务端长任务调度。
- Git 面板、终端、diff viewer、worktree 管理。
- 项目知识地图、完整项目记忆、上下文账本、用量统计。
- Browser Agent、Computer Use、语音输入、邮件/短信等外部通知。
- 插件市场、MCP 市场、Skills 市场。
- 移动端和完整 Web SaaS 版。

## 11. 第一期后续演进建议

| 阶段 | 方向 | 说明 |
|---|---|---|
| Phase 1.1 | Git 与 diff | 让 Agent 输出和项目变更可审查，并进入 Context |
| Phase 1.2 | 决策与记忆 | 沉淀关键结论、约定和长期 Workspace Memory |
| Phase 1.3 | Agent Team | 支持多个 Agent 接力、审查、分工与结果合并 |
| Phase 1.4 | 项目知识地图 | 从 Context Feed 升级为结构化 Workspace 理解 |
| Phase 2 | 企业协作能力 | 组织、权限、审计、审批、服务端自动化和公司级 Agent |
