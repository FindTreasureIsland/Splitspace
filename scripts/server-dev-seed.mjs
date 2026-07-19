#!/usr/bin/env node
import { createHash } from 'node:crypto';

const baseUrl = process.env.SPLITSPACE_SERVER_URL ?? 'http://127.0.0.1:8787';
const ownerEmail = process.env.SPLITSPACE_SEED_OWNER_EMAIL ?? 'seed-owner@splitspace.dev';
const memberEmail = process.env.SPLITSPACE_SEED_MEMBER_EMAIL ?? 'seed-member@splitspace.dev';
const workspaceName = process.env.SPLITSPACE_SEED_WORKSPACE_NAME ?? `Splitspace Demo ${new Date().toISOString().slice(0, 19)}`;

await ensureHealth();
const owner = await json('/auth/dev-login', { method: 'POST', body: { email: ownerEmail, displayName: 'Seed Owner' } });
const member = await json('/auth/dev-login', { method: 'POST', body: { email: memberEmail, displayName: 'Seed Member' } });
const workspace = (await json('/workspaces', { method: 'POST', token: owner.token, body: { name: workspaceName } })).workspace;
await json(`/workspaces/${workspace.id}/members`, { method: 'POST', token: owner.token, body: { userId: member.user.id, role: 'member', status: 'active' } });

const contextItem = (await json(`/workspaces/${workspace.id}/context-items`, {
  method: 'POST',
  token: owner.token,
  body: {
    type: 'document',
    source: 'user',
    contributionState: 'accepted',
    summary: 'Seeded demo context for Splitspace workspace collaboration',
    taskId: 'seed-task',
    payload: {
      path: '/Downloads/Splitspace Demo/seed-context.md',
      content: '这是一条用于演示 Workspace Context、共享 artifact、System Agent 和 Inbox 的上下文。',
    },
  },
})).item;
await json(`/workspaces/${workspace.id}/tasks/seed-task/context-links`, { method: 'POST', token: owner.token, body: { contextItemId: contextItem.id, relation: 'reference' } });

const content = Buffer.from(`# ${workspace.name}\n\n演示 Context Artifact。\n`);
const artifact = (await json(`/workspaces/${workspace.id}/artifacts/init-upload`, {
  method: 'POST',
  token: owner.token,
  body: {
    contextItemId: contextItem.id,
    artifactType: 'markdown_snapshot',
    contentHash: createHash('sha256').update(content).digest('hex'),
    mimeType: 'text/markdown',
    fileName: 'seed-context.md',
    byteSize: content.byteLength,
  },
})).artifact;
await raw(`/workspaces/${workspace.id}/artifacts/${artifact.id}/content`, { method: 'PUT', token: owner.token, body: content, contentType: 'text/markdown' });
await json(`/workspaces/${workspace.id}/artifacts/${artifact.id}/complete`, { method: 'POST', token: owner.token });
const pack = await json(`/workspaces/${workspace.id}/system-agent/context-pack`, { method: 'POST', token: owner.token, body: { packType: 'summary' } });
const inbox = await json(`/workspaces/${workspace.id}/inbox`, { token: member.token });

console.log('Splitspace dev seed created.');
console.log(`- server: ${baseUrl}`);
console.log(`- owner: ${owner.user.email}`);
console.log(`- member: ${member.user.email}`);
console.log(`- workspace: ${workspace.name} (${workspace.id})`);
console.log(`- contextItem: ${contextItem.id}`);
console.log(`- artifact: ${artifact.id}`);
console.log(`- systemAgentRun: ${pack.run.id} (${pack.run.status})`);
console.log(`- memberInboxItems: ${inbox.items.length}`);

async function ensureHealth() {
  const response = await fetch(`${baseUrl}/health`);
  if (!response.ok) throw new Error(`Server is not healthy at ${baseUrl}. Start it with npm run server:dev.`);
}

async function json(path, options = {}) {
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

async function raw(path, options = {}) {
  const headers = { ...(options.headers ?? {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.contentType) headers['content-type'] = options.contentType;
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  if (!response.ok) throw new Error(`${options.method ?? 'GET'} ${path} failed: ${response.status} ${await response.text()}`);
}
