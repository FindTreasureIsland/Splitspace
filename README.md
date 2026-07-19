# Splitspace

Splitspace is an Electron + React + TypeScript prototype for an AI-native project space. The current implementation focuses on the functional UI shell described in `docs/architecture/` and the Pencil main layout.

## Development

Install dependencies first:

```bash
npm install
```

Run the renderer in a browser:

```bash
npm run dev
```

Run the Electron desktop shell:

```bash
npm run electron:dev
```

Run the Server API locally:

```bash
npm run server:dev
```

Local Server configuration is loaded from `.env` when present. Start from the example file:

```bash
cp .env.example .env
```

To test the Pi-based Server System Agent, set `SPLITSPACE_SYSTEM_AGENT_RUNTIME=pi` and provide the matching provider API key in `.env`, for example `ANTHROPIC_API_KEY` for `SPLITSPACE_SYSTEM_AGENT_PROVIDER=anthropic`. Use `SPLITSPACE_SYSTEM_AGENT_BASE_URL` for a proxy or compatible gateway, and `SPLITSPACE_SYSTEM_AGENT_MODEL_ID` when the actual gateway model id differs from the Pi template model.

Type-check only the Server API:

```bash
npm run server:typecheck
```

Run the Server API regression tests:

```bash
npm run server:test
```

Run the Electron smoke readiness check:

```bash
npm run electron:smoke
```

Run the MVP client-server smoke path against an isolated temporary Server:

```bash
npm run server:smoke
```

Seed a running local Server with demo users, workspace context, artifact, System Agent output, and Inbox data:

```bash
npm run server:seed
```

Build and type-check the project:

```bash
npm run build
```

## Architecture

- `src/main/` contains the Electron main process and local snapshot fixture.
- `src/preload/` exposes the typed `window.splitspace` bridge.
- `src/shared/` contains domain types shared by Main, Preload, and Renderer.
- `src/renderer/` contains the React interface, feature folders, and styles.
- `server/api/` contains the standalone Node Server API for shared workspace context.

Renderer code does not access Node APIs directly; local capabilities should continue to flow through preload IPC.
