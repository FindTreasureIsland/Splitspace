# Splitspace Context 注入与共享技术方案

> 更新日期：2026-07-15
> 依据：`docs/architecture/splitspace-system-architecture.md`、`docs/key-technical-design/splitspace-document-workspace-technical-plan.md`、Splitspace MVP Phase3 Context Feed 讨论。
> 适用范围：Workspace Context、文档注入、Task 引用 Context、ContextItem 同步、系统 Agent 整理、团队共享 Context、Summary / QA、Inbox 推送、本地 Agent Runtime 上下文访问。

## 1. 背景与目标

Splitspace 的核心差异不是单机多 Agent Runtime Client，而是 **AI-native 团队围绕共享 Workspace Context 协作**。因此，Context 注入和共享机制必须同时满足两个目标：

1. **本地可用**：用户把文档、消息、任务、决策或 Agent 输出加入 Context 后，当前 Workspace 下的 Task 和 Agent 可以立即引用。
2. **团队可共享**：ContextItem、Shared Artifact 和系统 Agent 整理出的 Workspace Context 同步到服务端后，其他成员和 Server System Agent 即使不拥有原始本地路径，也可以访问必要的上下文材料。

本方案不把 MVP 直接建立在向量数据库或全文 RAG 上，而是采用更轻量、可解释、可扩展的三层模型：

```text
Context Item
  ↓
Local Context Link
  ↓
Shared Context Artifact
```

一句话原则：

> **Context 的本地形态是 Link，团队共享形态是 Artifact；Agent 通过受控 Resolver 访问 Context，而不是直接越权读取任意本地路径。**

## 2. 设计原则

1. **Context Item 是统一入口**：文档、消息、任务、决策、Agent 输出、文件引用、摘要和通知都进入统一的 Context Item 模型。
2. **Link 不等于文件系统软链接**：MVP 默认不使用裸 symlink，而是使用 Splitspace 自己管理的授权 `DocumentLink` 元数据。
3. **Artifact 用于团队共享**：跨设备、跨成员、Server System Agent 场景必须依赖可同步的 `SharedArtifact`，不能依赖某台电脑上的 `sourcePath`。
4. **读取走 Resolver**：Renderer 和 Agent Runtime 不直接读取跨 Workspace 文件；所有 Context 文件访问都通过 Main process 或 Server 的 Context Resolver 完成权限校验。
5. **本地优先，服务端增强**：本机有原始文件时优先读取本地源文件；没有原始文件时读取本地 artifact cache；再没有则从 Server 拉取 artifact。
6. **MVP 不做双向文件同步**：加入 Context 不意味着建立可编辑同步文件。Agent 或用户对 Context 副本的修改，必须后续通过显式的 Apply Back 流程回写原文件。
7. **先保证完整可访问，再做智能检索**：第一期先解决“Agent 能安全读到完整上下文”；后续再引入 Parser、Chunk、Embedding、Vector Retrieval。

## 3. 核心概念

### 3.0 Context 的正式定义

在 Splitspace 中，Context 不是“某个目录下的所有文件”，也不是“聊天记录的简单集合”。

正式定义：

> **Context 是在 Workspace 中围绕工作目标持续沉淀的相关信息集合，它来自文件、会话、任务、决策、Agent 输出和系统事件，并通过引用、注入、摘要、同步等方式成为 Agent 可使用的工作记忆。**

更短的产品定义：

> **Context 不是所有资料，而是被用于理解和推进工作的相关信息。**

因此，系统需要区分以下几个概念：

| 概念 | 定义 | 是否自动进入 Agent 上下文 | 是否默认同步给团队 |
|---|---|---:|---:|
| Workspace Files | Workspace 本地目录中可见、可访问的文件集合 | 否 | 否 |
| Context Source | 可能被转化为 Context 的信息来源，包括文件、消息、任务、决策、Agent 输出和系统事件 | 否 | 否 |
| Workspace Context | 由系统 Agent 基于同步到 Server 的 ContextItem、共享文档、决策和团队事件整理出的空间级知识层 | 按继承级别 | 可同步 |
| Task Context | 某个 Task 为完成当前目标而装配的上下文工作包 | 是 | 随 Task / Context 策略同步 |
| Context Item | 由任务、人、Agent 或系统产生的原子上下文贡献项 | 按类型决定 | 可同步 |

关系如下：

```text
Workspace Files / Messages / Agent Outputs / Decisions
  ↓
Context Sources
  ↓ Task 使用 / 用户确认 / 系统捕获
Task Context
  ↓ Task Agent 执行
ContextItem
  ↓ Server System Agent 整理 / 去重 / 分层 / 同步
Workspace Context Summary / Detail / Evidence
  ↓ 新建任务选择继承：空 / 摘要 / 详细
Task Context
  ↓
Agent 使用
```

关键规则：

1. **Workspace 下的所有文档不是自动等于 Context**：它们只是可成为 Context 的材料。
2. **Workspace 内文档不需要跨路径注入**：它已经在 Workspace 访问边界内；加入 Context 时只是创建引用关系。
3. **外部文档才需要 Context Injection**：它需要 Local Context Link、Resolver 授权读取，并在团队同步时生成 Shared Artifact。
4. **加入 Task Context 是显式语义**：表示该信息与当前 Task 有关，并允许当前 Task Agent 在受控范围内使用。
5. **Workspace Context 由系统 Agent 整理**：它不是所有 ContextItem 的直接堆叠，而是系统 Agent 基于同步到 Server 的 ContextItem、共享文档、决策和团队事件生成的分层空间记忆。
6. **Server / Server System Agent 只处理共享 Context**：不会默认处理用户本地目录下的所有文件，只能处理已授权同步的 ContextItem、Artifact 和结构化摘要。

### 3.0.1 Workspace Context、Task Context 与系统 Agent 的关系

Workspace Context 和 Task Context 不是两套彼此割裂的数据，也不应该只是“全局上下文”和“任务过滤器”的关系。更准确地说：

> **Task Context 是某个 Task 的工作包；ContextItem 是 Task 过程中产生的原子上下文贡献项；Workspace Context 是系统 Agent 基于所有已同步 ContextItem、共享文档、决策和团队事件整理出的空间级知识层。**

产品语义可以简化为：

```t
Task Context       = 这个任务要用什么
ContextItem        = 这个任务贡献了什么
Workspace Context  = 这个空间沉淀了什么
```

因此，Workspace Context 不应该由用户手工把所有资料堆出来，也不应该等同于 Workspace 内所有 ContextItem 的集合。它应该由系统 Agent 按预置规则持续整理、压缩、去重、归类和同步。

| 维度 | Task Context | ContextItem | Workspace Context |
|---|---|---|---|
| 回答的问题 | 为了完成这个 Task，Agent 当前应该重点使用什么？ | 这个任务、人、Agent 或系统产生了哪些原子上下文信息？ | 这个 Workspace 当前有哪些被整理后的共享知识？ |
| 生命周期 | 跟 Task 绑定 | 随任务过程持续产生，可同步到 Server | 跟 Workspace 绑定，持续演化 |
| 维护者 | 用户、Task Agent、系统推荐 | 用户、Task Agent、System Agent 都可产生 | Server System Agent 整理 |
| 典型内容 | 核心输入、参考资料、约束、样例、当前消息 | 任务目标、消息、文档引用、工作笔记、变更、决策、输出、验证、后续事项 | 空间摘要、详细主题包、证据链、重要决策和共享 Artifact |
| Agent 使用方式 | 当前 Task Agent 直接使用 | 可被 Task 引用，也可同步后作为 Server System Agent 的整理输入 | 新建 Task 时按“空 / 摘要 / 详细”继承 |

三层工作流如下：

```text
Task Context
  ↓
Task Agent Run
  ↓
ContextItem[]
  ↓
Server System Agent
  ↓
Workspace Context Summary / Detail / Evidence
  ↓
New Task Context Initialization
```

系统实现上仍保留 `ContextItem` 与 `TaskContextLink`，但语义需要调整：

```text
ContextItem         = 原子上下文贡献项，由任务、人、Agent 或系统产生
TaskContextLink     = Task 对 ContextItem 的使用关系
AgentContextPackage = 某次 Agent Run 实际读取 / 注入的上下文包
WorkspaceContextPack = Server System Agent 整理出的空间级上下文包
```

`TaskContextLink` 必须表达“如何使用”而不只是“是否可见”。推荐字段语义如下：

```ts
interface TaskContextLink {
  id: string;
  workspaceId: string;
  taskId: string;
  contextItemId: string;

  role:
    | 'primary'
    | 'reference'
    | 'constraint'
    | 'example'
    | 'output'
    | 'decision';

  source:
    | 'user_attached'
    | 'agent_created'
    | 'system_suggested'
    | 'pi_agent_selected';

  inclusion: 'always' | 'manual' | 'suggested' | 'archived';
  order?: number;
  note?: string;
}
```

其中：

- `primary` 表示当前 Task 的核心输入，Agent 必须优先读取。
- `reference` 表示参考资料，Agent 可按需读取。
- `constraint` 表示架构边界、规范、验收标准等约束。
- `example` 表示参考实现、样例或历史任务。
- `output` 表示当前 Task 产出的结果，可记录为 ContextItem 并参与后续整理。
- `decision` 表示任务过程中形成的决策或结论。

Task 执行过程中，不应把所有原始消息直接污染 Workspace Context，而应把有价值的信息记录为结构化 `ContextItem`。Task 的贡献不是独立实体，而是该 Task 产生的一组 ContextItem：

```text
Task contribution = ContextItem where sourceTaskId = taskId
```

推荐 ContextItem 增强字段：

```ts
interface ContextItem {
  id: string;
  workspaceId: string;
  sourceTaskId?: string;
  sourceMessageId?: string;
  sourceAgentRunId?: string;
  sourceContextItemIds?: string[];

  type:
    | 'task_goal'
    | 'document'
    | 'message'
    | 'working_note'
    | 'change_event'
    | 'decision'
    | 'agent_output'
    | 'validation'
    | 'follow_up'
    | 'summary'
    | 'notification'
    | 'workspace_context_pack';

  source: 'user' | 'agent' | 'system';
  contributionState: 'raw' | 'candidate' | 'accepted' | 'integrated' | 'archived';
  summary: string;
  payload: Record<string, unknown>;
}
```


Server System Agent 基于已同步的 ContextItem 整理 Workspace Context，而不是直接聚合所有 Task 流式消息。完整闭环应为：

```text
成员创建任务
  ↓
Task Agent 使用 Task Context 执行
  ↓
Task 过程产生结构化 ContextItem
  ↓
ContextItem 同步到 Server
  ↓
Server System Agent 整理 Workspace Context
  ↓
成员新建任务时选择 空 / 摘要 / 详细
  ↓
新 Task 继承整理后的空间上下文
```

最终规则：

1. **Task Context 是任务工作包**：装配当前目标真正需要的上下文。
2. **ContextItem 是原子贡献项**：承接 Task 过程中的目标、消息、决策、变更、输出、验证和后续事项。
3. **Workspace Context 是 Server System Agent 整理后的空间级知识层**：不是所有 ContextItem 的直接集合。
4. **Workspace Context 分层存在**：至少包括 Summary、Detail 和 Evidence 三层。
5. **Agent 不默认读取整个 Workspace Context**：新建 Task 必须选择继承级别，或由系统推荐后进入 Task Context。
6. **Task 输出应选择性沉淀**：重要 Agent 输出、决策、摘要和结论记录为 ContextItem；普通中间流式消息不默认沉淀。
7. **Server System Agent 只处理已授权同步的内容**：包括 ContextItem、Shared Artifact 和结构化摘要，不默认读取成员本地原始文件。

### 3.0.2 Workspace Context 分层与任务继承级别

Workspace Context 不是单一文本块，而是系统 Agent 维护的分层上下文。产品上新建任务时先暴露三个继承级别：

| 继承级别 | Task 初始化行为 | 适用场景 |
|---|---|---|
| 空 | 不继承 Workspace Context，只保留用户本次输入和手动添加的 Context | 探索性问题、不希望受空间历史影响 |
| 摘要 | 注入 `WorkspaceContextSummary` | 大多数普通任务，默认推荐 |
| 详细 | 注入 Summary，并按任务目标选择相关 `WorkspaceContextDetail` 包 | 复杂任务、长链路任务、需要继承历史背景 |

内部推荐分层如下：

```text
WorkspaceContextSummary
  = 空间目标、近期进展、关键决策、风险、重要文档索引、未完成事项

WorkspaceContextDetail
  = 按主题 / 模块 / 项目阶段整理的详细上下文包

WorkspaceContextEvidence
  = 原始来源链、ContextItem、Artifact、文档引用和决策依据
```

`Summary` 可以直接进入 Prompt；`Detail` 应由 Resolver 根据任务标题、第一条消息、入口位置和用户选择筛选后进入 Task Context；`Evidence` 默认不直接塞入 Prompt，只在需要追溯、引用或进一步读取时使用。

### 3.0.3 Server System Agent

Workspace Context 的 canonical 版本由 Server System Agent 统一整理。客户端负责把有价值的任务过程信息记录为 `ContextItem` 并同步到 Server；Server System Agent 负责按 Workspace 维度聚合、去重、压缩、归类、分层和生成 `WorkspaceContextPack`。

| 角色 | 输入 | 输出 |
|---|---|---|
| Client / Task Agent | Task Context、用户输入、文档引用、Agent 输出、工作笔记、变更、决策、验证结果 | 结构化 ContextItem、Shared Artifact |
| Server System Agent | 已同步 ContextItem、Shared Artifact、团队决策和事件 | canonical WorkspaceContextSummary / Detail / Evidence |

规则：

1. Task 的贡献不是独立实体，而是该 Task 产生的一组 `ContextItem`。
2. `ContextItem` 同步到 Server 后，才进入 Workspace Context 的统一整理流程。
3. Server System Agent 不读取成员本地 `sourcePath`，只处理已授权同步的 `ContextItem`、Artifact 和摘要。
4. `WorkspaceContextPack` 需要标记 `origin: server`、`version`、`generatedAt` 和来源 `ContextItem`。
5. 如果用户离线，客户端可以继续生成本地 `ContextItem`，待恢复联网后再同步到 Server；离线期间不生成 canonical Workspace Context。

### 3.0.4 产品交互语义

产品上应避免把所有动作都叫“注入”。推荐区分为：

| 用户动作 | 文件位置 | 系统语义 | 数据变化 |
|---|---|---|---|
| 将 Workspace 内文档加入 Context | 当前 Workspace 内 | 添加 Context Reference | 创建或复用 ContextItem，并创建 TaskContextLink |
| 将外部文档加入 Context | 当前 Workspace 外 | Context Injection | 创建 ContextItem、LocalContextLink，并创建 TaskContextLink |
| 从 Task 移除 | 任意 | 取消当前 Task 引用 | 删除 TaskContextLink，不删除 ContextItem |
| 从 Workspace 删除 | 任意 | 删除 Workspace 记忆来源 | 归档 / 删除 ContextItem，并影响所有 Task 引用 |
| Task 过程产生有价值信息 | 任意 | 生成原子贡献项 | 创建对应类型的 ContextItem，作为 Server System Agent 整理输入 |
| 整理 Workspace Context | Server | Server System Agent 分层整理 | 生成 `workspace_context_pack`，包含 Summary / Detail / Evidence |
| 同步 Workspace Context | 任意 | 团队共享 | 同步 ContextItem、Shared Artifact 和系统 Agent 生成的 Context Pack |

### 3.0.5 Task Context Formation Policy

用户可以在系统设置或 Workspace 设置中配置 Task Context 的形成策略，用于控制哪些任务过程信息会被记录为 `ContextItem`，以及这些 `ContextItem` 是候选还是自动进入同步与 Server System Agent 整理流程。

该策略不引入新的核心数据实体，只控制 `ContextItem` 的生成和初始 `contributionState`。

```text
off       → 不创建 ContextItem
candidate → 创建 ContextItem(contributionState = 'candidate')
auto      → 创建 ContextItem(contributionState = 'accepted')
```

推荐配置项：

| 分组 | 内容类型 | 默认策略 |
|---|---|---|
| 基础信息 | 任务目标 | auto |
| 基础信息 | 任务约束和依赖 | auto |
| 基础信息 | 外部文档引用 | auto |
| 基础信息 | 参与角色 | auto |
| 过程信息 | 用户关键消息 | candidate |
| 过程信息 | 任务计划 | candidate |
| 过程信息 | 工作笔记 | candidate |
| 过程信息 | Agent 阶段性输出 | candidate |
| 过程信息 | 工具调用摘要 | off |
| 过程信息 | 错误和阻塞 | candidate |
| 过程信息 | 验证结果 | auto |
| 变更信息 | 需求变更 | candidate |
| 变更信息 | 方案变更 | candidate |
| 变更信息 | 结果变更 | candidate |
| 变更信息 | 验收标准变更 | candidate |
| 成果信息 | 决策 | auto |
| 成果信息 | 最终结果 | auto |
| 成果信息 | 后续事项 | auto |

策略对象草案：

```ts
type ContextFormationMode = 'off' | 'candidate' | 'auto';

interface TaskContextFormationPolicy {
  scope: 'global' | 'workspace';

  taskGoal: ContextFormationMode;
  constraints: ContextFormationMode;
  dependencies: ContextFormationMode;
  externalReferences: ContextFormationMode;
  participants: ContextFormationMode;

  userKeyMessages: ContextFormationMode;
  taskPlan: ContextFormationMode;
  workingNotes: ContextFormationMode;
  agentIntermediateOutputs: ContextFormationMode;
  toolCallSummaries: ContextFormationMode;
  errorsAndBlockers: ContextFormationMode;
  validationResults: ContextFormationMode;

  requirementChanges: ContextFormationMode;
  solutionChanges: ContextFormationMode;
  outputChanges: ContextFormationMode;
  acceptanceChanges: ContextFormationMode;

  decisions: ContextFormationMode;
  finalResult: ContextFormationMode;
  followUps: ContextFormationMode;
}
```

策略层级：

```text
Workspace Policy > Global Policy > System Default
```

产品上可提供预设：

| 预设 | 行为 |
|---|---|
| 极简 | 只自动记录任务目标、决策、最终结果和后续事项 |
| 标准 | 默认策略；重要结论自动沉淀，过程内容先进入候选 |
| 详细 | 更多记录计划、工作笔记、变更和阶段性输出 |
| 自定义 | 用户逐项配置 off / candidate / auto |

边界规则：

1. 普通聊天消息不自动等于 ContextItem，只有符合策略或被用户 / Agent 标记的重要内容才记录。
2. Agent 原始推理链不进入 ContextItem，只记录可协作、可复用的工作思考摘要。
3. 工具完整 stdout / stderr 默认不记录，只可记录摘要、错误原因和验证结果。
4. 敏感信息、临时文件路径、token、密钥和未授权路径不得因策略开启而进入 ContextItem。
5. `candidate` 状态的 ContextItem 可在 UI 中由用户批量确认、归档或删除。

### 3.1 Context Item

`ContextItem` 是上下文记录单元，描述“什么信息被纳入了 Splitspace 的上下文体系”。它不再等同于最终 Workspace Context；最终 Workspace Context 由系统 Agent 基于同步到 Server 的 `ContextItem`、共享 Artifact、决策和团队事件整理生成。

```ts
interface ContextItem {
  id: string;
  workspaceId: string;

  sourceTaskId?: string;
  sourceMessageId?: string;
  sourceAgentRunId?: string;
  sourceContextItemIds?: string[];

  type:
    | 'task_goal'
    | 'document'
    | 'message'
    | 'file_ref'
    | 'working_note'
    | 'change_event'
    | 'decision'
    | 'agent_output'
    | 'validation'
    | 'follow_up'
    | 'summary'
    | 'notification'
    | 'workspace_context_pack';

  source: 'user' | 'agent' | 'system';
  contributionState: 'raw' | 'candidate' | 'accepted' | 'integrated' | 'archived';
  syncState: ContextItemSyncState;

  summary: string;
  payload: Record<string, unknown>;

  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
```

### 3.2 Local Context Link

`LocalContextLink` 是本机可访问原始材料的授权引用。外部文件加入 Workspace Context 后，Splitspace 会在应用数据目录维护一份可同步镜像；Agent 不直接读取 `sourcePath`，只读取受控的 `mirrorPath`。

```ts
interface LocalContextLink {
  id: string;
  contextItemId: string;
  workspaceId: string;

  sourcePath: string;
  sourceWorkspaceId?: string;
  sourceHash?: string;
  sourceUpdatedAt?: string;
  mirrorPath?: string;
  mirrorHash?: string;
  mirrorUpdatedAt?: string;
  grantScope?: 'workspace';
  grantReason?: 'user_added_to_task_context';
  readPolicy?: 'mirror_only';

  status:
    | 'available'
    | 'changed'
    | 'missing'
    | 'permission_denied';

  createdAt: string;
  checkedAt?: string;
}
```

### 3.2.1 Local Link 的本地保存位置

`LocalContextLink` 是本机授权关系，默认不应该写入用户的 Workspace 根目录，也不应该作为 `.splitspace/context/` 下的裸 symlink 保存。推荐由 Splitspace Client 的本地应用数据目录统一管理。

推荐路径：

```text
macOS:
~/Library/Application Support/Splitspace/workspaces/{workspaceId}/context-links.json

Windows:
%APPDATA%/Splitspace/workspaces/{workspaceId}/context-links.json

Linux:
~/.config/Splitspace/workspaces/{workspaceId}/context-links.json
```

如果本地存储升级为 SQLite，则使用同一个应用数据目录下的本地数据库：

```text
~/Library/Application Support/Splitspace/splitspace.local.db

Table: local_context_links
```

推荐 SQLite 表结构：

```sql
CREATE TABLE local_context_links (
  id TEXT PRIMARY KEY,
  context_item_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  source_path TEXT NOT NULL,
  source_workspace_id TEXT,
  source_hash TEXT,
  source_updated_at TEXT,
  mirror_path TEXT,
  mirror_hash TEXT,
  mirror_updated_at TEXT,
  grant_scope TEXT,
  grant_reason TEXT,
  read_policy TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  checked_at TEXT
);

CREATE UNIQUE INDEX idx_local_context_links_workspace_source
ON local_context_links(workspace_id, source_path);
```

这样设计的原因：

1. **不污染用户目录**：不会在每个 Workspace 根目录下生成大量 Splitspace 私有索引文件。
2. **避免误提交 Git**：不会把本机绝对路径、外部文档引用、hash 等信息提交到项目仓库。
3. **保护本地隐私**：`sourcePath` 是本机私有路径，不应该默认进入团队共享 Context。
4. **便于卸载和迁移**：Splitspace 本地状态集中在应用数据目录，便于备份、清理和诊断。
5. **符合安全边界**：Workspace 目录仍然只是用户工作文件；Local Link 是 Splitspace 授权元数据，由 Main process 管理。

Workspace 内是否允许 sidecar 文件：

| 类型 | 是否建议放 Workspace 根目录 | 说明 |
|---|---:|---|
| LocalContextLink | 否 | 含本机绝对路径，属于本机私有授权状态 |
| Context mirror | 否 | 外部文档的本机镜像，默认放应用数据目录，并通过 Claude `--add-dir` 授权读取 |
| Artifact cache | 否 | 团队共享用快照，默认放应用数据目录或服务端对象存储 |
| Workspace public metadata | 可选 | 只保存无敏感信息的 `.splitspace/workspace.json`，用于识别 Workspace |
| Git ignore helper | 可选 | 如果未来确实写入 `.splitspace/`，必须自动加入 `.gitignore` |

Artifact cache 推荐路径：

```text
~/Library/Application Support/Splitspace/workspaces/{workspaceId}/artifacts/{artifactId}/
```

Context mirror 推荐路径：

```text
~/Library/Application Support/Splitspace/workspaces/{workspaceId}/context-mirrors/{contextItemId}/source.md
```

镜像规则：

1. 用户把外部文件加入 Context 时，创建 `LocalContextLink` 并立即生成镜像。
2. 每次 Agent 运行前，Main process 对比 `sourceHash/sourceUpdatedAt`，源文件变化时自动刷新镜像。
3. Claude Code 启动时通过 `--add-dir {mirrorDirectory}` 获得该镜像目录的读取权限。
4. Prompt 只提供 `mirrorPath`，不暴露外部 `sourcePath`，也不暴露 `/var/folders` 临时文件。
5. 如果源文件缺失或无权限，Context Feed 显示 `missing` / `permission_denied`，Resolver 不发送该源路径。

本地目录关系如下：

```text
Workspace Root
  └── 用户真实工作文件

Splitspace App Data
  └── workspaces/{workspaceId}/
      ├── context-links.json 或 local db records
      ├── context-mirrors/
      ├── artifacts/
      └── resolver-cache/
```

最终规则：

> **Local Link 存在 Splitspace 应用数据目录，不存在 Workspace 根目录；Workspace 根目录只作为被引用的工作文件范围。**

### 3.3 Shared Context Artifact

`SharedContextArtifact` 是团队共享形态。它是由本地 Context Link 在同步时生成并上传的文档副本、文本抽取结果或结构化数据包。

```ts
interface SharedContextArtifact {
  id: string;
  contextItemId: string;
  workspaceId: string;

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

  status:
    | 'pending'
    | 'uploaded'
    | 'stale'
    | 'failed'
    | 'deleted';
}
```

### 3.4 Context Resolver

`ContextResolver` 是 Context 读取入口。它负责把一个 Context Item 解析为 Agent 可使用的内容或受控镜像文件。

```text
Context Item
  ↓
Local Link / Local Artifact Cache / Remote Artifact
  ↓
Permission Check
  ↓
Mirror Sync / Content Read / Text Extract / Preview
  ↓
Agent Context Package
```

Renderer、Agent Runtime、Server System Agent 都不应该绕过 Resolver 直接访问 `sourcePath`。

本地 Claude Code 运行时采用方案 A：Resolver 先同步 AppData 中的镜像文件，再把镜像目录加入 `AgentContextPackage.allowedDirectories`。Claude Runtime 使用 `claude --add-dir` 授权这些目录，使 Agent 能完整读取文档内容，同时避免读取原始外部路径。

## 4. 总体架构

```mermaid
flowchart TB
  User["Human User"] --> UI["Renderer: Context Feed / Document Workspace / Composer"]
  UI --> Preload["Preload typed API"]
  Preload --> Main["Main Process"]

  Main --> ContextSvc["Context Service"]
  Main --> LinkSvc["Local Link Service"]
  Main --> ArtifactSvc["Artifact Service"]
  Main --> Resolver["Context Resolver"]
  Main --> SyncOutbox["Context Sync Outbox"]

  LinkSvc --> SourceFile["Local Source File"]
  ArtifactSvc --> LocalCache["Local Artifact Cache"]
  SyncOutbox --> Server["Splitspace Server"]

  Server --> ArtifactStore["Artifact Storage / R2"]
  Server --> ServerContext["Server Context Store"]
  Server --> SystemAgent["Server System Agent"]

  Resolver --> LocalAgent["Local Agent Runtime"]
  ServerContext --> SystemAgent
  ArtifactStore --> SystemAgent
  SystemAgent --> ContextPack["Workspace Context Pack"]
  SystemAgent --> Inbox["Member Inbox"]
```

## 5. 本地文档注入流程

用户在右侧 Document Workspace 中点击“加入 Context”时，系统不直接把文档全文塞进对话 Prompt，也不把副本写入 Workspace 根目录。外部文档会创建 Context Item、Local Link，并在 Splitspace 应用数据目录生成可同步镜像。

```text
用户点击加入 Context
  ↓
Main 校验当前 Workspace 与 sourcePath
  ↓
创建 document 类型 ContextItem
  ↓
创建 LocalContextLink
  ↓
计算 sourceHash / sourceUpdatedAt
  ↓
外部文档同步到 AppData context-mirrors
  ↓
Context Feed 显示该文档
  ↓
当前 Task 可通过 Context Resolver 引用该文档
```

### 5.1 同 Workspace 文档

如果文档位于当前 Workspace root 下：

- Context Item 记录文档引用。
- Resolver 可以在 Workspace 权限范围内读取。
- 同步时仍然需要生成 artifact，供团队成员和 System Agent 使用。

### 5.2 跨 Workspace 或外部路径文档

如果文档不在当前 Workspace root 下：

- 用户必须显式执行“加入 Context”。
- Main process 创建授权 Local Link。
- Main process 在应用数据目录维护 `context-mirrors/{contextItemId}/source.ext`。
- Agent 不直接读取外部路径，只读取 Resolver 提供的镜像文件。
- Claude Runtime 启动时把镜像目录传给 `claude --add-dir`，避免二次请求外部路径读权限。
- Resolver 在每次 Agent 运行前检查源文件 hash/mtime，源文件变化时刷新镜像。
- 同步时生成 Shared Artifact，解决团队成员跨电脑无法访问 `sourcePath` 的问题。

### 5.3 重复加入规则

同一个 Workspace 下，同一个 `sourcePath + contentHash` 不应重复创建多个 Document Context Item。

推荐规则：

```text
workspaceId + normalizedSourcePath = unique document link
```

如果同一文档需要服务多个 Task，不重复创建文档 Context Item，而是创建 Task 与 Context Item 的关联关系。

```ts
interface TaskContextLink {
  id: string;
  workspaceId: string;
  taskId: string;
  contextItemId: string;
  createdBy: string;
  createdAt: string;
}
```

这样可以同时满足：

- Workspace 中不重复注入同一文档。
- 多个 Task 都可以引用同一文档。
- Task Context 通过 `TaskContextLink.role/source/inclusion` 表达使用语义。
- Workspace Context 由系统 Agent 后续基于 ContextItem 和共享 Artifact 整理，而不是直接等同于这些文档引用。

## 6. 团队共享 Context 同步流程

当 Workspace Context 需要同步到服务端时，系统同步的不是“用户手工堆叠的所有上下文”，而是三类对象：

1. **ContextItem**：Task 过程、人、Agent 或系统产出的原子上下文贡献项。
2. **Shared Artifact**：被授权共享的文档、快照或抽取内容。
3. **Workspace Context Pack**：Server System Agent 整理出的 Summary、Detail、Evidence。

其中，Server System Agent 只处理已同步的 ContextItem、Artifact 和结构化摘要，不读取成员本机 `sourcePath`。

```text
Context Sync 启动
  ↓
扫描待同步 ContextItem
  ↓
扫描待同步 document / file_ref ContextItem
  ↓
如存在 Local Link，检查 sourcePath 是否可读
  ↓
生成 / 刷新 Shared Artifact
  ↓
上传 ContextItem metadata 和 Artifact metadata / 内容
  ↓
Server System Agent 按预置规则整理 Workspace Context
  ↓
生成 canonical WorkspaceContextSummary / Detail / Evidence
  ↓
其他成员拉取 Context Pack，并按需下载 Artifact cache
```

### 6.1 Artifact 上传策略

MVP 可以先上传原始文件副本：

```text
artifactType = original_file
```

后续扩展为：

- `extracted_text`：PDF / DOCX / 图片 OCR 后的文本。
- `markdown_snapshot`：Markdown 的当前快照。
- `json_snapshot`：Task / Decision / Agent Output 的结构化快照。
- `thumbnail`：图片、PDF 首页缩略图。
- `index_manifest`：后续用于 chunk / vector index 的 manifest。

### 6.2 Artifact 读取优先级

Agent 或 UI 读取 Context 文档时，Resolver 按以下顺序查找：

```text
1. Local sourcePath
   当前电脑有原始文件，读取最新源文件。

2. Local artifact cache
   当前电脑没有原文件，但已经下载共享副本。

3. Remote artifact
   本地没有缓存，从 Server 下载 artifact。

4. Unavailable
   无可用内容，提示用户重新同步或重新授权。
```

### 6.3 同步状态

Context Feed 中应展示可理解的状态：

| 状态 | 含义 | 用户动作 |
|---|---|---|
| `local_only` | 只在本机可用，还未同步团队 | 同步 Workspace Context |
| `synced` | 本地 Link 与 Shared Artifact 一致 | 无需操作 |
| `source_changed` | 原文件已更新，Artifact 过期 | 重新同步 |
| `source_missing` | 原文件不存在 | 使用共享副本 / 移除 Context |
| `artifact_pending` | 等待上传 | 等待 / 重试 |
| `artifact_failed` | 上传失败 | 重试 / 查看错误 |
| `unavailable` | 本地和远端都不可用 | 重新添加 |

## 7. Agent 使用 Context 的方式

Agent 分为两类：

1. **Task Agent**：服务某个具体任务，只读取该 Task 的 Task Context 和按继承级别装配的 Workspace Context Pack。
2. **System Agent**：服务整个 Workspace，读取 ContextItem、Shared Artifact 和团队事件，整理 Workspace Context Summary / Detail / Evidence。

新建 Task 时，Task Context 初始化必须显式选择 Workspace Context 继承级别：

```text
inheritanceLevel = empty | summary | detail
```

Resolver 装配规则：

| 继承级别 | Resolver 行为 |
|---|---|
| `empty` | 不加入 Workspace Context Pack，只保留用户手动添加的 Task Context |
| `summary` | 加入最新可用的 WorkspaceContextSummary |
| `detail` | 加入 Summary，并根据任务标题、第一条消息和入口位置选择相关 WorkspaceContextDetail |

无论选择哪种级别，Task Agent 都不默认读取整个 Workspace Context Evidence；Evidence 只在需要追溯来源、引用依据或进一步读取 Artifact 时按需使用。

### 7.1 Local Agent Runtime

本地 Agent Runtime 的输入不应该只是一段 Prompt，而应该是由 Resolver 生成的 `AgentContextPackage`。

```ts
interface AgentContextPackage {
  workspaceId: string;
  taskId?: string;
  inheritanceLevel?: 'empty' | 'summary' | 'detail';
  workspaceContextPackIds?: string[];
  items: AgentContextItem[];
}

interface AgentContextItem {
  contextItemId: string;
  type: ContextItem['type'];
  title: string;
  summary: string;
  content?: string;
  filePathForRuntime?: string;
  sourceLabel: string;
  contentHash?: string;
}
```

MVP 可采用两种交付方式：

1. **文本注入**：Resolver 读取内容后，将必要内容注入 Prompt。
2. **受控临时文件**：Resolver 把 Context 内容写入 Splitspace 管理的 runtime temp context 目录，并把路径传给 Agent。

推荐 MVP 优先采用文本注入 + 小文件临时路径，大文件先通过受控临时文件提供。

### 7.2 Server System Agent

Server System Agent 不依赖某个成员机器上的 `sourcePath`，只读取 Server Context Store 中已同步的 ContextItem 与 Shared Artifact。

System Agent 使用场景：

- Workspace Summary。
- Workspace Detail Pack。
- ContextItem 整理。
- 风险与阻塞项识别。
- 待决事项提取。
- Inbox 推送。
- 团队成员针对 Inbox 消息进行 QA。

```text
ContextItem Store
  +
Shared Artifact Store
  +
Team Events / Decisions
  ↓
System Agent Summary / Detail / Evidence
  ↓
Inbox Notification
```

### 7.3 Agent ↔ Agent 协作

后续 Agent ↔ Agent 协作时，每个 Agent 不直接相互复制文件，而是共享同一个 Workspace Context。

```text
Agent A 输出 Context Item
  ↓
Agent B 通过 Resolver 读取该 Context Item
  ↓
Agent B 继续生成新的 Context Item
```

## 8. 多类型 Context 注入方案

Context 注入不能只覆盖文档，还要覆盖 Splitspace 协作中的所有上下文来源。

### 8.1 Document Context

来源：Markdown、PDF、DOCX、图片、TXT、CSV、PPT、Excel。

注入内容：

- 标题、路径、类型、hash、mtime。
- Local Link。
- Shared Artifact。
- 可选文本抽取结果。
- 可选缩略图。

适用场景：

- 用户把右侧文档加入 Task Context。
- Agent 引用 PRD、架构文档、研究资料。
- System Agent 总结 Workspace 文档变化。

### 8.2 Message Context

来源：Task 会话中的用户消息和 Agent 回复。

注入内容：

- messageId。
- role。
- content。
- taskId。
- createdAt。

处理方式：

- 默认自动进入当前 Task Context。
- 重要消息可以记录为 ContextItem，作为系统 Agent 整理 Workspace Context 的输入。
- 删除 Task 会话时，应删除或归档对应 Task-scoped Message Context。

### 8.3 Task Context

来源：任务会话本身。

注入内容：

- Task 目标。
- 当前状态。
- 参与 Agent Runtime。
- 关联 Context Items。
- Task Run 历史。

用途：

- Agent 理解当前要完成什么。
- System Agent 生成 Workspace 今日重点。
- 团队成员理解任务进展。

### 8.4 Decision Context

来源：用户手动记录或 Agent 从会话中建议提取。

注入内容：

- 决策标题。
- 背景。
- 选项。
- 最终结论。
- 影响范围。
- 关联 Task / Document / Message。

用途：

- 解释“为什么这样做”。
- Agent 后续生成方案、代码或文档时避免反复推翻历史决策。

### 8.5 Agent Output Context

来源：本地 Runtime、Task Agent 或 System Agent 的输出。

注入内容：

- runId。
- agentRuntime。
- inputContextItemIds。
- output summary。
- artifact / patch / generated document。
- success / failed 状态。

用途：

- 让其他成员知道 Agent 做了什么。
- 让后续 Agent 基于前一个 Agent 的输出继续工作。
- 支撑 Agent ↔ Agent 协作。
- 作为 ContextItem 的候选输出，由用户或策略确认后进入空间级整理流程。

### 8.6 File Reference Context

来源：用户引用某个文件、目录或代码片段，但不一定把完整文件作为 Document 注入。

注入内容：

- 文件路径。
- 文件类型。
- 片段范围。
- hash。
- 是否可同步 artifact。

用途：

- 代码文件引用。
- 大目录引用。
- 只引用某个片段，而不是整个文档。

### 8.7 Summary Context

来源：Server System Agent 或本地 Agent 生成的摘要。

注入内容：

- summary scope：Task / Workspace / Document。
- sourceContextItemIds。
- summary content。
- generatedBy。
- generatedAt。

用途：

- Inbox 推送。
- Workspace 首页概览。
- 长期上下文压缩。

### 8.7.1 Workspace Context Pack

来源：Server System Agent 按预置规则整理 ContextItem、Shared Artifact、决策和团队事件。

注入内容：

- packType：summary / detail / evidence。
- origin：server。
- version。
- generatedAt。
- sourceContextItemIds。
- content。
- topic / module / phase metadata。

用途：

- 新建 Task 时按“空 / 摘要 / 详细”继承空间上下文。
- Workspace 首页和团队状态展示。
- System Agent 后续增量整理和冲突处理。

### 8.8 Notification Context

来源：System Agent 生成的团队通知、风险提醒、待决事项。

注入内容：

- notificationId。
- targetMembers。
- sourceContextItemIds。
- priority。
- status：unread / read / archived。

用途：

- Inbox 会话。
- 团队成员与 System Agent 围绕推送内容 QA。

## 9. 使用场景覆盖

### 9.1 单人本地使用

```text
用户在 Workspace A 中把文档加入 Context
  ↓
创建 Context Item + Local Link
  ↓
当前 Task Agent 通过 Resolver 读取文档
  ↓
Agent 输出候选结果
  ↓
Task 过程产生结构化 ContextItem
  ↓
本地保留待同步 ContextItem
  ↓
恢复联网后同步到 Server，由 Server System Agent 整理 Workspace Context Summary / Detail
```

### 9.2 跨 Workspace 引用

```text
用户在 Workspace B 的 Task 中加入 Workspace A 的文档
  ↓
Workspace B 创建 Document Context Item
  ↓
Local Link 指向 Workspace A 的 sourcePath
  ↓
Workspace B 的 Agent 通过 Resolver 授权读取
```

### 9.3 团队成员跨电脑共享

```text
成员 A 在 Task 中加入本地文档并完成任务
  ↓
Client 上传 ContextItem 和 Shared Artifact
  ↓
Server System Agent 整理 canonical Workspace Context Pack
  ↓
成员 B 同步 WorkspaceContextSummary / Detail
  ↓
成员 B 新建 Task 时选择继承“摘要”或“详细”
  ↓
Resolver 按需下载 Artifact cache
```

### 9.4 服务端 System Agent 摘要

```text
ContextItem 和 Shared Artifact 同步到 Server
  ↓
Server 拥有 ContextItem metadata + Shared Artifacts
  ↓
Server System Agent 生成 Workspace Summary / Detail / 风险 / 待决事项
  ↓
推送到成员 Inbox
```

### 9.5 原始文档更新

```text
sourcePath mtime/hash 改变
  ↓
Local Link 状态变为 changed
  ↓
Context Feed 显示需要同步
  ↓
用户或自动任务触发重新同步
  ↓
上传新 Artifact
  ↓
Artifact 状态恢复 synced
  ↓
后续 ContextItem 或 System Agent 整理会引用新的 artifact 版本
```

### 9.6 原始文档丢失

```text
sourcePath 不存在
  ↓
Local Link 状态变为 missing
  ↓
如果存在 Shared Artifact，仍可读取共享副本
  ↓
如果没有 Artifact，提示重新添加或移除 Context
```

### 9.7 删除 Context

```text
用户在 Context Feed 中移除文档
  ↓
删除 TaskContextLink 或 ContextItem
  ↓
不删除原始 sourcePath 文件
  ↓
如无任何引用，可清理本地 artifact cache
  ↓
同步删除状态或 tombstone 到 Server
```

### 9.8 新建任务继承 Workspace Context

```text
用户创建新 Task
  ↓
选择继承级别：空 / 摘要 / 详细
  ↓
empty：不注入 Workspace Context Pack
summary：注入 WorkspaceContextSummary
detail：注入 Summary + 相关 WorkspaceContextDetail
  ↓
Resolver 形成 AgentContextPackage
  ↓
Task Agent 开始执行
```

## 10. 权限与安全

1. Renderer 不直接读取磁盘。
2. 本地文件读取必须通过 Main process 的 WorkspaceService / ContextResolver。
3. Agent Runtime 不直接获得任意 `sourcePath` 的访问权。
4. 跨 Workspace 文档必须由用户显式加入 Context 才能读取。
5. Shared Artifact 必须绑定 workspaceId 和权限。
6. Server System Agent 只能读取服务端已同步的 ContextItem metadata 与 Artifact。
7. 删除 Context 不删除用户原始文件。
8. Context Artifact 可以设置大小限制、类型白名单和敏感文件拦截规则。
9. 默认不上传 `.env`、密钥、证书、私钥、系统目录文件。

## 11. 同步与冲突策略

### 11.1 单向同步

MVP 只支持：

```text
sourcePath → Shared Artifact
```

不支持：

```text
Shared Artifact → sourcePath 自动回写
```

### 11.2 hash 判断

每次同步前计算 source hash：

- hash 未变化：不重新上传。
- hash 变化：标记 artifact stale，并上传新版本。
- source missing：保留旧 artifact，但提示原文档丢失。

### 11.3 Artifact 版本

Shared Artifact 应支持版本记录：

```ts
interface SharedContextArtifactVersion {
  id: string;
  artifactId: string;
  contentHash: string;
  storageKey: string;
  uploadedAt: string;
  uploadedBy: string;
}
```

MVP 可以只保留最新版本，后续支持历史版本和回滚。

## 12. 扩展路线

### Phase 1：Local Link + Context Resolver

- 文档加入 Context 时保存 Local Link。
- 当前 Workspace Task 可通过 Resolver 读取文档。
- 支持 Task / Workspace 范围的 Context Feed。
- 支持移除 Context。

### Phase 2：Shared Artifact Sync

- Context Sync 时上传文档 artifact。
- 其他成员可下载 artifact cache。
- Server System Agent 可读取 artifact 和 ContextItem 做 Summary / QA。
- Inbox 推送使用 Server Context。

### Phase 2.5：ContextItem + Workspace Context Pack

- Task 过程中的目标、决策、工作笔记、变更、输出、验证和后续事项记录为 ContextItem。
- 离线时客户端继续生成本地待同步 ContextItem。
- Server System Agent 在同步后生成 canonical WorkspaceContextSummary / Detail / Evidence。
- 新建 Task 支持选择继承：空 / 摘要 / 详细。

### Phase 3：Parser 与文本抽取

- Markdown 直接解析。
- PDF 提取文本和页码。
- DOCX 提取段落和表格文本。
- 图片生成 thumbnail，后续接 OCR。
- Artifact 增加 `extracted_text`。

### Phase 4：Context Index

- 为大文档生成 chunk。
- 支持关键词搜索、标题索引、时间过滤。
- Agent 根据问题按需读取相关 chunks。

### Phase 5：Vector Retrieval

- 引入 LanceDB / sqlite-vec / Qdrant 等 Vector Store Adapter。
- Context Index Manager 管理 embedding、chunk、rerank。
- 支持语义检索和引用来源。

## 13. MVP 验收标准

1. 用户可以把当前 Workspace 内的文档加入 Context。
2. 用户可以把其他 Workspace 或外部路径文档加入当前 Workspace Context。
3. 同一 Workspace 下同一文档不会重复注入，但多个 Task 可以引用同一 Context Item。
4. Task 对话可以通过 Resolver 读取已加入 Context 的文档内容。
5. 删除 Task 会话时，Task-scoped Context 关系被删除或归档。
6. 删除 Context 不删除本地原始文件。
7. Context Feed 可以按 Task / Workspace 查看。
8. Workspace Context 同步时可以生成 Shared Artifact。
9. 另一台设备没有原始路径时，可以通过 Shared Artifact 读取文档。
10. Task 过程中可以生成 goal/message/working_note/change_event/decision/agent_output/validation/follow_up 等 ContextItem，并保留 sourceTaskId、sourceContextItemIds 等来源链。
11. 离线时客户端可以继续生成本地待同步 ContextItem，恢复联网后上传到 Server。
12. Server System Agent 可以在联网同步后基于 ContextItem 和 Shared Artifact 生成 canonical WorkspaceContextSummary / Detail / Evidence。
13. 新建 Task 时可以选择继承级别：空 / 摘要 / 详细。
14. 选择“摘要”时，Task Agent 只继承 WorkspaceContextSummary；选择“详细”时，Resolver 注入 Summary 和相关 Detail，不默认注入完整 Evidence。
15. System Agent 可以基于 Shared Artifact、ContextItem 和 Workspace Context Pack 生成 Summary / QA / Inbox 推送。
16. 用户可以在 Global 或 Workspace 设置中配置 Task Context Formation Policy，控制任务目标、过程信息、变更信息和成果信息是否以 off / candidate / auto 方式生成 ContextItem。

## 14. 与现有实现的关系

当前 Phase3 已经具备：

- `ContextItem` 基础存储。
- 文档加入 Context 的 UI 入口。
- Task / Workspace 范围的 Context Feed。
- 删除 Context Item。
- 删除 Task 时清理 Task-scoped Context。

后续需要补齐：

- `TaskContextLink`，解决同一文档服务多个 Task 的关系建模。
- `LocalContextLink`，替代仅在 payload 中保存 path / excerpt 的临时方案。
- `ContextResolver`，让 Agent 通过受控 API 读取 Context。
- `SharedContextArtifact`，支持团队共享与 System Agent 服务端读取。
- `Artifact Sync`，在 Context 同步时上传、下载、缓存 artifact。
- `WorkspaceContextPack`，支持 Summary / Detail / Evidence 分层上下文。

## 15. 最终结论

Splitspace 的 Context 注入不应该简单等同于“把文档内容塞进 Prompt”，也不应该一开始就引入复杂向量数据库。

更适合 MVP 和后续扩展的路线是：

```text
Task Context 装配当前工作包
  ↓
Task Agent 执行并产生 ContextItem
  ↓
Context Resolver / Local Context Link 解决本机受控读取
  ↓
Shared Context Artifact 解决团队共享
  ↓
ContextItem + Artifact 同步到 Server
  ↓
Server System Agent 整理 Workspace Context Pack
  ↓
Parser / Index / Vector Retrieval 逐步增强大文档理解能力
```

这条路线可以同时覆盖：

- 本地文档注入。
- 跨 Workspace 引用。
- 团队跨电脑共享。
- System Agent Summary / QA / Inbox。
- ContextItem 到 Workspace Context 的整理闭环。
- 新建 Task 继承空 / 摘要 / 详细空间上下文。
- 文档、消息、任务、决策、Agent 输出等多类型 Context。
- 后续大文档检索和向量数据库扩展。
