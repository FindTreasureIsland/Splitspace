# Splitspace Server 总体架构设计

> 创建日期：2026-07-14
> 关联文档：`docs/architecture/splitspace-system-architecture.md`、`docs/key-technical-design/splitspace-context-injection-sharing-technical-plan.md`、`docs/plan/splitspace-mvp-implementation-plan.md`
> 适用范围：Splitspace MVP 服务端、团队共享 Context、Shared Artifact、Pi Agent、Inbox、Client 同步 API。
> 当前定位：服务端不是完整企业协作后台，而是 Splitspace 团队共享 Context 与服务端 Pi Agent 的最小基础设施。

## 1. Server 产品定位

Splitspace Client 负责本地 Workspace、Task、Agent Runtime、Document Workspace 和本地 Context Feed；Server 负责团队共享层。

Server 的第一期目标是：

> **把不同成员本地 Client 中产生的 Workspace Context 汇聚为团队共享 Context，并让 Pi Agent 基于共享 Context 生成摘要、风险、待决事项和 Inbox 推送。**

Server 不应该在 MVP 阶段变成传统企业 OA、IM 或项目管理后台。它只服务于三件事：

1. **共享**：同步 Workspace Context metadata 和 Shared Artifact。
2. **消化**：由 Pi Agent 消化共享 Context，生成团队级 Summary / QA / Risk / Pending Decision。
3. **分发**：把 Pi Agent 输出通过 Inbox 分发给成员，并支持追问和来源跳转。

服务端采用 **前后端分离架构**：

- **Server API**：独立后端服务，负责身份、Workspace、Context Sync、Artifact、Pi Agent、Inbox 等 API。
- **Server Admin Web**：独立 Web 前端，负责开发期/运营期的 Workspace、Context、Artifact、Pi Agent Run、Inbox 状态查看与调试。
- **Desktop Client**：Electron Client 只通过 Server API 同步共享 Context，不直接依赖 Admin Web。

MVP 第一阶段优先实现 Server API；Admin Web 可以作为 P1/P2 的调试和运营面板逐步补充，但目录和接口边界需要从一开始预留。

## 2. Server 架构原则

1. **Context-first**：服务端主数据不是聊天，而是 Workspace Context、TaskContextLink、Artifact 和 Inbox。
2. **Append-only 优先**：MVP 尽量使用追加式 ContextEvent / ContextItem，同步冲突最小化。
3. **Client 本地优先**：Client 仍然可以离线创建 Workspace、Task、Context；Server 只接收可共享状态。
4. **Artifact 解决跨电脑**：服务端不能依赖某个成员电脑的 `sourcePath`，需要通过 Shared Artifact 支撑跨设备读取。
5. **Pi Agent 只读共享 Context**：Pi Agent 不读取用户本地路径，只读取 Server Context Store 和 Artifact Store。
6. **Inbox 是 Agent 输出入口**：服务端 Pi Agent 的关键输出必须进入 Inbox，而不是只停留在 Summary 页面。
7. **最小身份与权限**：MVP 只做 user、workspace member、owner/member 角色，不做复杂部门、审批和企业管理。
8. **API 与 Client 明确对齐**：Server API 必须匹配 Client Main process 的 SyncService、InboxService、ContextResolver、ArtifactService。
9. **前后端分离**：Server API、Admin Web、Desktop Client 三者独立部署、独立构建、通过 HTTP API 交互。

## 3. Server 总体架构

```mermaid
flowchart TB
  ClientA["Client A\nElectron Main"] --> API["Server API"]
  ClientB["Client B\nElectron Main"] --> API

  API --> Auth["Auth / Identity"]
  API --> Workspace["Workspace / Members"]
  API --> Sync["Context Sync API"]
  API --> Artifact["Artifact API"]
  API --> Inbox["Inbox API"]
  API --> PiAgentAPI["Pi Agent API"]

  Sync --> ContextStore["Shared Context Store"]
  Artifact --> ArtifactStore["Artifact Store"]
  Workspace --> ContextStore

  ContextStore --> Jobs["Jobs / Scheduler"]
  ArtifactStore --> Jobs
  Jobs --> PiAgent["Pi Agent Runtime"]

  PiAgent --> ContextStore
  PiAgent --> Inbox
  Inbox --> API
```

## 4. 推荐技术栈

MVP 可以先选择 Node API 形态，后续再迁移到 Cloudflare Workers / D1 / R2。为便于本地开发和未来云端部署，Server 应保持清晰 Adapter 边界。

| 层级 | MVP 推荐 | 后续可替换 | 职责 |
|---|---|---|---|
| API Runtime | Node.js + TypeScript | Cloudflare Workers / Bun / Node service | Server API、业务服务、任务调度 |
| API HTTP | Fastify 或 Hono | Cloudflare Hono | 路由、中间件、验证 |
| Admin Web | React + TypeScript + Vite | Next.js / Cloudflare Pages | 服务端管理、调试和运营面板 |
| Admin UI | Tailwind CSS + shadcn/ui | 任意 React UI kit | 表格、详情页、状态面板 |
| DB | SQLite/Postgres（二选一） | D1 / Postgres | users、workspaces、context_items、inbox_items |
| Blob storage | local filesystem | R2 / S3 | Shared Artifact 文件存储 |
| Job | in-process scheduler | Queues / Cron / Durable Object | Pi Agent summary、context updated job |
| Validation | Zod | Zod | API payload 校验 |
| Auth | Bearer token / local dev token | OAuth / SSO / Workspace auth | 用户身份和 workspace membership |
| Pi Agent | Pi Agent adapter | Pi Agent runtime service | Summary / QA / Risk / Inbox 生成 |

## 5. Server 模块划分

```text
server/
├── api/
│   ├── src/
│   │   ├── app.ts
│   │   ├── index.ts
│   │
│   │   ├── routes/
│   │   │   ├── auth.routes.ts
│   │   │   ├── workspaces.routes.ts
│   │   │   ├── context.routes.ts
│   │   │   ├── sync.routes.ts
│   │   │   ├── artifacts.routes.ts
│   │   │   ├── inbox.routes.ts
│   │   │   └── pi-agent.routes.ts
│   │
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── workspaces/
│   │   │   ├── members/
│   │   │   ├── context/
│   │   │   ├── sync/
│   │   │   ├── artifacts/
│   │   │   ├── inbox/
│   │   │   └── pi-agent/
│   │
│   │   ├── jobs/
│   │   │   ├── context-updated.job.ts
│   │   │   ├── workspace-summary.job.ts
│   │   │   ├── pending-decisions.job.ts
│   │   │   └── inbox-dispatch.job.ts
│   │
│   │   ├── db/
│   │   │   ├── schema.ts
│   │   │   ├── migrations/
│   │   │   ├── repositories/
│   │   │   └── client.ts
│   │
│   │   ├── storage/
│   │   │   ├── artifact-store.ts
│   │   │   ├── local-artifact-store.ts
│   │   │   └── r2-artifact-store.ts
│   │
│   │   ├── shared/
│   │   │   ├── types.ts
│   │   │   ├── errors.ts
│   │   │   ├── validation.ts
│   │   │   └── ids.ts
│   │
│   │   └── config/
│   │       └── env.ts
│   │
│   ├── tests/
│   ├── package.json
│   ├── tsconfig.json
│   └── README.md
│
├── admin-web/
│   ├── src/
│   │   ├── app/
│   │   ├── pages/
│   │   ├── features/
│   │   │   ├── workspaces/
│   │   │   ├── context/
│   │   │   ├── artifacts/
│   │   │   ├── pi-agent-runs/
│   │   │   └── inbox/
│   │   ├── shared/
│   │   └── api/
│   ├── package.json
│   ├── tsconfig.json
│   └── README.md
│
└── README.md
```

### 5.1 前后端边界

| 部分 | 职责 | 不做什么 |
|---|---|---|
| `server/api` | 对 Desktop Client 和 Admin Web 提供 HTTP API；管理数据、权限、同步、Artifact、Pi Agent、Inbox | 不包含 React 页面，不直接处理桌面 UI 状态 |
| `server/admin-web` | 管理和调试 Server 数据；查看 Workspace、Context、Artifact、Pi Agent Run、Inbox | 不承担业务写入主入口，不替代 Desktop Client |
| Desktop Client | 本地 Workspace、Task、Runtime、Document Workspace、Context Feed | 不直接访问 Server DB / Artifact Store |

## 6. 核心领域模型

### 6.1 User

```ts
interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}
```

### 6.2 Workspace

Server 侧 Workspace 是团队共享边界，不保存每个成员的本地 rootPath。

```ts
interface ServerWorkspace {
  id: string;
  name: string;
  ownerUserId: string;
  status: 'active' | 'archived' | 'deleted';
  createdAt: string;
  updatedAt: string;
}
```

### 6.3 WorkspaceMember

```ts
interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: 'owner' | 'member';
  status: 'active' | 'invited' | 'removed';
  joinedAt?: string;
  createdAt: string;
  updatedAt: string;
}
```

### 6.4 ContextItem

Server 侧 `ContextItem` 是共享 Workspace Context 的主表。

```ts
interface ServerContextItem {
  id: string;
  workspaceId: string;
  type:
    | 'document'
    | 'message'
    | 'task'
    | 'decision'
    | 'agent_output'
    | 'file_ref'
    | 'summary'
    | 'notification';
  sourceId?: string;
  summary: string;
  payload: Record<string, unknown>;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  serverVersion: number;
}
```

### 6.5 TaskContextLink

Server 需要同步 Task 与 ContextItem 的引用关系，避免同一文档在多个 Task 中重复创建。

```ts
interface ServerTaskContextLink {
  id: string;
  workspaceId: string;
  taskId: string;
  contextItemId: string;
  relation: 'input' | 'output' | 'reference';
  createdBy: string;
  createdAt: string;
  deletedAt?: string;
  serverVersion: number;
}
```

### 6.6 SharedContextArtifact

```ts
interface ServerSharedContextArtifact {
  id: string;
  workspaceId: string;
  contextItemId: string;
  artifactType:
    | 'original_file'
    | 'extracted_text'
    | 'markdown_snapshot'
    | 'json_snapshot'
    | 'thumbnail'
    | 'index_manifest';
  storageKey: string;
  contentHash: string;
  byteSize: number;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
  status: 'pending' | 'uploaded' | 'stale' | 'failed' | 'deleted';
}
```

### 6.7 InboxItem

```ts
interface InboxItem {
  id: string;
  workspaceId: string;
  recipientUserId: string;
  sourceContextItemId?: string;
  sourceTaskId?: string;
  kind: 'summary' | 'risk' | 'pending_decision' | 'qa' | 'system';
  title: string;
  body: string;
  priority: 'low' | 'normal' | 'high';
  status: 'unread' | 'read' | 'resolved' | 'dismissed';
  createdBy: 'pi_agent' | 'system' | string;
  createdAt: string;
  updatedAt: string;
}
```

## 7. 数据表建议

MVP 表：

```text
users
workspaces
workspace_members
context_items
task_context_links
shared_context_artifacts
sync_versions
inbox_items
pi_agent_runs
artifact_uploads
```

关键索引：

| 表 | 索引 |
|---|---|
| `workspace_members` | `(workspace_id, user_id)` unique |
| `context_items` | `(workspace_id, server_version)`、`(workspace_id, type)`、`(source_id)` |
| `task_context_links` | `(workspace_id, task_id)`、`(workspace_id, context_item_id)` |
| `shared_context_artifacts` | `(workspace_id, context_item_id)`、`(content_hash)` |
| `inbox_items` | `(recipient_user_id, status, created_at)`、`(workspace_id, recipient_user_id)` |

## 8. Server API 设计

### 8.1 Auth

```http
GET /auth/me
POST /auth/dev-login
```

MVP 可先支持 dev token / local account，后续接 OAuth。

### 8.2 Workspace

```http
GET /workspaces
POST /workspaces
GET /workspaces/:workspaceId
PATCH /workspaces/:workspaceId
GET /workspaces/:workspaceId/members
POST /workspaces/:workspaceId/members
DELETE /workspaces/:workspaceId/members/:userId
```

### 8.3 Context

```http
GET /workspaces/:workspaceId/context-items
POST /workspaces/:workspaceId/context-items
GET /workspaces/:workspaceId/context-items/:contextItemId
DELETE /workspaces/:workspaceId/context-items/:contextItemId

GET /workspaces/:workspaceId/tasks/:taskId/context-links
POST /workspaces/:workspaceId/tasks/:taskId/context-links
DELETE /workspaces/:workspaceId/tasks/:taskId/context-links/:linkId
```

### 8.4 Sync

```http
POST /sync/push
GET /sync/pull?workspaceId=...&afterVersion=...
POST /sync/ack
```

`push` 支持实体：

- `context_item`
- `task_context_link`
- `inbox_status`
- `artifact_metadata`

### 8.5 Artifact

```http
POST /workspaces/:workspaceId/artifacts/init-upload
PUT /workspaces/:workspaceId/artifacts/:artifactId/content
POST /workspaces/:workspaceId/artifacts/:artifactId/complete
GET /workspaces/:workspaceId/artifacts/:artifactId/metadata
GET /workspaces/:workspaceId/artifacts/:artifactId/content
DELETE /workspaces/:workspaceId/artifacts/:artifactId
```

MVP local dev 可以用普通 HTTP 上传；云端可替换为 R2 presigned upload。

### 8.6 Inbox

```http
GET /inbox
GET /workspaces/:workspaceId/inbox
GET /inbox/:inboxItemId
PATCH /inbox/:inboxItemId
POST /inbox/:inboxItemId/reply
```

### 8.7 Pi Agent

```http
POST /workspaces/:workspaceId/pi-agent/summary
POST /workspaces/:workspaceId/pi-agent/qa
POST /workspaces/:workspaceId/pi-agent/daily-focus
POST /workspaces/:workspaceId/pi-agent/pending-decisions
GET /workspaces/:workspaceId/pi-agent/runs
```

## 9. Context Sync 流程

### 9.1 Client push

```mermaid
sequenceDiagram
  participant Client as Client SyncService
  participant Server as Server Sync API
  participant DB as Context Store

  Client->>Server: POST /sync/push(items, clientId, outboxItemId)
  Server->>Server: auth + membership check
  Server->>Server: validate payload + idempotency
  Server->>DB: append/upsert context_items / task_context_links
  DB-->>Server: serverVersion
  Server-->>Client: ack + serverVersion
  Client->>Client: mark outbox synced
```

### 9.2 Client pull

```mermaid
sequenceDiagram
  participant Client as Client SyncService
  participant Server as Server Sync API
  participant DB as Context Store

  Client->>Server: GET /sync/pull?workspaceId&afterVersion
  Server->>Server: auth + membership check
  Server->>DB: query changes where serverVersion > cursor
  DB-->>Server: changes
  Server-->>Client: changes + nextCursor
  Client->>Client: write local store
```

## 10. Artifact Sync 流程

```mermaid
sequenceDiagram
  participant Client as Client ArtifactService
  participant Server as Artifact API
  participant Store as Artifact Store
  participant DB as Artifact Metadata

  Client->>Client: detect LocalContextLink needs sharing
  Client->>Client: hash file + build manifest
  Client->>Server: init-upload(metadata)
  Server->>DB: create artifact pending
  Server-->>Client: artifactId + upload target
  Client->>Server: upload content
  Server->>Store: persist bytes
  Client->>Server: complete upload
  Server->>DB: mark artifact uploaded
```

Artifact 与 ContextItem 的关系：

```text
ContextItem(document/file_ref)
  ↓
SharedContextArtifact(original_file / extracted_text / thumbnail)
```

## 11. Pi Agent 架构

Pi Agent 在 Server 侧扮演 Workspace Agent / 团队管理 Agent。

### 11.1 输入

Pi Agent 输入必须来自共享 Context：

- Workspace metadata。
- ContextItems。
- TaskContextLinks。
- SharedContextArtifacts。
- Inbox reply thread。

不允许 Pi Agent 读取 Client 本地 `sourcePath`。

### 11.2 输出

Pi Agent 输出必须写回两处：

```text
1. ContextItem(summary / notification / decision)
2. InboxItem(recipientUserId, sourceContextItemId)
```

### 11.3 触发方式

MVP 支持三类触发：

| 触发方式 | 场景 | 优先级 |
|---|---|---|
| 手动触发 | 用户点击生成 Workspace Summary / QA | P0 |
| Context updated job | Context 同步后自动生成风险 / 待决事项 | P1 |
| Daily schedule | 每日生成 Today Focus | P1 |

### 11.4 Pi Agent run

```ts
interface PiAgentRun {
  id: string;
  workspaceId: string;
  kind: 'summary' | 'qa' | 'risk' | 'daily_focus' | 'pending_decision';
  inputContextItemIds: string[];
  outputContextItemId?: string;
  status: 'queued' | 'running' | 'success' | 'failed';
  error?: string;
  createdAt: string;
  completedAt?: string;
}
```

## 12. Inbox 架构

Inbox 是成员接收服务端 Pi Agent 输出的入口。

### 12.1 Inbox item 来源

| 来源 | Inbox kind | 示例 |
|---|---|---|
| Workspace Summary | `summary` | “昨天完成了 3 个 Task，当前阻塞为 Context Sync” |
| Risk Detection | `risk` | “Artifact 同步失败，成员 B 无法读取外部文档” |
| Pending Decision | `pending_decision` | “是否将外部文档同步为团队 Artifact？” |
| QA | `qa` | 用户在 Inbox 系统会话中追问 Pi Agent 的回答 |
| System | `system` | 同步失败、成员变更、服务状态提醒 |

### 12.2 Inbox 状态

```text
unread → read → resolved
       ↘ dismissed
```

### 12.3 Source jump

InboxItem 必须保留来源：

```text
workspaceId
sourceTaskId?
sourceContextItemId?
sourceArtifactId?
piAgentRunId?
```

Client 点击 Inbox 时，可以跳转到对应 Workspace、Task、Context Feed 或 Artifact 预览。

## 13. Client 对齐关系

| Client MVP Phase | Server 对应能力 |
|---|---|
| Phase 1 Workspace 持久化 | Workspace / Member API，远端 workspaceId 映射 |
| Phase 2 Task 执行闭环 | 接收 task / agent_output ContextItem，不直接运行本地 Runtime |
| Phase 3 Context 沉淀管线 | Context API，ContextItem append-only 存储 |
| Phase 3.5 Context 引用模型 | TaskContextLink API，Local Link 不上传，仅同步共享 metadata |
| Phase 4 Context Sync | Sync push / pull / ack，serverVersion 游标 |
| Phase 4.5 Shared Artifact Sync | Artifact init / upload / complete / download / cache metadata |
| Phase 5 Pi Agent + Inbox | Pi Agent Summary / QA API，Inbox list / update / reply |
| Phase 6 测试与硬化 | Sync、artifact、permission、Inbox 端到端测试 |

## 14. 安全与权限

1. 所有 API 必须验证 user membership。
2. Client 上传 artifact 前必须声明 workspaceId 和 contextItemId。
3. Server 不接受未关联 ContextItem 的孤立 artifact。
4. Server 不保存 Client 本地 sourcePath 作为团队可用路径；sourcePath 只能作为本机 Local Link 状态存在。
5. Server 可以保存 source label / title / mimeType / hash，但不能依赖 sourcePath 读取内容。
6. `.env`、密钥、证书、私钥、系统目录文件默认禁止作为 artifact 上传。
7. InboxItem 只能被 recipient 或 workspace owner 读取。
8. Pi Agent 输出必须记录 sourceContextItemIds，便于追溯。

## 15. MVP 不做事项

- 不做复杂企业组织、部门、审批和 RBAC。
- 不做多人实时文档协同。
- 不做完整向量数据库和语义检索。
- 不做 Server 端代码执行 Runtime。
- 不做任意文件远程浏览。
- 不做自动把 artifact 写回成员本地源文件。
- 不把 Admin Web 和 Server API 混在一个进程内；MVP 可以同仓库，但必须独立构建和部署。

## 16. 后续扩展方向

| 阶段 | 扩展 |
|---|---|
| Server 1.1 | Artifact 文本抽取、PDF/DOCX parser、thumbnail |
| Server 1.2 | Context Index、关键词检索、heading/page index |
| Server 1.3 | Vector Retrieval、LanceDB / Qdrant adapter |
| Server 1.4 | Pi Agent 定时调度、更多 Inbox 规则 |
| Server 2.0 | 企业组织、审计、权限策略、外部系统集成 |

## 17. 最终结论

Splitspace Server 的 MVP 不是传统项目管理后台，而是：

> **团队共享 Context Store + Shared Artifact Store + Pi Agent + Inbox 的最小闭环。**

只要 Server 能完成以下链路，第一期服务端就成立：

```text
Client ContextItem / TaskContextLink
  ↓ sync
Server Shared Context Store
  ↓ artifact
Shared Artifact Store
  ↓ consume
Pi Agent Summary / QA / Risk
  ↓ distribute
Member Inbox
```
