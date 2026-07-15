export type UserId = string;
export type WorkspaceId = string;
export type ContextItemId = string;
export type TaskContextLinkId = string;

export type WorkspaceStatus = 'active' | 'archived' | 'deleted';
export type WorkspaceMemberRole = 'owner' | 'member';
export type WorkspaceMemberStatus = 'active' | 'invited' | 'removed';
export type ContextItemType =
  | 'document'
  | 'message'
  | 'task'
  | 'task_goal'
  | 'working_note'
  | 'change_event'
  | 'decision'
  | 'agent_output'
  | 'file_ref'
  | 'validation'
  | 'follow_up'
  | 'summary'
  | 'notification'
  | 'workspace_context_pack';
export type ContextItemSource = 'user' | 'agent' | 'system';
export type ContextContributionState = 'raw' | 'candidate' | 'accepted' | 'integrated' | 'archived';
export type TaskContextRelation = 'input' | 'output' | 'reference';
export type SyncEntityType = 'context_item' | 'task_context_link';
export type SyncOperation = 'create' | 'delete';

export interface User {
  id: UserId;
  email: string;
  displayName: string;
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerWorkspace {
  id: WorkspaceId;
  name: string;
  ownerUserId: UserId;
  status: WorkspaceStatus;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: WorkspaceId;
  userId: UserId;
  role: WorkspaceMemberRole;
  status: WorkspaceMemberStatus;
  joinedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerContextItem {
  id: ContextItemId;
  workspaceId: WorkspaceId;
  type: ContextItemType;
  sourceId?: string;
  taskId?: string;
  sourceTaskId?: string;
  sourceMessageId?: string;
  sourceAgentRunId?: string;
  sourceContextItemIds?: string[];
  source?: ContextItemSource;
  contributionState?: ContextContributionState;
  summary: string;
  payload: Record<string, unknown>;
  createdBy: UserId;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  serverVersion: number;
}

export interface ServerTaskContextLink {
  id: TaskContextLinkId;
  workspaceId: WorkspaceId;
  taskId: string;
  contextItemId: ContextItemId;
  relation: TaskContextRelation;
  createdBy: UserId;
  createdAt: string;
  deletedAt?: string;
  serverVersion: number;
}

export interface SyncAck {
  workspaceId: WorkspaceId;
  clientId: string;
  lastServerVersion: number;
  updatedAt: string;
}

export interface SyncOutboxRecord {
  clientId: string;
  outboxItemId: string;
  workspaceId: WorkspaceId;
  entityType: SyncEntityType;
  entityId: string;
  serverVersion: number;
  createdAt: string;
}

export interface ServerState {
  users: User[];
  workspaces: ServerWorkspace[];
  workspaceMembers: WorkspaceMember[];
  contextItems: ServerContextItem[];
  taskContextLinks: ServerTaskContextLink[];
  syncAcks: SyncAck[];
  syncOutboxRecords: SyncOutboxRecord[];
  workspaceVersionCounters: Record<WorkspaceId, number>;
}

export interface AuthContext {
  user: User;
}

export interface SyncChange {
  entityType: SyncEntityType;
  operation: SyncOperation;
  serverVersion: number;
  entity: ServerContextItem | ServerTaskContextLink;
}
