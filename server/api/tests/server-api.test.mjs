import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { SplitspaceServerApp } from '../dist/app.js';
import { JsonDataStore } from '../dist/db/store.js';

const requests = [];
let baseUrl;
let server;
let tempDir;
let owner;
let member;
let ownerToken;
let memberToken;
let workspace;
let contextItem;
let link;

const serverEnv = (root) => ({
  artifactRootPath: join(root, 'artifacts'),
  systemAgentRuntime: 'local',
  systemAgentProvider: 'anthropic',
  systemAgentModel: 'claude-3-7-sonnet-20250219',
  systemAgentModelId: undefined,
  systemAgentBaseUrl: undefined,
  systemAgentApiKey: undefined,
  systemAgentApiKeyEnv: undefined,
});

async function startServer() {
  tempDir = await mkdtemp(join(tmpdir(), 'splitspace-server-test-'));
  const store = new JsonDataStore(join(tempDir, 'state.json'));
  const app = new SplitspaceServerApp(store, serverEnv(tempDir));
  server = app.createHttpServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
}

async function stopServer() {
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
}

async function api(path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  let body = options.body;
  if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
    body = JSON.stringify(body);
    headers['content-type'] = 'application/json';
  }
  if (options.token) {
    headers.authorization = `Bearer ${options.token}`;
  }
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers, body });
  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer());
  requests.push({ path, status: response.status, payload });
  if (options.expectStatus) {
    assert.equal(response.status, options.expectStatus, `${path} should return ${options.expectStatus}`);
    return payload;
  }
  assert.ok(response.ok, `${path} failed with ${response.status}: ${JSON.stringify(payload)}`);
  return payload;
}

async function devLogin(email, displayName) {
  const result = await api('/auth/dev-login', { method: 'POST', body: { email, displayName } });
  return { user: result.user, token: result.token };
}

before(async () => {
  await startServer();
});

after(async () => {
  await stopServer();
});

describe('Splitspace Server MVP API', () => {
  test('authenticates users and creates a shared workspace', async () => {
    const health = await api('/health');
    assert.equal(health.ok, true);

    ({ user: owner, token: ownerToken } = await devLogin('owner@example.test', 'Owner'));
    ({ user: member, token: memberToken } = await devLogin('member@example.test', 'Member'));

    const workspaceResult = await api('/workspaces', { method: 'POST', token: ownerToken, body: { name: 'Phase 6 Workspace' } });
    workspace = workspaceResult.workspace;
    assert.equal(workspace.name, 'Phase 6 Workspace');

    const memberResult = await api(`/workspaces/${workspace.id}/members`, { method: 'POST', token: ownerToken, body: { userId: member.id, role: 'member', status: 'active' } });
    assert.equal(memberResult.member.userId, member.id);
  });

  test('creates context items and task links with source jump metadata', async () => {
    const contextResult = await api(`/workspaces/${workspace.id}/context-items`, {
      method: 'POST',
      token: ownerToken,
      body: {
        type: 'document',
        source: 'user',
        contributionState: 'accepted',
        summary: 'Architecture constraints for acceptance tests',
        taskId: 'task-phase-6',
        payload: { path: '/workspace/docs/architecture.md', quote: 'Renderer cannot read disk directly.' },
      },
    });
    contextItem = contextResult.item;
    assert.equal(contextItem.workspaceId, workspace.id);
    assert.equal(contextItem.serverVersion, 1);

    const linkResult = await api(`/workspaces/${workspace.id}/tasks/task-phase-6/context-links`, {
      method: 'POST',
      token: ownerToken,
      body: { contextItemId: contextItem.id, relation: 'reference' },
    });
    link = linkResult.link;
    assert.equal(link.contextItemId, contextItem.id);

    const listed = await api(`/workspaces/${workspace.id}/tasks/task-phase-6/context-links`, { token: ownerToken });
    assert.equal(listed.links.length, 1);
  });

  test('supports sync push idempotency, pull updates, ack, and validation failures', async () => {
    const pushed = await api('/sync/push', {
      method: 'POST',
      token: memberToken,
      body: {
        workspaceId: workspace.id,
        clientId: 'client-b',
        outboxItemId: 'outbox-1',
        entityType: 'context_item',
        operation: 'create',
        payload: {
          id: 'ctx-client-b-1',
          type: 'decision',
          source: 'user',
          contributionState: 'accepted',
          summary: 'Use automatic sync every 30 seconds',
          payload: { decision: 'auto-sync' },
        },
      },
    });
    assert.equal(pushed.idempotent, false);

    const repeated = await api('/sync/push', {
      method: 'POST',
      token: memberToken,
      body: {
        workspaceId: workspace.id,
        clientId: 'client-b',
        outboxItemId: 'outbox-1',
        entityType: 'context_item',
        operation: 'create',
        payload: {
          id: 'ctx-client-b-1',
          type: 'decision',
          summary: 'Duplicate should be idempotent',
          payload: {},
        },
      },
    });
    assert.equal(repeated.idempotent, true);

    const pulled = await api(`/sync/pull?workspaceId=${workspace.id}&afterVersion=0`, { token: ownerToken });
    assert.ok(pulled.changes.some((change) => change.entity.id === 'ctx-client-b-1'));
    assert.ok(pulled.latestVersion >= pushed.serverVersion);

    const ack = await api('/sync/ack', { method: 'POST', token: memberToken, body: { workspaceId: workspace.id, clientId: 'client-b', lastServerVersion: pulled.latestVersion } });
    assert.equal(ack.ack.clientId, 'client-b');

    const failed = await api('/sync/push', { method: 'POST', token: memberToken, body: { workspaceId: workspace.id }, expectStatus: 400 });
    assert.equal(failed.error.code, 'bad_request');
  });

  test('uploads, downloads, and rejects unsafe artifacts', async () => {
    const content = Buffer.from('# Shared artifact\nThis is safe markdown.\n');
    const contentHash = createHash('sha256').update(content).digest('hex');
    const init = await api(`/workspaces/${workspace.id}/artifacts/init-upload`, {
      method: 'POST',
      token: ownerToken,
      body: {
        contextItemId: contextItem.id,
        artifactType: 'markdown_snapshot',
        contentHash,
        mimeType: 'text/markdown',
        fileName: 'architecture.md',
        byteSize: content.byteLength,
      },
    });
    assert.equal(init.artifact.status, 'pending');

    await api(`/workspaces/${workspace.id}/artifacts/${init.artifact.id}/content`, {
      method: 'PUT',
      token: ownerToken,
      headers: { 'content-type': 'text/markdown' },
      body: content,
    });
    const completed = await api(`/workspaces/${workspace.id}/artifacts/${init.artifact.id}/complete`, { method: 'POST', token: ownerToken });
    assert.equal(completed.artifact.status, 'uploaded');

    const downloaded = await api(`/workspaces/${workspace.id}/artifacts/${init.artifact.id}/content`, { token: memberToken });
    assert.equal(downloaded.toString('utf8'), content.toString('utf8'));

    const rejected = await api(`/workspaces/${workspace.id}/artifacts/init-upload`, {
      method: 'POST',
      token: ownerToken,
      expectStatus: 400,
      body: {
        contextItemId: contextItem.id,
        artifactType: 'original_file',
        contentHash,
        mimeType: 'text/plain',
        fileName: '.env',
        byteSize: content.byteLength,
      },
    });
    assert.equal(rejected.error.code, 'artifact_blocked');
  });

  test('generates system-agent inbox items and supports status, wait, and replies', async () => {
    const pack = await api(`/workspaces/${workspace.id}/system-agent/context-pack`, { method: 'POST', token: ownerToken, body: { packType: 'summary' } });
    assert.equal(pack.run.status, 'success');
    assert.ok(pack.contextItem.id);
    assert.ok(pack.inboxItems.length >= 1);

    const inbox = await api(`/workspaces/${workspace.id}/inbox`, { token: memberToken });
    assert.ok(inbox.items.length >= 1);
    const item = inbox.items[0];
    assert.ok(item.sourceContextItemId, 'inbox item keeps source context for jumping');

    const updated = await api(`/inbox/${item.id}`, { method: 'PATCH', token: memberToken, body: { status: 'read' } });
    assert.equal(updated.item.status, 'read');

    const after = encodeURIComponent('1970-01-01T00:00:00.000Z');
    const waited = await api(`/workspaces/${workspace.id}/inbox/wait?after=${after}&timeoutMs=1000`, { token: memberToken });
    assert.ok(waited.items.length >= 1);

    const reply = await api(`/inbox/${item.id}/reply`, { method: 'POST', token: memberToken, body: { body: '请解释自动同步策略。' } });
    assert.ok(reply.answer);
    assert.equal(reply.item.replies.length >= 2, true);
  });
});
