import type { InboxItem, ListInboxItemsRequest, UpdateInboxItemStatusRequest } from '../../shared/domain.js';

export class InboxService {
  private readonly items: InboxItem[];

  constructor(items: InboxItem[] = []) {
    this.items = [...items];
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
    return item;
  }
}
