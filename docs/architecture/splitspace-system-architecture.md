# Splitspace 系统架构设计

> 生成日期：2026-06-25  
> 参考来源：`docs/architecture/project-architecture-design.md`、`docs/architecture/functional-inventory.md`、Splitspace 既有产品定位记忆。  
> 技术方向：重新采用 Electron 技术栈，参考 ccgui 的工作台、AI runtime、工作区、Composer、文件系统与会话管理设计。  
> MVP 范围：AI 引擎与会话、工作区管理、Composer 与消息流、文件系统、会话管理中心。

## 1. 产品定位

Splitspace 是面向个人开发者和小团队的 AI-native project space。它不是传统 IM/知识库/项目管理的“大而全协作套件”，也不是面向企业全场景的 agent 平台；第一期应聚焦为：

- **统一项目工作区**：一个项目空间里组织代码目录、文件上下文、AI 会话、执行记录和阶段性结论。
- **AI 驱动信息流，人做裁判**：AI 负责拉取、整理、生成、归档项目相关信息；人负责判断、确认与决策。
- **本地 CLI Agent 优先**：第一期先接入用户本地已有 CLI/模型运行时，降低后端复杂度和隐私风险。
- **可迁移到团队协作**：架构预留账户、同步、团队空间和服务端公司 Agent，但 MVP 不把它们作为主路径。

## 2. 架构原则

1. **Electron 主进程承载本地能力**：文件系统、子进程、AI CLI runtime、workspace index、session store 统一由 main process 管理。
2. **Renderer 只做产品体验与状态投影**：React UI 通过 typed IPC 与 main process 交互，不直接访问 Node API。
3. **Workspace 是一等实体**：AI 会话、文件树、上下文包、会话归档都挂靠 workspace。
4. **Session 是核心数据模型**：所有 AI 对话、消息、附件、上下文引用、运行状态都进入统一 session catalog。
5. **本地事实源清晰**：配置、workspace、session、message、file index 先落本地 SQLite/JSON；后续同步层只做增量复制与冲突处理。
6. **先可用，后协作**：MVP 优先实现单机可用闭环，团队协作、权限、云同步作为第二阶段扩展。

## 3. 推荐技术栈

| 层级 | 推荐技术 | 职责 |
|---|---|---|
| Desktop shell | Electron + TypeScript | 多窗口、菜单、文件拖拽、系统权限、自动更新、IPC |
| Main process | Node.js、child_process、fs、chokidar、better-sqlite3/SQLite | AI CLI runtime、文件系统、workspace watcher、session store、配置持久化 |
| Preload | Electron contextBridge、typed IPC client | 暴露安全 API，隔离 Renderer 与 Node 能力 |
| Renderer | React + TypeScript + Vite | AppShell、工作区、Composer、消息流、文件树、会话中心 |
| State | Zustand / Jotai / Redux Toolkit（二选一）+ TanStack Query | UI 状态、server/main-process 状态缓存、乐观更新 |
| Editor/View | CodeMirror、xterm.js、react-virtual | 文本预览、消息长列表、终端后续扩展 |
| Storage | SQLite + JSON config + workspace sidecar metadata | session、message、workspace、engine profile、file index |
| Test/Quality | Vitest、Playwright Electron、ESLint、TypeScript strict | 单测、IPC contract、关键 UI flow、类型与 lint 门禁 |

## 4. 总体架构

```mermaid
flowchart TB
  User["用户"] --> Renderer["Renderer: React AppShell"]
  Renderer --> Features["Feature slices: Workspace / Composer / Messages / Files / Sessions"]
  Features --> Preload["Preload: typed bridge"]
  Preload --> IPC["Electron IPC"]
  IPC --> Main["Main Process: application service layer"]
  Main --> Engine["AI Engine Runtime Service"]
  Main --> Workspace["Workspace Service"]
  Main --> FileSystem["File System Service"]
  Main --> SessionStore["Session Management Service"]
  Main --> Config["Settings / Engine Profiles"]
  Engine --> CLI["Local AI CLI / Model SDK"]
  Workspace --> LocalRepo["Local project folders"]
  FileSystem --> LocalRepo
  SessionStore --> DB["SQLite / local app data"]
  Config --> DB
```

## 5. 进程与模块设计

### 5.1 Renderer 层

建议目录：

```text
src/renderer/
├── app/                     # AppShell、layout、global providers
├── features/
│   ├── engines/             # AI 引擎配置、状态、切换
│   ├── workspaces/          # 工作区列表、添加、切换、设置
│   ├── composer/            # 输入框、附件、上下文选择、发送动作
│   ├── messages/            # 消息流、工具调用块、流式状态
│   ├── files/               # 文件树、文件预览、上下文引用
│   └── sessions/            # 会话管理中心、归档、搜索、恢复
├── services/ipc/            # typed IPC client，不放业务 UI
├── stores/                  # UI store 与缓存层
├── components/              # 跨 feature 通用组件
└── styles/
```

Renderer 职责：

- 组织产品交互：工作区选择、Composer、消息流、文件上下文、会话中心。
- 消费 main process 的 normalized view model。
- 对长消息流、文件树、会话列表使用 virtualization。
- 不直接读取磁盘、不直接启动 CLI、不暴露 Node API。

### 5.2 Preload 层

建议只暴露稳定的 `window.splitspace` API：

```ts
window.splitspace = {
  engines: { list, getStatus, updateProfile, startSession, sendMessage, stopSession },
  workspaces: { list, add, remove, setActive, getSnapshot },
  files: { listTree, readFile, search, watch, getContextPack },
  sessions: { list, get, archive, delete, rename, attachWorkspace },
  events: { onEngineEvent, onWorkspaceEvent, onSessionEvent },
};
```

设计要求：

- 所有 IPC payload 都有 TypeScript 类型与 runtime validation。
- Renderer 订阅事件时必须返回 unsubscribe。
- 高风险操作如删除 workspace、删除 session、写文件应经过明确确认和 main process 二次校验。

### 5.3 Main Process 层

建议目录：

```text
src/main/
├── ipc/                     # IPC handlers registry
├── services/
│   ├── engine-runtime/      # AI CLI 适配、进程生命周期、流式事件解析
│   ├── workspace/           # workspace CRUD、路径校验、watcher
│   ├── filesystem/          # 文件树、读取、搜索、上下文包
│   ├── sessions/            # session catalog、message store、归档/恢复
│   └── settings/            # app settings、engine profiles
├── storage/                 # SQLite schema、migration、repository
├── domain/                  # 领域类型与纯函数
└── platform/                # OS 差异、权限、shell、path helpers
```

Main process 职责：

- 管理窗口、菜单、应用生命周期与安全策略。
- 作为本地 API server：接收 typed IPC，调用 domain services。
- 维护 AI CLI 子进程生命周期：start、stdin write、stdout parse、cancel、cleanup。
- 管理本地存储：SQLite migration、事务、索引、归档。
- 管理文件系统权限边界：只允许访问已登记 workspace 和用户明确选择的文件。

## 6. 核心领域模型

| 实体 | 关键字段 | 说明 |
|---|---|---|
| `Workspace` | `id`、`name`、`rootPath`、`kind`、`createdAt`、`lastOpenedAt`、`settings` | 项目空间，是文件、session、上下文的主容器 |
| `EngineProfile` | `id`、`provider`、`displayName`、`command`、`args`、`envRef`、`status` | 本地 AI CLI 或模型运行时配置 |
| `Session` | `id`、`workspaceId`、`engineProfileId`、`title`、`status`、`mode`、`createdAt`、`updatedAt` | AI 会话主体，可归档、恢复、搜索 |
| `Message` | `id`、`sessionId`、`role`、`content`、`parts`、`status`、`tokenUsage`、`createdAt` | 用户、AI、工具、系统事件统一消息模型 |
| `ContextRef` | `id`、`workspaceId`、`type`、`path`、`range`、`snapshotHash` | Composer 发送时引用的文件/目录/选区/历史片段 |
| `FileNode` | `workspaceId`、`path`、`type`、`size`、`mtime`、`ignored` | 文件树与搜索索引投影 |
| `SessionEvent` | `id`、`sessionId`、`type`、`payload`、`createdAt` | 流式事件、错误、状态变化、工具调用记录 |

## 7. 核心数据流

### 7.1 AI 会话数据流

```mermaid
sequenceDiagram
  participant U as 用户
  participant UI as Composer / Messages
  participant API as window.splitspace
  participant Main as Main IPC Handler
  participant Runtime as Engine Runtime Service
  participant CLI as Local AI CLI
  participant Store as Session Store

  U->>UI: 输入任务并选择上下文
  UI->>API: startSession / sendMessage
  API->>Main: ipc.invoke typed payload
  Main->>Store: 创建 Session / Message / ContextRef
  Main->>Runtime: 启动或复用 runtime
  Runtime->>CLI: spawn + stdin
  CLI-->>Runtime: stdout/stderr event stream
  Runtime-->>Main: normalized SessionEvent
  Main->>Store: 写入 Message/Event 增量
  Main-->>UI: ipc event 推送流式更新
  UI-->>U: 渲染消息流和状态
```

### 7.2 工作区与文件上下文数据流

```mermaid
flowchart LR
  Select["用户选择/添加工作区"] --> Validate["路径校验与权限确认"]
  Validate --> WorkspaceStore["写入 Workspace"]
  WorkspaceStore --> Watcher["启动文件 watcher"]
  Watcher --> FileIndex["更新 File Index"]
  FileIndex --> FileTree["Renderer 文件树"]
  FileTree --> ContextPack["选择文件/目录/片段作为上下文"]
  ContextPack --> Composer["Composer 引用上下文"]
  Composer --> Session["写入 Session ContextRef"]
```

### 7.3 会话管理中心数据流

1. Session Store 以 workspace 为维度查询会话列表。
2. Renderer 会话中心按状态、引擎、更新时间、归档状态筛选。
3. 用户可 rename、archive、delete、restore、继续会话。
4. 继续会话时，Main process 读取 session metadata、message history 与 workspace context，交给 runtime service 恢复上下文。

## 8. MVP 边界

### 8.1 第一阶段必须做

- 本地 Electron app 可启动、可添加 workspace、可配置至少 1 个 AI engine profile。
- 可在 workspace 内新建 AI session，发送消息并接收流式输出。
- Composer 支持附加文件/目录上下文，消息流能展示 user/assistant/system/error 状态。
- 文件系统支持 workspace-scoped 文件树、文件预览、搜索、上下文引用。
- 会话管理中心支持列表、详情、继续、重命名、归档、删除。
- 本地存储具备 migration、事务与基本备份/恢复策略。

### 8.2 第一阶段暂不做

- 团队账户、云同步、多人实时协作。
- 完整 Git 面板、终端、项目知识地图、项目记忆、Browser Agent、Computer Use。
- 企业权限、审计、组织级 agent marketplace。
- 复杂插件市场与 MCP 管理 UI。
- 服务端公司 Agent 自动执行闭环。

### 8.3 预留但不实现完整闭环

- `workspaceId`、`sessionId`、`engineProfileId` 全部使用稳定 ID，方便未来同步。
- Storage schema 预留 `syncState`、`remoteId`、`deletedAt` 字段。
- Engine runtime service 抽象 provider adapter，避免第一期写死单一 CLI。
- ContextRef 使用 snapshot hash，方便未来做可复现上下文与知识地图。

## 9. 安全与权限

- Renderer 禁用 Node integration，只通过 preload 暴露白名单 API。
- Main process 对所有 workspace path 做 canonicalize，禁止越权访问未登记目录。
- 文件读取默认只读；写文件能力进入后续阶段或隐藏在实验开关后。
- AI CLI env 使用 profile 引用，不把密钥明文写入 session message。
- 删除 session/workspace 走软删除或归档，MVP 不做不可恢复硬删除作为默认行为。
- 事件日志中避免记录完整 secret、env、token。

## 10. 与 ccgui 的取舍关系

| ccgui 能力 | Splitspace MVP 取舍 |
|---|---|
| 多 AI 引擎与本地 CLI runtime | 保留，但第一期只要求打通 1-2 个 engine adapter |
| Workspace / 文件 / Git / 终端一体化 | 保留 Workspace 和文件；Git/终端延后 |
| Composer 与消息流 | 保留，是第一期核心体验 |
| Project Map / Project Memory | 延后，但通过 ContextRef、SessionEvent、workspace index 预留数据基础 |
| 会话管理中心 | 保留，作为 Splitspace 的信息流组织核心 |
| Browser Agent / Computer Use / Skills 市场 | 延后，不进入第一期 MVP |
| Rust/Tauri backend | 改为 Electron main process + Node services |

