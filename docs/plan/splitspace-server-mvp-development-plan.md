# Splitspace Server MVP 开发计划

> 创建日期：2026-07-14
> 关联架构：`docs/architecture/splitspace-server-architecture.md`
> 对齐计划：`docs/plan/splitspace-mvp-implementation-plan.md`
> 目标：根据 Client MVP 阶段计划，拆解 Server 端从 0 到可验证 MVP 的开发任务。Server 端采用前后端分离架构，`server/api` 提供后端 API，`server/admin-web` 作为独立管理与调试前端。

## 1. Server MVP 目标

Server MVP 的目标不是完整 SaaS 后台，而是跑通 ContextItem 同步、Shared Artifact 与 Server System Agent 整理 WorkspaceContextPack 的最小闭环：

```text
Client ContextItem / TaskContextLink
  ↓
Sync push
  ↓
Server ContextItem Store + Shared Artifact Store
  ↓
Server System Agent
  ↓
WorkspaceContextPack / Summary / QA / Risk / Pending Decision
  ↓
InboxItem
  ↓
Client Inbox
```

## 2. 与 Client MVP 的阶段对齐

| Client Phase | Client 目标 | Server 对应阶段 | Server 目标 |
|---|---|---|---|
| Phase 1 | 本地 Workspace 持久化 | Server Phase 1 | Workspace / Member API 与远端 workspace 映射 |
| Phase 2 | ContextItem 原子贡献存储 | Server Phase 2 | 接收 task_goal / message / working_note / change_event / decision / agent_output / validation / follow_up 等 ContextItem |
| Phase 3 | ContextItem 查询与整理输入 | Server Phase 3 | ContextItem append-only 查询、筛选 contributionState、按 sourceTaskId 聚合 |
| Phase 3.5 | Context 引用与读取模型 | Server Phase 3.5 | TaskContextLink 同步与查询 |
| Phase 4 | Context Sync 最小版 | Server Phase 4 | push / pull / ack 与 serverVersion 游标 |
| Phase 4.5 | Shared Artifact Sync | Server Phase 4.5 | artifact 上传、下载、cache metadata 与安全策略 |
| Phase 5 | Server System Agent 与 Inbox | Server Phase 5 | Server System Agent Summary / QA 与 Inbox 分发 |
| Phase 6 | 验收与硬化 | Server Phase 6 | 端到端测试、安全边界、部署脚本 |

## 3. 状态标记

| 状态 | 含义 |
|---|---|
| ✅ 已完成 | 已有可运行实现并完成验证 |
| 🟡 部分完成 | 有设计、类型或局部 mock，但未完成闭环 |
| ⏳ 未开始 | 尚未实现 |
| 🚫 暂缓 | 不进入 MVP |

## 4. Server Phase 0：项目骨架与接口冻结

### 4.1 目标

创建仓库顶层 `server/` 目录，冻结 Server 模块、API、数据表和本地开发方式。

### 4.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-0.1 | 创建 `server/` 顶层目录 | ⏳ 未开始 | 目录包含 `api/`、`admin-web/` 和根 README，符合前后端分离结构 |
| S0-0.2 | 初始化 `server/api` TypeScript 工程 | ⏳ 未开始 | `server/api/package.json`、`tsconfig.json`、`src/index.ts` 可运行 |
| S0-0.3 | 选择 API HTTP 框架 | ⏳ 未开始 | Fastify 或 Hono 二选一，并记录在 `server/api/README.md` |
| S0-0.4 | 初始化 `server/admin-web` 工程 | ⏳ 未开始 | React + TypeScript + Vite 可启动，能访问 API health check |
| S0-0.5 | 定义 shared validation | ⏳ 未开始 | 使用 Zod 定义核心 API payload schema，API 与 Admin Web 共享类型来源清晰 |
| S0-0.6 | 定义 env config | ⏳ 未开始 | 支持 local dev token、db path、artifact storage path、system agent config、admin API base URL |
| S0-0.7 | 输出 Server README | ⏳ 未开始 | 包含 api/admin-web install/dev/test/build 命令 |

### 4.3 验收场景

1. 运行 Server dev 命令。
2. 访问 health check。
3. Server 能返回版本、环境和基本状态。
4. 运行 Admin Web dev 命令。
5. Admin Web 能展示 API health check 结果。

## 5. Server Phase 1：Identity、Workspace 与 Member

### 5.1 对齐 Client Phase 1

Client 已经能本地创建和恢复 Workspace；Server 需要提供团队共享层的 Workspace identity 和 membership。

### 5.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-1.1 | User model / dev login | ⏳ 未开始 | `POST /auth/dev-login` 创建或返回测试用户 |
| S0-1.2 | `GET /auth/me` | ⏳ 未开始 | Client 可确认当前用户 |
| S0-1.3 | Workspace CRUD | ⏳ 未开始 | `GET/POST/PATCH /workspaces` 可用 |
| S0-1.4 | Workspace member model | ⏳ 未开始 | 支持 owner/member、active/invited/removed |
| S0-1.5 | Member API | ⏳ 未开始 | 可添加、查询、移除 workspace member |
| S0-1.6 | Membership middleware | ⏳ 未开始 | Context / Artifact / Inbox API 都校验 membership |

### 5.3 验收场景

1. 用户 A 创建远端 Workspace。
2. 用户 A 添加用户 B 为成员。
3. 用户 B 登录后能看到该 Workspace。
4. 非成员访问该 Workspace API 被拒绝。

## 6. Server Phase 2：ContextItem 基础存储

### 6.1 对齐 Client Phase 2 / Phase 3

Client 会根据 Task Context Formation Policy 产生 task_goal、message、working_note、change_event、decision、agent_output、validation、follow_up、document、file_ref 等 ContextItem。Server 先负责 append-only 保存、来源链保留和查询。

### 6.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-2.1 | ContextItem schema | ⏳ 未开始 | 表字段包含 workspaceId、type、sourceTaskId、sourceMessageId、sourceAgentRunId、sourceContextItemIds、source、contributionState、syncState、summary、payload、serverVersion |
| S0-2.2 | ContextItem repository | ⏳ 未开始 | 支持 create/get/list/delete/soft-delete |
| S0-2.3 | Context API | ⏳ 未开始 | `GET/POST/DELETE /workspaces/:id/context-items` 可用 |
| S0-2.4 | serverVersion 分配 | ⏳ 未开始 | 同一 Workspace 内版本单调递增 |
| S0-2.5 | Context type validation | ⏳ 未开始 | 拒绝未知 type、非法 contributionState、非法 source 和超大 payload |
| S0-2.6 | Context pagination | ⏳ 未开始 | 支持 limit/cursor/type/sourceTaskId/contributionState 过滤 |

### 6.3 验收场景

1. Client push 一个 `task` ContextItem。
2. Server 保存并返回 serverVersion。
3. 查询 Workspace ContextItem Feed 能看到该条记录。
4. 删除 ContextItem 不删除 Artifact 文件，只标记 deleted。

## 7. Server Phase 3.5：TaskContextLink

### 7.1 对齐 Client Phase 3.5

Client 需要区分 Workspace 级 ContextItem Feed 和 Task 级 ContextItem 引用集合。Server 必须同步 Task 对 ContextItem 的引用关系。

### 7.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-3.5.1 | TaskContextLink schema | ⏳ 未开始 | 表字段包含 workspaceId、taskId、contextItemId、relation、serverVersion |
| S0-3.5.2 | Link repository | ⏳ 未开始 | 支持 create/list/delete/soft-delete |
| S0-3.5.3 | Task Context API | ⏳ 未开始 | `GET/POST/DELETE /workspaces/:id/tasks/:taskId/context-links` 可用 |
| S0-3.5.4 | Link 唯一性 | ⏳ 未开始 | 同一 taskId + contextItemId 不重复创建 |
| S0-3.5.5 | Link 权限校验 | ⏳ 未开始 | contextItem 必须属于同一 workspace |
| S0-3.5.6 | Link 同步支持 | ⏳ 未开始 | Sync push/pull 支持 `task_context_link` entity |

### 7.3 验收场景

1. Workspace ContextItem Feed 中有一个文档 ContextItem。
2. Task A、Task B 分别创建 TaskContextLink 指向该文档。
3. 删除 Task A 的 link，不影响 Task B。
4. Workspace 模式仍能看到该文档 ContextItem。

## 8. Server Phase 4：Context Sync 最小版

### 8.1 目标

实现 Client 和 Server 之间的增量同步，支撑多个成员共享 ContextItem 与 TaskContextLink；Artifact metadata 和 WorkspaceContextPack metadata 分别进入 Phase 4.5 / Phase 5。

### 8.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-4.1 | Sync push API | ✅ 已完成 | `POST /sync/push` 支持 context_item、task_context_link；保留 ContextItem sourceTaskId/sourceContextItemIds/contributionState，并允许同 ID ContextItem 幂等补写 metadata |
| S0-4.2 | Sync pull API | ✅ 已完成 | `GET /sync/pull?workspaceId&afterVersion` 返回 ContextItem、TaskContextLink、Artifact metadata 增量 changes；WorkspaceContextPack metadata 进入 Phase 5 |
| S0-4.3 | Sync ack API | ✅ 已完成 | Client 可上报已处理的 serverVersion |
| S0-4.4 | Idempotency | ✅ 已完成 | 相同 clientId + outboxItemId 重试不会重复写入 |
| S0-4.5 | Delete / tombstone 同步 | ✅ 已完成 | 删除用 tombstone 同步，其他成员可收到删除状态 |
| S0-4.6 | Conflict policy | ✅ 已完成 | MVP 以 serverVersion 排序；ContextItem 同 ID push 作为幂等更新，用于补写 artifact 引用；删除仍使用 tombstone |

### 8.3 验收场景

1. 成员 A push task_goal / working_note / decision / agent_output 等 ContextItem。
2. 成员 B pull 后看到这些 ContextItem 及其 sourceTaskId / contributionState。
3. 成员 A 离线重试同一 outbox item，不产生重复数据。
4. 成员 A 删除 TaskContextLink，成员 B pull 后同步删除引用。
5. 增量变更按 serverVersion 排序返回；WorkspaceContextPack metadata 拉取进入 Phase 5。

## 9. Server Phase 4.5：Shared Artifact Sync

### 9.1 目标

解决跨电脑和 Server System Agent 读取问题：把本地 LocalContextLink 对应的文件材料上传为 Server Shared Artifact。

### 9.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-4.5.1 | SharedContextArtifact schema | ✅ 已完成 | 表字段包含 contextItemId、artifactType、storageKey、hash、mimeType、status |
| S0-4.5.2 | Local artifact store | ✅ 已完成 | dev 环境把文件保存到 `server/.data/artifacts`，可通过 `SPLITSPACE_ARTIFACT_ROOT` 配置 |
| S0-4.5.3 | Init upload API | ✅ 已完成 | `POST /workspaces/:workspaceId/artifacts/init-upload` 创建 pending artifact |
| S0-4.5.4 | Upload content API | ✅ 已完成 | `PUT /workspaces/:workspaceId/artifacts/:artifactId/content` 支持上传原始文件内容并校验 size/hash |
| S0-4.5.5 | Complete upload API | ✅ 已完成 | 上传完成后 artifact 状态变为 uploaded |
| S0-4.5.6 | Download artifact API | ✅ 已完成 | 成员可读取 metadata 并下载同 workspace artifact content |
| S0-4.5.7 | Artifact metadata sync | ✅ 已完成 | Sync pull 可返回 `artifact_metadata` 变化 |
| S0-4.5.8 | Artifact stale 标记 | ✅ 已完成 | 新 hash 上传后旧 uploaded artifact 标记 stale，保留旧版本可回溯 |
| S0-4.5.9 | Artifact 安全限制 | ✅ 已完成 | 拦截敏感文件类型、超大文件和未授权 contextItemId |

### 9.3 验收场景

1. 成员 A 为 document ContextItem 上传 artifact。
2. 成员 B 没有原始 sourcePath，但能下载 artifact。
3. Server System Agent 能读取 artifact 内容或 metadata，并用于生成 WorkspaceContextPack。
4. 非成员无法下载 artifact。

## 10. Server Phase 5：Server System Agent 与 Inbox

### 10.1 目标

接入 Server System Agent，让它基于已同步 ContextItem 和 Shared Artifact 生成 WorkspaceContextPack（Summary / Detail / Evidence）、QA、Risk / Pending Decision，并分发到成员 Inbox。

### 10.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-5.1 | Server System Agent adapter | ✅ 已完成 | 已新增 Pi-compatible System Agent adapter；默认本地确定性实现；设置 `SPLITSPACE_SYSTEM_AGENT_RUNTIME=pi` 后可使用 `@earendil-works/pi-agent-core` / `@earendil-works/pi-ai` 调用 |
| S0-5.2 | SystemAgentRun schema | ✅ 已完成 | 记录 inputContextItemIds、inputArtifactIds、outputContextItemId、packType、status、error |
| S0-5.3 | WorkspaceContextPack API | ✅ 已完成 | `POST /workspaces/:id/system-agent/context-pack` 生成 summary/detail/evidence，并写 `workspace_context_pack` ContextItem |
| S0-5.4 | Workspace QA API | ✅ 已完成 | `POST /workspaces/:id/system-agent/qa` 基于 WorkspaceContextPack、ContextItem 和 Artifact 回答问题 |
| S0-5.5 | Risk / Pending Decision | ✅ 已完成 | Server System Agent 可基于 WorkspaceContextPack 生成风险和待决事项 ContextItem / InboxItem |
| S0-5.6 | InboxItem schema | ✅ 已完成 | 支持 unread/read/resolved/dismissed 状态 |
| S0-5.7 | Inbox API | ✅ 已完成 | list/get/update/reply 可用 |
| S0-5.8 | Inbox dispatcher | ✅ 已完成 | 根据 workspace members、source task、priority 分发给成员 |
| S1-5.9 | Context updated job | ⏳ 未开始 | Context 同步后可触发 summary/risk job，P1 可延后 |
| S1-5.10 | Daily focus job | ⏳ 未开始 | 定时生成 daily focus，P1 可延后 |
| S0-5.11 | Context pack pull support | 🟡 部分完成 | Sync pull 可返回 `workspace_context_pack` ContextItem；Client 当前默认注入 Workspace Context，空 / 摘要 / 详细选择仍待 UI 配置 |

### 10.3 验收场景

1. Workspace 中存在多个带 sourceTaskId / contributionState 的 ContextItem 和 artifact。
2. 调用 Server System Agent context-pack API 后生成 `workspace_context_pack` ContextItem。
3. Server 创建 Summary / Risk / Pending Decision InboxItem 并分发给成员。
4. Client Inbox pull 后看到该消息。
5. 用户在 Inbox 中追问 QA，Server 返回回答并保留来源 Context。

### 10.4 本地 Pi Agent 对接测试

默认运行时仍为 `local`，便于无模型凭据时演示。验证真实 Pi Agent 时设置：

```bash
SPLITSPACE_SYSTEM_AGENT_RUNTIME=pi \
SPLITSPACE_SYSTEM_AGENT_PROVIDER=anthropic \
SPLITSPACE_SYSTEM_AGENT_MODEL=claude-3-7-sonnet-20250219 \
ANTHROPIC_API_KEY=... \
npm run server:dev
```

如果使用其他 provider，可通过 `SPLITSPACE_SYSTEM_AGENT_PROVIDER`、`SPLITSPACE_SYSTEM_AGENT_MODEL` 和 `SPLITSPACE_SYSTEM_AGENT_API_KEY_ENV` 指向对应模型与 API Key 环境变量。Pi Agent 只接收 Server 整理后的 ContextItem / Artifact metadata 输入，不开放文件、进程或网络工具。
如需使用代理或兼容网关，可额外设置 `SPLITSPACE_SYSTEM_AGENT_BASE_URL` 覆盖 Pi model 的默认 baseUrl；如果第三方模型名不在 Pi 内置模型表中，使用 `SPLITSPACE_SYSTEM_AGENT_MODEL` 选择协议模板，并用 `SPLITSPACE_SYSTEM_AGENT_MODEL_ID` 覆盖实际发送给网关的模型名。

## 11. Server Phase 6：测试、部署与硬化

### 11.1 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| S0-6.1 | API unit tests | ✅ 已完成 | `npm run server:test` 覆盖 Auth、Workspace、Context、Sync、Artifact、Inbox 基础路径 |
| S0-6.2 | Sync integration tests | ✅ 已完成 | `npm run server:test` 覆盖 push/pull/idempotency/ack 与失败校验 |
| S0-6.3 | Artifact tests | ✅ 已完成 | `npm run server:test` 覆盖 upload/download/hash/security reject |
| S0-6.4 | Server System Agent contract tests | ✅ 已完成 | `npm run server:test` 在 local System Agent 下验证 WorkspaceContextPack、Inbox、QA 回复输出 |
| S0-6.5 | Client-server smoke test | ✅ 已完成 | `npm run server:smoke` 跑通 ContextItem → artifact upload → WorkspaceContextPack → Inbox → QA |
| S0-6.6 | Local dev seed | ✅ 已完成 | `npm run server:seed` 生成测试用户、workspace、context、artifact、context pack、inbox 数据 |
| S0-6.7 | Deployment docs | ✅ 已完成 | README 已说明本地启动、环境变量、Server 测试、Electron smoke、MVP smoke、seed 命令 |

## 12. 推荐实现顺序

### 12.1 最近三步

1. **Server API skeleton + Admin Web skeleton + DB schema**：先让前后端分离结构可启动、可测试、可持久化。
2. **Context Sync API**：先跑通 ContextItem / TaskContextLink 的 push/pull。
3. **Shared Artifact + WorkspaceContextPack + Inbox**：再接文件共享、服务端上下文整理和 Inbox 分发。

### 12.2 不建议立即投入

| 方向 | 原因 | 建议时机 |
|---|---|---|
| 完整企业组织/审批 | 会拉偏 MVP，削弱 Context 验证主线 | ContextItem / WorkspaceContextPack 团队共享验证后 |
| 向量数据库 | 当前阶段先用 Artifact 和 Context metadata 解决可访问性 | Parser / Index 稳定后 |
| 实时协同编辑 | 与 MVP 的 append-only Context 冲突处理方向不同 | Document Workspace 成熟后 |
| Server 端 Runtime 执行代码 | 安全和隔离成本高 | 后续 Agent Platform 阶段 |
| 外部 IM 通知 | Inbox 先验证价值 | Inbox 使用频率稳定后 |

## 13. Server MVP 成功标准

1. **团队共享成立**：两个 Client 能通过 Server 看到同一批 ContextItem 与最新 WorkspaceContextPack。
2. **跨电脑文档可读**：没有本地 sourcePath 的成员也能通过 Shared Artifact 读取 Context 文档。
3. **Server System Agent 有真实输入**：Server System Agent 基于 ContextItem Store 和 Artifact Store 生成 WorkspaceContextPack / Summary，而不是 fixture。
4. **Inbox 成为分发入口**：Server System Agent 输出和 WorkspaceContextPack 摘要能进入成员 Inbox，并支持状态回写和来源跳转。
5. **权限边界清晰**：非成员无法读 Context、Artifact、Inbox；Server 不依赖本地绝对路径。

## 14. 第一期开工 Backlog

| 优先级 | Backlog | 当前状态 | 说明 |
|---|---|---|---|
| P0 | Server API skeleton | ⏳ 未开始 | `server/api` TypeScript 工程、HTTP app、health check |
| P0 | Server Admin Web skeleton | ⏳ 未开始 | `server/admin-web` React + TypeScript + Vite 工程、API health 页面 |
| P0 | DB schema | ⏳ 未开始 | users、workspaces、members、context_items、task_context_links、artifacts、inbox |
| P0 | Dev auth | ⏳ 未开始 | MVP 先用 dev login / bearer token |
| P0 | Workspace API | ⏳ 未开始 | Client 远端 workspace 映射 |
| P0 | ContextItem API | ⏳ 未开始 | append-only Context Store |
| P0 | TaskContextLink API | ⏳ 未开始 | Task Context 与 Workspace Context 分层 |
| P0 | Sync push/pull | ⏳ 未开始 | Client SyncService 对接核心 |
| P0 | Artifact upload/download | ⏳ 未开始 | Shared Artifact Sync 核心 |
| P0 | Server System Agent workspace context API | ⏳ 未开始 | 基于 ContextItem + Artifact 生成 WorkspaceContextPack / Summary / QA |
| P0 | Inbox API | ⏳ 未开始 | Server System Agent 输出分发入口 |
| P1 | Context updated job | ⏳ 未开始 | 可先手动触发，后续自动化 |
| P1 | Daily focus job | ⏳ 未开始 | 可延后 |
| P1 | Parser / extracted_text | ⏳ 未开始 | Artifact 可访问后再做 |

## 15. 最终交付清单

第一期 Server 交付完成时，应具备：

- `server/` 可独立启动。
- `server/api` 和 `server/admin-web` 前后端分离，可分别启动与构建。
- Client 可登录 dev user。
- Client 可创建/绑定远端 Workspace。
- Client 可 push/pull ContextItem 与 TaskContextLink。
- Client 可上传/下载 Shared Artifact。
- Server System Agent 可基于 ContextItem + Shared Artifact 生成 WorkspaceContextPack / Summary / QA。
- Inbox 可接收、查询、更新、追问 Server System Agent 输出。
- 有最小测试覆盖和本地演示脚本。
