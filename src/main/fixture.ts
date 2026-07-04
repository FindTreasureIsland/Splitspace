import type { SplitspaceSnapshot } from '../shared/domain.js';

export const snapshot: SplitspaceSnapshot = {
  activeWorkspaceId: 'workspace-splitspace',
  workspaces: [
    {
      id: 'workspace-splitspace',
      name: 'Splitspace',
      rootPath: '/Users/crio/Documents/GitHub/Splitspace',
      lastOpenedAt: '1 min ago',
      fileCount: 148,
      sessionCount: 12
    },
    {
      id: 'workspace-reference',
      name: 'desktop-cc-gui',
      rootPath: '/Users/crio/Documents/GitHub/desktop-cc-gui',
      lastOpenedAt: '17 min ago',
      fileCount: 1328,
      sessionCount: 31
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
