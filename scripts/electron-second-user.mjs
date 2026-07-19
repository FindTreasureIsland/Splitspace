#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const userDataDir = process.env.SPLITSPACE_USER_DATA_DIR || '/tmp/splitspace-user-b';
const devServerUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
const devEmail = process.env.SPLITSPACE_DEV_EMAIL || 'user-b@splitspace.dev';
const devName = process.env.SPLITSPACE_DEV_NAME || 'User B';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`Usage: npm run electron:dev:second-user

Environment overrides:
  SPLITSPACE_USER_DATA_DIR  Separate Electron user data directory. Default: /tmp/splitspace-user-b
  SPLITSPACE_DEV_EMAIL      Dev login email for the second user. Default: user-b@splitspace.dev
  SPLITSPACE_DEV_NAME       Dev login display name. Default: User B
  VITE_DEV_SERVER_URL       Existing Vite dev server URL. Default: http://127.0.0.1:5173

Options:
  --reset                   Remove this test user's data directory before starting.
  --dry-run                 Print resolved settings without starting Electron.

Start the normal app first with \`npm run electron:dev\`, then run this script in another terminal.`);
  process.exit(0);
}

if (process.argv.includes('--reset')) {
  const resolvedUserDataDir = resolve(userDataDir);
  if (resolvedUserDataDir === '/' || resolvedUserDataDir === process.env.HOME) {
    console.error(`Refusing to reset unsafe user data directory: ${resolvedUserDataDir}`);
    process.exit(1);
  }
  await rm(resolvedUserDataDir, { recursive: true, force: true });
}

await mkdir(userDataDir, { recursive: true });

if (!existsSync(resolve(repoRoot, 'dist/main/main.js'))) {
  console.error('dist/main/main.js not found. Run `npm run build:electron` first.');
  process.exit(1);
}

console.log('Starting Splitspace second desktop user...');
console.log(`- userData: ${userDataDir}`);
console.log(`- devServer: ${devServerUrl}`);
console.log(`- devUser: ${devName} <${devEmail}>`);

if (process.argv.includes('--dry-run')) {
  process.exit(0);
}

const child = spawn('npx', ['electron', '.'], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'development',
    VITE_DEV_SERVER_URL: devServerUrl,
    SPLITSPACE_USER_DATA_DIR: userDataDir,
    SPLITSPACE_DEV_EMAIL: devEmail,
    SPLITSPACE_DEV_NAME: devName
  }
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 0);
});
