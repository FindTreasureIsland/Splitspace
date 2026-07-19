# Splitspace 产品 PRD

> 版本：v0.1  
> 更新日期：2026-07-17  
> 阶段：Desktop MVP + Server Context Sync / System Agent 验证版

## 1. 产品定位

Splitspace 是面向 AI-native 团队的协作空间。它不是单纯的本地 Agent 客户端，也不是传统项目管理工具，而是以 Workspace 为协作边界、以 Task 为执行闭环、以 Context 为共享资产的人与 Agent 协作平台。

一句话定义：

> Splitspace 帮助团队围绕同一个 Workspace 管理任务、调用本地 Agent、沉淀上下文，并通过 Server System Agent 持续整理和同步团队共享知识。

## 2. 背景与问题

AI 编程和内容生产工具正在从单人助手转向多人、多 Agent 协作，但当前工具存在以下问题：

1. Agent 会话与项目资料割裂，结果难以复用。
2. 本地 CLI Agent 产出无法自然沉淀为团队知识。
3. 团队成员之间缺少统一的 Workspace Context。
4. 文档、任务、会话、决策和 Agent 输出缺少结构化生命周期。
5. 多用户场景下，Agent 无法基于持续更新的团队上下文工作。

Splitspace 的 MVP 目标是验证：团队成员能否通过一个桌面端 + 最小 Server，把本地工作、Agent 会话、文档上下文和系统 Agent 整理结果连接起来。

## 3. 目标用户

| 用户 | 典型场景 | 核心诉求 |
|---|---|---|
| 产品 / 研发负责人 | 组织复杂需求、架构设计和开发任务 | 让团队与 Agent 围绕统一上下文推进工作 |
| 开发者 | 使用 Claude Code / Codex 等本地 CLI Agent 完成任务 | 在任务中自动注入相关上下文并保留产出 |
| 文档 / 方案编写者 | 阅读、批注文档并把内容加入任务上下文 | 文档与对话联动，减少重复复制粘贴 |
| 团队成员 | 查看团队上下文更新、风险和待决事项 | 快速理解 Workspace 状态和下一步行动 |

## 4. 产品目标

### 4.1 MVP 目标

- 建立 Desktop 端三栏工作台：Workspace / Agent Session / Document Workspace。
- 支持创建 Workspace、Task，并在 Task 中调用本地 Claude Code CLI。
- 支持文档预览、打开、批注、目录树和 Context 注入。
- 支持 Workspace Context、Task Context、ContextItem 与 TaskContextLink 的基本生命周期。
- 支持 Desktop 与 Server 的 Context 同步。
- 支持 Server System Agent 生成 Workspace Context Pack、风险、待决事项和 QA。
- 支持 Inbox 接收 System Agent 推送，并在 Inbox 会话中继续追问。

### 4.2 非目标

- 不做完整企业权限、组织架构和审批流。
- 不做复杂多 Agent 编排。
- 不做云端代码执行。
- 不替代 Git、IDE 或传统知识库。
- 不默认把所有原始会话完整沉淀为 Workspace Context。

## 5. 核心概念

| 概念 | 定义 |
|---|---|
| Workspace | 团队共享上下文边界，对应一个本地目录和一个可同步的空间 |
| Task | 人与 Agent 协作的最小工作单元，包含目标、输入上下文和输出结果 |
| Session | 用户与 Agent 的会话界面，一个 Task 可对应一个或多个会话过程 |
| ContextItem | 原子上下文贡献项，如任务目标、文档引用、决策、Agent 输出、验证结果 |
| TaskContextLink | Task 对 ContextItem 的使用关系，表达输入、参考、约束或输出 |
| WorkspaceContextPack | Server System Agent 整理出的空间级上下文包 |
| InboxItem | System Agent 面向成员推送的摘要、风险、待决事项或 QA 信息 |
| Artifact | ContextItem 关联的可共享文件材料，如原始文档或快照 |

## 6. 产品结构

### 6.1 桌面端主界面

| 区域 | 功能 |
|---|---|
| 左侧栏 | 新建任务、搜索、收件箱、Workspace 列表、项目 / 会话树 |
| 会话区 | 多标签 Task Session、消息流、Composer、上下文窗口、Slash 命令 |
| 右侧栏 | 文件目录树、Markdown 预览 / 编辑、批注、终端、文档标签页 |

### 6.2 Server 端

| 模块 | 功能 |
|---|---|
| Sync API | Workspace、ContextItem、TaskContextLink、Artifact、Inbox 同步 |
| Admin 页面 | 查看 Context、Artifact、System Agent Run、Inbox，并触发 Agent 操作 |
| System Agent | 基于 Pi Agent 架构生成 Context Pack、风险、待决事项和 QA |
| JSON Store | MVP 阶段本地 JSON 持久化，后续可迁移数据库 |

## 7. 功能需求

### 7.1 Workspace 管理

- 用户可以创建、切换、删除 Workspace。
- Workspace 绑定本地目录，路径在 Main 进程校验。
- 同步的远程 Workspace 默认在本地创建目录映射。
- 右侧文件目录树默认展示当前 Workspace 文件，隐藏隐藏文件和隐藏目录。

### 7.2 Task 与 Agent 会话

- 用户可以在 Workspace 下创建新 Task。
- 新 Task 初始会话为空，用户发出第一条消息后以该问题作为默认标题。
- Composer 支持 Enter 发送、Shift+Enter 换行。
- Composer 支持 `/` Slash 命令和技能引用。
- 会话标签支持多标签打开、切换、关闭。
- 任务会话可调用本地 Claude Code CLI，并流式显示 Agent 输出。

### 7.3 Context 管理

- Workspace 内文档加入任务时创建 Context Reference。
- 外部文档加入 Workspace 时使用本地镜像 / LocalContextLink 机制，不污染 Workspace 源目录。
- Task Context 由当前 Task 需要使用的 ContextItem 组成。
- Workspace Context 由 Server System Agent 基于已同步 ContextItem 整理生成。
- 新建任务可按后续策略继承 Workspace Context：空、摘要、详细。

### 7.4 文档工作区

- 右侧栏支持文件目录树、Markdown 文档打开和标签页。
- Markdown 预览支持完整路径面包屑、行号、批注、复制、外部打开。
- 批注附着在对应段落下方，并支持修改原批注。
- 右侧栏支持收起、展开、最大化和宽度调整。

### 7.5 Context Sync

- Desktop 可将 ContextItem、TaskContextLink 和 Artifact 同步到 Server。
- Desktop 可从 Server 拉取 Workspace、Context、Artifact 和 Inbox。
- 同步需容忍本地旧数据和缺失远端 ContextItem，避免单条异常阻塞整次同步。
- 本地 Inbox 需要持久化，重启后保留。

### 7.6 Server System Agent 与 Inbox

- Admin 页面可触发生成 Context Pack、风险 / 待决事项、QA。
- System Agent 生成的摘要、风险、待决事项和 QA 进入 Inbox。
- Inbox 会话中用户可继续追问 Server Agent。
- Inbox 消息滚动可见后自动标记为已读，并更新左侧未读计数。

## 8. 关键流程

### 8.1 创建任务并调用 Agent

```text
选择 Workspace
  → 新建任务
  → 输入第一条问题
  → 注入 Task Context
  → 调用 Claude Code CLI
  → 流式展示输出
  → 产出沉淀为 ContextItem
  → 同步到 Server
```

### 8.2 文档注入上下文

```text
右侧目录打开文档
  → 用户选择加入 Context
  → 判断是否在 Workspace 内
  → Workspace 内创建 Context Reference
  → 外部文件创建 LocalContextLink / 镜像
  → TaskContextLink 绑定到当前 Task
```

### 8.3 Server Agent 推送 Inbox

```text
ContextItem 同步到 Server
  → System Agent 生成 Context Pack / 风险 / 待决 / QA
  → 创建 InboxItem
  → Desktop 同步拉取 Inbox
  → 用户打开收件箱会话
  → 阅读后标记已读
  → 可继续追问 Server Agent
```

## 9. 数据与状态

| 数据 | 持久化位置 | 说明 |
|---|---|---|
| Workspace | Desktop userData / Server Store | 本地工作区和远程空间映射 |
| Task / Session | Desktop userData | 本地任务和会话状态 |
| ContextItem | Desktop + Server | 核心上下文贡献项 |
| TaskContextLink | Desktop + Server | Task 使用 ContextItem 的关系 |
| LocalContextLink | Desktop userData | 外部文件镜像授权与路径信息 |
| Artifact | Desktop cache + Server storage | 文件材料和快照 |
| InboxItem | Desktop userData + Server Store | System Agent 推送消息 |

## 10. 权限与安全

- Renderer 不直接访问磁盘，所有文件能力通过 Preload / Main 暴露。
- Workspace 路径必须 canonicalize，并限制在注册 Workspace 内。
- 外部文件注入需要明确用户动作，并通过本地镜像或链接管理访问。
- 临时文件路径不应暴露给 Agent 或用户会话。
- API Key 等敏感配置通过 `.env` 管理，不写入会话消息或 Context。

## 11. 验收标准

| 模块 | 验收标准 |
|---|---|
| Workspace | 可创建、切换、同步远程 Workspace，本地目录正确绑定 |
| Task Session | 可创建任务、发送消息、流式接收 Claude Code 输出 |
| Context | 可添加文档、查看 Context Feed、删除 Task / Workspace Context |
| Markdown | 可打开文档、查看行号、添加 / 修改批注 |
| Sync | ContextItem、TaskContextLink、Artifact、Inbox 可双向同步 |
| Inbox | System Agent 推送可显示、可已读、可追问 |
| Server Agent | 可生成 Context Pack、风险、待决事项和 QA |

## 12. 后续规划

| 阶段 | 方向 |
|---|---|
| Phase 5+ | Workspace Context 分层：空 / 摘要 / 详细继承 |
| Phase 6 | 多成员权限、邀请和可见性控制 |
| Phase 7 | 多 Agent Runtime 抽象与 Agent 接力 |
| Phase 8 | Context 质量评估、去重、归档和搜索 |
| Phase 9 | 云端团队空间、审计日志和组织管理 |
