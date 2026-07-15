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

Type-check only the Server API:

```bash
npm run server:typecheck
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
