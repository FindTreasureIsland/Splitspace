# Splitspace Server API

Standalone Node + TypeScript API for Splitspace shared team context.

## Commands

```bash
npm run server:dev
npm run server:typecheck
npm run server:build
```

## Implemented MVP scope

- Phase 1: dev login, current user, workspace CRUD, members, membership checks.
- Phase 2: append-only `ContextItem` create/list/get/soft-delete with type and payload validation.
- Phase 3.5: `TaskContextLink` create/list/soft-delete with uniqueness and workspace ownership checks.
- Minimal sync: `POST /sync/push`, `GET /sync/pull`, and `POST /sync/ack` for `context_item` and `task_context_link`.
- Context admin page: open `/` or `/admin/context`, dev-login, choose a workspace, and inspect ContextItems, TaskContextLinks, and serverVersion.

## Data

The local store writes JSON to `server/.data/splitspace-server.json`. Set `SPLITSPACE_SERVER_DATA=/absolute/path.json` to isolate test data.
