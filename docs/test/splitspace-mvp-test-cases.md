# Splitspace 第一期 MVP 功能测试用例

> 创建日期：2026-07-12  
> 适用范围：第一期 MVP 功能验收、手工测试、自动化测试用例来源。  
> 参考文档：`docs/architecture/splitspace-mvp-functional-inventory.md`、`docs/architecture/splitspace-system-architecture.md`、`docs/plan/splitspace-mvp-implementation-plan.md`。

## 1. 测试目标

第一期 MVP 测试的核心目标是验证 Splitspace 是否跑通以下协作闭环：

```text
Workspace 创建
  ↓
Task 创建
  ↓
选择本地 Agent Runtime 执行
  ↓
Agent 输出进入 Workspace Context
  ↓
Context Sync 到 Server
  ↓
Server Pi Agent 基于共享 Context 生成 Summary / QA / Risk / Pending Decision
  ↓
成员 Inbox 收到推送
  ↓
成员可追问、处理并跳转回来源 Context
```

测试重点不是验证传统项目管理功能，而是验证：

1. Workspace 是否成为团队共享 Context 的边界。
2. Task 是否成为人和 Agent 协作的最小执行单元。
3. Context 是否能持续沉淀、同步和复用。
4. Pi Agent 是否能基于团队 Context 给出有来源的摘要和问答。
5. Inbox 是否能成为团队 Agent 信息分发入口。

## 2. 测试数据约定

| 数据 | 建议值 |
|---|---|
| Workspace 名称 | `Splitspace MVP 测试工作区` |
| Workspace 本地目录 | 任意临时测试目录，例如 `tmp/splitspace-mvp-workspace` |
| 成员 A | `owner@example.com` |
| 成员 B | `member@example.com` |
| 默认 Runtime | 本地 CLI Runtime mock 或可用的 Claude / Codex Runtime |
| 测试 Task | `实现 Context Sync 最小版` |
| 测试 Markdown | `docs/architecture/splitspace-system-architecture.md` |
| Pi Agent | Server 端 Workspace Agent / Pi Agent mock 或真实服务 |

## 3. P0 功能测试用例

### 3.1 Workspace 管理

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| WS-001 | 创建 Workspace | 应用首次启动 | 选择本地目录并创建 Workspace | 生成稳定 `workspaceId`，Workspace 出现在侧栏和首页 | P0 |
| WS-002 | 恢复 Workspace | 已创建 Workspace | 关闭并重新打开应用 | Workspace 列表、active workspace、rootPath 恢复 | P0 |
| WS-003 | 切换 Workspace | 至少两个 Workspace | 切换 active workspace | 文件树、Task、Context、Inbox 只展示当前 Workspace 数据 | P0 |
| WS-004 | 非法路径拦截 | 准备不存在路径或文件路径 | 尝试创建 Workspace | UI 显示明确错误，不生成 Workspace | P0 |
| WS-005 | Workspace 外路径访问拦截 | 已创建 Workspace | 尝试通过文档 API 读取 Workspace 外文件 | Main 拒绝访问，Renderer 不获得文件内容 | P0 |
| WS-006 | Workspace 设置保存 | 已创建 Workspace | 修改名称、忽略规则、默认 Runtime | 设置保存，重启后仍生效 | P0 |
| WS-007 | 成员列表最小展示 | 已加入成员 A/B | 打开 Workspace 成员区域 | 显示成员、角色和状态，不展示复杂组织结构 | P1 |

### 3.2 Task 协作闭环

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| TASK-001 | 创建 Task | 已有 active Workspace | 输入目标、说明、期望输出并创建 Task | Task 出现在当前 Workspace，状态为 `draft` 或 `ready` | P0 |
| TASK-002 | Task 绑定 Runtime | 已创建 Task，存在 Runtime profile | 选择 Runtime 并保存 | Task 记录所选 Runtime，后续执行使用该 Runtime | P0 |
| TASK-003 | 执行 TaskRun | Task 已 ready | 点击执行 | 生成 `TaskRun`，状态从 `queued/running` 变为 `success` | P0 |
| TASK-004 | Agent 输出展示 | Runtime 返回输出 | 查看 Task 会话 | Agent 输出出现在会话中，并与 TaskRun 关联 | P0 |
| TASK-005 | 执行失败处理 | Runtime 不可用或返回错误 | 执行 Task | TaskRun 状态为 `failed`，错误可读且进入 Context | P0 |
| TASK-006 | 重新打开 Task | 已完成 Task | 切换到其他 Task 后再打开 | 历史消息、TaskRun、Context 引用完整恢复 | P0 |
| TASK-007 | 删除或关闭 Task 会话 | 已存在 Task tab | 使用删除入口或关闭 tab | tab 关闭；如删除，Task 进入取消或归档状态，不误删 Context | P1 |

### 3.3 Context 采集与展示

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| CTX-001 | Task 创建写入 Context | 创建 Task | 查看 Context Feed | 生成 `type=task` 的 ContextItem | P0 |
| CTX-002 | 用户消息写入 Context | Task 会话中发送关键指令 | 查看 Context Feed | 生成 `type=message` 的 ContextItem | P0 |
| CTX-003 | Agent 输出写入 Context | TaskRun 成功 | 查看 Context Feed | 生成 `type=agent_output` 的 ContextItem | P0 |
| CTX-004 | Runtime 错误写入 Context | TaskRun 失败 | 查看 Context Feed | 失败原因被记录为 ContextItem，可被 Pi Agent 读取 | P0 |
| CTX-005 | 文档加入 Task Context | 打开 Markdown 文档 | 点击加入当前 Task Context | 生成 `file_ref` 或 `document` ContextItem，Task 可引用 | P0 |
| CTX-006 | Context Feed 筛选 | 已有多类型 ContextItem | 按 Task / 类型筛选 | 只展示符合条件的 ContextItem | P0 |
| CTX-007 | 决策记录 | 已有 Task | 新增决策说明 | 生成 `type=decision` ContextItem | P1 |
| CTX-008 | Context 来源追踪 | 已有 Inbox 或 Summary | 点击来源 | 能跳转到对应 Task、文档或 ContextItem | P0 |

### 3.4 Document Workspace

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| DOC-001 | 打开 Workspace 文件树 | 已创建 Workspace | 打开右侧 Document Workspace | 文件树只显示 Workspace 内文件 | P0 |
| DOC-002 | 搜索文件后展开目录 | Workspace 有嵌套文件 | 搜索文件名 | 命中结果所在目录自动展开 | P0 |
| DOC-003 | Markdown 预览 | 选择 `.md` 文件 | 打开文档 | 中央 Document Canvas 展示 Markdown 预览 | P0 |
| DOC-004 | Markdown 编辑与预览切换 | 打开 Markdown | 点击编辑/预览按钮 | 模式切换正常，footer 状态更新 | P1 |
| DOC-005 | 复制文档内容 | 打开 Markdown | 点击复制按钮 | 文档文本复制到剪贴板 | P1 |
| DOC-006 | 大纲展示 | 打开包含标题的 Markdown | 点击大纲按钮 | 显示标题结构，可定位段落 | P1 |
| DOC-007 | 路径显示 | 打开深层文档 | 查看 Header | 显示 `./Splitspace > ...`，过长单行省略 | P0 |
| DOC-008 | 外部打开 | 打开文件 | 点击外部打开图标 | 调用 Main 侧外部打开能力，不在 Renderer 直接访问磁盘 | P1 |

### 3.5 Context Sync

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| SYNC-001 | 新增 ContextItem 入 outbox | 创建 Task 或 Agent 输出 | 查看 Sync 状态 | 生成 `SyncOutboxItem`，状态为 `pending` | P0 |
| SYNC-002 | Push 成功 | Server 可用 | 执行 push pending | outbox 状态变为 `synced`，Server 保存 ContextItem | P0 |
| SYNC-003 | Push 失败 | Server 不可用 | 执行 push pending | outbox 状态变为 `failed` 或保持 `pending`，不丢数据 | P0 |
| SYNC-004 | 失败重试 | 恢复 Server | 重新 push | 同一个 ContextItem 成功同步，不重复生成多份 | P0 |
| SYNC-005 | Pull 更新 | 成员 B 有同 Workspace | B 执行 pull | A 创建的 ContextItem 出现在 B 的 Workspace Context | P0 |
| SYNC-006 | Workspace 隔离 | 两个 Workspace | 分别 push/pull | 不同 Workspace 的 ContextItem 不串数据 | P0 |

### 3.6 Pi Agent Workspace Summary / QA

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| PI-001 | 生成 Workspace Summary | Server 已有同步 Context | 触发 Pi Agent summary | 生成包含进展、风险、下一步的 Summary ContextItem | P0 |
| PI-002 | Summary 来源引用 | Context 中有 Task/文档/输出 | 查看 Summary | Summary 能引用来源 ContextItem / Task / 文档 | P0 |
| PI-003 | 进展 QA | 用户在 Inbox 中询问“现在做到哪里了” | Pi Agent 回复 | 回复基于共享 Context，不是泛泛回答 | P0 |
| PI-004 | 风险识别 | Context 中有失败 TaskRun 或阻塞说明 | 触发 Pi Agent | 生成 risk 类型 InboxItem 或 Summary 条目 | P0 |
| PI-005 | 待决事项识别 | Context 中存在需要确认的 Agent 建议 | 触发 Pi Agent | 生成 pending_decision InboxItem | P0 |
| PI-006 | 无 Context 情况 | 新 Workspace 无内容 | 触发 Summary / QA | 明确说明缺少上下文，不编造内容 | P0 |

### 3.7 Inbox / Notification

| ID | 用例 | 前置条件 | 步骤 | 预期结果 | 优先级 |
|---|---|---|---|---|---|
| INBOX-001 | 展示服务端推送 | Pi Agent 生成 InboxItem | 打开 Inbox | 显示 summary/risk/pending_decision 消息 | P0 |
| INBOX-002 | Inbox 作为系统会话 | 打开 Inbox | 查看中央会话栏 | 只有一个 Server Agent 系统会话，不在本地空间新增普通 Task | P0 |
| INBOX-003 | 追问 Pi Agent | Inbox 中输入问题 | 发送 | Pi Agent 基于团队 Context 回复 | P0 |
| INBOX-004 | 标记已读 | 未读 InboxItem | 点击或打开消息 | 状态变为 `read` 并同步 | P0 |
| INBOX-005 | 解决待决事项 | pending_decision | 点击解决 | 状态变为 `resolved` 并同步 | P0 |
| INBOX-006 | 忽略通知 | risk 或 summary | 点击忽略 | 状态变为 `dismissed`，不再高亮 | P1 |
| INBOX-007 | 来源跳转 | InboxItem 有 sourceContextItemId | 点击来源 | 跳转到对应 Workspace / Task / ContextItem | P0 |

## 4. 端到端验收用例

### E2E-001：10 分钟新团队协作闭环

| 项目 | 内容 |
|---|---|
| 前置条件 | 应用可启动，Server 可用，至少一个 Runtime 可用或有 Runtime mock |
| 步骤 | 创建 Workspace → 创建 Task → 选择 Runtime → 执行 Task → Agent 输出进入 Context → push Sync → 第二成员 pull → Pi Agent 生成 Summary → Inbox 收到推送 |
| 预期结果 | 第二成员能看到共享 Context，Inbox 能看到 Pi Agent 总结，并能追问来源 |
| 优先级 | P0 |

### E2E-002：离线后恢复同步

| 项目 | 内容 |
|---|---|
| 前置条件 | Workspace 已创建，Server 可人为断开 |
| 步骤 | 断开 Server → 创建 Task 并产生 ContextItem → 恢复 Server → push pending → 另一个成员 pull |
| 预期结果 | 离线期间 ContextItem 不丢失，恢复后成功同步 |
| 优先级 | P0 |

### E2E-003：Pi Agent 基于真实 Context 回答问题

| 项目 | 内容 |
|---|---|
| 前置条件 | Context 中包含 Task、文档、Agent 输出和至少一个风险 |
| 步骤 | 打开 Inbox → 询问“当前最大的风险是什么，来源在哪里” |
| 预期结果 | Pi Agent 回答风险并给出来源 Context，而不是泛泛解释 |
| 优先级 | P0 |

## 5. 回归测试清单

每次涉及 MVP 主链路的修改后，至少回归：

1. `npm run typecheck` 通过。
2. Workspace 创建、恢复、路径边界校验通过。
3. Task 创建、Runtime 执行、TaskRun 状态更新通过。
4. Agent 输出和错误能写入 ContextItem。
5. Context Sync pending / synced / failed 状态正确。
6. Pi Agent Summary 能写入 Context 并推送 Inbox。
7. Inbox 单一系统会话不创建本地 Task。
8. 右侧 Document Workspace 能打开 Markdown 并加入 Task Context。

