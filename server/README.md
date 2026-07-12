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

The concrete framework, database, and deployment layout are intentionally left open until the server implementation plan is finalized.
