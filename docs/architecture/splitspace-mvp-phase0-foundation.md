# Splitspace MVP Phase 0 基础设计

> 创建日期：2026-07-12  
> 状态：Phase 0 冻结版  
> 关联计划：`docs/plan/splitspace-mvp-implementation-plan.md`  
> 关联架构：`docs/architecture/splitspace-system-architecture.md`、`docs/architecture/splitspace-mvp-functional-inventory.md`

## 1. Phase 0 目标

Phase 0 的目标是在进入实现前冻结第一期 MVP 的核心模型、状态流转、Context 写入规则、同步 API 草案和 Pi Agent 输入输出边界。

第一期 MVP 的实现主线保持为：

```text
Workspace
  → Task
  → TaskRun / Agent Runtime
  → ContextItem
  → SyncOutbox
  → Server Shared Context Store
  → Pi Agent Summary / QA
  → InboxItem
```

本阶段只做设计冻结，不实现新功能。

## 2. Domain model 核对与差异表

### 2.1 已具备的共享领域类型

当前 `src/shared/domain.ts` 已经具备第一期 MVP 所需的核心类型基础：

| 类型 | 当前用途 | Phase 0 结论 |
|---|---|---|
| `Workspace` | 本地目录映射、团队与 Agent 协作边界 | 保留，Phase 1 增加真实本地持久化 |
| `WorkspaceMember` | Workspace 成员边界 | 保留，MVP 只做 owner/member 和 invited/active/removed |
| `RuntimeProfile` / `EngineProfile` | 本地 Agent Runtime 配置 | 保留，后续统一使用 RuntimeProfile 命名 |
| `ContextRef` | Task / Message 引用文件、目录、历史 Context | 保留，Phase 3 接入 Document Workspace |
| `Message` | 人、Agent、系统消息投影 | 保留，消息可生成 `message` ContextItem |
| `Session` | 当前 UI 会话投影 | 保留为 Renderer/UI 投影，不作为核心同步对象 |
| `Task` | 人与 Agent 协作的最小工作单元 | 保留，Phase 2 作为执行入口 |
| `TaskRun` | 单次 Runtime 执行记录 | 保留，Phase 2 与 Runtime output 绑定 |
| `ContextItem` | Workspace Context 的统一载体 | 保留，是 Sync 和 Pi Agent 的核心输入 |
| `SyncOutboxItem` | 本地到服务端的增量同步队列 | 保留，Phase 4 持久化和接 Server |
| `InboxItem` | Pi Agent 分发给成员的处理入口 | 保留，Phase 5 接服务端推送 |
| `FileNode` | Workspace 文件树投影 | 保留，文件内容不直接进入 Renderer |

### 2.2 需要补充或澄清的字段

| 类型 | 建议补充字段 | 原因 | 阶段 |
|---|---|---|---|
| `Task` | `description?: string` | 区分短标题和完整任务说明 | Phase 2 |
| `Task` | `expectedOutput?: string` | 明确 Agent 执行结果预期 | Phase 2 |
| `Task` | `assignedUserIds?: string[]` | 支撑 Human ↔ Human 协作和 Inbox 分发 | Phase 2 / Phase 5 |
| `TaskRun` | `inputContextItemIds?: string[]` | 固化本次执行使用了哪些共享 Context | Phase 2 |
| `TaskRun` | `outputContextItemId?: string` | 连接 Runtime 输出和 ContextItem | Phase 2 / Phase 3 |
| `TaskRun` | `error?: string` | 失败原因可进入 Context 和 Inbox | Phase 2 |
| `Message` | `taskRunId?: string` | 让 streaming message 可追溯到执行记录 | Phase 2 |
| `ContextItem` | `taskId?: string` | 避免只放在 `payload.taskId`，便于查询和同步 | Phase 3 |
| `ContextItem` | `createdBy?: string` | 支撑来源、责任人和 Pi Agent 分发 | Phase 3 |
| `ContextItem` | `serverVersion?: number` | Server 端全局或 Workspace 内递增游标 | Phase 4 |
| `ContextItem` | `deletedAt?: string` | MVP 不做硬删除，用 tombstone 支撑撤销/删除 | Phase 4 |
| `SyncOutboxItem` | `attempts?: number` | 失败重试和退避策略 | Phase 4 |
| `SyncOutboxItem` | `lastAttemptAt?: string` | 同步诊断和重试控制 | Phase 4 |
| `InboxItem` | `sourceTaskId?: string` | 简化来源跳转 | Phase 5 |
| `InboxItem` | `actionRequired?: boolean` | 区分普通摘要和待处理事项 | Phase 5 |

### 2.3 暂不引入的模型

| 模型 | 结论 | 原因 |
|---|---|---|
| `Project` | 不引入 | 第一阶段统一使用 Workspace + Task，不恢复传统 Project 层级 |
| `Organization` / `Department` | 不引入 | 企业组织不是 MVP 主线 |
| `RealtimeDocumentSession` | 不引入 | MVP 不做多人实时协同编辑 |
| `AgentTeamPlan` | 不引入 | 多 Agent 编排暂缓，只保留 TaskRun 扩展点 |
| `CRDTChange` | 不引入 | Context Sync 采用 append-only ContextItem，不做 CRDT |

## 3. Task 生命周期冻结

### 3.1 Task 状态定义

| 状态 | 含义 | 可进入状态 |
|---|---|---|
| `draft` | Task 已创建但目标、Runtime 或 Context 尚未完整 | `ready`、`canceled` |
| `ready` | Task 已具备执行条件 | `running`、`blocked`、`canceled` |
| `running` | 当前存在运行中的 TaskRun | `completed`、`failed`、`blocked`、`canceled` |
| `blocked` | 等待用户补充信息、决策或外部条件 | `ready`、`running`、`canceled` |
| `completed` | Task 达成目标，输出已进入 Context | 终态，MVP 不支持重新打开；如需继续工作，新建 Task |
| `failed` | 最近一次 TaskRun 失败且未恢复 | `ready`、`running`、`canceled` |
| `canceled` | 用户取消，不再推进 | 终态 |

### 3.2 TaskRun 状态定义

| 状态 | 含义 | 可进入状态 |
|---|---|---|
| `queued` | 已创建执行记录，等待 Runtime 启动 | `running`、`canceled`、`failed` |
| `running` | Runtime 正在输出 stream event | `success`、`failed`、`canceled` |
| `success` | Runtime 正常结束，输出可生成 ContextItem | 终态 |
| `failed` | Runtime 启动失败、退出失败或解析失败 | 终态 |
| `canceled` | 用户主动取消 | 终态 |

### 3.3 Task 生命周期图

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> ready: 补齐目标 / Runtime / Context
  draft --> canceled: 用户取消
  ready --> running: 创建 TaskRun
  ready --> blocked: 缺少输入或决策
  ready --> canceled: 用户取消
  running --> completed: TaskRun success 且输出进入 Context
  running --> failed: TaskRun failed
  running --> blocked: 等待用户判断
  running --> canceled: 用户取消
  failed --> ready: 用户修改输入后重试
  failed --> running: 直接重试
  blocked --> ready: 补充信息
  blocked --> running: 继续执行
  blocked --> canceled: 用户取消
  completed --> [*]
  canceled --> [*]
```

### 3.4 Task 与 Session 的边界

| 对象 | 定位 | 是否同步 | 说明 |
|---|---|---|---|
| `Task` | 协作执行单元 | 是 | MVP 的核心业务对象 |
| `TaskRun` | Runtime 执行记录 | 是 | 至少同步摘要、状态、错误、输出引用 |
| `Session` | Renderer 会话投影 | 否，MVP 仅本地持久化 | 用于 UI tab、打开状态、临时消息展示 |
| `Message` | Task 会话消息 | 是，作为 Context 来源 | 关键消息可生成 `message` ContextItem |

## 4. ContextItem 写入规则

### 4.1 写入原则

1. ContextItem 是 Workspace Context 的唯一同步载体。
2. MVP 优先采用 append-only：新增 ContextItem，而不是频繁修改旧 ContextItem。
3. 修改状态类信息时，优先创建新 ContextItem 表达变化；必须更新时只更新状态字段。
4. 本地私密信息、token、完整 env、未授权路径不得进入 ContextItem payload。
5. Agent 输出必须经过归一化后写入 ContextItem，不能直接把未经处理的完整 stdout/stderr 全量同步给团队。

### 4.2 事件到 ContextItem 的映射

| 触发事件 | ContextItem 类型 | sourceId | 必填 payload | 是否进入 SyncOutbox |
|---|---|---|---|---|
| 创建 Task | `task` | `taskId` | `taskId`、`title`、`goal`、`status`、`runtimeProfileId` | 是 |
| Task 状态变化 | `task` | `taskId` | `taskId`、`fromStatus`、`toStatus`、`reason` | 是 |
| 用户发送关键消息 | `message` | `messageId` | `taskId`、`messageId`、`role`、`contentPreview` | 是 |
| Agent Runtime 输出完成 | `agent_output` | `taskRunId` | `taskId`、`taskRunId`、`runtimeProfileId`、`outputPreview`、`artifactRefs` | 是 |
| Agent Runtime 失败 | `agent_output` | `taskRunId` | `taskId`、`taskRunId`、`error`、`exitCode` | 是 |
| 文档加入 Task Context | `file_ref` 或 `document` | `documentPath` | `taskId`、`path`、`snapshotHash`、`title` | 是 |
| 用户记录决策 | `decision` | `decisionId` | `taskId`、`decision`、`reason`、`impact` | 是 |
| Pi Agent 生成摘要 | `summary` | `piAgentRunId` | `summaryKind`、`sourceContextItemIds`、`content` | 是，服务端直接写入 |
| Pi Agent 分发通知 | `notification` | `inboxItemId` | `recipientUserId`、`inboxItemId`、`sourceContextItemId` | 是，服务端直接写入 |

### 4.3 ContextItem payload 最小结构

```ts
interface ContextItemPayloadBase {
  taskId?: string;
  taskRunId?: string;
  messageId?: string;
  sourceContextItemIds?: string[];
  path?: string;
  snapshotHash?: string;
  contentPreview?: string;
  metadata?: Record<string, unknown>;
}
```

实现要求：

- `summary` 字段用于列表和 Feed 展示，必须短、稳定、可读。
- `payload` 字段用于机器读取，必须保留来源 ID。
- `version` 是本地实体版本，`serverVersion` 是远端同步游标。
- `syncState` 本地创建时为 `pending`，Server ack 后为 `synced`。

## 5. Sync API 草案

### 5.1 同步模型

MVP 同步采用 append-only ContextItem + 本地 outbox：

```text
Local write ContextItem
  ↓
Local Store 持久化
  ↓
SyncOutboxItem(status=pending)
  ↓
POST /sync/push
  ↓
Server upsert / append context_items
  ↓
返回 ack + serverVersion
  ↓
Client 标记 synced
  ↓
其他成员 GET /sync/pull?afterVersion=...
```

### 5.2 同步游标

| 字段 | 所属 | 含义 |
|---|---|---|
| `workspaceId` | request / entity | 同步隔离边界 |
| `clientId` | request | 区分同一用户不同设备 |
| `outboxItemId` | request item | 幂等 key 的一部分 |
| `entityId` | request item | 被同步对象 ID |
| `operation` | request item | `create`、`update`、`delete` |
| `serverVersion` | response / pull cursor | Workspace 内服务端递增版本 |
| `updatedAt` | response | 服务端更新时间，辅助排序 |

MVP 以 `serverVersion` 作为主游标，`updatedAt` 只作为展示和诊断字段。

### 5.3 Push API

```http
POST /api/workspaces/:workspaceId/sync/push
```

Request：

```ts
interface PushSyncRequest {
  clientId: string;
  userId: string;
  items: Array<{
    outboxItemId: string;
    entityType: 'context_item' | 'task' | 'task_run' | 'message' | 'inbox_item';
    entityId: string;
    operation: 'create' | 'update' | 'delete';
    payload: Record<string, unknown>;
    localVersion?: number;
    createdAt: string;
  }>;
}
```

Response：

```ts
interface PushSyncResponse {
  workspaceId: string;
  accepted: Array<{
    outboxItemId: string;
    entityId: string;
    serverVersion: number;
    status: 'accepted' | 'deduplicated';
  }>;
  rejected: Array<{
    outboxItemId: string;
    entityId?: string;
    code: 'unauthorized' | 'invalid_payload' | 'conflict' | 'server_error';
    message: string;
  }>;
}
```

规则：

- Server 必须按 `workspaceId + outboxItemId` 幂等处理。
- `create context_item` 是 MVP 主路径。
- `delete` 不做物理删除，转换为 tombstone 或状态更新。
- `invalid_payload` 不自动重试；`server_error` 可重试。

### 5.4 Pull API

```http
GET /api/workspaces/:workspaceId/sync/pull?afterVersion=0&limit=100
```

Response：

```ts
interface PullSyncResponse {
  workspaceId: string;
  items: Array<{
    entityType: 'context_item' | 'task' | 'task_run' | 'message' | 'inbox_item';
    entityId: string;
    operation: 'create' | 'update' | 'delete';
    payload: Record<string, unknown>;
    serverVersion: number;
    updatedAt: string;
  }>;
  nextVersion: number;
  hasMore: boolean;
}
```

规则：

- Client 保存每个 workspace 的 `lastPulledServerVersion`。
- Pull 返回严格大于 `afterVersion` 的变更。
- 同步顺序以 `serverVersion` 递增为准。
- Client 应先持久化 items，再推进本地 cursor。

### 5.5 Sync 状态机

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> syncing: push start
  syncing --> synced: server accepted
  syncing --> failed: server rejected / network error
  failed --> pending: retryable error retry
  failed --> [*]: non-retryable error acknowledged
  synced --> [*]
```

### 5.6 冲突策略

| 场景 | MVP 策略 |
|---|---|
| 两端创建不同 ContextItem | 都保留，按 serverVersion 排序 |
| 同一 entity 重复 push | 通过 outboxItemId 幂等去重 |
| 同一 ContextItem 内容更新 | MVP 尽量避免；如发生，以 serverVersion 最新记录为准 |
| 删除 ContextItem | 不物理删除，写入 tombstone 或状态变更 |
| Markdown 文件内容冲突 | 不进入 Context Sync；只同步文档引用和摘要 |
| Inbox 状态冲突 | `resolved` 优先级高于 `read`，`dismissed` 只影响当前 recipient |

## 6. Pi Agent 输入输出 schema

### 6.1 Pi Agent 职责边界

Pi Agent 是服务端 Workspace Agent，负责团队级理解，不替代本地 Agent Runtime。

| 能力 | 输入 | 输出 |
|---|---|---|
| Workspace Summary | 同步后的 ContextItem 列表 | `summary` ContextItem + InboxItem |
| Today Focus | 最近变化、未完成 Task、风险 | `summary` ContextItem + InboxItem |
| Pending Decisions | decision 相关 Context、Agent 建议、失败原因 | `notification` ContextItem + pending_decision InboxItem |
| Risk Detection | failed TaskRun、blocked Task、风险描述 | risk InboxItem |
| Context QA | 用户问题 + Workspace Context | 回答消息，可选择写入 `summary` 或 `message` ContextItem |

### 6.2 Summary request

```ts
interface PiAgentSummaryRequest {
  workspaceId: string;
  trigger: 'manual' | 'scheduled' | 'context_updated';
  userId?: string;
  sinceServerVersion?: number;
  contextItems: Array<{
    id: string;
    type: ContextItemType;
    summary: string;
    payload: Record<string, unknown>;
    serverVersion: number;
    createdAt: string;
  }>;
}
```

### 6.3 Summary response

```ts
interface PiAgentSummaryResponse {
  workspaceId: string;
  piAgentRunId: string;
  summary: {
    title: string;
    content: string;
    completed: string[];
    inProgress: string[];
    risks: string[];
    pendingDecisions: string[];
    nextActions: string[];
  };
  sourceContextItemIds: string[];
  contextItemsToCreate: Array<{
    type: 'summary' | 'notification';
    summary: string;
    payload: Record<string, unknown>;
  }>;
  inboxItemsToCreate: Array<{
    recipientUserId: string;
    type: 'summary' | 'risk' | 'pending_decision' | 'task_update';
    title: string;
    summary: string;
    priority: InboxItemPriority;
    sourceContextItemId?: string;
    target?: {
      workspaceId: string;
      taskId?: string;
      contextItemId?: string;
    };
  }>;
}
```

### 6.4 QA request

```ts
interface PiAgentQaRequest {
  workspaceId: string;
  userId: string;
  question: string;
  inboxThreadId?: string;
  sourceInboxItemIds?: string[];
  contextItems: Array<{
    id: string;
    type: ContextItemType;
    summary: string;
    payload: Record<string, unknown>;
    serverVersion: number;
    createdAt: string;
  }>;
}
```

### 6.5 QA response

```ts
interface PiAgentQaResponse {
  workspaceId: string;
  answer: string;
  sourceContextItemIds: string[];
  confidence: 'low' | 'medium' | 'high';
  followUpQuestions?: string[];
  contextItemToCreate?: {
    type: 'summary' | 'message';
    summary: string;
    payload: Record<string, unknown>;
  };
}
```

### 6.6 Pi Agent 输出约束

- 必须返回 `sourceContextItemIds`，不能只给泛泛总结。
- 当 Context 不足时，必须明确说明缺少哪些信息。
- 风险和待决事项必须能映射到 Workspace、Task 或 ContextItem。
- InboxItem 的 `recipientUserId` 必须来自 Workspace 成员，不允许推送给非成员。
- Pi Agent 不直接修改本地文件，只创建 ContextItem 和 InboxItem。

## 7. Phase 0 完成标准

| 工作项 | 完成证据 |
|---|---|
| P0-0.1 Domain model 核对 | 本文档第 2 节字段差异表 |
| P0-0.2 Task 生命周期 | 本文档第 3 节状态定义和 Mermaid 状态图 |
| P0-0.3 ContextItem 写入规则 | 本文档第 4 节事件映射表 |
| P0-0.4 Sync API 草案 | 本文档第 5 节 Push / Pull API 草案 |
| P0-0.5 Pi Agent 输入输出 | 本文档第 6 节 Summary / QA schema |

Phase 0 完成后，后续实现应优先进入 Phase 1 和 Phase 2：本地 Workspace 持久化、TaskService、TaskRunService 和 Context 自动写入管线。
