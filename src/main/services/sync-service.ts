import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { ContextItem, InboxItem, InboxReplyResult, ReplyToInboxItemRequest, SharedContextArtifact, SyncResult, SyncStatus, UpdateInboxItemStatusRequest, Workspace } from '../../shared/domain.js';
import type { ContextService, ContextSyncRecord, RemoteSyncChange } from './context-service.js';
import type { InboxService } from './inbox-service.js';
import type { WorkspaceService } from './workspace-service.js';

interface ServerUser {
  id: string;
  email: string;
  displayName: string;
}

interface ServerWorkspace {
  id: string;
  name: string;
}

interface WorkspaceListResponse {
  workspaces?: ServerWorkspace[];
}

interface SyncPushResponse {
  idempotent?: boolean;
  entityId?: string;
  serverVersion?: number;
  entity?: Record<string, unknown>;
}

interface SyncPullResponse {
  changes?: RemoteSyncChange[];
  latestVersion?: number;
  hasMore?: boolean;
}

interface SyncAckResponse {
  ack?: {
    lastServerVersion: number;
  };
}

interface ArtifactInitResponse {
  artifact?: SharedContextArtifact;
}

interface ArtifactCompleteResponse {
  artifact?: SharedContextArtifact;
}

interface ServerInboxItem {
  id: string;
  workspaceId: string;
  recipientUserId: string;
  sourceContextItemId?: string;
  type: InboxItem['type'];
  title: string;
  body?: string;
  summary?: string;
  status: InboxItem['status'];
  priority: InboxItem['priority'];
  createdAt: string;
  updatedAt?: string;
}

interface InboxListResponse {
  items?: ServerInboxItem[];
}

interface ServerInboxReply {
  id: string;
  body: string;
  createdAt: string;
}

interface InboxReplyResponse {
  item?: ServerInboxItem;
  userReply?: ServerInboxReply;
  agentReply?: ServerInboxReply;
  answer?: {
    answer?: string;
  };
}

const defaultServerBaseUrl = 'http://127.0.0.1:8787';
const defaultDevEmail = 'local-user@splitspace.dev';

export class SyncService {
  private lastSyncedAt: string | undefined;

  constructor(
    private readonly contextService: ContextService,
    private readonly workspaceService: WorkspaceService,
    private readonly inboxService?: InboxService
  ) {}

  getStatus(workspaceId?: string): SyncStatus {
    const itemCounts = this.contextService.countContextItemsBySyncState(workspaceId);

    return {
      workspaceId,
      pending: itemCounts.pending,
      syncing: 0,
      synced: itemCounts.synced,
      failed: itemCounts.failed,
      lastSyncedAt: this.lastSyncedAt
    };
  }

  async pushPending(workspaceId?: string): Promise<SyncResult> {
    const workspaces = this.resolveWorkspaces(workspaceId);
    let processed = 0;
    let failed = 0;
    let lastError: string | undefined;
    let lastWarning: string | undefined;

    for (const workspace of workspaces) {
      try {
        const session = await this.ensureServerSession(workspace);
        const initialResult = await this.pushSyncRecords(workspace.id, session);
        processed += initialResult.processed;
        failed += initialResult.failed;
        lastError = initialResult.lastError ?? lastError;

        try {
          processed += await this.ensureArtifactsForWorkspace(workspace, session);
        } catch (error) {
          lastWarning = error instanceof Error ? `Artifact sync incomplete: ${error.message}` : 'Artifact sync incomplete.';
        }

        const artifactRefResult = await this.pushSyncRecords(workspace.id, session);
        processed += artifactRefResult.processed;
        failed += artifactRefResult.failed;
        lastError = artifactRefResult.lastError ?? lastError;
      } catch (error) {
        const records = this.contextService.listPendingSyncRecords(workspace.id);
        failed += records.length;
        lastError = error instanceof Error ? error.message : 'Unknown sync setup error.';
        for (const record of records) {
          this.contextService.markSyncRecordFailed(record);
        }
      }
    }

    this.lastSyncedAt = new Date().toISOString();
    const status = this.getStatus(workspaceId);
    return {
      workspaceId,
      processed,
      pending: status.pending,
      failed: status.failed,
      error: lastError,
      warning: lastWarning
    };
  }

  async pullUpdates(workspaceId?: string): Promise<SyncResult> {
    const workspaces = this.resolveWorkspaces(workspaceId);
    let processed = 0;
    let failed = 0;
    let lastVersion = 0;
    let lastError: string | undefined;

    for (const workspace of workspaces) {
      try {
        const session = await this.ensureServerSession(workspace);
        let hasMore = true;
        let afterVersion = workspace.settings?.lastPulledServerVersion ?? 0;
        while (hasMore) {
          const response = await this.request<SyncPullResponse>(
            session.baseUrl,
            `/sync/pull?workspaceId=${encodeURIComponent(session.remoteWorkspaceId)}&afterVersion=${afterVersion}&limit=100`,
            { method: 'GET', token: session.token }
          );
          const changes = (response.changes ?? []).map((change) => mapRemoteChangeToLocalWorkspace(change, workspace.id));
          this.contextService.applyRemoteChanges(changes);
          await this.downloadArtifactChanges(workspace, session, changes);
          await this.pullInboxItems(workspace, session);
          processed += changes.length;
          const maxVersion = changes.reduce((current, change) => Math.max(current, change.serverVersion), afterVersion);
          afterVersion = Math.max(maxVersion, response.latestVersion ?? afterVersion);
          lastVersion = Math.max(lastVersion, afterVersion);
          hasMore = Boolean(response.hasMore && changes.length > 0);
        }

        this.workspaceService.updateSettings({
          workspaceId: workspace.id,
          settings: { lastPulledServerVersion: afterVersion }
        });
        await this.request<SyncAckResponse>(session.baseUrl, '/sync/ack', {
          method: 'POST',
          token: session.token,
          body: {
            workspaceId: session.remoteWorkspaceId,
            clientId: session.clientId,
            lastServerVersion: afterVersion
          }
        });
      } catch (error) {
        failed += 1;
        lastError = error instanceof Error ? error.message : 'Unknown sync pull error.';
      }
    }

    this.lastSyncedAt = new Date().toISOString();
    const status = this.getStatus(workspaceId);
    return {
      workspaceId,
      processed,
      pending: status.pending,
      failed: status.failed + failed,
      pulled: processed,
      lastServerVersion: lastVersion,
      error: lastError
    };
  }

  async bootstrapTeamWorkspaces(): Promise<SyncResult> {
    const baseUrl = normalizeServerBaseUrl(process.env.SPLITSPACE_SERVER_URL || defaultServerBaseUrl);
    const token = process.env.SPLITSPACE_SERVER_TOKEN || (await this.devLogin(baseUrl)).token;
    const clientId = `desktop-${randomUUID()}`;
    const response = await this.request<WorkspaceListResponse>(baseUrl, '/workspaces', { method: 'GET', token });
    const remoteWorkspaces = response.workspaces ?? [];
    let processed = 0;

    for (const remoteWorkspace of remoteWorkspaces) {
      const workspace = this.workspaceService.upsertRemoteWorkspace({
        remoteWorkspaceId: remoteWorkspace.id,
        name: remoteWorkspace.name,
        serverBaseUrl: baseUrl,
        serverAuthToken: token,
        syncClientId: clientId
      });
      const pulled = await this.pullUpdates(workspace.id);
      processed += 1 + (pulled.pulled ?? 0);
    }

    return {
      processed,
      pending: this.getStatus().pending,
      failed: this.getStatus().failed,
      pulled: processed
    };
  }

  async replyToInboxItem(request: ReplyToInboxItemRequest): Promise<InboxReplyResult> {
    const workspace = this.workspaceService.list().find((candidate) => candidate.id === request.workspaceId);
    if (!workspace) {
      throw new Error('Workspace not found.');
    }
    if (!this.inboxService) {
      throw new Error('Inbox service is not available.');
    }

    const session = await this.ensureServerSession(workspace);
    const response = await this.request<InboxReplyResponse>(session.baseUrl, `/inbox/${encodeURIComponent(request.inboxItemId)}/reply`, {
      method: 'POST',
      token: session.token,
      body: { body: request.body }
    });
    const item = response.item ? mapServerInboxItemToLocal(response.item, workspace.id) : undefined;
    if (item) {
      this.inboxService.upsertItems([item]);
    }
    return {
      item,
      userReply: response.userReply,
      agentReply: response.agentReply,
      answer: response.answer?.answer
    };
  }

  async updateInboxItemStatus(request: UpdateInboxItemStatusRequest): Promise<InboxItem | null> {
    if (!this.inboxService) {
      return null;
    }
    const localItem = this.inboxService.updateStatus(request);
    if (!localItem) {
      return null;
    }

    const workspace = this.workspaceService.list().find((candidate) => candidate.id === localItem.workspaceId);
    if (!workspace?.settings?.remoteWorkspaceId) {
      return localItem;
    }

    try {
      const session = await this.ensureServerSession(workspace);
      const response = await this.request<{ item?: ServerInboxItem }>(session.baseUrl, `/inbox/${encodeURIComponent(request.id)}`, {
        method: 'PATCH',
        token: session.token,
        body: { status: request.status }
      });
      const updatedItem = response.item ? mapServerInboxItemToLocal(response.item, workspace.id) : localItem;
      this.inboxService.upsertItems([updatedItem]);
      return updatedItem;
    } catch (error) {
      console.warn('Remote inbox status update failed.', error);
      return localItem;
    }
  }

  async waitForInboxUpdates(workspaceId: string, timeoutMs = 30000): Promise<SyncResult> {
    const workspace = this.workspaceService.list().find((candidate) => candidate.id === workspaceId);
    if (!workspace) {
      throw new Error('Workspace not found.');
    }
    if (!this.inboxService) {
      return { workspaceId, processed: 0, pending: this.getStatus(workspaceId).pending, failed: this.getStatus(workspaceId).failed, pulled: 0 };
    }

    const session = await this.ensureServerSession(workspace);
    const localItems = this.inboxService.listItems({ workspaceId });
    const after = localItems
      .map((item) => item.updatedAt ?? item.createdAt)
      .sort((left, right) => right.localeCompare(left))[0] ?? '';
    const response = await this.request<InboxListResponse>(
      session.baseUrl,
      `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/inbox/wait?after=${encodeURIComponent(after)}&timeoutMs=${Math.max(1000, Math.min(timeoutMs, 60000))}`,
      { method: 'GET', token: session.token }
    );
    const items = (response.items ?? []).map((item) => mapServerInboxItemToLocal(item, workspace.id));
    this.inboxService.upsertItems(items);
    return {
      workspaceId,
      processed: items.length,
      pending: this.getStatus(workspaceId).pending,
      failed: this.getStatus(workspaceId).failed,
      pulled: items.length
    };
  }

  private resolveWorkspaces(workspaceId?: string) {
    const workspaces = this.workspaceService.list();
    return workspaceId ? workspaces.filter((workspace) => workspace.id === workspaceId) : workspaces;
  }

  private async ensureServerSession(workspace: Workspace) {
    const baseUrl = normalizeServerBaseUrl(workspace.settings?.serverBaseUrl || process.env.SPLITSPACE_SERVER_URL || defaultServerBaseUrl);
    const token = workspace.settings?.serverAuthToken || process.env.SPLITSPACE_SERVER_TOKEN || (await this.devLogin(baseUrl)).token;
    const clientId = workspace.settings?.syncClientId || `desktop-${randomUUID()}`;
    const remoteWorkspaceId = workspace.settings?.remoteWorkspaceId || (await this.createRemoteWorkspace(baseUrl, token, workspace.name)).id;

    if (
      workspace.settings?.serverBaseUrl !== baseUrl ||
      workspace.settings?.serverAuthToken !== token ||
      workspace.settings?.syncClientId !== clientId ||
      workspace.settings?.remoteWorkspaceId !== remoteWorkspaceId
    ) {
      this.workspaceService.updateSettings({
        workspaceId: workspace.id,
        settings: {
          serverBaseUrl: baseUrl,
          serverAuthToken: token,
          syncClientId: clientId,
          remoteWorkspaceId
        }
      });
    }

    return { baseUrl, token, clientId, remoteWorkspaceId };
  }

  private async devLogin(baseUrl: string) {
    return this.request<{ user: ServerUser; token: string }>(baseUrl, '/auth/dev-login', {
      method: 'POST',
      body: {
        email: process.env.SPLITSPACE_DEV_EMAIL || defaultDevEmail,
        displayName: process.env.SPLITSPACE_DEV_NAME || 'Local User'
      }
    });
  }

  private async createRemoteWorkspace(baseUrl: string, token: string, name: string) {
    const response = await this.request<{ workspace: ServerWorkspace }>(baseUrl, '/workspaces', {
      method: 'POST',
      token,
      body: { name }
    });
    return response.workspace;
  }

  private async pushSyncRecords(workspaceId: string, session: Awaited<ReturnType<SyncService['ensureServerSession']>>) {
    let processed = 0;
    let failed = 0;
    let lastError: string | undefined;
    const records = this.contextService.listPendingSyncRecords(workspaceId);
    for (const record of records) {
      try {
        const response = await this.request<SyncPushResponse>(session.baseUrl, '/sync/push', {
          method: 'POST',
          token: session.token,
          body: {
            workspaceId: session.remoteWorkspaceId,
            clientId: session.clientId,
            outboxItemId: record.outboxItemId,
            entityType: record.entityType,
            operation: record.operation,
            payload: record.payload
          }
        });
        const serverVersion = response.serverVersion ?? readServerVersion(response.entity);
        if (typeof serverVersion !== 'number') {
          throw new Error('Server did not return serverVersion.');
        }
        this.contextService.markSyncRecordSucceeded(record, serverVersion);
        processed += 1;
      } catch (error) {
        this.contextService.markSyncRecordFailed(record);
        failed += 1;
        lastError = error instanceof Error ? error.message : 'Unknown sync push error.';
      }
    }
    return { processed, failed, lastError };
  }

  private async ensureArtifactsForWorkspace(workspace: Workspace, session: Awaited<ReturnType<SyncService['ensureServerSession']>>) {
    let uploaded = 0;
    const localLinks = this.contextService.listLocalLinks(workspace.id);
    const items = this.contextService.listItems({ workspaceId: workspace.id }).filter((item) => item.type === 'document' || item.type === 'file_ref');

    for (const item of items) {
      if (!item.serverVersion) {
        continue;
      }
      const sourcePath = resolveArtifactSourcePath(item, workspace.rootPath, localLinks);
      if (!sourcePath || !existsSync(sourcePath)) {
        continue;
      }
      const stat = safeStat(sourcePath);
      if (!stat?.isFile()) {
        continue;
      }
      const content = readFileSync(sourcePath);
      const contentHash = hashBuffer(content);
      const existing = this.contextService
        .listArtifacts({ workspaceId: workspace.id, contextItemId: item.id })
        .find((artifact) => artifact.artifactType === 'original_file' && artifact.contentHash === contentHash && (artifact.status === 'uploaded' || artifact.status === 'stale'));
      if (existing) {
        continue;
      }

      let initResponse: ArtifactInitResponse;
      try {
        initResponse = await this.request<ArtifactInitResponse>(session.baseUrl, `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/artifacts/init-upload`, {
          method: 'POST',
          token: session.token,
          body: {
            contextItemId: item.id,
            artifactType: 'original_file',
            contentHash,
            byteSize: content.byteLength,
            mimeType: inferMimeType(sourcePath),
            fileName: path.basename(sourcePath)
          }
        });
      } catch (error) {
        if (isContextItemNotFoundError(error)) {
          this.contextService.markContextItemPendingForSync(item.id);
          continue;
        }
        throw error;
      }
      const pendingArtifact = initResponse.artifact;
      if (!pendingArtifact) {
        throw new Error('Server did not return artifact metadata.');
      }
      await this.requestRaw(session.baseUrl, `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/artifacts/${encodeURIComponent(pendingArtifact.id)}/content`, {
        method: 'PUT',
        token: session.token,
        body: content,
        contentType: pendingArtifact.mimeType
      });
      const completeResponse = await this.request<ArtifactCompleteResponse>(session.baseUrl, `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/artifacts/${encodeURIComponent(pendingArtifact.id)}/complete`, {
        method: 'POST',
        token: session.token,
        body: {}
      });
      const artifact = mapRemoteArtifactToLocalWorkspace(completeResponse.artifact ?? pendingArtifact, workspace.id);
      this.contextService.upsertSharedArtifact(artifact);
      this.contextService.cacheArtifactContent(artifact, content);
      this.contextService.attachSharedArtifactToItem(artifact);
      uploaded += 1;
    }
    return uploaded;
  }

  private async downloadArtifactChanges(
    workspace: Workspace,
    session: Awaited<ReturnType<SyncService['ensureServerSession']>>,
    changes: RemoteSyncChange[]
  ) {
    for (const change of changes) {
      if (change.entityType !== 'artifact_metadata') {
        continue;
      }
      const artifact = readArtifactFromChange(change);
      if (!artifact || artifact.workspaceId !== workspace.id || artifact.status === 'deleted') {
        continue;
      }
      const cachePath = this.contextService.getArtifactContentPath(artifact);
      if (existsSync(cachePath)) {
        continue;
      }
      const content = await this.requestBuffer(
        session.baseUrl,
        `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/artifacts/${encodeURIComponent(artifact.id)}/content`,
        { method: 'GET', token: session.token }
      );
      if (hashBuffer(content) !== artifact.contentHash) {
        throw new Error(`Artifact hash mismatch for ${artifact.id}.`);
      }
      this.contextService.cacheArtifactContent(artifact, content);
    }
  }

  private async pullInboxItems(workspace: Workspace, session: Awaited<ReturnType<SyncService['ensureServerSession']>>) {
    if (!this.inboxService) {
      return;
    }
    const response = await this.request<InboxListResponse>(
      session.baseUrl,
      `/workspaces/${encodeURIComponent(session.remoteWorkspaceId)}/inbox?limit=100`,
      { method: 'GET', token: session.token }
    );
    const items = (response.items ?? []).map((item) => mapServerInboxItemToLocal(item, workspace.id));
    this.inboxService.upsertItems(items);
  }

  private async request<T>(baseUrl: string, path: string, options: { method: 'GET' | 'POST' | 'PATCH'; token?: string; body?: Record<string, unknown> }): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method,
      headers: {
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { 'content-type': 'application/json' } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`;
      throw new Error(message);
    }
    return payload as T;
  }

  private async requestRaw(baseUrl: string, requestPath: string, options: { method: 'PUT'; token?: string; body: Buffer; contentType: string }) {
    const response = await fetch(`${baseUrl}${requestPath}`, {
      method: options.method,
      headers: {
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        'content-type': options.contentType
      },
      body: options.body
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const message = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`;
      throw new Error(message);
    }
  }

  private async requestBuffer(baseUrl: string, requestPath: string, options: { method: 'GET'; token?: string }) {
    const response = await fetch(`${baseUrl}${requestPath}`, {
      method: options.method,
      headers: options.token ? { authorization: `Bearer ${options.token}` } : undefined
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      const message = typeof payload?.error?.message === 'string' ? payload.error.message : `HTTP ${response.status}`;
      throw new Error(message);
    }
    return Buffer.from(await response.arrayBuffer());
  }
}

function readServerVersion(entity: unknown) {
  if (entity && typeof entity === 'object' && 'serverVersion' in entity && typeof entity.serverVersion === 'number') {
    return entity.serverVersion;
  }
  return undefined;
}

function mapRemoteChangeToLocalWorkspace(change: RemoteSyncChange, localWorkspaceId: string): RemoteSyncChange {
  return {
    ...change,
    entity: {
      ...change.entity,
      workspaceId: localWorkspaceId
    }
  };
}

function resolveArtifactSourcePath(item: ContextItem, workspaceRootPath: string, localLinks: ReturnType<ContextService['listLocalLinks']>) {
  const localLink = localLinks.find((link) => link.contextItemId === item.id);
  if (localLink?.mirrorPath && existsSync(localLink.mirrorPath)) {
    return localLink.mirrorPath;
  }
  if (localLink?.sourcePath && existsSync(localLink.sourcePath)) {
    return localLink.sourcePath;
  }
  const documentPath = typeof item.payload.path === 'string' ? item.payload.path : item.sourceId;
  if (!documentPath) {
    return null;
  }
  const workspaceRoot = path.resolve(workspaceRootPath);
  const resolvedPath = path.isAbsolute(documentPath) ? path.resolve(documentPath) : path.resolve(workspaceRoot, documentPath);
  return isPathInside(workspaceRoot, resolvedPath) ? resolvedPath : null;
}

function mapRemoteArtifactToLocalWorkspace(artifact: SharedContextArtifact, localWorkspaceId: string): SharedContextArtifact {
  return { ...artifact, workspaceId: localWorkspaceId };
}

function mapServerInboxItemToLocal(item: ServerInboxItem, localWorkspaceId: string): InboxItem {
  return {
    id: item.id,
    workspaceId: localWorkspaceId,
    recipientUserId: item.recipientUserId,
    sourceContextItemId: item.sourceContextItemId,
    type: item.type,
    title: item.title,
    summary: item.summary ?? item.body ?? '',
    status: item.status,
    priority: item.priority,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    target: item.sourceContextItemId ? { workspaceId: localWorkspaceId, contextItemId: item.sourceContextItemId } : { workspaceId: localWorkspaceId }
  };
}

function readArtifactFromChange(change: RemoteSyncChange): SharedContextArtifact | null {
  const artifact = change.entity as Partial<SharedContextArtifact>;
  if (
    typeof artifact.id !== 'string' ||
    typeof artifact.workspaceId !== 'string' ||
    typeof artifact.contextItemId !== 'string' ||
    typeof artifact.artifactType !== 'string' ||
    typeof artifact.storageKey !== 'string' ||
    typeof artifact.contentHash !== 'string' ||
    typeof artifact.byteSize !== 'number' ||
    typeof artifact.mimeType !== 'string' ||
    typeof artifact.uploadedBy !== 'string' ||
    typeof artifact.uploadedAt !== 'string' ||
    typeof artifact.status !== 'string'
  ) {
    return null;
  }
  return artifact as SharedContextArtifact;
}

function isContextItemNotFoundError(error: unknown) {
  return error instanceof Error && error.message === 'Context item not found';
}

function safeStat(sourcePath: string) {
  try {
    return statSync(sourcePath);
  } catch {
    return null;
  }
}

function hashBuffer(buffer: Buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function inferMimeType(sourcePath: string) {
  const extension = path.extname(sourcePath).toLowerCase();
  if (extension === '.md' || extension === '.markdown') return 'text/markdown';
  if (extension === '.json') return 'application/json';
  if (extension === '.pdf') return 'application/pdf';
  if (extension === '.html' || extension === '.htm') return 'text/html';
  if (extension === '.csv') return 'text/csv';
  if (extension === '.txt') return 'text/plain';
  return 'application/octet-stream';
}

function isPathInside(rootPath: string, candidatePath: string) {
  const relativePath = path.relative(rootPath, candidatePath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function normalizeServerBaseUrl(value: string) {
  const trimmed = value.trim();
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}
