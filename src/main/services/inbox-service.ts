import type { InboxItem, ListInboxItemsRequest, UpdateInboxItemStatusRequest } from '../../shared/domain.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

interface InboxStoreState {
  version: 1;
  items: InboxItem[];
}

export class InboxService {
  private readonly storePath: string;
  private items: InboxItem[];

  constructor(items: InboxItem[] = [], userDataPath = process.cwd()) {
    this.storePath = path.join(userDataPath, 'splitspace-inbox-items.json');
    this.items = this.readStore(items).items;
    this.writeStore();
  }

  listItems(request: ListInboxItemsRequest = {}) {
    return this.items.filter((item) => {
      if (request.workspaceId && item.workspaceId !== request.workspaceId) {
        return false;
      }

      if (request.recipientUserId && item.recipientUserId !== request.recipientUserId) {
        return false;
      }

      if (request.status && item.status !== request.status) {
        return false;
      }

      return true;
    });
  }

  updateStatus(request: UpdateInboxItemStatusRequest) {
    const item = this.items.find((candidate) => candidate.id === request.id);

    if (!item) {
      return null;
    }

    item.status = request.status;
    item.updatedAt = new Date().toISOString();
    this.writeStore();
    return item;
  }

  upsertItems(items: InboxItem[]) {
    let changed = false;
    for (const item of items) {
      const existingIndex = this.items.findIndex((candidate) => candidate.id === item.id);
      if (existingIndex >= 0) {
        const nextItem = { ...this.items[existingIndex], ...item };
        if (JSON.stringify(nextItem) !== JSON.stringify(this.items[existingIndex])) {
          this.items[existingIndex] = nextItem;
          changed = true;
        }
      } else {
        this.items.unshift(item);
        changed = true;
      }
    }
    if (changed) {
      this.writeStore();
    }
    return this.items;
  }

  private readStore(seedItems: InboxItem[]): InboxStoreState {
    if (!existsSync(this.storePath)) {
      return { version: 1, items: seedItems };
    }

    try {
      const parsed = JSON.parse(readFileSync(this.storePath, 'utf8')) as Partial<InboxStoreState>;
      return {
        version: 1,
        items: Array.isArray(parsed.items) ? parsed.items.filter(isInboxItem) : seedItems
      };
    } catch {
      return { version: 1, items: seedItems };
    }
  }

  private writeStore() {
    const state: InboxStoreState = { version: 1, items: this.items };
    writeFileSync(this.storePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  }
}

function isInboxItem(value: unknown): value is InboxItem {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const item = value as Partial<InboxItem>;
  return (
    typeof item.id === 'string' &&
    typeof item.workspaceId === 'string' &&
    typeof item.recipientUserId === 'string' &&
    typeof item.type === 'string' &&
    typeof item.title === 'string' &&
    typeof item.summary === 'string' &&
    typeof item.status === 'string' &&
    typeof item.priority === 'string' &&
    typeof item.createdAt === 'string'
  );
}
