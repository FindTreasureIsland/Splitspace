# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Splitspace is an Electron + React + TypeScript prototype for an AI-native "project space" desktop app. It is in an early, single-developer prototype phase (see `docs/development-log.md`): most UI state (sessions, tabs, sidebar collapse, annotations) is still in-memory only, and the file tree / workspace data are fixture-backed rather than reading the real filesystem.

Source-of-truth product/architecture docs live under `docs/architecture/`:
- `splitspace-mvp-functional-inventory.md` — Phase 1 MVP scope, user stories, page list, acceptance criteria.
- `splitspace-system-architecture.md` — target Electron architecture, process boundaries, domain model, security constraints (some of this is aspirational; current code is a subset).

Use `/Users/crio/Documents/GitHub/desktop-cc-gui` (referred to as "ccgui" in docs/comments) as the reference project for AI engine runtime, workspace management, Composer/message flow, file-system handling, and session management patterns — the code here is deliberately modeled after it.

## Commands

- `npm install` — install dependencies.
- `npm run dev` — Vite dev server only (renderer in a browser, no Electron/IPC).
- `npm run electron:dev` — builds the Electron main/preload output, then launches Vite + Electron together against `http://127.0.0.1:5173`.
- `npm run build` — full build: `tsc` (renderer typecheck), `vite build` (renderer bundle to `dist/renderer`), then `tsc -p tsconfig.electron.json` (main/preload to `dist/main`, `dist/preload`).
- `npm run typecheck` — renderer/shared typecheck only (`tsc --noEmit`, uses `tsconfig.json`).
- `npm run preview` — preview the built Vite renderer.

There is no test runner, lint config, or single-test command configured yet. Tests are not present in the repo (see AGENTS.md "Testing Guidelines" — add them beside the module or under a `tests/` dir when introducing test coverage, named after behavior, e.g. `workspace-path-validation.test.ts`).

Two separate TypeScript configs matter:
- `tsconfig.json` covers `src/renderer` + `src/shared` (DOM lib, `noEmit`, used by `npm run typecheck`).
- `tsconfig.electron.json` covers `src/main` + `src/preload` + `src/shared` (Node types, `NodeNext` modules, emits to `dist/`).

## Architecture

Three-process Electron split, communicating only through typed IPC — this boundary is the most important thing to preserve when making changes:

- **`src/main/main.ts`** — the Electron main process. Owns all Node/OS access: creates the `BrowserWindow`, registers every `ipcMain.handle` channel (`splitspace:getSnapshot`, `splitspace:sessions:get/save`, `splitspace:markdown:open`, `splitspace:claude:send`, `splitspace:terminal:open/write/resize/close`), persists session state to a JSON file under `app.getPath('userData')`, and manages `node-pty` terminal sessions in a `Map` keyed by `terminalId`.
- **`src/main/fixture.ts`** — hardcoded `SplitspaceSnapshot` fixture (workspaces, engine profiles, sessions, file nodes, doc preview text) returned by `splitspace:getSnapshot`. This is the current stand-in for real workspace/session persistence described in the architecture doc.
- **`src/preload/preload.ts`** — the only bridge between renderer and main. Exposes `window.splitspace` (typed as `SplitspaceApi`) via `contextBridge.exposeInMainWorld`. Renderer code must never import Node/Electron APIs directly — everything goes through this object.
- **`src/shared/domain.ts`** — the single source of truth for every IPC payload/response type (`ClaudeSendRequest`, `ClaudeStreamEvent`, `TerminalOpenRequest`, `PersistedSessionState`, `SplitspaceApi`, etc.) and core domain types (`Workspace`, `EngineProfile`, `Session`, `Message`, `ContextRef`, `FileNode`). Imported by all three processes — when changing an IPC contract, update this file first, then main and preload together.
- **`src/renderer/app/App.tsx`** — the entire renderer UI in one large file (~2400 lines): top-level `App` state (sessions, open tabs, sidebar collapse, active runs) plus most feature components (`TitleBar`, `LeftNavigation`, `WorkspacePanel`, `ComposerModule`, `SlashCommandMenu`, `ConversationTimeline`/`SessionStreamRow`/`AgentMessageBlock`, `ContinuousMarkdownPreview`/`MarkdownPreviewBlock`, `TerminalSidebar`, etc.). There is no `src/renderer/features/` split yet, unlike what `splitspace-system-architecture.md` recommends — new feature work currently gets added as new components/state inside this file.
- **`src/renderer/styles/global.css`** — single global stylesheet (~2800 lines) for the whole app; no CSS modules or per-component styles.

### Claude Code CLI integration (`runClaudeTurn` in `main.ts`)

The AI engine adapter spawns the user's local `claude` CLI as a subprocess rather than calling an API directly:
- Invoked via shell as `command claude "$@"` with `-p '' --input-format stream-json --output-format stream-json --verbose --include-partial-messages`, plus `--permission-mode`/`--dangerously-skip-permissions`, optional `--model`/`--effort`, and `--resume <id>` or `--session-id <runId>` depending on `continueSession`/`claudeSessionId`.
- The prompt (with trailing chat history and a fixed system-style preamble from `buildClaudePrompt`) is written as a single JSON `user` message to stdin, then stdin is closed — not passed as a CLI arg, to avoid shell-escaping and `--add-dir` argument-parsing issues.
- `convertClaudeLine` parses each stdout line of the CLI's `stream-json` output and maps it to the app's own `ClaudeStreamEvent` union (`started`, `turn_started`, `status`, `tool_started`, `tool_completed`, `chunk`, `done`, `error`), which is pushed to the renderer over `splitspace:claude:stream`.
- Renderer session state tracks `activeRunIds` per session (not one global running state) so multiple sessions can have independent in-flight turns.

### Terminal integration

`node-pty` spawns a real `zsh -il` per `terminalId`, scoped to the resolved workspace path (`resolveWorkspacePath`). Output streams back over `splitspace:terminal:output`; write/resize/close are separate IPC calls keyed by `terminalId`. `ensureNodePtySpawnHelperExecutable` works around a packaging quirk where node-pty's `spawn-helper` binary loses its executable bit.

## Security constraints (per AGENTS.md and the architecture doc)

- Renderer must never read disk or spawn processes directly — only through `window.splitspace`.
- Workspace/file paths must be canonicalized and access-checked in the main process (this is not yet fully implemented — `resolveWorkspacePath` currently just resolves against the fixture data).
- Do not store secrets, tokens, or full env dumps in session messages, event logs, or committed fixtures.
- Preserve Chinese product terminology when editing existing docs (per AGENTS.md).

## Coding conventions

- Domain names should match `docs/architecture/splitspace-system-architecture.md` and `src/shared/domain.ts`: `Workspace`, `EngineProfile`, `Session`, `Message`, `ContextRef`, `FileNode`, `SessionEvent`.
- IPC payloads are typed end-to-end through `src/shared/domain.ts`; avoid widening these to `any`.
- Markdown docs use sentence-case headings, short paragraphs, and tables for scope/acceptance matrices.
