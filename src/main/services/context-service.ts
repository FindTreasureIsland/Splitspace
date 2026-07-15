import { randomUUID, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type {
  AddDocumentToTaskContextRequest,
  AddDocumentToTaskContextResult,
  AgentContextPackage,
  ContextItem,
  CreateContextItemRequest,
  CreateTaskContextLinkRequest,
  DeleteTaskContextLinkRequest,
  ListContextItemsRequest,
  LocalContextLink,
  LocalContextLinkStatus,
  TaskContextLink,
  TaskContextRelation
} from '../../shared/domain.js';

export interface ContextSyncRecord {
  outboxItemId: string;
  workspaceId: string;
  entityType: 'context_item' | 'task_context_link';
  entityId: string;
  operation: 'create' | 'delete';
  payload: Record<string, unknown>;
}

export interface RemoteSyncChange {
  entityType: 'context_item' | 'task_context_link';
  operation: 'create' | 'delete';
  serverVersion: number;
  entity: Record<string, unknown>;
}

interface ContextStoreState {
  version: 1;
  contextItems: ContextItem[];
  taskContextLinks?: TaskContextLink[];
}

interface LocalContextLinkStoreState {
  version: 1;
  localContextLinks: LocalContextLink[];
}

const localUserId = 'local-user';

export class ContextService {
  private readonly storePath: string;
  private readonly localLinksRootPath: string;
  private items: ContextItem[];
  private taskContextLinks: TaskContextLink[];

  constructor(seedItems: ContextItem[] = [], userDataPath = process.cwd(), seedTaskContextLinks: TaskContextLink[] = []) {
    this.storePath = path.join(userDataPath, 'splitspace-context-items.json');
    this.localLinksRootPath = path.join(userDataPath, 'workspaces');
    const store = this.readStore(seedItems, seedTaskContextLinks);
    this.items = store.contextItems;
    this.taskContextLinks = store.taskContextLinks;
    this.writeStore();
  }

  listItems(request: ListContextItemsRequest = {}) {
    let items = this.items;

    if (request.taskId) {
      const linkedIds = new Set(
        this.taskContextLinks
          .filter((link) => !link.deletedAt && link.taskId === request.taskId && (!request.workspaceId || link.workspaceId === request.workspaceId))
          .map((link) => link.contextItemId)
      );
      items = items.filter((item) => linkedIds.has(item.id) || item.payload.taskId === request.taskId || item.sourceId === request.taskId);
    }

    return items.filter((item) => {
      if (item.deletedAt) {
        return false;
      }

      if (request.workspaceId && item.workspaceId !== request.workspaceId) {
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
      sourceTaskId: request.sourceTaskId,
      sourceMessageId: request.sourceMessageId,
      sourceAgentRunId: request.sourceAgentRunId,
      sourceContextItemIds: request.sourceContextItemIds,
      source: request.source ?? 'user',
      contributionState: request.contributionState ?? 'accepted',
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

  listTaskLinks(request: { workspaceId: string; taskId: string }, includeDeleted = false) {
    return this.taskContextLinks
      .filter((link) => (!request.workspaceId || link.workspaceId === request.workspaceId) && (!request.taskId || link.taskId === request.taskId))
      .filter((link) => includeDeleted || !link.deletedAt)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  createTaskLink(request: CreateTaskContextLinkRequest) {
    const item = this.getItem(request.contextItemId);
    if (!item || item.workspaceId !== request.workspaceId) {
      throw new Error('Context item must belong to the same workspace as the task context link.');
    }

    const existing = this.taskContextLinks.find(
      (link) =>
        !link.deletedAt &&
        link.workspaceId === request.workspaceId &&
        link.taskId === request.taskId &&
        link.contextItemId === request.contextItemId
    );
    if (existing) {
      return existing;
    }

    const now = new Date().toISOString();
    const link: TaskContextLink = {
      id: `tcl-${randomUUID()}`,
      workspaceId: request.workspaceId,
      taskId: request.taskId,
      contextItemId: request.contextItemId,
      relation: request.relation ?? inferRelationForContextItem(item),
      createdBy: request.createdBy ?? localUserId,
      createdAt: now,
      updatedAt: now,
      syncState: 'pending'
    };

    this.taskContextLinks.unshift(link);
    this.writeStore();
    return link;
  }

  deleteTaskLink(request: DeleteTaskContextLinkRequest) {
    const link = this.taskContextLinks.find(
      (candidate) => candidate.workspaceId === request.workspaceId && candidate.taskId === request.taskId && candidate.id === request.linkId
    );
    if (!link) {
      return null;
    }
    if (!link.deletedAt) {
      const now = new Date().toISOString();
      link.deletedAt = now;
      link.updatedAt = now;
      link.syncState = 'pending';
      this.writeStore();
    }
    return link;
  }

  addDocumentToTaskContext(request: AddDocumentToTaskContextRequest, workspaceRootPath: string): AddDocumentToTaskContextResult {
    const workspaceRoot = path.resolve(workspaceRootPath);
    const sourcePath = path.resolve(request.path);
    const isWorkspaceDocument = isPathInside(workspaceRoot, sourcePath);
    const contextPath = isWorkspaceDocument ? toPosixPath(path.relative(workspaceRoot, sourcePath)) : sourcePath;
    const documentMode = isWorkspaceDocument ? 'reference' : 'injection';
    const documentSummaryPrefix = isWorkspaceDocument ? 'Workspace 文档引用' : '外部文档注入';
    const existingBeforeCreate = this.findExistingDocumentItem({
      workspaceId: request.workspaceId,
      type: 'document',
      sourceId: contextPath,
      summary: request.title,
      payload: { path: contextPath }
    });

    const contextItem = this.createItem({
      workspaceId: request.workspaceId,
      type: 'document',
      sourceId: contextPath,
      sourceTaskId: request.taskId,
      source: 'user',
      contributionState: 'accepted',
      summary: `${documentSummaryPrefix}：${request.title}`,
      payload: {
        title: request.title,
        path: contextPath,
        kind: request.kind ?? 'markdown',
        contextMode: documentMode,
        sourceScope: isWorkspaceDocument ? 'workspace' : 'local',
        excerpt: request.markdown?.slice(0, 1200) ?? ''
      }
    });

    const taskContextLink = this.createTaskLink({
      workspaceId: request.workspaceId,
      taskId: request.taskId,
      contextItemId: contextItem.id,
      relation: 'reference',
      createdBy: request.createdBy ?? localUserId
    });

    const localContextLink = isWorkspaceDocument ? undefined : this.upsertLocalContextLink(request.workspaceId, contextItem.id, sourcePath);

    return {
      contextItem,
      taskContextLink,
      localContextLink,
      reusedContextItem: Boolean(existingBeforeCreate)
    };
  }

  listLocalLinks(workspaceId?: string) {
    if (workspaceId) {
      return this.readLocalContextLinks(workspaceId);
    }

    const workspaceIds = new Set(this.items.map((item) => item.workspaceId));
    return Array.from(workspaceIds).flatMap((id) => this.readLocalContextLinks(id));
  }

  resolveTaskContextPackage(request: { workspaceId: string; taskId: string }, workspaceRootPath: string): AgentContextPackage {
    const workspaceRoot = path.resolve(workspaceRootPath);
    const links = this.listTaskLinks(request);
    const allowedDirectories = new Set<string>();
    const packageItems = links.flatMap((link) => {
      const item = this.getItem(link.contextItemId);
      if (!item || item.workspaceId !== request.workspaceId) {
        return [];
      }

      const localLink = this.findLocalContextLink(request.workspaceId, item.id);
      const resolved = this.resolveContextItemContent(item, workspaceRoot, localLink ?? undefined);
      if (resolved.allowedDirectory) {
        allowedDirectories.add(resolved.allowedDirectory);
      }

      return [{
        contextItemId: item.id,
        relation: link.relation,
        summary: item.summary,
        type: item.type,
        content: resolved.content,
        sourcePath: resolved.sourcePath,
        localStatus: resolved.localStatus ?? localLink?.status
      }];
    });

    const promptText = packageItems.length === 0
      ? ''
      : [
          'Task Context available to this run:',
          ...packageItems.map((item, index) => {
            const content = item.content ? `\nContent:\n${item.content}` : '';
            const source = item.sourcePath ? `\nContext file: ${item.sourcePath}` : '';
            const status = item.localStatus ? `\nLocal status: ${item.localStatus}` : '';
            return `[${index + 1}] ${item.relation} / ${item.type}: ${item.summary}${source}${status}${content}`;
          })
        ].join('\n\n');

    return {
      taskId: request.taskId,
      workspaceId: request.workspaceId,
      items: packageItems,
      promptText,
      allowedDirectories: Array.from(allowedDirectories),
      temporaryFiles: []
    };
  }

  deleteByWorkspace(workspaceId: string) {
    const beforeItems = this.items.length;
    const beforeLinks = this.taskContextLinks.length;
    const localLinks = this.readLocalContextLinks(workspaceId);
    for (const link of localLinks) {
      this.removeLocalContextMirror(link);
    }
    this.items = this.items.filter((item) => item.workspaceId !== workspaceId);
    this.taskContextLinks = this.taskContextLinks.filter((link) => link.workspaceId !== workspaceId);
    this.writeLocalContextLinks(workspaceId, []);
    if (this.items.length !== beforeItems || this.taskContextLinks.length !== beforeLinks) {
      this.writeStore();
    }
  }

  deleteItem(id: string) {
    const item = this.getItem(id);
    if (!item) {
      return false;
    }

    const now = new Date().toISOString();
    item.deletedAt = item.deletedAt ?? now;
    item.updatedAt = now;
    item.syncState = 'pending';
    this.taskContextLinks = this.taskContextLinks.map((link) =>
      link.contextItemId === id && !link.deletedAt ? { ...link, deletedAt: now, updatedAt: now, syncState: 'pending' } : link
    );
    this.removeLocalContextLink(item.workspaceId, id);
    this.writeStore();
    return true;
  }

  deleteByTaskId(taskId: string) {
    let deletedCount = 0;
    const now = new Date().toISOString();
    this.taskContextLinks = this.taskContextLinks.map((link) => {
      if (link.taskId === taskId && !link.deletedAt) {
        deletedCount += 1;
        return { ...link, deletedAt: now, updatedAt: now, syncState: 'pending' };
      }
      return link;
    });

    const legacyItemsToDelete = this.items.filter((item) => !item.deletedAt && (item.payload.taskId === taskId || item.sourceId === taskId || item.sourceTaskId === taskId));
    for (const item of legacyItemsToDelete) {
      item.deletedAt = now;
      item.updatedAt = now;
      item.syncState = 'pending';
      this.removeLocalContextLink(item.workspaceId, item.id);
    }
    deletedCount += legacyItemsToDelete.length;

    if (deletedCount > 0) {
      this.writeStore();
    }
    return deletedCount;
  }

  listPendingSyncRecords(workspaceId?: string): ContextSyncRecord[] {
    const contextRecords = this.items.flatMap((item): ContextSyncRecord[] => {
      if (workspaceId && item.workspaceId !== workspaceId) {
        return [];
      }
      if (item.deletedAt) {
        if (!item.serverVersion || item.syncState === 'synced') {
          return [];
        }
        return [{
          outboxItemId: `sync-${item.id}-delete`,
          workspaceId: item.workspaceId,
          entityType: 'context_item',
          entityId: item.id,
          operation: 'delete',
          payload: { id: item.id }
        }];
      }
      if (item.syncState === 'synced') {
        return [];
      }
      return [{
        outboxItemId: `sync-${item.id}-create`,
        workspaceId: item.workspaceId,
        entityType: 'context_item',
        entityId: item.id,
        operation: 'create',
        payload: serializeContextItemForSync(item)
      }];
    });

    const linkRecords = this.taskContextLinks.flatMap((link): ContextSyncRecord[] => {
      if (workspaceId && link.workspaceId !== workspaceId) {
        return [];
      }
      if (link.deletedAt) {
        if (!link.serverVersion || link.syncState === 'synced') {
          return [];
        }
        return [{
          outboxItemId: `sync-${link.id}-delete`,
          workspaceId: link.workspaceId,
          entityType: 'task_context_link',
          entityId: link.id,
          operation: 'delete',
          payload: serializeTaskContextLinkForSync(link)
        }];
      }
      if (link.syncState === 'synced') {
        return [];
      }
      return [{
        outboxItemId: `sync-${link.id}-create`,
        workspaceId: link.workspaceId,
        entityType: 'task_context_link',
        entityId: link.id,
        operation: 'create',
        payload: serializeTaskContextLinkForSync(link)
      }];
    });

    return [...contextRecords, ...linkRecords];
  }

  markSyncRecordSucceeded(record: ContextSyncRecord, serverVersion: number) {
    if (record.entityType === 'context_item') {
      const item = this.getItem(record.entityId);
      if (item) {
        item.serverVersion = serverVersion;
        item.syncState = 'synced';
        item.updatedAt = new Date().toISOString();
      }
    }

    if (record.entityType === 'task_context_link') {
      const link = this.taskContextLinks.find((candidate) => candidate.id === record.entityId);
      if (link) {
        link.serverVersion = serverVersion;
        link.syncState = 'synced';
        link.updatedAt = new Date().toISOString();
      }
    }
    this.writeStore();
  }

  markSyncRecordFailed(record: ContextSyncRecord) {
    if (record.entityType === 'context_item') {
      const item = this.getItem(record.entityId);
      if (item) {
        item.syncState = 'failed';
        item.updatedAt = new Date().toISOString();
      }
    }

    if (record.entityType === 'task_context_link') {
      const link = this.taskContextLinks.find((candidate) => candidate.id === record.entityId);
      if (link) {
        link.syncState = 'failed';
        link.updatedAt = new Date().toISOString();
      }
    }
    this.writeStore();
  }

  applyRemoteChanges(changes: RemoteSyncChange[]) {
    for (const change of changes) {
      if (change.entityType === 'context_item') {
        this.applyRemoteContextItem(change);
      }
      if (change.entityType === 'task_context_link') {
        this.applyRemoteTaskContextLink(change);
      }
    }
    if (changes.length > 0) {
      this.writeStore();
    }
  }

  private findExistingDocumentItem(request: CreateContextItemRequest) {
    const documentKey = getDocumentContextKey(request);
    if (!documentKey) {
      return null;
    }

    return this.items.find((item) => getContextItemDocumentKey(item) === documentKey) ?? null;
  }

  private applyRemoteContextItem(change: RemoteSyncChange) {
    const entity = change.entity;
    const id = readRemoteString(entity.id);
    const workspaceId = readRemoteString(entity.workspaceId);
    if (!id || !workspaceId) {
      return;
    }

    const existing = this.items.find((item) => item.id === id);
    const deletedAt = typeof entity.deletedAt === 'string' ? entity.deletedAt : undefined;
    const serverVersion = typeof entity.serverVersion === 'number' ? entity.serverVersion : change.serverVersion;
    const nextItem: ContextItem = {
      id,
      workspaceId,
      type: readRemoteString(entity.type) as ContextItem['type'],
      sourceId: readRemoteString(entity.sourceId),
      sourceTaskId: readRemoteString(entity.sourceTaskId) ?? readRemoteString(entity.taskId),
      sourceMessageId: readRemoteString(entity.sourceMessageId),
      sourceAgentRunId: readRemoteString(entity.sourceAgentRunId),
      sourceContextItemIds: Array.isArray(entity.sourceContextItemIds) ? entity.sourceContextItemIds.filter((value): value is string => typeof value === 'string') : undefined,
      source: isContextSource(entity.source) ? entity.source : existing?.source ?? 'system',
      contributionState: isContributionState(entity.contributionState) ? entity.contributionState : existing?.contributionState ?? 'accepted',
      summary: readRemoteString(entity.summary) ?? existing?.summary ?? '',
      payload: isRecord(entity.payload) ? entity.payload : {},
      version: existing?.version ?? 1,
      syncState: 'synced',
      serverVersion,
      createdAt: readRemoteString(entity.createdAt) ?? existing?.createdAt ?? new Date().toISOString(),
      updatedAt: readRemoteString(entity.updatedAt) ?? new Date().toISOString(),
      deletedAt
    };

    if (existing) {
      Object.assign(existing, nextItem);
    } else {
      this.items.unshift(nextItem);
    }
  }

  private applyRemoteTaskContextLink(change: RemoteSyncChange) {
    const entity = change.entity;
    const id = readRemoteString(entity.id);
    const workspaceId = readRemoteString(entity.workspaceId);
    const taskId = readRemoteString(entity.taskId);
    const contextItemId = readRemoteString(entity.contextItemId);
    if (!id || !workspaceId || !taskId || !contextItemId) {
      return;
    }

    const existing = this.taskContextLinks.find((link) => link.id === id);
    const nextLink: TaskContextLink = {
      id,
      workspaceId,
      taskId,
      contextItemId,
      relation: isTaskContextRelation(entity.relation) ? entity.relation : existing?.relation ?? 'reference',
      createdBy: readRemoteString(entity.createdBy) ?? existing?.createdBy ?? localUserId,
      createdAt: readRemoteString(entity.createdAt) ?? existing?.createdAt ?? new Date().toISOString(),
      updatedAt: readRemoteString(entity.updatedAt) ?? new Date().toISOString(),
      deletedAt: readRemoteString(entity.deletedAt),
      syncState: 'synced',
      serverVersion: typeof entity.serverVersion === 'number' ? entity.serverVersion : change.serverVersion
    };

    if (existing) {
      Object.assign(existing, nextLink);
    } else {
      this.taskContextLinks.unshift(nextLink);
    }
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

  private upsertLocalContextLink(workspaceId: string, contextItemId: string, sourcePath: string) {
    const links = this.readLocalContextLinks(workspaceId);
    const existingIndex = links.findIndex((link) => link.contextItemId === contextItemId);
    const existingLink = existingIndex >= 0 ? links[existingIndex] : undefined;
    const status = getLocalContextLinkStatus(sourcePath);
    const stat = status === 'available' || status === 'changed' ? safeStat(sourcePath) : null;
    const sourceHash = status === 'available' || status === 'changed' ? hashFile(sourcePath) : undefined;
    const now = new Date().toISOString();
    const link = this.syncLocalContextMirror({
      id: existingLink?.id ?? `lcl-${randomUUID()}`,
      contextItemId,
      workspaceId,
      sourcePath,
      mirrorPath: existingLink?.mirrorPath ?? this.getLocalContextMirrorPath(workspaceId, contextItemId, sourcePath),
      mirrorHash: existingLink?.mirrorHash,
      mirrorUpdatedAt: existingLink?.mirrorUpdatedAt,
      sourceHash,
      sourceUpdatedAt: stat?.mtime.toISOString(),
      grantScope: 'workspace',
      grantReason: 'user_added_to_task_context',
      readPolicy: 'mirror_only',
      grantedBy: existingLink?.grantedBy ?? localUserId,
      grantedAt: existingLink?.grantedAt ?? now,
      status,
      createdAt: existingLink?.createdAt ?? now,
      checkedAt: now
    });

    if (existingIndex >= 0) {
      links[existingIndex] = link;
    } else {
      links.unshift(link);
    }
    this.writeLocalContextLinks(workspaceId, links);
    return link;
  }

  private findLocalContextLink(workspaceId: string, contextItemId: string) {
    return this.readLocalContextLinks(workspaceId).find((link) => link.contextItemId === contextItemId) ?? null;
  }

  private removeLocalContextLink(workspaceId: string, contextItemId: string) {
    const links = this.readLocalContextLinks(workspaceId);
    const removedLinks = links.filter((link) => link.contextItemId === contextItemId);
    const nextLinks = links.filter((link) => link.contextItemId !== contextItemId);
    if (nextLinks.length !== links.length) {
      for (const link of removedLinks) {
        this.removeLocalContextMirror(link);
      }
      this.writeLocalContextLinks(workspaceId, nextLinks);
    }
  }

  private removeLocalContextMirror(link: LocalContextLink) {
    const mirrorDirectory = link.mirrorPath
      ? path.dirname(link.mirrorPath)
      : path.join(this.localLinksRootPath, safePathSegment(link.workspaceId), 'context-mirrors', safePathSegment(link.contextItemId));
    try {
      rmSync(mirrorDirectory, { recursive: true, force: true });
    } catch {
      // Mirror cleanup is best-effort; the LocalContextLink removal remains authoritative.
    }
  }

  private resolveContextItemContent(item: ContextItem, workspaceRoot: string, localLink?: LocalContextLink) {
    if (localLink) {
      const checkedLink = this.upsertLocalContextLink(item.workspaceId, item.id, localLink.sourcePath);
      const mirrorPath = checkedLink.mirrorPath;
      if (!mirrorPath || !existsSync(mirrorPath)) {
        return { content: `[Local context unavailable: ${checkedLink.status}; mirror is not available.]`, sourcePath: undefined, allowedDirectory: undefined, localStatus: checkedLink.status };
      }
      const statusNotice = checkedLink.status === 'available'
        ? 'Full external context is mirrored by Splitspace in this file.'
        : `Original external source is ${checkedLink.status}, but Splitspace retains the injected mirror snapshot in this file.`;
      return {
        content: `${statusNotice} Read it when the user asks about this context; do not request access to the original local source path.`,
        sourcePath: mirrorPath,
        allowedDirectory: path.dirname(mirrorPath),
        localStatus: checkedLink.status
      };
    }

    if (item.type === 'document' || item.type === 'file_ref') {
      const documentPath = typeof item.payload.path === 'string' ? item.payload.path : item.sourceId;
      if (!documentPath) {
        return { content: String(item.payload.excerpt ?? ''), sourcePath: undefined };
      }
      const resolvedPath = path.isAbsolute(documentPath) ? path.resolve(documentPath) : path.resolve(workspaceRoot, documentPath);
      if (!isPathInside(workspaceRoot, resolvedPath)) {
        return { content: '[Context rejected: source path is outside the workspace and has no LocalContextLink.]', sourcePath: undefined, allowedDirectory: undefined };
      }
      const workspaceRelativePath = toPosixPath(path.relative(workspaceRoot, resolvedPath));
      return {
        content: 'Full workspace context is available in this file. Read it when the user asks about this context.',
        sourcePath: workspaceRelativePath,
        allowedDirectory: undefined
      };
    }

    return { content: summarizePayload(item), sourcePath: undefined, allowedDirectory: undefined };
  }

  private syncLocalContextMirror(link: LocalContextLink): LocalContextLink {
    if (link.status !== 'available' && link.status !== 'changed') {
      return link;
    }

    try {
      const mirrorPath = link.mirrorPath ?? this.getLocalContextMirrorPath(link.workspaceId, link.contextItemId, link.sourcePath);
      const sourceContent = readFileSync(link.sourcePath);
      mkdirSync(path.dirname(mirrorPath), { recursive: true });
      writeFileSync(mirrorPath, sourceContent);
      const mirrorHash = hashBuffer(sourceContent);
      return {
        ...link,
        mirrorPath,
        mirrorHash,
        mirrorUpdatedAt: new Date().toISOString(),
        status: 'available'
      };
    } catch {
      return {
        ...link,
        status: 'permission_denied'
      };
    }
  }

  private getLocalContextMirrorPath(workspaceId: string, contextItemId: string, sourcePath: string) {
    const extension = path.extname(sourcePath) || '.txt';
    return path.join(this.localLinksRootPath, safePathSegment(workspaceId), 'context-mirrors', safePathSegment(contextItemId), `source${extension}`);
  }

  private readStore(seedItems: ContextItem[], seedTaskContextLinks: TaskContextLink[]) {
    try {
      const rawValue = readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<ContextStoreState>;
      const persistedItems = Array.isArray(parsed.contextItems) ? dedupeDocumentContextItems(parsed.contextItems.filter(isContextItemLike)) : [];
      const persistedLinks = Array.isArray(parsed.taskContextLinks) ? parsed.taskContextLinks.filter(isTaskContextLinkLike) : [];
      return {
        contextItems: mergeSeedAndPersistedContextItems(seedItems, persistedItems),
        taskContextLinks: mergeSeedAndPersistedTaskContextLinks(seedTaskContextLinks, persistedLinks)
      };
    } catch {
      return {
        contextItems: dedupeDocumentContextItems(seedItems),
        taskContextLinks: [...seedTaskContextLinks]
      };
    }
  }

  private writeStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify({ version: 1, contextItems: this.items, taskContextLinks: this.taskContextLinks }, null, 2), 'utf8');
  }

  private getLocalContextLinkStorePath(workspaceId: string) {
    return path.join(this.localLinksRootPath, safePathSegment(workspaceId), 'context-links.json');
  }

  private readLocalContextLinks(workspaceId: string) {
    try {
      const rawValue = readFileSync(this.getLocalContextLinkStorePath(workspaceId), 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<LocalContextLinkStoreState>;
      return Array.isArray(parsed.localContextLinks) ? parsed.localContextLinks.filter(isLocalContextLinkLike).map(checkLocalContextLink) : [];
    } catch {
      return [];
    }
  }

  private writeLocalContextLinks(workspaceId: string, links: LocalContextLink[]) {
    const storePath = this.getLocalContextLinkStorePath(workspaceId);
    mkdirSync(path.dirname(storePath), { recursive: true });
    writeFileSync(storePath, JSON.stringify({ version: 1, localContextLinks: links }, null, 2), 'utf8');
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
  return toPosixPath(documentPath.trim());
}

function toPosixPath(value: string) {
  return value.replace(/\\/g, '/');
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

function isTaskContextLinkLike(value: unknown): value is TaskContextLink {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<TaskContextLink>;
  return typeof candidate.id === 'string' && typeof candidate.workspaceId === 'string' && typeof candidate.taskId === 'string' && typeof candidate.contextItemId === 'string';
}

function isLocalContextLinkLike(value: unknown): value is LocalContextLink {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<LocalContextLink>;
  return typeof candidate.id === 'string' && typeof candidate.workspaceId === 'string' && typeof candidate.contextItemId === 'string' && typeof candidate.sourcePath === 'string';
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

function mergeSeedAndPersistedTaskContextLinks(seedLinks: TaskContextLink[], persistedLinks: TaskContextLink[]) {
  const merged = [...persistedLinks];
  for (const seedLink of seedLinks) {
    if (!merged.some((link) => link.id === seedLink.id)) {
      merged.push(seedLink);
    }
  }
  return merged;
}

function inferRelationForContextItem(item: ContextItem): TaskContextRelation {
  if (item.type === 'agent_output') {
    return 'output';
  }
  if (item.type === 'document' || item.type === 'file_ref') {
    return 'reference';
  }
  return 'input';
}

function serializeContextItemForSync(item: ContextItem): Record<string, unknown> {
  return {
    id: item.id,
    type: item.type,
    sourceId: item.sourceId,
    taskId: item.sourceTaskId ?? (typeof item.payload.taskId === 'string' ? item.payload.taskId : undefined),
    sourceTaskId: item.sourceTaskId,
    sourceMessageId: item.sourceMessageId,
    sourceAgentRunId: item.sourceAgentRunId,
    sourceContextItemIds: item.sourceContextItemIds,
    source: item.source,
    contributionState: item.contributionState,
    summary: item.summary,
    payload: {
      ...item.payload,
      clientType: item.type
    }
  };
}

function serializeTaskContextLinkForSync(link: TaskContextLink): Record<string, unknown> {
  return {
    id: link.id,
    taskId: link.taskId,
    contextItemId: link.contextItemId,
    relation: link.relation
  };
}

function readRemoteString(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isContextSource(value: unknown): value is NonNullable<ContextItem['source']> {
  return value === 'user' || value === 'agent' || value === 'system';
}

function isContributionState(value: unknown): value is NonNullable<ContextItem['contributionState']> {
  return value === 'raw' || value === 'candidate' || value === 'accepted' || value === 'integrated' || value === 'archived';
}

function isTaskContextRelation(value: unknown): value is TaskContextRelation {
  return value === 'input' || value === 'output' || value === 'reference';
}

function getLocalContextLinkStatus(sourcePath: string): LocalContextLinkStatus {
  try {
    if (!existsSync(sourcePath)) {
      return 'missing';
    }
    return statSync(sourcePath).isFile() ? 'available' : 'permission_denied';
  } catch {
    return 'permission_denied';
  }
}

function checkLocalContextLink(link: LocalContextLink): LocalContextLink {
  const status = getLocalContextLinkStatus(link.sourcePath);
  const currentHash = status === 'available' ? hashFile(link.sourcePath) : undefined;
  const nextStatus = status === 'available' && link.sourceHash && currentHash && link.sourceHash !== currentHash ? 'changed' : status;
  return {
    ...link,
    sourceHash: currentHash ?? link.sourceHash,
    status: nextStatus,
    checkedAt: new Date().toISOString()
  };
}

function safeStat(sourcePath: string) {
  try {
    return statSync(sourcePath);
  } catch {
    return null;
  }
}

function hashFile(sourcePath: string) {
  try {
    return hashBuffer(readFileSync(sourcePath));
  } catch {
    return undefined;
  }
}

function hashBuffer(buffer: Buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function summarizePayload(item: ContextItem) {
  if (typeof item.payload.output === 'string') {
    return item.payload.output;
  }
  if (typeof item.payload.error === 'string') {
    return item.payload.error;
  }
  if (typeof item.payload.decision === 'string') {
    return item.payload.decision;
  }
  if (typeof item.payload.goal === 'string') {
    return item.payload.goal;
  }
  if (typeof item.payload.excerpt === 'string') {
    return item.payload.excerpt;
  }
  return item.summary;
}

function isPathInside(rootPath: string, targetPath: string) {
  const relative = path.relative(rootPath, targetPath);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function safePathSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}
