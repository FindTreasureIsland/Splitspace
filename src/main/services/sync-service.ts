import type { SyncOutboxItem, SyncResult, SyncStatus } from '../../shared/domain.js';

export class SyncService {
  private readonly outboxItems: SyncOutboxItem[];
  private lastSyncedAt: string | undefined;

  constructor(outboxItems: SyncOutboxItem[] = []) {
    this.outboxItems = [...outboxItems];
  }

  getStatus(workspaceId?: string): SyncStatus {
    const items = this.filterByWorkspace(workspaceId);

    return {
      workspaceId,
      pending: items.filter((item) => item.status === 'pending').length,
      syncing: items.filter((item) => item.status === 'syncing').length,
      synced: items.filter((item) => item.status === 'synced').length,
      failed: items.filter((item) => item.status === 'failed').length,
      lastSyncedAt: this.lastSyncedAt
    };
  }

  pushPending(workspaceId?: string): SyncResult {
    const now = new Date().toISOString();
    let processed = 0;

    for (const item of this.filterByWorkspace(workspaceId)) {
      if (item.status === 'pending' || item.status === 'syncing') {
        item.status = 'synced';
        item.updatedAt = now;
        processed += 1;
      }
    }

    this.lastSyncedAt = now;
    const status = this.getStatus(workspaceId);

    return {
      workspaceId,
      processed,
      pending: status.pending,
      failed: status.failed
    };
  }

  pullUpdates(workspaceId?: string): SyncResult {
    const status = this.getStatus(workspaceId);
    this.lastSyncedAt = new Date().toISOString();

    return {
      workspaceId,
      processed: 0,
      pending: status.pending,
      failed: status.failed
    };
  }

  private filterByWorkspace(workspaceId?: string) {
    if (!workspaceId) {
      return this.outboxItems;
    }

    return this.outboxItems.filter((item) => item.workspaceId === workspaceId);
  }
}
