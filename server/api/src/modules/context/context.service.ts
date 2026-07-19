import { badRequest, conflict, notFound } from '../../shared/errors.js';
import { createId, nowIso } from '../../shared/ids.js';
import { assertPayloadSize, contextItemSources, contextItemTypes, contributionStates, readLimit, readRecord, readString, taskContextRelations } from '../../shared/validation.js';
import type { JsonDataStore } from '../../db/store.js';
import type {
  ContextItemType,
  ContextContributionState,
  ContextItemSource,
  ServerContextItem,
  ServerState,
  ServerTaskContextLink,
  SyncChange,
  TaskContextRelation,
} from '../../shared/types.js';

export interface ListContextQuery {
  limit?: string | null;
  cursor?: string | null;
  type?: string | null;
  taskId?: string | null;
  includeDeleted?: string | null;
}

export class ContextService {
  constructor(private readonly store: JsonDataStore) {}

  listContextItems(state: ServerState, workspaceId: string, query: ListContextQuery): { items: ServerContextItem[]; nextCursor?: number } {
    const limit = readLimit(query.limit ?? null);
    const cursor = query.cursor ? Number(query.cursor) : 0;
    if (!Number.isFinite(cursor) || cursor < 0) throw badRequest('cursor must be a non-negative number');

    if (query.type && !contextItemTypes.has(query.type as ContextItemType)) throw badRequest('unknown context item type');
    const includeDeleted = query.includeDeleted === 'true';

    const items = state.contextItems
      .filter((item) => item.workspaceId === workspaceId)
      .filter((item) => includeDeleted || !item.deletedAt)
      .filter((item) => item.serverVersion > cursor)
      .filter((item) => !query.type || item.type === query.type)
      .filter((item) => !query.taskId || item.taskId === query.taskId)
      .sort((left, right) => left.serverVersion - right.serverVersion)
      .slice(0, limit + 1);
    const page = items.slice(0, limit);
    const nextCursor = items.length > limit ? page.at(-1)?.serverVersion : undefined;
    return { items: page, nextCursor };
  }

  createContextItem(state: ServerState, workspaceId: string, userId: string, input: Record<string, unknown>): ServerContextItem {
    const type = readString(input, 'type') as ContextItemType;
    if (!contextItemTypes.has(type)) throw badRequest('unknown context item type');

    const payload = readRecord(input, 'payload', false);
    assertPayloadSize(payload);
    const timestamp = nowIso();
    const item: ServerContextItem = {
      id: readString(input, 'id', false) ?? createId('ctx'),
      workspaceId,
      type,
      sourceId: readString(input, 'sourceId', false),
      taskId: readString(input, 'taskId', false),
      sourceTaskId: readString(input, 'sourceTaskId', false) ?? readString(input, 'taskId', false),
      sourceMessageId: readString(input, 'sourceMessageId', false),
      sourceAgentRunId: readString(input, 'sourceAgentRunId', false),
      sourceContextItemIds: readStringArray(input.sourceContextItemIds, 'sourceContextItemIds'),
      source: readContextItemSource(input.source),
      contributionState: readContributionState(input.contributionState),
      summary: readString(input, 'summary'),
      payload,
      createdBy: userId,
      createdAt: timestamp,
      updatedAt: timestamp,
      serverVersion: this.store.nextWorkspaceVersion(state, workspaceId),
    };
    const existing = state.contextItems.find((candidate) => candidate.workspaceId === workspaceId && candidate.id === item.id);
    if (existing) {
      Object.assign(existing, {
        type: item.type,
        sourceId: item.sourceId,
        taskId: item.taskId,
        sourceTaskId: item.sourceTaskId,
        sourceMessageId: item.sourceMessageId,
        sourceAgentRunId: item.sourceAgentRunId,
        sourceContextItemIds: item.sourceContextItemIds,
        source: item.source,
        contributionState: item.contributionState,
        summary: item.summary,
        payload: item.payload,
        updatedAt: timestamp,
        deletedAt: undefined,
        serverVersion: item.serverVersion,
      });
      return existing;
    }
    state.contextItems.push(item);
    return item;
  }

  getContextItem(state: ServerState, workspaceId: string, contextItemId: string): ServerContextItem {
    const item = state.contextItems.find((candidate) => candidate.workspaceId === workspaceId && candidate.id === contextItemId);
    if (!item) throw notFound('Context item not found');
    return item;
  }

  deleteContextItem(state: ServerState, workspaceId: string, contextItemId: string): ServerContextItem {
    const item = this.getContextItem(state, workspaceId, contextItemId);
    if (!item.deletedAt) {
      item.deletedAt = nowIso();
      item.updatedAt = item.deletedAt;
      item.serverVersion = this.store.nextWorkspaceVersion(state, workspaceId);
    }
    return item;
  }

  listLinks(state: ServerState, workspaceId: string, taskId: string, includeDeleted = false): ServerTaskContextLink[] {
    return state.taskContextLinks
      .filter((link) => link.workspaceId === workspaceId && link.taskId === taskId)
      .filter((link) => includeDeleted || !link.deletedAt)
      .sort((left, right) => left.serverVersion - right.serverVersion);
  }

  createLink(state: ServerState, workspaceId: string, taskId: string, userId: string, input: Record<string, unknown>): ServerTaskContextLink {
    const contextItemId = readString(input, 'contextItemId');
    this.getContextItem(state, workspaceId, contextItemId);

    const relation = (readString(input, 'relation', false) ?? 'reference') as TaskContextRelation;
    if (!taskContextRelations.has(relation)) throw badRequest('relation must be input, output, or reference');

    const existing = state.taskContextLinks.find(
      (link) => link.workspaceId === workspaceId && link.taskId === taskId && link.contextItemId === contextItemId && !link.deletedAt,
    );
    if (existing) return existing;

    const timestamp = nowIso();
    const link: ServerTaskContextLink = {
      id: readString(input, 'id', false) ?? createId('tcl'),
      workspaceId,
      taskId,
      contextItemId,
      relation,
      createdBy: userId,
      createdAt: timestamp,
      serverVersion: this.store.nextWorkspaceVersion(state, workspaceId),
    };
    state.taskContextLinks.push(link);
    return link;
  }

  deleteLink(state: ServerState, workspaceId: string, taskId: string, linkId: string): ServerTaskContextLink {
    const link = state.taskContextLinks.find((candidate) => candidate.workspaceId === workspaceId && candidate.taskId === taskId && candidate.id === linkId);
    if (!link) throw notFound('Task context link not found');
    if (!link.deletedAt) {
      link.deletedAt = nowIso();
      link.serverVersion = this.store.nextWorkspaceVersion(state, workspaceId);
    }
    return link;
  }

  deleteLinkForSync(state: ServerState, workspaceId: string, userId: string, input: Record<string, unknown>): ServerTaskContextLink {
    const taskId = readString(input, 'taskId');
    const linkId = readString(input, 'id');
    const contextItemId = readString(input, 'contextItemId', false);
    const timestamp = nowIso();
    const link = state.taskContextLinks.find((candidate) => candidate.workspaceId === workspaceId && candidate.taskId === taskId && candidate.id === linkId)
      ?? (contextItemId
        ? state.taskContextLinks.find(
            (candidate) => candidate.workspaceId === workspaceId && candidate.taskId === taskId && candidate.contextItemId === contextItemId && !candidate.deletedAt,
          )
        : undefined);

    if (link) {
      if (!link.deletedAt) {
        link.deletedAt = timestamp;
        link.serverVersion = this.store.nextWorkspaceVersion(state, workspaceId);
      }
      return link;
    }

    return {
      id: linkId,
      workspaceId,
      taskId,
      contextItemId: contextItemId ?? readString(input, 'contextItemId'),
      relation: 'reference',
      createdBy: userId,
      createdAt: timestamp,
      deletedAt: timestamp,
      serverVersion: this.store.nextWorkspaceVersion(state, workspaceId),
    };
  }

  collectChanges(state: ServerState, workspaceId: string, afterVersion: number, limit = 100): SyncChange[] {
    const contextChanges: SyncChange[] = state.contextItems
      .filter((item) => item.workspaceId === workspaceId && item.serverVersion > afterVersion)
      .map((item) => ({ entityType: 'context_item', operation: item.deletedAt ? 'delete' : 'create', serverVersion: item.serverVersion, entity: item }));
    const linkChanges: SyncChange[] = state.taskContextLinks
      .filter((link) => link.workspaceId === workspaceId && link.serverVersion > afterVersion)
      .map((link) => ({ entityType: 'task_context_link', operation: link.deletedAt ? 'delete' : 'create', serverVersion: link.serverVersion, entity: link }));

    return [...contextChanges, ...linkChanges].sort((left, right) => left.serverVersion - right.serverVersion).slice(0, limit);
  }
}

function readStringArray(value: unknown, label: string): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && item.trim())) {
    throw badRequest(`${label} must be an array of non-empty strings`);
  }
  return value.map((item) => item.trim());
}

function readContextItemSource(value: unknown): ContextItemSource | undefined {
  return readEnum(value, contextItemSources, 'source') as ContextItemSource | undefined;
}

function readContributionState(value: unknown): ContextContributionState | undefined {
  return readEnum(value, contributionStates, 'contributionState') as ContextContributionState | undefined;
}

function readEnum(value: unknown, allowed: Set<string>, label: string): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string' || !allowed.has(value)) {
    throw badRequest(`${label} is invalid`);
  }
  return value;
}
