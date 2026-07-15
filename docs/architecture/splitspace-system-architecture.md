# Splitspace 系统架构设计

> 更新日期：2026-07-10
> 参考来源：`docs/architecture/splitspace-mvp-functional-inventory.md`、Splitspace 产品定位讨论、ccgui 本地多 Agent Runtime Client 参考。
> 相关方案：`docs/key-technical-design/splitspace-context-injection-sharing-technical-plan.md` 定义 Context 注入、文档 Link、Shared Artifact 和团队共享上下文读取方案。
> Server 设计：`docs/architecture/splitspace-server-architecture.md` 定义服务端共享 Context Store、Shared Artifact、Pi Agent 与 Inbox 总体架构。
> 技术方向：Electron Client + 轻量服务端同步层，兼顾本地 Agent Runtime 与团队共享 Context。
> MVP 范围：Workspace、Task、Workspace Context、Agent Runtime、Context Sync、Pi Agent Workspace Summary / QA、Inbox。

## 1. 产品定位

Splitspace 是面向 AI-native 团队的新一代协作空间。它不是传统 IM/知识库/项目管理的大而全套件，也不是单纯的本地多 Agent Runtime Client；第一期应聚焦为：

- **协作是第一性原理**：所有功能都服务于 Human ↔ Human、Human ↔ Agent、Agent ↔ Agent 三种协作关系。
- **Workspace 是协作场**：Workspace 对应一个本地目录映射，但产品意义上是团队和 Agent 共同工作的空间。
- **Context 是核心资产**：Context 不是 Workspace 下所有文件的简单集合，而是在 Workspace 中围绕工作目标持续沉淀、被显式纳入或自动提取、可被 Agent 使用的相关信息集合。
- **Task 是协作闭环**：Task 不是传统待办，而是人把具体目标交给 Agent Runtime 执行、审核并回写 Context 的最小单元。
- **本地 Runtime + 团队共享 Context**：第一期先接入本地 Agent Runtime，但必须具备团队共享 Context 能力，这是 Splitspace 与 ccgui 的关键差异。
- **Inbox 是团队 Agent 的分发入口**：服务端 Pi Agent 以 Workspace Agent 的产品角色生成摘要、风险和待决事项，并进入成员 Inbox，而不是停留在被动查看的 Summary 页面。

一句话定位：

> Splitspace 是一个让人类团队和 AI Agent 团队围绕共享 Workspace Context 协同完成任务的 AI-native 协作空间。

## 2. 架构原则

1. **Context 优先于聊天**：会话、消息和输出都只是 Context Source；只有被显式纳入、自动沉淀或系统提取后，才成为可复用的 Workspace Context / Task Context。
2. **Workspace 是一等实体**：文件树、Task、Agent Run、Context Item、同步状态和成员都挂靠 Workspace。
3. **Task 驱动 Agent 工作**：Agent Runtime 不直接漂浮在聊天框里，而是通过 Task 获取目标、输入 Context 和输出归档位置。
4. **Renderer 只做状态投影**：React UI 通过 typed IPC 与 main process 交互，不直接访问 Node API 或本地文件系统。
5. **Main process 承载本地能力**：文件系统、子进程、Runtime Adapter、workspace index、本地 store 和 outbox 统一由 main process 管理。
6. **服务端负责团队级 Context 消化**：MVP 不做完整 SaaS 后台，但服务端必须承担身份、Workspace 成员、Context Item 存储、增量同步、Pi Agent 摘要和 Inbox 分发。
7. **先 append-only，后复杂协同**：第一期尽量把 Task、Agent Output、Decision、Summary 设计为可追加 Context Item，避免实时编辑冲突。
8. **AI 驱动信息流，人做裁判**：Agent 负责整理、生成、总结、建议；人负责确认、决策、接受或驳回。

## 3. 推荐技术栈

| 层级 | 推荐技术 | 职责 |
|---|---|---|
| Desktop shell | Electron + TypeScript | 多窗口、菜单、文件拖拽、系统权限、自动更新、IPC |
| Main process | Node.js、child_process、fs、chokidar、SQLite | Agent Runtime、文件系统、workspace watcher、task run、context store、sync outbox |
| Preload | Electron contextBridge、typed IPC client | 暴露安全 API，隔离 Renderer 与 Node 能力 |
| Renderer | React + TypeScript + Vite | Workspace、Task、Context Feed、Inbox、Runtime 设置、Summary / QA |
| State | Zustand / Jotai / Redux Toolkit（二选一）+ TanStack Query | UI 状态、本地/远端状态缓存、乐观更新 |
| Editor/View | CodeMirror、react-virtual | Markdown 预览、Context Feed 长列表、后续终端扩展 |
| Local storage | SQLite + JSON config + workspace sidecar metadata | workspace、task、message、context item、runtime profile、sync outbox |
| Server sync & Pi Agent | Cloudflare Workers / Node API + Postgres/D1（二选一） | 账号、workspace member、context item、增量同步、Pi Agent、Inbox API |
| Test/Quality | Vitest、Playwright Electron、ESLint、TypeScript strict | 单测、IPC contract、关键 UI flow、类型与 lint 门禁 |

## 4. 总体架构

```mermaid
flowchart TB
  HumanTeam["Human Team"] --> Renderer["Renderer: React Workspace UI"]
  Renderer --> Features["Feature slices: Workspace / Task / Context Feed / Inbox / Runtime / Summary"]
  Features --> Preload["Preload: typed bridge"]
  Preload --> IPC["Electron IPC"]
  IPC --> Main["Main Process: local application services"]

  Main --> WorkspaceSvc["Workspace Service"]
  Main --> FileSvc["File System Service"]
  Main --> TaskSvc["Task Service"]
  Main --> RuntimeSvc["Agent Runtime Service"]
  Main --> ContextSvc["Context Service"]
  Main --> SyncSvc["Context Sync Service"]

  WorkspaceSvc --> LocalRepo["Local workspace folder"]
  FileSvc --> LocalRepo
  RuntimeSvc --> LocalAgent["Local Agent Runtime CLI"]
  TaskSvc --> LocalDB["SQLite local store"]
  ContextSvc --> LocalDB
  SyncSvc --> LocalDB
  SyncSvc --> Server["Server Context API"]
  Server --> RemoteContext["Shared Workspace Context Store"]
  RemoteContext --> PiAgent["Pi Agent as Workspace Agent"]
  PiAgent --> Inbox["Inbox / Notification"]
  Inbox --> Renderer
```

## 5. 进程与模块设计

### 5.1 Renderer 层

建议目录：

```text
src/renderer/
├── app/                     # AppShell、layout、global providers
├── features/
│   ├── workspaces/          # Workspace 列表、添加、切换、成员、同步状态
│   ├── tasks/               # Task 创建、详情、执行状态、输出审核
│   ├── context/             # Context Feed、Context Item、Summary / QA
│   ├── inbox/               # Pi Agent 推送、待处理事项、通知状态
│   ├── runtimes/            # Agent Runtime 配置、检测、选择
│   ├── files/               # 文件树、搜索、预览、加入 Context
│   ├── composer/            # Task 指令输入、Context chips、发送动作
│   └── settings/            # 本地设置、账号、同步配置
├── shared/                  # UI types、view models、helpers
└── main.tsx
```

Renderer 约束：

- 不直接调用 `fs`、`child_process`、`process.env`。
- 不直接拼接本地路径执行读写，所有路径交给 main process canonicalize。
- 只展示 Workspace、Task、Context 和 Runtime 状态投影。
- 对 Context Item 的接受、驳回、标记决策等操作通过 typed IPC 写入本地 store 和 outbox。

### 5.2 Preload bridge

`window.splitspace` 只暴露白名单 API：

```ts
window.splitspace = {
  workspaces: {
    list,
    add,
    update,
    remove,
    switch,
    listMembers,
    inviteMember
  },
  files: {
    listTree,
    readFile,
    search,
    watch,
    createContextRef
  },
  runtimes: {
    listProfiles,
    saveProfile,
    checkProfile,
    deleteProfile
  },
  tasks: {
    create,
    list,
    get,
    run,
    cancelRun,
    updateReviewState
  },
  context: {
    listItems,
    getItem,
    createItem,
    summarize,
    ask
  },
  sync: {
    getStatus,
    pushPending,
    pullUpdates,
    onSyncEvent
  },
  events: {
    onRuntimeEvent,
    onWorkspaceEvent,
    onTaskEvent,
    onContextEvent
  }
};
```

所有 API payload 必须使用共享类型和 runtime validation。

### 5.3 Main process services

| Service | 职责 |
|---|---|
| `WorkspaceService` | 管理 Workspace、rootPath 校验、成员投影、active workspace |
| `FileSystemService` | workspace-scoped 文件树、文件读取、搜索、watcher、忽略规则 |
| `RuntimeProfileService` | 管理本地 Agent Runtime 配置和可用性检测 |
| `AgentRuntimeService` | 启动/取消 Runtime、解析 stream event、归一化 stdout/stderr |
| `TaskService` | 创建 Task、执行 Task Run、持久化状态、关联 Runtime 与 Context 输入 |
| `ContextService` | 写入和读取 Context Item，维护 Context Feed 和 Summary 输入 |
| `SyncService` | 管理 outbox、pull/push 增量、同步状态、失败重试 |
| `SummaryService` | 处理本地 QA 或服务端 Summary 结果的本地投影，不承担团队级定时总结主职责 |
| `InboxService` | 拉取、展示和更新 Inbox Item 状态，维护来源 Context 跳转 |
| `SettingsService` | 本地配置、密钥引用、主题、语言等 |

### 5.4 Server sync and Pi Agent layer

MVP 服务端不承担完整企业协作系统，但必须提供团队共享 Context 的最小闭环，并采用 Pi Agent 作为服务端 Workspace Agent 的实现，持续消化共享 Context。

| 模块 | MVP 职责 |
|---|---|
| Identity | 用户登录、当前用户、基础 token |
| Workspace membership | Workspace 成员、owner/member 角色、邀请/加入状态 |
| Context API | 保存、读取、分页拉取 `context_items` |
| Sync API | 按 `workspaceId`、`version`、`updatedAt` 增量同步 |
| Pi Agent | 作为服务端 Workspace Agent，基于共享 Context 生成 Summary、Today Focus、Pending Decisions、风险提醒和团队级 QA |
| Inbox API | 保存、分页拉取、标记已读/处理 Inbox Item，并维护来源 Context 跳转 |
| Notification Dispatcher | 将 Pi Agent 输出按成员责任、参与 Task、风险归属分发到成员 Inbox |

暂不实现复杂企业组织、部门、审批、审计、实时协同编辑。

### 5.5 Server directory layout

服务端先作为仓库顶层 `server/` 目录存在，不在第一期拆成独立仓库。第一版目录结构按“共享 Context → Pi Agent → Inbox”闭环组织：

```text
server/
├── src/
│   ├── app.ts                      # Server app 入口，组装路由/中间件
│   ├── index.ts                    # 本地 dev / deploy 入口
│   │
│   ├── routes/                     # HTTP API 路由层
│   │   ├── auth.routes.ts
│   │   ├── workspaces.routes.ts
│   │   ├── context.routes.ts
│   │   ├── sync.routes.ts
│   │   ├── inbox.routes.ts
│   │   └── pi-agent.routes.ts
│   │
│   ├── modules/                    # 业务模块
│   │   ├── auth/
│   │   ├── workspaces/
│   │   ├── members/
│   │   ├── context/
│   │   ├── sync/
│   │   ├── inbox/
│   │   └── pi-agent/
│   │
│   ├── modules/pi-agent/
│   │   ├── pi-agent.service.ts     # 调用 Pi Agent 的核心服务
│   │   ├── summary.service.ts      # Workspace Summary / Today Focus
│   │   ├── qa.service.ts           # 团队级 Context QA
│   │   ├── decisions.service.ts    # Pending Decisions / 风险识别
│   │   └── prompts.ts              # Pi Agent prompt 模板
│   │
│   ├── modules/inbox/
│   │   ├── inbox.service.ts        # 创建/查询/处理 Inbox Item
│   │   ├── dispatcher.service.ts   # 根据责任人/参与者分发通知
│   │   └── inbox.types.ts
│   │
│   ├── db/
│   │   ├── schema.ts               # 数据表定义
│   │   ├── migrations/
│   │   └── client.ts
│   │
│   ├── jobs/                       # 定时/事件触发任务
│   │   ├── workspace-summary.job.ts
│   │   ├── pending-decisions.job.ts
│   │   └── context-updated.job.ts
│   │
│   ├── shared/
│   │   ├── types.ts
│   │   ├── errors.ts
│   │   └── validation.ts
│   │
│   └── config/
│       └── env.ts
│
├── tests/
├── package.json
├── tsconfig.json
└── README.md
```

目录边界：

- `modules/context/` 只负责共享 Workspace Context 的存储、查询、版本和来源。
- `modules/sync/` 只负责 Client 与 Server 的增量同步协议。
- `modules/pi-agent/` 只负责团队级智能总结、QA、风险和待决事项。
- `modules/inbox/` 只负责把 Pi Agent 的输出变成成员可处理的协作入口。
- `jobs/` 只负责定时触发或 Context 更新触发，不直接承载业务逻辑。

## 6. 核心领域模型

| 实体 | 关键字段 | 说明 |
|---|---|---|
| `Workspace` | `id`、`name`、`rootPath`、`ownerId`、`syncState`、`settings`、`createdAt`、`lastOpenedAt` | 团队与 Agent 共同工作的空间，本地目录是物理映射 |
| `WorkspaceMember` | `workspaceId`、`userId`、`role`、`status`、`joinedAt` | Workspace 共享 Context 的成员边界 |
| `RuntimeProfile` | `id`、`provider`、`command`、`args`、`envRef`、`status` | 本地 Agent Runtime 配置 |
| `Task` | `id`、`workspaceId`、`title`、`goal`、`status`、`runtimeProfileId`、`createdBy`、`createdAt` | 人与 Agent 协作的最小工作单元 |
| `TaskRun` | `id`、`taskId`、`runtimeProfileId`、`status`、`startedAt`、`endedAt`、`exitCode` | 单次 Runtime 执行记录 |
| `Message` | `id`、`workspaceId`、`taskId`、`role`、`content`、`parts`、`status`、`createdAt` | 用户、AI、工具和系统事件的消息投影 |
| `ContextItem` | `id`、`workspaceId`、`type`、`sourceId`、`summary`、`payload`、`version`、`syncState`、`createdAt` | Workspace Context 的统一载体 |
| `ContextRef` | `id`、`workspaceId`、`taskId`、`messageId`、`type`、`path`、`range`、`snapshotHash` | Task 或消息发送时引用的文件、目录、片段、历史 Context |
| `FileNode` | `workspaceId`、`path`、`type`、`size`、`mtime`、`ignored`、`hash` | 文件树与搜索索引投影 |
| `SyncOutboxItem` | `id`、`workspaceId`、`entityType`、`entityId`、`operation`、`payload`、`status` | 本地到服务端的增量同步队列 |
| `InboxItem` | `id`、`workspaceId`、`recipientUserId`、`sourceContextItemId`、`type`、`title`、`status`、`priority`、`createdAt` | Pi Agent 分发给成员的协作入口 |

Context Item 类型建议：

| 类型 | 来源 | 用途 |
|---|---|---|
| `task` | Task 创建或状态变化 | 记录团队要完成什么 |
| `message` | 用户/Agent 消息 | 记录协作过程 |
| `agent_output` | Task Run 输出 | 记录 Agent 的工作结果、风险、建议 |
| `document` | Markdown 或生成文档 | 记录成果物 |
| `decision` | 人工确认或总结 | 记录为什么这样做 |
| `file_ref` | 文件引用或快照 | 记录 Agent 使用过的资料 |
| `summary` | Summary / QA 结果 | 记录项目状态和待办重点 |
| `notification` | Pi Agent 分发动作 | 记录 Inbox 推送和成员处理状态 |

## 7. 核心数据流

### 7.1 Task 执行与 Context 回写

```mermaid
sequenceDiagram
  participant U as Human
  participant UI as Task UI / Composer
  participant Main as Main Process
  participant Store as Local Store
  participant Runtime as Agent Runtime
  participant Context as Context Service
  participant Sync as Sync Service

  U->>UI: 创建 Task 并选择 Context 输入
  UI->>Main: tasks.create / tasks.run
  Main->>Store: 写入 Task / ContextRef / TaskRun
  Main->>Runtime: 启动本地 Agent Runtime
  Runtime-->>Main: stream events / output / errors
  Main->>Store: 增量写入 Message / TaskRun event
  Main->>Context: 生成 agent_output ContextItem
  Context->>Store: 写入 Context Feed
  Store->>Sync: 写入 sync outbox
  UI-->>U: 展示执行过程和输出
```

### 7.2 Workspace Context 同步

```mermaid
flowchart LR
  LocalChange["Local Context Item"] --> Outbox["Sync Outbox"]
  Outbox --> Push["Push to Server Context API"]
  Push --> Remote["Shared Workspace Context Store"]
  Remote --> Pull["Other member pulls updates"]
  Pull --> LocalStore["Local Context Store"]
  LocalStore --> Feed["Context Feed / Summary / QA"]
```

### 7.3 Pi Agent Summary / Inbox 数据流

```mermaid
sequenceDiagram
  participant Context as Shared Workspace Context Store
  participant Agent as Pi Agent
  participant Inbox as Inbox / Notification Service
  participant Client as Member Client
  participant Human as Human Member

  Context->>Agent: 定时触发或 Context 更新触发
  Agent->>Context: 读取共享 Context Items / Tasks / Decisions
  Agent->>Context: 写入 summary / pending_decision ContextItem
  Agent->>Inbox: 为相关成员创建 InboxItem
  Inbox-->>Client: 同步或推送 Inbox 更新
  Human->>Client: 打开 Inbox 并点击通知
  Client-->>Human: 跳转 Workspace / Task / Context Item
```

Pi Agent 的输出必须同时满足两点：

1. 作为 `summary`、`decision` 或 `notification` 类型 Context Item 写回共享 Workspace Context。
2. 作为 Inbox Item 分发给相关成员，支持 unread / read / resolved / dismissed 状态。

### 7.4 QA 双模式数据流

- **团队级 QA**：Pi Agent 基于已同步的共享 Context 回答项目进展、风险、阻塞、负责人、关键决策等问题，并可把结果写回 Context 和 Inbox。
- **本地即时 QA**：Client 通过本地 Runtime 基于本机文件、未同步变更和当前 Task Context 回答细粒度问题；结果只有在用户确认后才回写共享 Context。

## 8. MVP 边界

### 8.1 第一阶段必须做

- Electron app 可启动、可添加 Workspace、可配置至少一个 Agent Runtime Profile。
- Workspace 对应本地目录，文件访问必须 workspace-scoped。
- 可创建 Task，选择 Runtime，选择 Context 输入，并执行本地 Agent。
- Agent 执行过程可流式展示，输出可保存为 Task Output 和 Context Item。
- Context Feed 可展示 Task、消息、Agent 输出、文档、决策、摘要等核心信息。
- 最小 Context Sync 可把 append-only Context Item 同步给其他成员。
- Pi Agent 能基于共享 Context 生成 Summary、风险、待决事项和团队级 QA。
- Inbox 能把 Pi Agent 的关键输出分发给相关成员，并支持来源跳转与处理状态。

### 8.2 第一阶段暂不做

- 复杂企业组织、部门、审批流、管理后台。
- 多人实时文档编辑、实时光标、复杂 CRDT。
- 完整 Agent ↔ Agent 自动编排和服务端长任务调度。
- 邮件、短信、企业 IM 等外部通知渠道；第一期只要求应用内 Inbox。
- 完整 Git 面板、终端、diff viewer、worktree 管理。
- Browser Agent、Computer Use、插件市场、MCP 市场、Skills 市场。
- 移动端和完整 Web SaaS 版。

### 8.3 预留但不实现完整闭环

- `workspaceId`、`taskId`、`runtimeProfileId`、`contextItemId` 全部使用稳定 ID，方便未来同步和审计。
- Storage schema 预留 `syncState`、`remoteId`、`deletedAt`、`version` 字段。
- Runtime service 抽象 provider adapter，避免第一期写死单一 CLI。
- ContextRef 使用 snapshot hash，方便未来做可复现上下文、知识地图和 Agent Team 交接。
- Context Item 使用 append-only event 风格，方便后续补充权限、审计和冲突处理。

## 9. 安全与权限

- Renderer 禁用 Node integration，只通过 preload 暴露白名单 API。
- Main process 对所有 workspace path 做 canonicalize，禁止越权访问未登记目录。
- 文件读取默认只读；写文件能力进入后续阶段或隐藏在实验开关后。
- Agent Runtime env 使用 profile 引用，不把密钥明文写入 message、task output 或 context item。
- Context Sync 不同步 secrets、token、完整 env、私有本地路径之外的敏感配置。
- 删除 Task、Context Item、Workspace 默认走软删除或归档，MVP 不做不可恢复硬删除作为默认行为。
- 事件日志中避免记录完整 secret、env、token。

## 10. 与 ccgui 的取舍关系

| ccgui 能力 | Splitspace MVP 取舍 |
|---|---|
| 多 AI 引擎与本地 CLI Runtime | 保留本地 Runtime 接入，但不把“多运行时管理”作为唯一价值 |
| Workspace / 文件 / Git / 终端一体化 | 保留 Workspace 和文件；Git/终端延后 |
| Composer 与消息流 | 保留，但从“聊天输入”升级为 Task 指令与 Context 输入 |
| Project Map / Project Memory | 延后，但通过 ContextItem、ContextRef、file index 预留数据基础 |
| 会话管理中心 | 调整为 Workspace Context Feed 和 Task 执行记录 |
| 通知/收件箱 | 新增 Inbox，用于接收 Pi Agent 基于共享 Context 生成的摘要、风险和待决事项 |
| Browser Agent / Computer Use / Skills 市场 | 延后，不进入第一期 MVP |
| 本地单人工作台 | Splitspace 第一阶段必须加入 Context Sync，验证团队共享 Context |

Splitspace 与 ccgui 的核心差别不是支持更多 Agent Runtime，而是：

> ccgui 更像个人本地 Agent 工具箱；Splitspace 要成为 AI-native 团队共享 Context 和协作闭环的基础空间。
