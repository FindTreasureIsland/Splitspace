# Repository Guidelines

## Project Structure & Module Organization

This repository contains the Splitspace Electron prototype plus product and architecture documents. Keep source-of-truth documents under `docs/architecture/`:

- `splitspace-mvp-functional-inventory.md` defines the Phase 1 MVP scope, user stories, page list, and acceptance criteria.
- `splitspace-system-architecture.md` defines the Electron architecture, process boundaries, domain model, and security constraints.

Use `/Users/crio/Documents/GitHub/desktop-cc-gui` as the local reference project for AI engine runtime, workspace management, Composer/message flow, file-system handling, and session management patterns.

Application code follows the documented architecture: Renderer code lives under `src/renderer/`, Main process code under `src/main/`, preload bridge code under `src/preload/`, and shared domain types under `src/shared/`.

## Build, Test, and Development Commands

Use the scripts in `package.json`:

- `npm install` — install the Electron, Vite, React, and TypeScript toolchain.
- `npm run dev` — launch the Vite renderer for browser-based UI work.
- `npm run electron:dev` — launch the Electron desktop shell against Vite.
- `npm run build` — type-check and build Renderer, Main, and Preload output.
- `npm run typecheck` — run TypeScript checks without emitting files.

Document any new command in `README.md` and keep this file updated.

## Coding Style & Naming Conventions

Use concise, descriptive names that match the architecture documents: `Workspace`, `EngineProfile`, `Session`, `Message`, `ContextRef`, `FileNode`, and `SessionEvent`. Prefer TypeScript for app code, typed IPC payloads, and runtime validation at the Preload/Main boundary. Keep Renderer code free of direct Node APIs; expose capabilities through `window.splitspace` only.

For Markdown, use sentence-case headings, short paragraphs, and tables for scope or acceptance matrices. Preserve Chinese product terminology when editing existing docs.

## Testing Guidelines

Tests are not configured yet. When code is introduced, add focused tests beside the module or in a dedicated `tests/` directory. Cover path validation, workspace-scoped file access, engine adapter lifecycle, session persistence, and IPC payload validation. Name tests after behavior, for example `workspace-path-validation.test.ts`.

## Commit & Pull Request Guidelines

This checkout has no accessible Git history, so no existing commit convention can be inferred. Use clear imperative commits such as `Add MVP architecture guide` or `Define session storage model`. Pull requests should include a summary, affected docs or modules, verification steps, and screenshots for UI changes.

## Security & Configuration Tips

Respect the MVP security model: Renderer must not read disk directly, workspace paths must be canonicalized in Main, file access must stay inside registered workspaces, and secrets or tokens must never be stored in session messages or event logs.
