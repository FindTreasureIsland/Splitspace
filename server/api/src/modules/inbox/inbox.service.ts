import { badRequest, notFound } from '../../shared/errors.js';
import { createId, nowIso } from '../../shared/ids.js';
import { readLimit, readString } from '../../shared/validation.js';
import type {
  InboxItemPriority,
  InboxItemStatus,
  InboxItemType,
  ServerInboxItem,
  ServerInboxReply,
  ServerState,
  UserId,
  WorkspaceId,
} from '../../shared/types.js';

const inboxItemTypes = new Set<InboxItemType>(['summary', 'risk', 'pending_decision', 'mention', 'task_update', 'qa']);
const inboxStatuses = new Set<InboxItemStatus>(['unread', 'read', 'resolved', 'dismissed']);
const inboxPriorities = new Set<InboxItemPriority>(['low', 'normal', 'high', 'urgent']);

export interface ListInboxQuery {
  workspaceId?: string;
  status?: string | null;
  limit?: string | null;
  cursor?: string | null;
}

export class InboxService {
  listItems(state: ServerState, userId: UserId, query: ListInboxQuery = {}): { items: ServerInboxItem[]; nextCursor?: number } {
    const limit = readLimit(query.limit ?? null, 50, 200);
    const cursor = query.cursor ? Number(query.cursor) : 0;
    if (!Number.isFinite(cursor) || cursor < 0) throw badRequest('cursor must be a non-negative number');
    if (query.status && !inboxStatuses.has(query.status as InboxItemStatus)) throw badRequest('status is invalid');

    const items = state.inboxItems
      .filter((item) => item.recipientUserId === userId)
      .filter((item) => !query.workspaceId || item.workspaceId === query.workspaceId)
      .filter((item) => !query.status || item.status === query.status)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

    const page = items.slice(cursor, cursor + limit);
    const nextCursor = cursor + limit < items.length ? cursor + limit : undefined;
    return { items: page, nextCursor };
  }

  getItem(state: ServerState, userId: UserId, inboxItemId: string): ServerInboxItem {
    const item = state.inboxItems.find((candidate) => candidate.id === inboxItemId && candidate.recipientUserId === userId);
    if (!item) throw notFound('Inbox item not found');
    return item;
  }

  createItem(state: ServerState, input: {
    workspaceId: WorkspaceId;
    recipientUserId: UserId;
    type: InboxItemType;
    title: string;
    body: string;
    priority?: InboxItemPriority;
    sourceContextItemId?: string;
    sourceSystemAgentRunId?: string;
  }): ServerInboxItem {
    if (!inboxItemTypes.has(input.type)) throw badRequest('inbox type is invalid');
    const priority = input.priority ?? 'normal';
    if (!inboxPriorities.has(priority)) throw badRequest('priority is invalid');
    const timestamp = nowIso();
    const item: ServerInboxItem = {
      id: createId('inbox'),
      workspaceId: input.workspaceId,
      recipientUserId: input.recipientUserId,
      type: input.type,
      status: 'unread',
      priority,
      title: input.title,
      body: input.body,
      sourceContextItemId: input.sourceContextItemId,
      sourceSystemAgentRunId: input.sourceSystemAgentRunId,
      createdAt: timestamp,
      updatedAt: timestamp,
      replies: [],
    };
    state.inboxItems.unshift(item);
    return item;
  }

  updateItem(state: ServerState, userId: UserId, inboxItemId: string, input: Record<string, unknown>): ServerInboxItem {
    const item = this.getItem(state, userId, inboxItemId);
    const status = readString(input, 'status', false) as InboxItemStatus | undefined;
    if (status !== undefined) {
      if (!inboxStatuses.has(status)) throw badRequest('status is invalid');
      item.status = status;
    }
    item.updatedAt = nowIso();
    return item;
  }

  addReply(state: ServerState, userId: UserId, inboxItemId: string, body: string, sourceSystemAgentRunId?: string): ServerInboxReply {
    const item = this.getItem(state, userId, inboxItemId);
    const reply: ServerInboxReply = {
      id: createId('reply'),
      authorUserId: userId,
      body,
      sourceSystemAgentRunId,
      createdAt: nowIso(),
    };
    item.replies = [...(item.replies ?? []), reply];
    item.updatedAt = reply.createdAt;
    if (item.status === 'unread') item.status = 'read';
    return reply;
  }
}
