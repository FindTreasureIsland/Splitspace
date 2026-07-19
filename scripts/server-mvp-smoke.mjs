#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SplitspaceServerApp } from '../server/api/dist/app.js';
import { JsonDataStore } from '../server/api/dist/db/store.js';

const tempDir = await mkdtemp(join(tmpdir(), 'splitspace-smoke-'));
let server;

try {
  const store = new JsonDataStore(join(tempDir, 'state.json'));
  const app = new SplitspaceServerApp(store, {
    artifactRootPath: join(tempDir, 'artifacts'),
    systemAgentRuntime: 'local',
    systemAgentProvider: 'anthropic',
    systemAgentModel: 'claude-3-7-sonnet-20250219',
  });
  server = app.createHttpServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const owner = await json(baseUrl, '/auth/dev-login', { method: 'POST', body: { email: 'smoke-owner@example.test', displayName: 'Smoke Owner' } });
  const member = await json(baseUrl, '/auth/dev-login', { method: 'POST', body: { email: 'smoke-member@example.test', displayName: 'Smoke Member' } });
  const workspace = (await json(baseUrl, '/workspaces', { method: 'POST', token: owner.token, body: { name: 'Smoke Workspace' } })).workspace;
  await json(baseUrl, `/workspaces/${workspace.id}/members`, { method: 'POST', token: owner.token, body: { userId: member.user.id, role: 'member', status: 'active' } });

  const contextItem = (await json(baseUrl, `/workspaces/${workspace.id}/context-items`, {
    method: 'POST',
    token: owner.token,
    body: {
      type: 'document',
      source: 'user',
      contributionState: 'accepted',
      summary: 'Smoke context item for Phase 6 acceptance',
      taskId: 'smoke-task',
      payload: { path: '/workspace/docs/smoke.md', content: '自动同步、Inbox 和 artifact smoke path.' },
    },
  })).item;
  await json(baseUrl, `/workspaces/${workspace.id}/tasks/smoke-task/context-links`, { method: 'POST', token: owner.token, body: { contextItemId: contextItem.id, relation: 'reference' } });

  const content = Buffer.from('# Smoke Artifact\n用于 Phase 6 验收。\n');
  const artifact = (await json(baseUrl, `/workspaces/${workspace.id}/artifacts/init-upload`, {
    method: 'POST',
    token: owner.token,
    body: {
      contextItemId: contextItem.id,
      artifactType: 'markdown_snapshot',
      contentHash: createHash('sha256').update(content).digest('hex'),
      mimeType: 'text/markdown',
      fileName: 'smoke.md',
      byteSize: content.byteLength,
    },
  })).artifact;
  await raw(baseUrl, `/workspaces/${workspace.id}/artifacts/${artifact.id}/content`, { method: 'PUT', token: owner.token, body: content, contentType: 'text/markdown' });
  await json(baseUrl, `/workspaces/${workspace.id}/artifacts/${artifact.id}/complete`, { method: 'POST', token: owner.token });

  const pack = await json(baseUrl, `/workspaces/${workspace.id}/system-agent/context-pack`, { method: 'POST', token: owner.token, body: { packType: 'summary' } });
  assert.equal(pack.run.status, 'success');
  const inbox = await json(baseUrl, `/workspaces/${workspace.id}/inbox`, { token: member.token });
  assert.ok(inbox.items.length > 0, 'member should receive inbox items');
  const qa = await json(baseUrl, `/inbox/${inbox.items[0].id}/reply`, { method: 'POST', token: member.token, body: { body: '这条上下文说明了什么？' } });
  assert.ok(qa.answer, 'server agent should answer inbox follow-up');

  console.log('Splitspace MVP smoke passed.');
  console.log(`- workspace: ${workspace.id}`);
  console.log(`- contextItem: ${contextItem.id}`);
  console.log(`- artifact: ${artifact.id}`);
  console.log(`- inboxItems: ${inbox.items.length}`);
} finally {
  if (server) await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  await rm(tempDir, { recursive: true, force: true });
}

async function json(baseUrl, path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  let body = options.body;
  if (body !== undefined) {
    body = JSON.stringify(body);
    headers['content-type'] = 'application/json';
  }
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers, body });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${path} failed: ${response.status} ${JSON.stringify(payload)}`);
  return payload;
}

async function raw(baseUrl, path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.contentType) headers['content-type'] = options.contentType;
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${path} failed: ${response.status} ${await response.text()}`);
}
