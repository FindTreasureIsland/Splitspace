# Splitspace 第一期 MVP 自动化测试方案

> 创建日期：2026-07-12  
> 适用范围：第一期 MVP 自动化测试建设、CI 规划、回归测试脚本设计。  
> 当前工程状态：`package.json` 目前只有 `dev`、`electron:dev`、`build`、`preview`、`typecheck`，尚未配置测试框架。

## 1. 自动化测试目标

自动化测试服务于第一期 MVP 主链路：

```text
Workspace
  → Task
  → Agent Runtime
  → ContextItem
  → SyncOutbox
  → Server Context Store
  → Pi Agent Summary / QA
  → Inbox
```

测试目标分三层：

| 层级 | 目标 | 主要覆盖 |
|---|---|---|
| 单元测试 | 保护领域逻辑和安全边界 | 路径校验、状态流转、ContextItem 生成、Sync 状态机 |
| 集成测试 | 保护 Main / Preload / Service 数据流 | Workspace store、TaskRun、Context service、Inbox service、Sync service |
| 端到端测试 | 保护用户可感知 MVP 闭环 | 创建 Workspace、创建 Task、执行 Runtime、同步 Context、Inbox 追问 |

## 2. 推荐测试技术栈

| 能力 | 推荐方案 | 说明 |
|---|---|---|
| TypeScript 单元测试 | Vitest | 适合 Vite / TS 项目，启动快 |
| React 组件测试 | React Testing Library + Vitest | 测试 UI 行为，不依赖真实 Electron |
| Electron E2E | Playwright Electron 或 Spectron 替代方案 | 用于桌面端 smoke test |
| Main service 集成测试 | Vitest + 临时目录 fixture | 测试文件系统、store、service 状态 |
| Server API 测试 | Vitest 或 API-level test runner | 测试 Sync / Pi Agent API |
| Runtime mock | 本地 mock CLI | 避免自动化测试依赖真实 Claude / Codex 调用 |

## 3. 建议新增脚本

后续实施自动化测试时，建议在 `package.json` 中新增：

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "test:unit": "vitest run tests/unit",
    "test:integration": "vitest run tests/integration",
    "test:e2e": "playwright test",
    "test:smoke": "playwright test tests/e2e/smoke.spec.ts"
  }
}
```

第一期最小要求：

1. `npm run typecheck`
2. `npm run test:unit`
3. `npm run test:integration`
4. `npm run test:smoke`

## 4. 推荐测试目录结构

```text
tests/
├── fixtures/
│   ├── workspaces/
│   ├── runtime-mock/
│   └── server-context/
├── unit/
│   ├── workspace-path-validation.test.ts
│   ├── task-status-machine.test.ts
│   ├── context-item-factory.test.ts
│   └── sync-outbox-state.test.ts
├── integration/
│   ├── workspace-service.test.ts
│   ├── task-service.test.ts
│   ├── context-service.test.ts
│   ├── inbox-service.test.ts
│   └── sync-service.test.ts
└── e2e/
    ├── mvp-collaboration-smoke.spec.ts
    ├── inbox-pi-agent.spec.ts
    └── document-context.spec.ts
```

说明：

- `tests/fixtures/workspaces/` 放测试用 Workspace 文件树。
- `tests/fixtures/runtime-mock/` 放模拟 Agent Runtime 的 CLI 脚本。
- `tests/fixtures/server-context/` 放 Server Sync / Pi Agent 测试数据。
- 测试运行时应使用临时目录，不污染真实用户 Workspace。

## 5. Mock 策略

### 5.1 Agent Runtime mock

真实 Claude / Codex Runtime 不应作为自动化测试依赖。建议提供一个本地 mock CLI：

```text
mock-agent-runtime --task-id <id> --mode success
mock-agent-runtime --task-id <id> --mode fail
mock-agent-runtime --task-id <id> --mode slow
```

输出约定：

| 模式 | 行为 |
|---|---|
| success | 输出固定 markdown 文本，exit code 0 |
| fail | 输出错误信息，exit code 1 |
| slow | 分段输出，用于测试 streaming / running 状态 |

### 5.2 Server mock

第一期自动化测试中，Server 可以先使用本地 mock API：

| API | 行为 |
|---|---|
| `pushContextItems` | 保存 append-only ContextItem，返回 ack |
| `pullContextItems` | 按 workspaceId 和 cursor 返回增量 |
| `generateWorkspaceSummary` | 读取 ContextItem，返回固定 Summary / Risk / Pending Decision |
| `listInboxItems` | 返回 Pi Agent 生成的 InboxItem |
| `updateInboxStatus` | 更新 read / resolved / dismissed 状态 |

## 6. 单元测试计划

| ID | 测试文件 | 覆盖内容 | 必须断言 |
|---|---|---|---|
| UNIT-001 | `workspace-path-validation.test.ts` | rootPath canonicalize、越界路径拦截 | Workspace 外路径被拒绝 |
| UNIT-002 | `task-status-machine.test.ts` | Task / TaskRun 状态流转 | 非法状态流转被拒绝或无效 |
| UNIT-003 | `context-item-factory.test.ts` | 从 Task、Message、AgentOutput 生成 ContextItem | 类型、workspaceId、taskId、source 正确 |
| UNIT-004 | `sync-outbox-state.test.ts` | pending/syncing/synced/failed 状态 | 失败不丢数据，可重试 |
| UNIT-005 | `inbox-status.test.ts` | unread/read/resolved/dismissed | 状态更新符合预期 |
| UNIT-006 | `document-kind-detection.test.ts` | Markdown/PDF/DOCX/Image/Text 类型识别 | 扩展名与 renderer kind 匹配 |

## 7. 集成测试计划

| ID | 测试文件 | 场景 | 必须断言 |
|---|---|---|---|
| INT-001 | `workspace-service.test.ts` | 创建并恢复 Workspace | 重启 service 后数据仍存在 |
| INT-002 | `task-service.test.ts` | 创建 Task 并执行 mock Runtime | TaskRun 状态与输出正确 |
| INT-003 | `context-service.test.ts` | Task / Agent 输出写入 Context | ContextItem 可按 workspaceId/taskId 查询 |
| INT-004 | `sync-service.test.ts` | push pending 成功 | outbox 状态变为 synced |
| INT-005 | `sync-service.test.ts` | push 失败后重试 | 不重复、不丢失 ContextItem |
| INT-006 | `inbox-service.test.ts` | Pi Agent 生成 InboxItem 后更新状态 | 状态可持久化并可查询 |
| INT-007 | `document-context.test.ts` | 文档加入 Task Context | 生成 document/file_ref ContextItem |

## 8. E2E / Smoke 测试计划

### 8.1 MVP 主链路 Smoke

| ID | 场景 | 步骤 | 通过标准 |
|---|---|---|---|
| E2E-001 | 新团队协作闭环 | 创建 Workspace → 创建 Task → 选择 mock Runtime → 执行 → 输出进入 Context → push → Pi Agent summary → Inbox 收到推送 | UI 可完成全流程，数据可恢复 |

### 8.2 Inbox 与 Pi Agent

| ID | 场景 | 步骤 | 通过标准 |
|---|---|---|---|
| E2E-002 | Inbox 系统会话 | 点击 Inbox → 查看 Pi Agent 推送 → 追问“当前风险是什么” | 不创建本地 Task；回复基于 Context |
| E2E-003 | Inbox 来源跳转 | 打开 risk / pending decision 消息 → 点击来源 | 跳转到对应 Task / ContextItem |

### 8.3 Document Context

| ID | 场景 | 步骤 | 通过标准 |
|---|---|---|---|
| E2E-004 | 文档加入 Task Context | 打开右侧 Document Workspace → 选择 Markdown → 加入当前 Task Context | Task 上出现 document/file_ref ContextRef |
| E2E-005 | 文件搜索展开目录 | 搜索深层 Markdown 文件 | 命中目录自动展开，文件可打开 |

## 9. CI 建议

第一阶段 CI 不需要复杂发布流水线，只需要保护 MVP 主链路：

```text
pull request
  ↓
npm ci
  ↓
npm run typecheck
  ↓
npm run test:unit
  ↓
npm run test:integration
  ↓
npm run test:smoke
```

建议策略：

| 阶段 | 必须通过 | 可选 |
|---|---|---|
| PR 阶段 | typecheck、unit、integration | smoke |
| main 分支 | typecheck、unit、integration、smoke | build |
| release 前 | typecheck、unit、integration、smoke、build | 手工演示验收 |

## 10. 自动化测试落地顺序

| 顺序 | 工作 | 原因 |
|---|---|---|
| 1 | 引入 Vitest | 最小成本保护 domain/service 逻辑 |
| 2 | 增加路径校验与状态机单测 | 安全边界和 Task 闭环最关键 |
| 3 | 增加 ContextItem factory 单测 | Context 是产品核心资产 |
| 4 | 增加 Main service 集成测试 | 验证持久化和 IPC 背后的真实逻辑 |
| 5 | 增加 Runtime mock | 让 TaskRun 自动化可重复 |
| 6 | 增加 Sync mock server | 验证团队共享 Context |
| 7 | 增加 Electron smoke test | 验证用户可感知主链路 |

## 11. 完成标准

第一期自动化测试建设完成时，应满足：

1. `npm run typecheck` 可稳定通过。
2. 单元测试覆盖 Workspace 路径安全、Task 状态流转、ContextItem 生成、SyncOutbox 状态。
3. 集成测试覆盖 Workspace、Task、Context、Sync、Inbox service。
4. E2E smoke 覆盖 MVP 主链路。
5. 测试不依赖真实用户目录、真实 Agent 账号或外部大模型调用。
6. 每个 P0 功能至少有一条手工测试用例和一条自动化测试计划映射。

