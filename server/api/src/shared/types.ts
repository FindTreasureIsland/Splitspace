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
export type SyncEntityType = 'context_item' | 'task_context_link' | 'artifact_metadata';
export type SyncOperation = 'create' | 'delete';
export type SharedContextArtifactType = 'original_file' | 'extracted_text' | 'markdown_snapshot' | 'json_snapshot' | 'thumbnail' | 'index_manifest';
export type SharedContextArtifactStatus = 'pending' | 'uploaded' | 'stale' | 'failed' | 'deleted';
export type SystemAgentRunKind = 'workspace_context_pack' | 'summary' | 'qa' | 'risk' | 'pending_decision' | 'daily_focus';
export type SystemAgentRunStatus = 'queued' | 'running' | 'success' | 'failed';
export type WorkspaceContextPackType = 'summary' | 'detail' | 'evidence';
export type InboxItemType = 'summary' | 'risk' | 'pending_decision' | 'mention' | 'task_update' | 'qa';
export type InboxItemStatus = 'unread' | 'read' | 'resolved' | 'dismissed';
export type InboxItemPriority = 'low' | 'normal' | 'high' | 'urgent';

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

export interface ServerSharedContextArtifact {
  id: string;
  workspaceId: WorkspaceId;
  contextItemId: ContextItemId;
  artifactType: SharedContextArtifactType;
  storageKey: string;
  contentHash: string;
  byteSize: number;
  mimeType: string;
  uploadedBy: UserId;
  uploadedAt: string;
  status: SharedContextArtifactStatus;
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

export interface ServerSystemAgentRun {
  id: string;
  workspaceId: WorkspaceId;
  kind: SystemAgentRunKind;
  packType?: WorkspaceContextPackType;
  inputContextItemIds: ContextItemId[];
  inputArtifactIds: string[];
  outputContextItemId?: ContextItemId;
  status: SystemAgentRunStatus;
  error?: string;
  prompt?: string;
  result?: Record<string, unknown>;
  createdBy: UserId;
  createdAt: string;
  completedAt?: string;
}

export interface ServerInboxReply {
  id: string;
  authorUserId: UserId;
  body: string;
  createdAt: string;
  sourceSystemAgentRunId?: string;
}

export interface ServerInboxItem {
  id: string;
  workspaceId: WorkspaceId;
  recipientUserId: UserId;
  type: InboxItemType;
  status: InboxItemStatus;
  priority: InboxItemPriority;
  title: string;
  body: string;
  sourceContextItemId?: ContextItemId;
  sourceSystemAgentRunId?: string;
  createdAt: string;
  updatedAt: string;
  replies?: ServerInboxReply[];
}

export interface ServerState {
  users: User[];
  workspaces: ServerWorkspace[];
  workspaceMembers: WorkspaceMember[];
  contextItems: ServerContextItem[];
  taskContextLinks: ServerTaskContextLink[];
  sharedContextArtifacts: ServerSharedContextArtifact[];
  systemAgentRuns: ServerSystemAgentRun[];
  inboxItems: ServerInboxItem[];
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
  entity: ServerContextItem | ServerTaskContextLink | ServerSharedContextArtifact;
}
