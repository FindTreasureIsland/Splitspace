import type { SplitspaceSnapshot } from '../shared/domain.js';

export const snapshot: SplitspaceSnapshot = {
  activeWorkspaceId: 'workspace-splitspace',
  workspaces: [
    {
      id: 'workspace-work',
      name: '工作',
      rootPath: '/Users/crio/Library/CloudStorage/OneDrive-个人/Obsidian/工作',
      ownerId: 'user-crio',
      syncState: 'pending',
      lastOpenedAt: 'Today',
      fileCount: 0,
      sessionCount: 0
    },
    {
      id: 'workspace-slides',
      name: '幻灯片',
      rootPath: '/Users/crio/my-slide',
      ownerId: 'user-crio',
      syncState: 'pending',
      lastOpenedAt: 'Today',
      fileCount: 0,
      sessionCount: 0
    },
    {
      id: 'workspace-splitspace',
      name: 'Splitspace',
      rootPath: '/Users/crio/Documents/GitHub/Splitspace',
      ownerId: 'user-crio',
      syncState: 'pending',
      lastOpenedAt: '1 min ago',
      fileCount: 148,
      sessionCount: 12
    }
  ],
  workspaceMembers: [
    {
      workspaceId: 'workspace-splitspace',
      userId: 'user-crio',
      displayName: 'Crio',
      role: 'owner',
      status: 'active',
      joinedAt: '2026-07-10T08:30:00.000Z'
    },
    {
      workspaceId: 'workspace-splitspace',
      userId: 'user-product-agent',
      displayName: 'Pi Agent',
      role: 'member',
      status: 'active',
      joinedAt: '2026-07-10T08:35:00.000Z'
    }
  ],
  engineProfiles: [
    {
      id: 'engine-codex',
      provider: 'local-cli',
      displayName: 'Codex CLI',
      command: 'codex',
      args: ['--model', 'default'],
      status: 'available'
    }
  ],
  runtimeProfiles: [
    {
      id: 'engine-codex',
      provider: 'local-cli',
      displayName: 'Codex CLI',
      command: 'codex',
      args: ['--model', 'default'],
      status: 'available'
    },
    {
      id: 'server-pi-agent',
      provider: 'server-agent',
      displayName: 'Pi Agent',
      command: 'pi-agent',
      args: ['workspace-summary'],
      status: 'available'
    }
  ],
  sessions: [
    {
      id: 'session-architecture',
      workspaceId: 'workspace-splitspace',
      engineProfileId: 'engine-codex',
      title: '阅读设计问答目录',
      status: 'idle',
      updatedAt: 'now',
      messages: []
    },
    {
      id: 'session-mvp-scope',
      workspaceId: 'workspace-splitspace',
      engineProfileId: 'engine-codex',
      title: 'MVP scope split',
      status: 'idle',
      updatedAt: 'Today',
      messages: []
    },
    {
      id: 'session-engine-error',
      workspaceId: 'workspace-splitspace',
      engineProfileId: 'engine-codex',
      title: 'Engine setup issue',
      status: 'error',
      updatedAt: 'Yesterday',
      messages: []
    },
    {
      id: 'session-context-strategy',
      workspaceId: 'workspace-splitspace',
      engineProfileId: 'engine-codex',
      title: 'File context strategy',
      status: 'archived',
      updatedAt: 'Jun 25',
      messages: []
    }
  ],
  tasks: [
    {
      id: 'task-client-architecture-alignment',
      workspaceId: 'workspace-splitspace',
      title: '对齐 Client 与 MVP 架构',
      goal: '根据 MVP 架构设计调整 Client 的本地领域模型和 IPC 边界。',
      status: 'running',
      runtimeProfileId: 'engine-codex',
      createdBy: 'user-crio',
      createdAt: '2026-07-10T09:00:00.000Z',
      updatedAt: '2026-07-10T09:40:00.000Z',
      participantUserIds: ['user-crio'],
      expectedOutput: '类型、Main service、preload API 与本地投影能力完成拆分。'
    },
    {
      id: 'task-pi-agent-summary',
      workspaceId: 'workspace-splitspace',
      title: '生成 Workspace 今日摘要',
      goal: '由 Server 端 Pi Agent 汇总团队共享 Context 并推送到成员 Inbox。',
      status: 'ready',
      runtimeProfileId: 'server-pi-agent',
      createdBy: 'user-crio',
      createdAt: '2026-07-10T09:10:00.000Z',
      expectedOutput: '今日重点、风险和待决事项。'
    }
  ],
  taskRuns: [
    {
      id: 'run-client-architecture-alignment-1',
      taskId: 'task-client-architecture-alignment',
      runtimeProfileId: 'engine-codex',
      status: 'running',
      startedAt: '2026-07-10T09:05:00.000Z'
    }
  ],
  contextItems: [
    {
      id: 'ctx-mvp-collaboration-principle',
      workspaceId: 'workspace-splitspace',
      type: 'decision',
      sourceId: 'task-client-architecture-alignment',
      summary: 'SplitSpace 的产品出发点应围绕 AI-native 团队协作。',
      payload: {
        taskId: 'task-client-architecture-alignment',
        decision: '所有功能都需要说明增强 Human-Human、Human-Agent 或 Agent-Agent 中的哪一种协作。'
      },
      version: 1,
      syncState: 'synced',
      createdAt: '2026-07-10T09:20:00.000Z'
    },
    {
      id: 'ctx-pi-agent-summary-20260710',
      workspaceId: 'workspace-splitspace',
      type: 'summary',
      sourceId: 'task-pi-agent-summary',
      summary: 'Pi Agent 识别出当前重点是完成本地 Context / Inbox / Sync 投影。',
      payload: {
        taskId: 'task-pi-agent-summary',
        focus: ['补 Context 本地投影', '补 Inbox 推送入口', '补 Sync 状态 API'],
        risks: ['暂未接入真实 Server Sync', 'Pi Agent 仍为架构占位']
      },
      version: 1,
      syncState: 'pending',
      createdAt: '2026-07-10T09:35:00.000Z'
    },
    {
      id: 'ctx-main-service-split-output',
      workspaceId: 'workspace-splitspace',
      type: 'agent_output',
      sourceId: 'task-client-architecture-alignment',
      summary: 'Main service 与 preload API 已拆分为分组能力。',
      payload: {
        taskId: 'task-client-architecture-alignment',
        files: ['src/main/services/*', 'src/preload/preload.ts', 'src/shared/domain.ts']
      },
      version: 1,
      syncState: 'pending',
      createdAt: '2026-07-10T09:38:00.000Z'
    }
  ],
  inboxItems: [
    {
      id: 'inbox-pi-summary-20260710',
      workspaceId: 'workspace-splitspace',
      recipientUserId: 'user-crio',
      sourceContextItemId: 'ctx-pi-agent-summary-20260710',
      type: 'summary',
      title: 'Pi Agent 今日摘要',
      summary: '当前应完成本地 Context、Inbox 与 Sync 投影，为团队共享 Context 做准备。',
      status: 'unread',
      priority: 'normal',
      createdAt: '2026-07-10T09:36:00.000Z',
      target: {
        workspaceId: 'workspace-splitspace',
        taskId: 'task-pi-agent-summary',
        contextItemId: 'ctx-pi-agent-summary-20260710'
      }
    },
    {
      id: 'inbox-sync-risk-20260710',
      workspaceId: 'workspace-splitspace',
      recipientUserId: 'user-crio',
      sourceContextItemId: 'ctx-pi-agent-summary-20260710',
      type: 'risk',
      title: '共享 Context 同步尚未接入真实 Server',
      summary: 'MVP 当前先实现本地投影和 API，后续再替换为 Cloudflare Server Sync。',
      status: 'unread',
      priority: 'high',
      createdAt: '2026-07-10T09:37:00.000Z',
      target: {
        workspaceId: 'workspace-splitspace',
        contextItemId: 'ctx-pi-agent-summary-20260710'
      }
    }
  ],
  syncOutboxItems: [
    {
      id: 'sync-ctx-pi-agent-summary-20260710',
      workspaceId: 'workspace-splitspace',
      entityType: 'context_item',
      entityId: 'ctx-pi-agent-summary-20260710',
      operation: 'create',
      payload: {
        contextItemId: 'ctx-pi-agent-summary-20260710'
      },
      status: 'pending',
      createdAt: '2026-07-10T09:35:30.000Z'
    },
    {
      id: 'sync-inbox-pi-summary-20260710',
      workspaceId: 'workspace-splitspace',
      entityType: 'inbox_item',
      entityId: 'inbox-pi-summary-20260710',
      operation: 'create',
      payload: {
        inboxItemId: 'inbox-pi-summary-20260710'
      },
      status: 'pending',
      createdAt: '2026-07-10T09:36:30.000Z'
    }
  ],
  fileNodes: [
    { id: 'docs', path: 'docs', name: 'docs', type: 'directory', depth: 0 },
    { id: 'docs-architecture', path: 'docs/architecture', name: 'architecture', type: 'directory', depth: 1 },
    {
      id: 'mvp-doc',
      path: 'docs/architecture/splitspace-mvp-functional-inventory.md',
      name: 'splitspace-mvp-functional-inventory.md',
      type: 'file',
      depth: 2
    },
    {
      id: 'architecture-doc',
      path: 'docs/architecture/splitspace-system-architecture.md',
      name: 'splitspace-system-architecture.md',
      type: 'file',
      depth: 2
    },
    { id: 'src', path: 'src', name: 'src', type: 'directory', depth: 0 },
    { id: 'agents', path: 'AGENTS.md', name: 'AGENTS.md', type: 'file', depth: 0 }
  ],
  documentPreview: `# Repository Guidelines

## Project Structure & Module Organization

This repository currently documents the Splitspace product and architecture. Keep source-of-truth documents under docs/architecture/.

- splitspace-mvp-functional-inventory.md defines the Phase 1 MVP scope, user stories, page list, and acceptance criteria.
- splitspace-system-architecture.md defines the Electron architecture, process boundaries, domain model, and security constraints.

Use /Users/crio/Documents/GitHub/desktop-cc-gui as the local reference project for AI engine runtime, workspace management, Composer/message flow, file-system handling, and session management patterns.

## Build, Test, and Development Commands

No package manifest or build tooling existed initially. The prototype now includes Vite, React, TypeScript, and Electron scripts.

## Security & Configuration Tips

Renderer must not read disk directly; all local capabilities go through preload typed IPC.`
};
