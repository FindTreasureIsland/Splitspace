import { randomUUID } from 'node:crypto';
import type { SyncResult, SyncStatus, Workspace } from '../../shared/domain.js';
import type { ContextService, ContextSyncRecord, RemoteSyncChange } from './context-service.js';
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

const defaultServerBaseUrl = 'http://127.0.0.1:8787';
const defaultDevEmail = 'local-user@splitspace.dev';

export class SyncService {
  private lastSyncedAt: string | undefined;

  constructor(
    private readonly contextService: ContextService,
    private readonly workspaceService: WorkspaceService
  ) {}

  getStatus(workspaceId?: string): SyncStatus {
    const records = this.contextService.listPendingSyncRecords(workspaceId);
    const failedItems = this.contextService.listItems({ workspaceId }).filter((item) => item.syncState === 'failed').length;

    return {
      workspaceId,
      pending: records.length,
      syncing: 0,
      synced: this.contextService.listItems({ workspaceId }).filter((item) => item.syncState === 'synced').length,
      failed: failedItems,
      lastSyncedAt: this.lastSyncedAt
    };
  }

  async pushPending(workspaceId?: string): Promise<SyncResult> {
    const workspaces = this.resolveWorkspaces(workspaceId);
    let processed = 0;
    let failed = 0;
    let lastError: string | undefined;

    for (const workspace of workspaces) {
      const records = this.contextService.listPendingSyncRecords(workspace.id);
      if (records.length === 0) {
        continue;
      }

      try {
        const session = await this.ensureServerSession(workspace);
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
      } catch (error) {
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
      error: lastError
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

  private resolveWorkspaces(workspaceId?: string) {
    const workspaces = this.workspaceService.list();
    return workspaceId ? workspaces.filter((workspace) => workspace.id === workspaceId) : workspaces;
  }

  private async ensureServerSession(workspace: Workspace) {
    const baseUrl = (workspace.settings?.serverBaseUrl || process.env.SPLITSPACE_SERVER_URL || defaultServerBaseUrl).replace(/\/$/, '');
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

  private async request<T>(baseUrl: string, path: string, options: { method: 'GET' | 'POST'; token?: string; body?: Record<string, unknown> }): Promise<T> {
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
