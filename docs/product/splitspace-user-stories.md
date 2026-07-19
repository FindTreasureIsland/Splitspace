# Splitspace User Story 文档

> 版本：v0.1  
> 更新日期：2026-07-17  
> 范围：Desktop MVP + Server Context Sync / System Agent 验证版

## 1. 用户角色

| 角色 | 说明 |
|---|---|
| Workspace Owner | 创建和管理 Workspace 的用户，负责组织项目上下文 |
| Task User | 创建任务、发起 Agent 会话、整理上下文的普通成员 |
| Reviewer | 阅读文档、查看 Agent 输出、补充批注和决策的人 |
| Server System Agent | 服务端系统 Agent，负责整理 Workspace Context 并推送 Inbox |
| Local Agent Runtime | 本地 Agent 执行器，例如 Claude Code CLI |

## 2. Epic 1：Workspace 管理

### US-1.1 创建 Workspace

作为 Workspace Owner，
我希望通过选择本地目录创建 Workspace，
以便团队和 Agent 可以围绕该目录建立共享上下文。

**验收标准**

- 选择目录后生成 Workspace。
- Workspace 出现在左侧“我的空间”。
- Workspace 显示名称、目录和文件树。
- 非法目录给出明确错误。

### US-1.2 切换 Workspace

作为 Task User，
我希望点击左侧 Workspace 后切换当前工作区，
以便查看该空间下的任务、文件和上下文。

**验收标准**

- 当前 active workspace 高亮。
- 会话、文件目录、Context 和 Inbox 过滤到当前 Workspace。
- 右侧目录树更新为当前 Workspace 文件。

### US-1.3 同步远程 Workspace

作为团队成员，
我希望启动桌面端时同步已有权限的 Workspace，
以便新设备或第二用户可以看到团队共享空间。

**验收标准**

- 新用户首次启动无默认假 Workspace。
- 可从 Server 拉取共享 Workspace。
- 同步 Workspace 在本地创建目录映射。
- 后续可继续拉取 Context 和 Inbox。

## 3. Epic 2：Task 与 Agent 会话

### US-2.1 新建任务

作为 Task User，
我希望在某个 Workspace 下新建任务，
以便围绕明确目标启动 Agent 协作。

**验收标准**

- 新建任务归属当前 Workspace。
- 新任务会话初始为空。
- 用户发送第一条问题后，该问题成为默认任务标题。
- 任务标签按创建顺序追加到标签栏。

### US-2.2 与 Claude Code 对话

作为 Task User，
我希望在 Composer 中输入问题并调用本地 Claude Code，
以便 Agent 能基于当前任务上下文执行工作。

**验收标准**

- Enter 发送，Shift+Enter 换行。
- 消息发送后显示用户气泡。
- Claude Code 输出以流式形式展示。
- 错误时显示明确错误消息。
- Agent 输出可沉淀为 ContextItem。

### US-2.3 使用 Slash 命令

作为 Task User，
我希望在 Composer 中输入 `/` 查看命令或技能，
以便快速选择常用操作。

**验收标准**

- 输入 `/` 后出现下拉菜单。
- 支持键盘选择和滚动更多命令。
- 选择命令后插入 Composer。

### US-2.4 多标签会话

作为 Task User，
我希望同时打开多个任务会话标签，
以便在不同任务之间快速切换。

**验收标准**

- 会话标签可打开、切换、关闭。
- 标签前显示对应 Agent Provider 图标。
- 选中标签时左侧对应 Workspace 自动展开。

## 4. Epic 3：Context 管理

### US-3.1 添加文档到 Task Context

作为 Task User，
我希望把当前文档加入任务上下文，
以便 Agent 在执行任务时可以参考它。

**验收标准**

- Workspace 内文档创建 Context Reference。
- 外部文档创建 LocalContextLink / 镜像。
- ContextItem 显示在 Composer 上下文窗口。
- TaskContextLink 绑定到当前任务。

### US-3.2 查看 Task Context

作为 Task User，
我希望在 Composer 中查看当前任务上下文，
以便确认 Agent 会读取哪些内容。

**验收标准**

- Composer 显示 Context 数量。
- 可切换 Task Context 和 Workspace Context。
- 可从当前 Task 移除 Context 引用。
- 移除 Task Context 不删除 Workspace ContextItem。

### US-3.3 删除 Context

作为 Workspace Owner，
我希望删除不再需要的 Workspace Context，
以便保持空间上下文干净。

**验收标准**

- 从 Task 删除仅删除 TaskContextLink。
- 从 Workspace 删除标记 ContextItem 删除，并清理本地镜像。
- 删除真实源文件不自动删除 Context，除非用户手动整理。
- 删除 Task / Workspace 时关联上下文按设计策略处理。

### US-3.4 新任务继承 Workspace Context

作为 Task User，
我希望新建任务时可以继承 Workspace Context，
以便 Agent 不需要从零理解项目。

**验收标准**

- MVP 当前可注入已同步 Workspace Context。
- 后续支持空、摘要、详细三种继承级别。
- 继承逻辑不默认注入所有原始消息。

## 5. Epic 4：文档工作区

### US-4.1 浏览 Workspace 文件

作为 Reviewer，
我希望在右侧栏查看 Workspace 文件目录树，
以便快速打开项目文档。

**验收标准**

- 默认显示当前 Workspace 文件目录。
- 默认隐藏隐藏文件和隐藏目录。
- 文件夹展开 / 收起 icon 正确。
- 点击 Markdown 文件可打开预览。

### US-4.2 预览 Markdown 文档

作为 Reviewer，
我希望在右侧栏预览 Markdown 文档，
以便阅读项目资料并保留上下文。

**验收标准**

- Header 显示文档名称和完整面包屑路径。
- 内容区显示完整文档和行号。
- 行号与段落视觉对齐。
- 可复制路径、复制内容、外部软件打开。

### US-4.3 添加和修改批注

作为 Reviewer，
我希望对 Markdown 段落添加批注，
以便记录审阅意见或任务线索。

**验收标准**

- 鼠标划过段落时显示批注按钮。
- 点击后弹出批注输入框。
- 提交后批注显示在对应段落下方。
- 已有批注再次点击时修改原批注，而不是新建重复批注。
- 批注不计入正文行号。

### US-4.4 控制右侧栏

作为 Task User，
我希望右侧栏可收起、展开、最大化和调整宽度，
以便根据当前任务平衡文档和会话空间。

**验收标准**

- 收起按钮位置稳定，不跳动。
- 最大化时右侧栏覆盖主区域，会话标签隐藏。
- 小窗口下右侧栏自动收起。
- 宽度调整不影响会话标签位置。

## 6. Epic 5：Context Sync

### US-5.1 上传 Context

作为 Task User，
我希望本地 ContextItem 和 TaskContextLink 能同步到 Server，
以便团队成员共享任务上下文。

**验收标准**

- 可上传 ContextItem。
- 可上传 TaskContextLink。
- 可上传文档 Artifact。
- 单条旧数据异常不阻塞整次同步。

### US-5.2 拉取 Context

作为团队成员，
我希望从 Server 拉取 Workspace Context，
以便在本地使用团队最新知识。

**验收标准**

- 可拉取 ContextItem、TaskContextLink 和 Artifact Metadata。
- 可下载 Artifact 内容缓存。
- 可拉取 InboxItem。
- 重启后本地 Inbox 和 Context 仍保留。

### US-5.3 多用户同步

作为团队成员，
我希望用户 A 和用户 B 的上下文能通过 Server 同步，
以便多人协作时看到相同 Workspace 信息。

**验收标准**

- 用户 A 上传的 Context，用户 B 启动或同步后可见。
- 用户 B 新建任务时可使用同步下来的 Workspace Context。
- Inbox 推送可同步到对应用户本地。

## 7. Epic 6：Server System Agent 与 Inbox

### US-6.1 生成 Workspace Context Pack

作为 Workspace Owner，
我希望在 Admin 页面触发 System Agent 整理 Workspace Context，
以便获得空间摘要和后续任务可继承的上下文包。

**验收标准**

- Admin 页面可点击生成 Context Pack。
- Server 创建 `workspace_context_pack` 类型 ContextItem。
- 生成结果记录 SystemAgentRun。
- 相关成员收到 Inbox summary 推送。

### US-6.2 推送风险和待决事项

作为团队成员，
我希望 System Agent 识别风险和待决事项后推送到 Inbox，
以便及时处理团队阻塞。

**验收标准**

- Admin 可触发风险 / 待决分析。
- Server 生成 risk 和 pending_decision InboxItem。
- Desktop 同步后左侧收件箱显示未读计数。

### US-6.3 阅读 Inbox 消息

作为团队成员，
我希望打开收件箱后阅读 System Agent 推送，
以便理解 Workspace 最新变化。

**验收标准**

- 点击收件箱打开 `收件箱 · Pi Agent` 会话。
- InboxItem 以 Agent 消息形式显示。
- 消息滚动可见后自动标记为已读。
- 左侧未读计数实时减少。
- 已读状态同步回 Server。

### US-6.4 与 Server Agent 追问

作为团队成员，
我希望在 Inbox 会话中继续追问 Server Agent，
以便围绕 Workspace Context 获得进一步解释。

**验收标准**

- Inbox Composer 可输入问题。
- 发送后调用 Server `/inbox/:id/reply`。
- 回复以 Agent 消息显示在会话中。
- 调用失败时显示错误消息。

### US-6.5 Admin QA 推送

作为 Workspace Owner，
我希望在 Admin 页面向 System Agent 提问，
以便快速验证 Server Agent 是否理解当前 Workspace Context。

**验收标准**

- Admin QA 生成回答 ContextItem。
- QA 结果进入 Inbox，类型为 `qa`。
- Desktop 同步后可在 Inbox 会话中查看和追问。

## 8. 端到端验收场景

### 场景 A：单用户任务闭环

1. 用户创建 Workspace。
2. 新建 Task。
3. 打开右侧文档并加入 Context。
4. 在 Composer 中向 Claude Code 提问。
5. Agent 输出流式显示。
6. 任务上下文和 Agent 输出沉淀为 ContextItem。
7. 用户同步到 Server。

**通过标准**：Server Admin 可看到 ContextItem、TaskContextLink 和 Artifact。

### 场景 B：双用户上下文同步

1. 用户 A 上传 Workspace Context。
2. 用户 B 使用第二用户启动桌面端。
3. 用户 B 同步共享 Workspace。
4. 用户 B 新建 Task。
5. 用户 B 的任务可看到同步下来的 Workspace Context。

**通过标准**：用户 B 可以基于用户 A 上传的上下文与 Agent 对话。

### 场景 C：System Agent Inbox 闭环

1. Admin 触发 Context Pack。
2. Server 生成 Workspace Context Pack。
3. Server 创建 Inbox summary / risk / pending_decision。
4. Desktop 同步 Inbox。
5. 用户打开收件箱阅读消息。
6. 消息标记为已读，计数减少。
7. 用户在 Inbox 会话追问 Server Agent。

**通过标准**：用户能看到推送、已读状态和 Server Agent 回复。

## 9. 优先级矩阵

| 优先级 | User Story |
|---|---|
| P0 | US-1.1、US-1.2、US-2.1、US-2.2、US-3.1、US-5.1、US-5.2、US-6.1、US-6.3 |
| P1 | US-2.3、US-2.4、US-3.2、US-4.1、US-4.2、US-6.2、US-6.4 |
| P2 | US-3.4、US-4.3、US-4.4、US-5.3、US-6.5 |

## 10. 开放问题

1. Workspace Context 的摘要 / 详细 / 证据三层如何在 UI 中表达？
2. Task Context 初始化时默认继承哪一层 Workspace Context？
3. 多成员权限如何影响 ContextItem、Artifact 和 Inbox 可见性？
4. System Agent 的整理规则是否允许用户自定义？
5. Inbox 是否需要独立于 Workspace 的全局聚合视图？
