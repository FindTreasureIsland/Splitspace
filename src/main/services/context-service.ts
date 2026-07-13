import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ContextItem, CreateContextItemRequest, ListContextItemsRequest } from '../../shared/domain.js';

interface ContextStoreState {
  version: 1;
  contextItems: ContextItem[];
}

export class ContextService {
  private readonly storePath: string;
  private items: ContextItem[];

  constructor(seedItems: ContextItem[] = [], userDataPath = process.cwd()) {
    this.storePath = path.join(userDataPath, 'splitspace-context-items.json');
    this.items = this.readStore(seedItems);
    this.writeStore();
  }

  listItems(request: ListContextItemsRequest = {}) {
    return this.items.filter((item) => {
      if (request.workspaceId && item.workspaceId !== request.workspaceId) {
        return false;
      }

      if (request.taskId && item.payload.taskId !== request.taskId) {
        return false;
      }

      if (request.type && item.type !== request.type) {
        return false;
      }

      return true;
    });
  }

  getItem(id: string) {
    return this.items.find((item) => item.id === id) ?? null;
  }

  createItem(request: CreateContextItemRequest) {
    const existingDocumentItem = this.findExistingDocumentItem(request);
    if (existingDocumentItem) {
      this.removeDuplicateDocumentItems(existingDocumentItem);
      return existingDocumentItem;
    }

    const now = new Date().toISOString();
    const item: ContextItem = {
      id: `ctx-${randomUUID()}`,
      workspaceId: request.workspaceId,
      type: request.type,
      sourceId: request.sourceId,
      summary: request.summary,
      payload: request.payload ?? {},
      version: 1,
      syncState: 'pending',
      createdAt: now,
      updatedAt: now
    };

    this.items.unshift(item);
    this.writeStore();
    return item;
  }

  private findExistingDocumentItem(request: CreateContextItemRequest) {
    const documentKey = getDocumentContextKey(request);
    if (!documentKey) {
      return null;
    }

    return this.items.find((item) => getContextItemDocumentKey(item) === documentKey) ?? null;
  }

  private removeDuplicateDocumentItems(keepItem: ContextItem) {
    const documentKey = getContextItemDocumentKey(keepItem);
    if (!documentKey) {
      return;
    }

    const before = this.items.length;
    this.items = this.items.filter((item) => item.id === keepItem.id || getContextItemDocumentKey(item) !== documentKey);
    if (this.items.length !== before) {
      this.writeStore();
    }
  }

  deleteByWorkspace(workspaceId: string) {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.workspaceId !== workspaceId);
    if (this.items.length !== before) {
      this.writeStore();
    }
  }

  deleteItem(id: string) {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length === before) {
      return false;
    }

    this.writeStore();
    return true;
  }

  deleteByTaskId(taskId: string) {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.payload.taskId !== taskId && item.sourceId !== taskId);
    const deletedCount = before - this.items.length;
    if (deletedCount > 0) {
      this.writeStore();
    }
    return deletedCount;
  }

  private readStore(seedItems: ContextItem[]) {
    try {
      const rawValue = readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<ContextStoreState>;
      const persistedItems = Array.isArray(parsed.contextItems) ? dedupeDocumentContextItems(parsed.contextItems.filter(isContextItemLike)) : [];
      return mergeSeedAndPersistedContextItems(seedItems, persistedItems);
    } catch {
      return dedupeDocumentContextItems(seedItems);
    }
  }

  private writeStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify({ version: 1, contextItems: this.items }, null, 2), 'utf8');
  }
}

function getDocumentContextKey(request: CreateContextItemRequest) {
  if (request.type !== 'document') {
    return null;
  }

  const documentPath = typeof request.payload?.path === 'string' ? request.payload.path : request.sourceId;
  return documentPath ? `${request.workspaceId}::document::${normalizeDocumentPath(documentPath)}` : null;
}

function getContextItemDocumentKey(item: ContextItem) {
  if (item.type !== 'document') {
    return null;
  }

  const documentPath = typeof item.payload.path === 'string' ? item.payload.path : item.sourceId;
  return documentPath ? `${item.workspaceId}::document::${normalizeDocumentPath(documentPath)}` : null;
}

function normalizeDocumentPath(documentPath: string) {
  return documentPath.trim().replace(/\\/g, '/');
}

function dedupeDocumentContextItems(items: ContextItem[]) {
  const seenDocumentKeys = new Set<string>();
  return items.filter((item) => {
    const documentKey = getContextItemDocumentKey(item);
    if (!documentKey) {
      return true;
    }
    if (seenDocumentKeys.has(documentKey)) {
      return false;
    }
    seenDocumentKeys.add(documentKey);
    return true;
  });
}

function isContextItemLike(value: unknown): value is ContextItem {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<ContextItem>;
  return typeof candidate.id === 'string' && typeof candidate.workspaceId === 'string' && typeof candidate.type === 'string';
}

function mergeSeedAndPersistedContextItems(seedItems: ContextItem[], persistedItems: ContextItem[]) {
  const merged = [...persistedItems];
  for (const seedItem of seedItems) {
    if (!merged.some((item) => item.id === seedItem.id)) {
      merged.push(seedItem);
    }
  }
  return merged;
}
