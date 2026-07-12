import { randomUUID } from 'node:crypto';
import type { ContextItem, CreateContextItemRequest, ListContextItemsRequest } from '../../shared/domain.js';

export class ContextService {
  private readonly items: ContextItem[];

  constructor(items: ContextItem[] = []) {
    this.items = [...items];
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
    return item;
  }
}
