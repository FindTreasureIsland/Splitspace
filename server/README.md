# Splitspace Server

This directory contains the server-side workspace for Splitspace.

The first server milestone focuses on the team shared-context loop:

```text
Client Context Sync
  -> Shared Workspace Context
  -> Pi Agent Workspace Summary / QA
  -> Inbox / Notification
  -> Member action
```

Planned responsibilities:

- Workspace membership and minimal identity.
- Shared Workspace Context storage and incremental sync.
- Pi Agent orchestration for summary, QA, risks, and pending decisions.
- Inbox delivery for agent-generated team updates.

## Local API milestone

`server/api` implements Server Phase 1 through Phase 3.5:

- Dev identity: `POST /auth/dev-login`, `GET /auth/me`.
- Workspace and member management with owner/member permissions.
- Shared `ContextItem` storage with workspace-scoped `serverVersion` cursors.
- `TaskContextLink` APIs for task-specific references to shared context.
- Minimal sync endpoints for `context_item` and `task_context_link` entities.
- Lightweight context admin page at `http://127.0.0.1:8787/` and `/admin/context`.

The MVP API uses Node's built-in HTTP server and a local JSON data file at `server/.data/splitspace-server.json` by default. Override the port or data file with `SPLITSPACE_SERVER_PORT` and `SPLITSPACE_SERVER_DATA`.

```bash
npm run server:dev
npm run server:typecheck
```

Use `Authorization: Bearer <token>` with the token returned by `POST /auth/dev-login` for all protected endpoints.
