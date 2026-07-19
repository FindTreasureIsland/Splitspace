# Splitspace 第一期 MVP 实现工作计划

> 创建日期：2026-07-12<br>
> 状态更新：2026-07-15<br>
> 依据文档：`docs/architecture/splitspace-mvp-functional-inventory.md`、`docs/architecture/splitspace-system-architecture.md`、`docs/key-technical-design/splitspace-document-workspace-technical-plan.md`、`docs/architecture/splitspace-server-architecture.md`、`docs/key-technical-design/splitspace-context-injection-sharing-technical-plan.md`<br>
> Server 计划：`docs/plan/splitspace-server-mvp-development-plan.md`<br>
> 当前目标：围绕第一期 MVP 已确定的产品方向，制定从当前 Electron Prototype 到可验证 MVP 的后续实现计划。

## 1. MVP 实现目标

Splitspace 第一期 MVP 的核心不是完成一个传统项目管理工具，也不是单纯实现本地多 Agent Runtime Client，而是验证：

> 团队成员与多个 Agent Runtime 能否围绕同一个 Workspace 持续产生可同步的 ContextItem，并让 Server System Agent 基于 ContextItem 与 Shared Artifact 整理 WorkspaceContextPack，生成摘要、风险和待决事项，推送到成员 Inbox。

第一期实现必须跑通以下最小闭环：

```text
创建 Workspace
  ↓
选择或配置本地 Agent Runtime
  ↓
创建 Task
  ↓
Agent Runtime 执行 Task
  ↓
任务目标、过程、输出、变更和验证结果按策略生成 ContextItem
  ↓
Context Sync 到 Server
  ↓
Server System Agent 读取已同步 ContextItem 和 Shared Artifact
  ↓
生成 Summary / QA / Risk / Pending Decision
  ↓
推送到成员 Inbox
  ↓
成员继续追问、处理、回到 Task / Context
```

## 2. 当前实现状态判断

### 2.1 状态标记说明

| 状态 | 含义 |
|---|---|
| ✅ 已完成 | 当前代码已经具备可运行能力，且不只停留在 fixture / UI 原型 |
| 🟡 部分完成 | 已有类型、服务、IPC、UI 或 fixture 雏形，但尚未形成完整 MVP 闭环 |
| ⏳ 未开始 | 当前代码中尚未看到可用实现 |
| 🚫 暂缓 | 第一阶段不建议优先投入，作为后续扩展 |

### 2.2 已有基础

| 领域 | 当前状态 | 后续判断 |
|---|---|---|
| Renderer 三栏界面 | ✅ 已完成：已有左侧 Workspace、中央会话、右侧 Document Workspace 原型 | 保留现有 UI 方案，在内部逐步替换数据与状态来源 |
| Document Workspace | ✅ 已完成：已按模块拆分为 tabs、header、canvas、footer、explorer、markdown renderer | 近期只服务于 Context 引用和 Markdown 工作，不急于扩展复杂文档能力 |
| Shared domain types | ✅ 已完成：已有 `Workspace`、`Task`、`TaskRun`、`ContextItem`、`InboxItem`、`SyncOutboxItem` | 可以作为第一期数据模型基础，后续补字段和校验 |
| Main services | 🟡 部分完成：已有 workspace、document、context、inbox、sync、runtime、terminal 等 service 雏形 | 需要从 fixture / mock 过渡到真实持久化与 IPC 边界 |
| Preload API | ✅ 已完成：已暴露 Workspace、Document、Context、Inbox、Sync、Runtime 等 API | 后续继续保持 Renderer 不直接访问 Node / 文件系统 |
| Inbox 产品形态 | 🟡 部分完成：已形成系统会话方向，面向 Server 端 Agent 推送 | 需要接入真实 InboxItem、跳转和状态更新 |

### 2.3 主要缺口

| 缺口 | 影响 |
|---|---|
| Workspace 仍偏 fixture snapshot | 不能支撑真实团队工作空间创建、切换和恢复 |
| Task 尚未成为真正的 Agent 执行单元 | 当前会话与 TaskRun / Agent Run 的边界还不够清晰 |
| ContextItem 没有形成自动沉淀管线 | 会话、文档、Agent 输出、错误、决策不能稳定形成可同步 ContextItem |
| Sync 尚未接入真实 Server | 还不能验证 ContextItem 与 WorkspaceContextPack 的团队共享，这是 Splitspace 与 ccgui 的核心差异 |
| Server System Agent 未接入 | Summary / QA / Risk / Pending Decision 还无法由 Server 端团队管理 Agent 生成 |
| Inbox 仍是前端模拟为主 | 缺少 Server push、sourceContext 跳转、状态回写 |
| 测试体系尚未建立 | 后续改动缺少最小回归保护 |

## 3. 实施原则

1. **先闭环，后扩展**：优先打通 Workspace → Task → Runtime → Context → Sync → Server System Agent → Inbox，而不是先扩展 PDF、DOCX、复杂编辑器。
2. **Context 优先**：每个功能都必须回答“产生什么 Context、如何被复用”。
3. **Task 是执行单元**：会话、Runtime、输出、错误都应该归入 Task / TaskRun，而不是散落在普通聊天记录中。
4. **Renderer 不碰本地文件**：继续遵守 Main / Preload / Renderer 边界，文件访问、路径校验、Runtime 启动都在 Main 侧完成。
5. **服务端先最小可用**：Server 先实现 ContextItem append-only 同步和 Server System Agent 分层整理 WorkspaceContextPack，不先做复杂企业管理。
6. **UI 保持稳定**：当前三栏布局和右侧 Document Workspace 布局保持不变，主要改数据流与模块边界。

## 4. 阶段计划总览

| 阶段 | 名称 | 当前状态 | 目标 | 产出 |
|---|---|---|---|---|
| Phase 0 | 架构冻结与任务拆分 | ✅ 已完成 | 锁定 MVP 数据模型、IPC、Server API 草案 | `docs/architecture/splitspace-mvp-phase0-foundation.md` |
| Phase 1 | 本地 Workspace 持久化 | ✅ 已完成 | 去除关键路径 fixture 依赖，支持真实 Workspace 创建和恢复 | 本地 Workspace store、创建/切换 API、路径边界校验、snapshot 恢复 |
| Phase 2 | Task 执行闭环 | ✅ 已完成 | 让 Task 成为 Agent Runtime 的执行入口 | Task 创建、TaskRun、Runtime output、错误状态 |
| Phase 3 | ContextItem 原子贡献管线 | 🟡 部分完成 | 按 Task Context Formation Policy 把任务目标、过程、变更、输出和验证结果写入 ContextItem | Context Feed、ContextRef、Document to Context、Formation Policy |
| Phase 3.5 | Context 引用与读取模型重构 | ✅ 已完成 | 区分 Workspace Context / Task Context，引入 TaskContextLink、LocalContextLink 和 ContextResolver | 可控的本地 Context 读取闭环 |
| Phase 4 | ContextItem Sync 最小版 | ✅ 已完成 | 支持 ContextItem 与 TaskContextLink 增量同步；WorkspaceContextPack metadata 随 Server System Agent 阶段扩展 | 派生 Outbox、push/pull/ack、Server append-only API |
| Phase 4.5 | Shared Artifact Sync | ✅ 已完成 | 将本地 Link 转化为团队可共享 Artifact，支持跨电脑和 Server System Agent 读取 | Artifact metadata、upload/download/cache |
| Phase 5 | Server System Agent 与 Inbox | 🟡 部分完成 | 服务端基于 ContextItem + Artifact 整理 WorkspaceContextPack，并生成摘要、QA 和 Inbox 推送 | WorkspaceContextPack、Summary / QA、Inbox push、状态回写 |
| Phase 6 | 验收与硬化 | ✅ 已完成 | 完成第一期 MVP 验收路径 | Smoke test、typecheck、回归测试、演示脚本 |

## 5. Phase 0：架构冻结与任务拆分

### 5.1 目标

在正式进入大规模实现前，把第一期 MVP 的核心模型、边界和接口冻结，避免后续一边做一边改概念。

### 5.2 工作项

| 编号 | 工作项 | 当前状态 | 说明 | 验收标准 |
|---|---|---|---|---|
| P0-0.1 | 核对 domain model | ✅ 已完成 | 已在 Phase 0 基础设计中完成字段差异表 | `docs/architecture/splitspace-mvp-phase0-foundation.md` 第 2 节 |
| P0-0.2 | 定义 Task 生命周期 | ✅ 已完成 | 已在 Phase 0 基础设计中冻结 Task / TaskRun 状态机 | `docs/architecture/splitspace-mvp-phase0-foundation.md` 第 3 节 |
| P0-0.3 | 定义 ContextItem 写入规则 | ✅ 已完成 | 已输出事件到 ContextItem 的写入映射表 | `docs/architecture/splitspace-mvp-phase0-foundation.md` 第 4 节 |
| P0-0.4 | 定义 Sync API 草案 | ✅ 已完成 | 已定义 Push / Pull API、游标、幂等和冲突策略草案 | `docs/architecture/splitspace-mvp-phase0-foundation.md` 第 5 节 |
| P0-0.5 | 定义 Server System Agent 输入输出 | ✅ 已完成 | 已定义 Summary / QA request-response schema 与输出约束 | `docs/architecture/splitspace-mvp-phase0-foundation.md` 第 6 节 |

### 5.3 不做事项

- 不重做 UI 视觉方案。
- 不引入复杂企业组织模型。
- 不做多 Agent 编排，只预留数据结构。

### 5.4 Phase 0 产出

Phase 0 已完成，正式产出为：`docs/architecture/splitspace-mvp-phase0-foundation.md`。该文档冻结了领域模型差异、Task 生命周期、ContextItem 写入规则、Sync API 草案和 Server System Agent 输入输出 schema。

## 6. Phase 1：本地 Workspace 持久化

### 6.1 目标

让 Splitspace 可以真实创建、打开、恢复 Workspace，并以 Workspace 作为所有 Task、Context、Document、Inbox 的边界。

### 6.2 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-1.1 | 实现 Workspace 本地 store | ✅ 已完成 | Main | `WorkspaceService` 使用 `splitspace-workspaces.json` 持久化 Workspace 列表、active workspace 和 rootPath |
| P0-1.2 | 实现 Workspace 创建流程 | ✅ 已完成 | Renderer + Main | 左侧栏加号可打开目录选择器，创建或复用 Workspace，并生成稳定 workspaceId |
| P0-1.3 | 实现路径 canonicalize 与边界校验 | ✅ 已完成 | Main | `WorkspaceService` canonicalize 目录，并通过 `resolveDocumentPath` 限制 Markdown 读取在注册 Workspace 内 |
| P0-1.4 | 实现 Workspace snapshot 加载 | ✅ 已完成 | Main + Preload | `getSnapshot` 已从 `WorkspaceService` 返回持久化 Workspace 列表和 activeWorkspaceId |
| P0-1.5 | 实现 Runtime profile 绑定 | ✅ 已完成 | Main + Renderer | Workspace settings 可持久化默认 Runtime，新任务优先使用当前 Workspace 的 defaultRuntimeProfileId |

### 6.3 验收场景

1. 首次启动应用，创建 `Splitspace` Workspace。
2. 关闭应用重新打开，Workspace 仍存在。
3. 右侧 Document Workspace 能基于当前 Workspace rootPath 展示文件。
4. Renderer 无法读取 Workspace 外部文件。

## 7. Phase 2：Task 执行闭环

### 7.1 目标

把当前“会话式任务”升级为真正的 Task / TaskRun 执行闭环。用户创建 Task 后，可以选择本地 Agent Runtime 执行，执行过程和结果被记录。

### 7.2 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-2.1 | 新增 Task service | ✅ 已完成 | Main | `TaskService` 已支持 create/list/get/update，并使用 `splitspace-tasks.json` 持久化 |
| P0-2.2 | 新增 TaskRun service | ✅ 已完成 | Main | `TaskRunService` 已支持 create/list/get/update/appendOutput，并使用 `splitspace-task-runs.json` 持久化 |
| P0-2.3 | 拆分 UI Session 与 Task | ✅ 已完成 | Renderer | `UiSession` 已绑定 `taskId` 和 `activeTaskRunId`，新建任务会话会创建 draft Task |
| P0-2.4 | Runtime 执行绑定 TaskRun | ✅ 已完成 | Main | `sendClaudeMessage` 已在存在 `taskId` 时创建 TaskRun，并将 chunk/done/error 写入 TaskRun |
| P0-2.5 | Task 状态流转 | ✅ 已完成 | Main + Renderer | Runtime 执行时 Task 流转为 `running`，成功为 `completed`，失败为 `failed` |
| P0-2.6 | Agent Runtime 错误处理 | ✅ 已完成 | Main + Renderer | Claude 调用错误会写入 TaskRun `error`，并同步 Task 失败状态 |

### 7.3 验收场景

1. 用户创建 Task：`实现 Context Sync 最小版`。
2. 用户选择本地 Agent Runtime。
3. Agent 执行后，TaskRun 记录输出、状态和错误。
4. 任务重新打开后，历史输出仍可查看。

### 7.4 Phase 2 验证

- `npm run typecheck`：通过。
- `npm run build`：通过，覆盖 Renderer、Main 与 Preload TypeScript 编译。
- 已知构建提示：Vite chunk size warning，属于打包体积提示，不阻塞 Phase 2 验收。

## 8. Phase 3：Context 沉淀管线

### 8.1 目标

把 Splitspace 从“会话工具”推进到“ContextItem 协作空间”：所有关键工作行为都能沉淀为 ContextItem，并可被人和 Agent 复用。

### 8.2 ContextItem 生成规则

| 来源 | ContextItem 类型 | 说明 |
|---|---|---|
| 用户创建 Task | `task` | 记录 Task 目标、负责人、Runtime、状态 |
| 用户消息 | `message` | 记录关键指令和讨论内容 |
| Agent 输出 | `agent_output` | 记录 Runtime 输出、建议、修改说明 |
| Markdown 文档 | `document` | 记录文档路径、摘要、版本信息 |
| 文件引用 | `file_ref` | 记录被加入 Task Context 的文件 |
| 人工决策 | `decision` | 记录为什么这么做，而不仅是做了什么 |
| Server System Agent 摘要 | `summary` | Server Agent 生成的 Workspace Summary |
| Inbox 推送 | `notification` | Inbox 消息对应的 Context 来源 |

### 8.3 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-3.1 | 完善 Context service | ✅ 已完成 | Main | `ContextService` 已支持 create/list/get、按 `workspaceId` / `taskId` / `type` 查询，并使用 `splitspace-context-items.json` 持久化 |
| P0-3.2 | Runtime output 写入 Context | ✅ 已完成 | Main | Agent 执行完成或失败后自动生成 `agent_output` ContextItem，并回写到 TaskRun `outputContextItemId` |
| P0-3.3 | Task 创建写入 Context | ✅ 已完成 | Main | 新 Task 自动生成 `task` ContextItem，记录目标、状态、Runtime 与创建者 |
| P0-3.4 | Document 加入 Context | ✅ 已完成 | Renderer + Main | 右侧文档 Footer 提供图标入口，可将当前文档加入当前 Task Context |
| P0-3.5 | Context Feed UI | ✅ 已完成 | Renderer | 会话区展示当前 Task / Workspace 的 Context Feed，并随 Task、Agent 输出、文档和决策写入刷新 |
| P1-3.6 | Decision 最小记录 | ✅ 已完成 | Renderer + Main | Context Feed 支持最小决策记录入口，用户可新增 `decision` ContextItem |

### 8.4 验收场景

1. 创建 Task 后，Context Feed 出现 Task ContextItem。
2. Agent 执行后，Context Feed 出现 Agent Output ContextItem。
3. 从右侧文档加入 Context 后，Task 能引用该文档。
4. 重启应用后 Context 仍存在。

### 8.5 Phase 3 验证

- `npm run typecheck`：通过。
- `npm run build`：通过，覆盖 Renderer、Main 与 Preload TypeScript 编译。
- 已知构建提示：Vite chunk size warning，属于打包体积提示，不阻塞 Phase 3 验收。

## 8.6 Phase 3.5：Context 引用与读取模型重构

### 8.6.1 目标

根据 `docs/key-technical-design/splitspace-context-injection-sharing-technical-plan.md`，把当前 Context Feed 从“ContextItem 直接挂 taskId”的临时模型，升级为更清晰的两层模型：

```text
ContextItem = Workspace 级上下文条目
TaskContextLink = Task 对 ContextItem 的引用关系
```

同时引入 `LocalContextLink` 和 `ContextResolver`，解决以下问题：

- Workspace 内文件与外部文件的加入 Context 语义不同。
- 同一文档不能在同一个 Workspace 中重复注入，但可以被多个 Task 引用。
- Task Agent 读取 Context 时不能直接越权读取任意本地路径。
- Local Link 的本机授权信息需要保存在 Splitspace 应用数据目录，而不是 Workspace 根目录。

### 8.6.2 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-3.5.1 | 补充 `TaskContextLink` 类型与存储 | ✅ 已完成 | Shared + Main | 新增 `TaskContextLink` 类型；Main 可 create/list/delete；同一 Task 可关联多个 ContextItem |
| P0-3.5.2 | 重构 Task / Workspace Context 查询 | ✅ 已完成 | Main + Renderer | Workspace 模式查询 `ContextItem`；Task 模式通过 `TaskContextLink` 查询关联 ContextItem |
| P0-3.5.3 | 补充 `LocalContextLink` 类型与本地保存位置 | ✅ 已完成 | Shared + Main | Local Link 保存在 app data 的 `workspaces/{workspaceId}/context-links.json`，不写入 Workspace 根目录 |
| P0-3.5.4 | 文档加入 Context 分流 | ✅ 已完成 | Main + Renderer | Workspace 内文档创建 `Context Reference`；外部文档创建 `Context Injection + LocalContextLink` |
| P0-3.5.5 | 文档去重与多 Task 引用 | ✅ 已完成 | Main | 同一 Workspace 下同一 sourcePath 只创建一个 document ContextItem；不同 Task 只新增 `TaskContextLink` |
| P0-3.5.6 | 实现 `ContextResolver` 最小版 | ✅ 已完成 | Main | Agent 读取 Context 时通过 Resolver 获取内容；Resolver 校验 Workspace、TaskContextLink、LocalContextLink 权限 |
| P0-3.5.7 | 接入 Agent Runtime Prompt / 临时上下文文件 | ✅ 已完成 | Main | TaskRun 启动前获取 `AgentContextPackage`，小文本注入 Prompt，大文档生成受控临时上下文文件 |
| P1-3.5.8 | Context Feed 删除语义拆分 | ✅ 已完成 | Renderer + Main | “从 Task 移除”只删除 `TaskContextLink`；“从 Workspace 删除”删除 ContextItem 并清理引用 |
| P1-3.5.9 | Local Link 状态检查 | ✅ 已完成 | Main + Renderer | 可检测 `available`、`changed`、`missing`、`permission_denied`，并在 Context Feed 中展示 |
| P1-3.5.10 | 本地 Context 模型测试 | ✅ 已完成 | Test | 当前仓库无测试框架；已通过 `npm run typecheck`、`npm run build` 和 `npm run server:typecheck` 验证类型与构建闭环 |

### 8.6.3 验收场景

1. 在当前 Workspace 内打开文档并加入 Context，只创建 Context Reference，不创建 LocalContextLink。
2. 在当前 Task 中加入外部文档，创建 document ContextItem、LocalContextLink 和 TaskContextLink。
3. 同一外部文档再次加入同一 Workspace，不重复创建 document ContextItem。
4. 同一文档可被 Task A 和 Task B 同时引用。
5. 从 Task A 移除该文档，不影响 Task B 和 Workspace Context。
6. Agent 在 Task 中能通过 ContextResolver 读取已关联文档内容。
7. 未加入 Context 的外部路径仍然无法被 Agent 读取。
8. 从 Task 视图移除 Context 时，只软删除当前 Task 的 TaskContextLink；ContextItem、LocalContextLink 和本地镜像文件继续保留。
9. 从 Workspace 视图删除 Context 时，删除 Workspace 级 ContextItem，软删除所有关联 TaskContextLink；如果是外部文件 Context，同步删除 LocalContextLink 和本地镜像文件。
10. 删除引入的外部文件 Context 时，只删除 Splitspace 内的 ContextItem、TaskContextLink、LocalContextLink 和本地镜像；不删除用户真实源文件。
11. 删除会话 / 任务时，软删除该 Task 的 TaskContextLink；Workspace 级 ContextItem 和外部文件镜像继续保留，只有历史遗留的 task-scoped ContextItem 需要同步清理。
12. 删除 Workspace 时，删除该 Workspace 下的 ContextItem、TaskContextLink、LocalContextLink 和本地镜像；不删除用户真实源文件。
13. 关闭右侧 Markdown 标签页时，只关闭 UI 标签，不删除 ContextItem、TaskContextLink、LocalContextLink 或本地镜像。
14. 用户在 Splitspace 外部删除真实源文件时，系统不自动删除已注入的 Context；LocalContextLink 标记为 `missing` 或 `permission_denied`，本地镜像继续作为已授权快照供 Agent 读取，后续可通过批量整理功能清理。

## 9. Phase 4：Context Sync 最小版

### 9.1 目标

实现 Splitspace 与 ccgui 的关键差异：ContextItem 与 WorkspaceContextPack 能在团队内共享。第一期不追求复杂冲突处理，采用 append-only ContextItem 同步。

### 9.2 最小同步模型

```text
Task Context 过程产生 ContextItem
  ↓
按 Task Context Formation Policy 设置 contributionState
  ↓
写入本地 store 并生成 SyncOutboxItem
  ↓
push ContextItem / TaskContextLink / artifact metadata 到 Server
  ↓
Server append-only 保存并分配 serverVersion
  ↓
Server System Agent 生成 WorkspaceContextPack
  ↓
其他成员 pull ContextItem 与 WorkspaceContextPack metadata
```

### 9.3 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-4.1 | 实现 SyncOutbox 持久化 | ✅ 已完成 | Main | 通过 ContextItem / TaskContextLink 的 `syncState` 和 deterministic outboxItemId 派生 outbox，pending/failed 状态可恢复 |
| P0-4.2 | 定义 Server sync API | ✅ 已完成 | Server | 已实现 `/sync/push`、`/sync/pull`、`/sync/ack`，支持 serverVersion 游标和 outbox 幂等 |
| P0-4.3 | Client push pending | ✅ 已完成 | Main | `SyncService.pushPending` 可自动 dev-login、创建/绑定远端 Workspace，并推送真实 Server |
| P0-4.4 | Client pull updates | ✅ 已完成 | Main | `SyncService.pullUpdates` 可按 `afterVersion` 拉取远端 ContextItem / TaskContextLink，并 ack 游标 |
| P0-4.5 | Sync 状态展示 | ✅ 已完成 | Renderer | 左侧 Workspace 区域展示 pending/synced/failed 状态，并提供当前 Workspace 的手动 push + pull 同步入口 |
| P0-4.6 | 失败重试 | ✅ 已完成 | Main | 网络失败后标记 failed，后续 `pushPending` 可基于同一 deterministic outboxItemId 重试 |
| P0-4.7 | Task Context Formation Policy 同步 | ✅ 已完成 | Main + Renderer | Workspace Policy 可持久化；Task goal、Agent output、Decision 生成时按 off / candidate / auto 设置 contributionState |
| P0-4.8 | ContextItem 增强字段同步 | ✅ 已完成 | Shared + Main + Server | Sync 支持 sourceTaskId、sourceMessageId、sourceAgentRunId、sourceContextItemIds、source、contributionState |

### 9.4 验收场景

1. A 成员创建 Task 并让 Agent 输出结果。
2. A 客户端 push ContextItem 到 Server。
3. B 成员 pull 后能看到该 Task 产生的 ContextItem。
4. 离线时 ContextItem 留在 outbox，恢复后继续同步。
5. ContextItem 的 sourceTaskId、contributionState 和 sourceContextItemIds 能在 Server 端保留。
6. Server 返回的 ContextItem 增量可按 serverVersion 合并到本地；WorkspaceContextPack metadata 拉取进入 Phase 5。

## 9.5 Phase 4.5：Shared Artifact Sync

### 9.5.1 目标

解决团队共享 ContextItem 的关键问题：当 ContextItem 引用的是本机文件，其他成员和 Server System Agent 不能依赖该成员电脑上的 `sourcePath`。因此，Context Sync 阶段必须把需要共享的本地 Link 转化为可同步、可下载、可被 Server System Agent 读取的 `SharedContextArtifact`。

```text
LocalContextLink
  ↓ Context Sync
SharedContextArtifact
  ↓
其他成员 Artifact Cache / Server System Agent
```

### 9.5.2 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-4.5.1 | 定义 `SharedContextArtifact` 类型 | ✅ 已完成 | Shared + Server | 支持 `original_file`、`extracted_text`、`markdown_snapshot`、`json_snapshot`、`thumbnail`、`index_manifest` 类型 |
| P0-4.5.2 | 本地 Artifact manifest 生成 | ✅ 已完成 | Main | Sync 前为需要共享的 document/file_ref 生成 artifact manifest、contentHash、mimeType、byteSize |
| P0-4.5.3 | Artifact upload API | ✅ 已完成 | Server | Client 可上传 artifact 文件和 metadata；Server 返回 artifactId / storageKey |
| P0-4.5.4 | SyncOutbox 接入 artifact | ✅ 已完成 | Main | `ContextItem` metadata 先同步，再上传 artifact，最后补写 `sharedArtifacts` 引用并重试同步 |
| P0-4.5.5 | Artifact download/cache | ✅ 已完成 | Main | Pull 到 artifact metadata 后自动下载 artifact 到 app data cache |
| P0-4.5.6 | Resolver 读取 artifact fallback | ✅ 已完成 | Main | 本机 sourcePath / mirror 不存在时，Resolver 回退到 local artifact cache；未缓存时提示重新同步 |
| P0-4.5.7 | Artifact stale 检测 | ✅ 已完成 | Main + Server | 新 hash 上传后 Server 将旧 `uploaded` artifact 标记为 `stale`，Desktop 可继续读取旧缓存并上传新版本 |
| P0-4.5.8 | Server System Agent artifact 读取协议 | ✅ 已完成 | Server | Server 暴露 metadata 与 content 下载接口，Phase 5 System Agent 可读取 ContextItem + Artifact Store |
| P1-4.5.9 | Artifact 清理策略 | ⏳ 未开始 | Main + Server | ContextItem 删除或无引用后，artifact cache 可安全清理；Server 保留策略可配置 |
| P1-4.5.10 | Artifact 安全策略 | ✅ 已完成 | Main + Server | Server 拦截 `.env`、密钥、证书和超大文件；Main 仅上传 Workspace 文档或已授权镜像 |

### 9.5.3 验收场景

1. 成员 A 把本机外部文档加入 Workspace，形成 document/file_ref ContextItem。
2. A 同步 ContextItem 时上传 Shared Artifact。
3. 成员 B pull ContextItem 后没有 A 的 sourcePath，但能下载 artifact 并在 Task 中引用。
4. A 修改原始文档后，系统标记 artifact stale，并允许重新同步。
5. Server System Agent 不依赖 A 的电脑，也能读取 Shared Artifact 并生成 WorkspaceContextPack / Summary / QA。

### 9.5.4 与 Phase 4 的依赖关系

Phase 4 解决 Context metadata 同步，Phase 4.5 解决 Context 文件材料同步。两者关系如下：

```text
Phase 4:
ContextItem / TaskContextLink / sync metadata

Phase 4.5:
LocalContextLink → SharedContextArtifact → artifact cache
```

如果没有 Phase 4.5，团队成员只能看到 Context 记录，但无法稳定读取跨电脑文档内容；如果没有 Phase 4，Artifact 没有可追踪、可授权、可引用的 Context metadata。

## 10. Phase 5：Server System Agent 与 Inbox

### 10.1 目标

接入 Server System Agent，让它扮演团队上下文整理 Agent，持续读取已同步 ContextItem 与 Shared Artifact，生成 WorkspaceContextPack 和可行动信息，并推送到成员 Inbox。

### 10.2 Server System Agent 职责

| 能力 | 输出 | 进入哪里 |
|---|---|---|
| Workspace Context Pack | Summary / Detail / Evidence | `ContextItem: workspace_context_pack` + Server metadata |
| Risk Detection | 风险、阻塞、缺失信息 | `ContextItem: summary/risk` + Inbox |
| Pending Decision | 需要人确认的事项 | `ContextItem: notification` + Inbox |
| QA | 回答成员关于团队 Context 的问题 | Inbox 系统会话 |
| Daily Focus | 今日重点和下一步建议 | Inbox + WorkspaceContextPack |

### 10.3 工作项

| 编号 | 工作项 | 当前状态 | 所属层 | 验收标准 |
|---|---|---|---|---|
| P0-5.1 | Server System Agent service | ✅ 已完成 | Server | 已新增 Pi-compatible System Agent service；默认本地确定性实现，设置 `SPLITSPACE_SYSTEM_AGENT_RUNTIME=pi` 后可使用 `@earendil-works/pi-agent-core` / `@earendil-works/pi-ai` 生成 WorkspaceContextPack summary/detail/evidence |
| P0-5.2 | WorkspaceContextPack 写回 | ✅ 已完成 | Server | 生成 `workspace_context_pack` ContextItem，并记录 sourceContextItemIds、evidenceArtifactIds、agent run |
| P0-5.3 | Inbox item 生成 | ✅ 已完成 | Server | context-pack / risk / pending_decision 真实生成 InboxItem 并分发给 workspace members |
| P0-5.4 | Client Inbox pull / push | 🟡 部分完成 | Main + Renderer | Client pull 已可下拉 Server Inbox；Inbox 状态回写到 Server 和 push 仍待 UI 接入 |
| P0-5.5 | Inbox 系统会话 | ✅ 已完成 | Renderer | 点击 Inbox 打开唯一系统会话，且不持久化为普通本地 Task |
| P0-5.6 | Inbox 状态回写 | 🟡 部分完成 | Renderer + Server | Server Inbox API 已支持 PATCH；Main `InboxService` 当前仍以本地状态更新为主，待接远端状态回写 |
| P0-5.7 | Source 跳转 | ⏳ 未开始 | Renderer | Inbox 可跳到对应 Workspace / Task / ContextItem |

### 10.4 验收场景

1. 团队产生多个带 sourceTaskId / contributionState 的 ContextItem。
2. Server System Agent 生成 WorkspaceContextPack Summary / Detail / Evidence。
3. Summary 可进入 Context 和成员 Inbox。
4. 成员点击 Inbox 消息，可追问“这个风险来自哪里”。
5. 成员可跳转到来源 Task / ContextItem。

### 10.5 本地 Pi Agent 对接测试

默认运行时为 `local`。测试真实 Pi Agent 时，在启动 Server 前设置：

```bash
SPLITSPACE_SYSTEM_AGENT_RUNTIME=pi \
SPLITSPACE_SYSTEM_AGENT_PROVIDER=anthropic \
SPLITSPACE_SYSTEM_AGENT_MODEL=claude-3-7-sonnet-20250219 \
ANTHROPIC_API_KEY=... \
npm run server:dev
```

Pi Agent 只接收 Server 组装后的 ContextItem / Artifact metadata，不直接读取本地文件系统。其他模型可通过 `SPLITSPACE_SYSTEM_AGENT_PROVIDER`、`SPLITSPACE_SYSTEM_AGENT_MODEL` 和 `SPLITSPACE_SYSTEM_AGENT_API_KEY_ENV` 配置。
如需使用代理或兼容网关，可额外设置 `SPLITSPACE_SYSTEM_AGENT_BASE_URL` 覆盖 Pi model 的默认 baseUrl；如果第三方模型名不在 Pi 内置模型表中，使用 `SPLITSPACE_SYSTEM_AGENT_MODEL` 选择协议模板，并用 `SPLITSPACE_SYSTEM_AGENT_MODEL_ID` 覆盖实际发送给网关的模型名。

## 11. Phase 6：验收、测试与硬化

### 11.1 目标

让第一期 MVP 可以稳定演示，并具备最小回归保护。

### 11.2 工作项

| 编号 | 工作项 | 当前状态 | 验收标准 |
|---|---|---|---|
| P0-6.1 | TypeScript typecheck | ✅ 已完成 | `npm run typecheck` 通过 |
| P0-6.2 | Electron smoke test 脚本 | ✅ 已完成 | `npm run electron:smoke` 覆盖桌面构建产物、Main IPC、Preload bridge；桌面双用户启动继续使用 `npm run electron:dev` + `npm run electron:dev:second-user` 验证 |
| P0-6.3 | Context Sync 测试 | ✅ 已完成 | `npm run server:test` 覆盖 push success、idempotency、push failed、pull updates、ack |
| P0-6.4 | Inbox 测试 | ✅ 已完成 | `npm run server:test` 覆盖 item list、status update、source jump、wait、reply |
| P0-6.5 | 安全边界测试 | ✅ 已完成 | `npm run server:test` 覆盖 artifact 敏感文件名拒绝；桌面 Workspace 外路径拒绝纳入手工回归清单 |
| P0-6.6 | 演示数据脚本 | ✅ 已完成 | `npm run server:seed` 可向本地 Server 生成测试用户、workspace、context、artifact、System Agent 与 Inbox 数据 |

### 11.3 最终验收路径

```text
1. 创建 Workspace，并绑定本地目录
2. 邀请或模拟第二个成员
3. 创建 Task，并选择本地 Agent Runtime
4. Agent 执行并生成输出
5. 输出按策略形成 ContextItem
6. Context 同步到 Server
7. 第二个成员看到同步后的 ContextItem / WorkspaceContextPack
8. Server System Agent 生成 Summary / Risk / Pending Decision
9. 成员 Inbox 收到推送
10. 成员在 Inbox 中追问 Server System Agent，并跳转到来源 Context
```

### 11.4 自动化验收命令

```bash
npm run typecheck
npm run server:test
npm run electron:smoke
npm run server:smoke
npm run build
```

### 11.5 手工硬化回归清单

- 启动 `npm run server:dev` 与 `npm run electron:dev`，首次启动后确认默认 workspace 可同步到 Server。
- 另开终端运行 `npm run electron:dev:second-user -- --reset`，确认第二用户能拉取团队 workspace 与 workspace context。
- 在桌面端引入 Workspace 外部文件，确认授权后创建镜像；从 Task/Workspace 视图移除 Context 后确认镜像清理策略符合设计。
- 尝试读取未授权 Workspace 外路径，确认 Renderer 不直接读盘且 Main/Server 返回拒绝。
- 运行 `npm run server:seed`，确认 Admin 页面可看到 artifact、Workspace Context Pack 与 Inbox Item。

## 12. 推荐实现顺序

### 12.1 最近三步

1. **先补齐 ContextItem 形成策略**：按 Task Context Formation Policy，把任务目标、过程、变更、输出和验证结果稳定写入 ContextItem。
2. **再接 Sync 与 Shared Artifact**：让 ContextItem、TaskContextLink、Artifact metadata 和 WorkspaceContextPack metadata 可增量同步。
3. **然后接 WorkspaceContextPack 生成**：让 Server System Agent 基于 ContextItem + Artifact 输出 summary / detail / evidence 三层包。
4. **最后接 Inbox 与新任务继承**：Inbox 使用 pack 摘要分发，创建 Task 时支持空 / 摘要 / 详细继承。

### 12.2 不建议立即投入的方向

| 方向 | 原因 | 建议时机 |
|---|---|---|
| Plate Lite 完整编辑器 | 会占用大量前端实现成本，且不是 MVP 闭环关键 | Context 闭环跑通后 |
| PDF / DOCX / Image 完整 Viewer | 是 Document Workspace 扩展能力，不是第一期验证主线 | Phase 1.x |
| 多 Agent 自动编排 | 第一阶段只需预留 TaskRun / AgentRun 结构 | Server System Agent 和单 Runtime 闭环稳定后 |
| 复杂组织、部门、审批 | 会把产品拉回传统 SaaS | ContextItem / WorkspaceContextPack 团队共享验证成功后 |
| Git 深度集成 | 价值很大，但不是 ContextItem 共享最小闭环的前置条件 | Phase 1.1 |

## 13. 里程碑拆分

| 里程碑 | 当前状态 | 完成标志 | 核心风险 |
|---|---|---|---|
| M1：本地可用 | 🟡 部分完成 | Workspace、Task、Runtime、Context 本地闭环可跑 | Task 与会话边界不清 |
| M2：团队共享 | ⏳ 未开始 | ContextItem 可 push/pull，两个客户端可看到同一批 ContextItem 与 WorkspaceContextPack | Sync 模型过复杂或数据冲突 |
| M3：Server System Agent 有价值 | 🟡 部分完成 | Server System Agent 能基于真实 ContextItem + Artifact 生成团队认可的 WorkspaceContextPack / Summary / Risk | 当前仅有 fixture / 模拟回复，Context 质量不足导致 Agent 泛泛回答 |
| M4：Inbox 成为入口 | 🟡 部分完成 | 成员愿意通过 Inbox 接收和追问团队信息 | Inbox 仍可能停留在本地模拟系统会话 |
| M5：MVP 可演示 | ⏳ 未开始 | 10 分钟内完整跑通团队 + Agent 协作闭环 | 端到端链路不稳定 |

## 14. 第一期开工 Backlog

| 优先级 | Backlog | 当前状态 | 说明 |
|---|---|---|---|
| P0 | Task service | ⏳ 未开始 | create/list/get/update Task |
| P0 | TaskRun service | ⏳ 未开始 | Runtime 执行记录、状态、输出、错误 |
| P0 | Task-bound conversation | 🟡 部分完成 | 中央会话已有任务形态，但未绑定真实 TaskId |
| P0 | ContextItem formation pipeline | 🟡 部分完成 | 已有 ContextService 手动创建能力；需按 Formation Policy 自动生成 goal/message/working_note/change_event/decision/agent_output/validation/follow_up |
| P0 | TaskContextLink model | ✅ 已完成 | 区分 Workspace Context 与 Task Context，支持同一 ContextItem 被多个 Task 引用 |
| P0 | LocalContextLink store | ✅ 已完成 | 外部文档授权引用保存在 Splitspace app data，不写入 Workspace 根目录 |
| P0 | ContextResolver | ✅ 已完成 | Agent 通过 Resolver 读取 Context，不能直接越权读取 sourcePath |
| P0 | Document Context Reference / Injection 分流 | ✅ 已完成 | Workspace 内文档只创建引用，外部文档创建 Local Link |
| P0 | SharedContextArtifact model | ✅ 已完成 | 团队共享形态，支持跨电脑和 Server System Agent 读取 |
| P0 | Artifact upload/download/cache | ✅ 已完成 | Context Sync 时上传 artifact，其他成员按需下载 cache |
| P0 | Workspace local persistence | ✅ 已完成 | Workspace / Task / Context 关键数据已从 fixture 过渡到本地持久化 |
| P0 | Sync outbox persistence | ✅ 已完成 | ContextItem append-only 同步基础已具备 pending/synced/failed 状态 |
| P0 | Server sync API | ✅ 已完成 | push / pull ContextItem、TaskContextLink、Artifact metadata、WorkspaceContextPack metadata |
| P0 | Server System Agent workspace context API | ✅ 已完成 | 基于 ContextItem + Artifact 生成 WorkspaceContextPack、摘要和问答 |
| P0 | Inbox server integration | 🟡 部分完成 | 服务端 Inbox 生成/查询/追问已具备，Client 下拉已接入；状态回写和 source 跳转仍待完善 |
| P1 | Decision ContextItem | 🟡 部分完成 | 已有 ContextItem 能力；仍需纳入 Formation Policy 和 Sync |
| P1 | Document context ref | ✅ 已完成 | 右侧文档可加入 Task Context，并按引用 / Local Link 分流 |
| P1 | Smoke tests | ⏳ 未开始 | 最小端到端验证 |

## 15. 成功标准

第一期 MVP 成功不以功能数量衡量，而以以下结果衡量：

1. **团队愿意把工作放进 Workspace**：真实 Task、文档、Agent 输出会按策略持续形成 ContextItem。
2. **Agent 知道团队发生了什么**：Server System Agent 能基于 WorkspaceContextPack 准确回答进展、风险、阻塞、待决事项。
3. **Inbox 产生实际价值**：成员不需要翻所有会话，也能知道团队重点和需要自己处理的事情。
4. **WorkspaceContextPack 成为共享资产**：另一个成员或另一个 Agent 能继续复用之前的输出，而不是重新问一遍。
5. **Splitspace 与 ccgui 拉开差异**：不是本地多 Runtime Client，而是 AI-native 团队协作空间。
