#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));
assert.equal(packageJson.productName, 'Splitspace', 'productName should be Splitspace');
assert.equal(packageJson.main, 'dist/main/main.js', 'Electron main entry should point at dist/main/main.js');

for (const path of ['dist/main/main.js', 'dist/preload/preload.js', 'dist/renderer/index.html']) {
  assert.ok(existsSync(path), `${path} should exist after build`);
}

const mainSource = readFileSync('dist/main/main.js', 'utf8');
const preloadSource = readFileSync('dist/preload/preload.js', 'utf8');
const rendererIndex = readFileSync('dist/renderer/index.html', 'utf8');

for (const marker of [
  'splitspace:workspaces:create',
  'splitspace:workspaces:getSnapshot',
  'splitspace:claude:send',
  'splitspace:context:addDocumentToTask',
  'splitspace:sync:pullUpdates',
  'splitspace:sync:waitForInboxUpdates',
  'splitspace:terminal:open',
]) {
  assert.ok(mainSource.includes(marker), `Main process should register ${marker}`);
}

for (const marker of ['contextBridge.exposeInMainWorld', 'splitspace', 'waitForInboxUpdates', 'terminalOpen']) {
  assert.ok(preloadSource.includes(marker), `Preload bridge should expose ${marker}`);
}

assert.ok(rendererIndex.includes('script'), 'Renderer build should include script entry');

console.log('Splitspace Electron smoke readiness passed.');
console.log('Manual UI checklist:');
console.log('1. npm run electron:dev');
console.log('2. Create Workspace, create Task, send one Claude Code message, and confirm Context is written.');
console.log('3. In another terminal run: npm run electron:dev:second-user -- --reset');
console.log('4. Confirm shared Workspace Context and Inbox updates sync automatically.');
