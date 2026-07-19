export type EngineStatus = 'available' | 'checking' | 'unavailable' | 'error';
export type SessionStatus = 'running' | 'idle' | 'archived' | 'error';
export type RuntimeStatus = EngineStatus;
export type WorkspaceSyncState = 'local' | 'syncing' | 'synced' | 'pending' | 'failed';
export type WorkspaceMemberRole = 'owner' | 'member';
export type WorkspaceMemberStatus = 'invited' | 'active' | 'removed';
export type TaskStatus = 'draft' | 'ready' | 'running' | 'blocked' | 'completed' | 'canceled' | 'failed';
export type TaskRunStatus = 'queued' | 'running' | 'success' | 'failed' | 'canceled';
export type ContextItemType =
  | 'task'
  | 'task_goal'
  | 'message'
  | 'working_note'
  | 'change_event'
  | 'agent_output'
  | 'document'
  | 'decision'
  | 'file_ref'
  | 'validation'
  | 'follow_up'
  | 'summary'
  | 'notification'
  | 'workspace_context_pack';
export type ContextItemSyncState = 'local' | 'pending' | 'synced' | 'failed';
export type ContextItemSource = 'user' | 'agent' | 'system';
export type ContextContributionState = 'raw' | 'candidate' | 'accepted' | 'integrated' | 'archived';
export type TaskContextFormationMode = 'off' | 'candidate' | 'auto';
export type TaskContextRelation = 'input' | 'output' | 'reference';
export type LocalContextLinkStatus = 'available' | 'changed' | 'missing' | 'permission_denied';
export type InboxItemType = 'summary' | 'risk' | 'pending_decision' | 'mention' | 'task_update' | 'qa';
export type InboxItemStatus = 'unread' | 'read' | 'resolved' | 'dismissed';
export type InboxItemPriority = 'low' | 'normal' | 'high' | 'urgent';
export type SyncOperation = 'create' | 'update' | 'delete';
export type SyncOutboxStatus = 'pending' | 'syncing' | 'synced' | 'failed';
export type SharedContextArtifactType = 'original_file' | 'extracted_text' | 'markdown_snapshot' | 'json_snapshot' | 'thumbnail' | 'index_manifest';
export type SharedContextArtifactStatus = 'pending' | 'uploaded' | 'stale' | 'failed' | 'deleted';

export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  displayPath?: string;
  ownerId?: string;
  syncState?: WorkspaceSyncState;
  settings?: WorkspaceSettings;
  createdAt?: string;
  lastOpenedAt: string;
  fileCount: number;
  sessionCount: number;
}

export interface WorkspaceSettings {
  ignoredGlobs?: string[];
  defaultRuntimeProfileId?: string;
  taskContextFormationPolicy?: TaskContextFormationPolicy;
  serverBaseUrl?: string;
  serverAuthToken?: string;
  remoteWorkspaceId?: string;
  syncClientId?: string;
  lastPulledServerVersion?: number;
  syncIntervalMs?: number;
  inboxSyncIntervalMs?: number;
}

export interface TaskContextFormationPolicy {
  defaultMode?: TaskContextFormationMode;
  taskGoal?: TaskContextFormationMode;
  message?: TaskContextFormationMode;
  workingNote?: TaskContextFormationMode;
  changeEvent?: TaskContextFormationMode;
  decision?: TaskContextFormationMode;
  agentOutput?: TaskContextFormationMode;
  validation?: TaskContextFormationMode;
  followUp?: TaskContextFormationMode;
  document?: TaskContextFormationMode;
}

export interface CreateWorkspaceFromDirectoryResult {
  canceled: boolean;
  workspace?: Workspace;
  snapshot?: SplitspaceSnapshot;
}

export interface UpdateWorkspaceSettingsRequest {
  workspaceId: string;
  name?: string;
  settings?: WorkspaceSettings;
}

export interface WorkspaceMember {
  workspaceId: string;
  userId: string;
  displayName: string;
  role: WorkspaceMemberRole;
  status: WorkspaceMemberStatus;
  joinedAt?: string;
}

export interface RuntimeProfile {
  id: string;
  provider: string;
  displayName: string;
  command: string;
  args: string[];
  envRef?: string;
  status: RuntimeStatus;
}

export type EngineProfile = RuntimeProfile;

export interface ContextRef {
  id: string;
  workspaceId?: string;
  taskId?: string;
  messageId?: string;
  type: 'file' | 'directory' | 'selection' | 'context_item' | 'task' | 'document';
  path: string;
  label: string;
  range?: {
    startLine?: number;
    endLine?: number;
  };
  snapshotHash?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'error';
  content: string;
  status: 'complete' | 'streaming' | 'error';
  createdAt: string;
  taskRunId?: string;
  contextRefs?: ContextRef[];
}

export interface Session {
  id: string;
  workspaceId: string;
  engineProfileId: string;
  title: string;
  status: SessionStatus;
  updatedAt: string;
  messages: Message[];
}

export interface Task {
  id: string;
  workspaceId: string;
  title: string;
  goal: string;
  status: TaskStatus;
  runtimeProfileId: string;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  participantUserIds?: string[];
  expectedOutput?: string;
  contextRefs?: ContextRef[];
}

export interface TaskRun {
  id: string;
  taskId: string;
  runtimeProfileId: string;
  status: TaskRunStatus;
  startedAt: string;
  endedAt?: string;
  exitCode?: number | null;
  inputContextItemIds?: string[];
  outputContextItemId?: string;
  output?: string;
  error?: string;
}

export interface ListTasksRequest {
  workspaceId?: string;
  status?: TaskStatus;
}

export interface CreateTaskRequest {
  workspaceId: string;
  title: string;
  goal: string;
  runtimeProfileId: string;
  createdBy: string;
  status?: TaskStatus;
  participantUserIds?: string[];
  expectedOutput?: string;
  contextRefs?: ContextRef[];
}

export interface UpdateTaskRequest {
  id: string;
  title?: string;
  goal?: string;
  status?: TaskStatus;
  runtimeProfileId?: string;
  participantUserIds?: string[];
  expectedOutput?: string;
  contextRefs?: ContextRef[];
}

export interface ListTaskRunsRequest {
  taskId?: string;
  status?: TaskRunStatus;
}

export interface CreateTaskRunRequest {
  taskId: string;
  runtimeProfileId: string;
  inputContextItemIds?: string[];
}

export interface UpdateTaskRunRequest {
  id: string;
  status?: TaskRunStatus;
  endedAt?: string;
  exitCode?: number | null;
  inputContextItemIds?: string[];
  outputContextItemId?: string;
  output?: string;
  error?: string;
}

export interface ContextItem {
  id: string;
  workspaceId: string;
  type: ContextItemType;
  sourceId?: string;
  sourceTaskId?: string;
  sourceMessageId?: string;
  sourceAgentRunId?: string;
  sourceContextItemIds?: string[];
  source?: ContextItemSource;
  contributionState?: ContextContributionState;
  summary: string;
  payload: Record<string, unknown>;
  version: number;
  syncState: ContextItemSyncState;
  serverVersion?: number;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
}

export interface TaskContextLink {
  id: string;
  workspaceId: string;
  taskId: string;
  contextItemId: string;
  relation: TaskContextRelation;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
  syncState?: ContextItemSyncState;
  serverVersion?: number;
}

export interface LocalContextLink {
  id: string;
  contextItemId: string;
  workspaceId: string;
  sourcePath: string;
  sourceWorkspaceId?: string;
  sourceHash?: string;
  sourceUpdatedAt?: string;
  mirrorPath?: string;
  mirrorHash?: string;
  mirrorUpdatedAt?: string;
  grantScope?: 'workspace';
  grantReason?: 'user_added_to_task_context';
  readPolicy?: 'resolver_only' | 'mirror_only';
  grantedBy?: string;
  grantedAt?: string;
  status: LocalContextLinkStatus;
  createdAt: string;
  checkedAt?: string;
}

export interface SharedContextArtifact {
  id: string;
  workspaceId: string;
  contextItemId: string;
  artifactType: SharedContextArtifactType;
  storageKey: string;
  contentHash: string;
  byteSize: number;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
  status: SharedContextArtifactStatus;
  serverVersion?: number;
}

export interface SyncOutboxItem {
  id: string;
  workspaceId: string;
  entityType: 'workspace' | 'task' | 'task_run' | 'message' | 'context_item' | 'task_context_link' | 'artifact_metadata' | 'inbox_item';
  entityId: string;
  operation: SyncOperation;
  payload: Record<string, unknown>;
  status: SyncOutboxStatus;
  createdAt: string;
  updatedAt?: string;
  error?: string;
}

export interface InboxItem {
  id: string;
  workspaceId: string;
  recipientUserId: string;
  sourceContextItemId?: string;
  type: InboxItemType;
  title: string;
  summary: string;
  status: InboxItemStatus;
  priority: InboxItemPriority;
  createdAt: string;
  updatedAt?: string;
  target?: {
    workspaceId: string;
    taskId?: string;
    contextItemId?: string;
  };
}

export interface ListContextItemsRequest {
  workspaceId?: string;
  taskId?: string;
  type?: ContextItemType;
}

export interface CreateTaskContextLinkRequest {
  workspaceId: string;
  taskId: string;
  contextItemId: string;
  relation?: TaskContextRelation;
  createdBy?: string;
}

export interface DeleteTaskContextLinkRequest {
  workspaceId: string;
  taskId: string;
  linkId: string;
}

export interface AddDocumentToTaskContextRequest {
  workspaceId: string;
  taskId: string;
  title: string;
  path: string;
  markdown?: string;
  kind?: string;
  createdBy?: string;
}

export interface AddDocumentToTaskContextResult {
  contextItem: ContextItem;
  taskContextLink: TaskContextLink;
  localContextLink?: LocalContextLink;
  reusedContextItem: boolean;
}

export interface CreateContextItemRequest {
  workspaceId: string;
  type: ContextItemType;
  sourceId?: string;
  sourceTaskId?: string;
  sourceMessageId?: string;
  sourceAgentRunId?: string;
  sourceContextItemIds?: string[];
  source?: ContextItemSource;
  contributionState?: ContextContributionState;
  summary: string;
  payload?: Record<string, unknown>;
}

export interface AgentContextPackage {
  taskId: string;
  workspaceId: string;
  items: Array<{
    contextItemId: string;
    relation: TaskContextRelation;
    summary: string;
    type: ContextItemType;
    content?: string;
    sourcePath?: string;
    localStatus?: LocalContextLinkStatus;
  }>;
  promptText: string;
  allowedDirectories?: string[];
  /**
   * @deprecated Context content is injected by Splitspace's resolver. Do not expose temporary file paths to agents.
   */
  temporaryFiles: string[];
}

export interface ListInboxItemsRequest {
  workspaceId?: string;
  recipientUserId?: string;
  status?: InboxItemStatus;
}

export interface UpdateInboxItemStatusRequest {
  id: string;
  status: InboxItemStatus;
}

export interface ReplyToInboxItemRequest {
  workspaceId: string;
  inboxItemId: string;
  body: string;
}

export interface InboxReplyResult {
  item?: InboxItem;
  userReply?: {
    id: string;
    body: string;
    createdAt: string;
  };
  agentReply?: {
    id: string;
    body: string;
    createdAt: string;
  };
  answer?: string;
}

export interface SyncStatus {
  workspaceId?: string;
  pending: number;
  syncing: number;
  synced: number;
  failed: number;
  lastSyncedAt?: string;
}

export interface SyncResult {
  workspaceId?: string;
  processed: number;
  pending: number;
  failed: number;
  pulled?: number;
  lastServerVersion?: number;
  error?: string;
  warning?: string;
}

export interface FileNode {
  id: string;
  path: string;
  name: string;
  type: 'directory' | 'file';
  depth: number;
  ignored?: boolean;
}

export interface SplitspaceSnapshot {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  workspaceMembers?: WorkspaceMember[];
  engineProfiles: EngineProfile[];
  runtimeProfiles?: RuntimeProfile[];
  sessions: Session[];
  tasks?: Task[];
  taskRuns?: TaskRun[];
  contextItems?: ContextItem[];
  taskContextLinks?: TaskContextLink[];
  localContextLinks?: LocalContextLink[];
  inboxItems?: InboxItem[];
  syncOutboxItems?: SyncOutboxItem[];
  fileNodes: FileNode[];
  documentPreview: string;
}

export interface ClaudeChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ClaudeSendRequest {
  runId?: string;
  taskId?: string;
  taskRunId?: string;
  claudeSessionId?: string;
  continueSession?: boolean;
  permissionMode?: 'plan' | 'default' | 'acceptEdits' | 'bypassPermissions' | 'dontAsk';
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  prompt: string;
  workspacePath: string;
  sessionTitle: string;
  history: ClaudeChatMessage[];
  agentContext?: AgentContextPackage;
}

export interface ClaudeSendResponse {
  runId: string;
  taskRunId?: string;
}

export interface ClaudeStreamEvent {
  runId: string;
  taskRunId?: string;
  type: 'started' | 'turn_started' | 'chunk' | 'status' | 'tool_started' | 'tool_completed' | 'done' | 'error';
  claudeSessionId?: string;
  text?: string;
  toolId?: string;
  toolName?: string;
  error?: string;
  exitCode?: number | null;
}

export interface TerminalOpenRequest {
  terminalId: string;
  workspaceId: string;
  cols?: number;
  rows?: number;
}

export interface TerminalWriteRequest {
  terminalId: string;
  data: string;
}

export interface TerminalResizeRequest {
  terminalId: string;
  cols: number;
  rows: number;
}

export interface TerminalCloseRequest {
  terminalId: string;
}

export interface TerminalOutputEvent {
  terminalId: string;
  data: string;
  type?: 'stdout' | 'stderr' | 'system';
}

export interface OpenMarkdownDocumentResult {
  canceled: boolean;
  path?: string;
  title?: string;
  markdown?: string;
}

export interface ReadMarkdownDocumentRequest {
  path: string;
  workspaceId?: string;
}

export type ReadMarkdownDocumentResult = Omit<OpenMarkdownDocumentResult, 'canceled'>;

export interface PersistedSessionState {
  version: 1;
  sessions: unknown[];
  activeSessionId: string;
  openSessionTabIds: string[];
}

export interface SplitspaceApi {
  workspaces: {
    getSnapshot: () => Promise<SplitspaceSnapshot>;
    createFromDirectory: () => Promise<CreateWorkspaceFromDirectoryResult>;
    setActive: (workspaceId: string) => Promise<SplitspaceSnapshot>;
    updateSettings: (request: UpdateWorkspaceSettingsRequest) => Promise<Workspace | null>;
    delete: (workspaceId: string) => Promise<SplitspaceSnapshot>;
  };
  sessions: {
    getState: () => Promise<PersistedSessionState | null>;
    saveState: (state: PersistedSessionState) => Promise<void>;
  };
  tasks: {
    list: (request?: ListTasksRequest) => Promise<Task[]>;
    get: (id: string) => Promise<Task | null>;
    create: (request: CreateTaskRequest) => Promise<Task>;
    update: (request: UpdateTaskRequest) => Promise<Task | null>;
  };
  taskRuns: {
    list: (request?: ListTaskRunsRequest) => Promise<TaskRun[]>;
    get: (id: string) => Promise<TaskRun | null>;
    create: (request: CreateTaskRunRequest) => Promise<TaskRun>;
    update: (request: UpdateTaskRunRequest) => Promise<TaskRun | null>;
  };
  runtimes: {
    sendClaudeMessage: (request: ClaudeSendRequest) => Promise<ClaudeSendResponse>;
    onClaudeStream: (handler: (event: ClaudeStreamEvent) => void) => () => void;
  };
  terminal: {
    open: (request: TerminalOpenRequest) => Promise<void>;
    write: (request: TerminalWriteRequest) => Promise<void>;
    resize: (request: TerminalResizeRequest) => Promise<void>;
    close: (request: TerminalCloseRequest) => Promise<void>;
    onOutput: (handler: (event: TerminalOutputEvent) => void) => () => void;
  };
  documents: {
    openMarkdown: () => Promise<OpenMarkdownDocumentResult>;
    readMarkdown: (request: ReadMarkdownDocumentRequest) => Promise<ReadMarkdownDocumentResult>;
  };
  context: {
    listItems: (request?: ListContextItemsRequest) => Promise<ContextItem[]>;
    getItem: (id: string) => Promise<ContextItem | null>;
    createItem: (request: CreateContextItemRequest) => Promise<ContextItem>;
    listTaskLinks: (request: { workspaceId: string; taskId: string }) => Promise<TaskContextLink[]>;
    createTaskLink: (request: CreateTaskContextLinkRequest) => Promise<TaskContextLink>;
    linkWorkspaceToTask: (request: { workspaceId: string; taskId: string }) => Promise<TaskContextLink[]>;
    deleteTaskLink: (request: DeleteTaskContextLinkRequest) => Promise<TaskContextLink | null>;
    listLocalLinks: (workspaceId?: string) => Promise<LocalContextLink[]>;
    addDocumentToTask: (request: AddDocumentToTaskContextRequest) => Promise<AddDocumentToTaskContextResult>;
    resolveTaskContext: (request: { workspaceId: string; taskId: string }) => Promise<AgentContextPackage>;
    deleteItem: (id: string) => Promise<boolean>;
    deleteByTaskId: (taskId: string) => Promise<number>;
  };
  inbox: {
    listItems: (request?: ListInboxItemsRequest) => Promise<InboxItem[]>;
    updateStatus: (request: UpdateInboxItemStatusRequest) => Promise<InboxItem | null>;
    reply: (request: ReplyToInboxItemRequest) => Promise<InboxReplyResult>;
  };
  sync: {
    getStatus: (workspaceId?: string) => Promise<SyncStatus>;
    pushPending: (workspaceId?: string) => Promise<SyncResult>;
    pullUpdates: (workspaceId?: string) => Promise<SyncResult>;
    waitForInboxUpdates: (workspaceId: string, timeoutMs?: number) => Promise<SyncResult>;
    bootstrapTeamWorkspaces: () => Promise<SyncResult>;
  };
  getSnapshot: () => Promise<SplitspaceSnapshot>;
  getSessionState: () => Promise<PersistedSessionState | null>;
  saveSessionState: (state: PersistedSessionState) => Promise<void>;
  sendClaudeMessage: (request: ClaudeSendRequest) => Promise<ClaudeSendResponse>;
  onClaudeStream: (handler: (event: ClaudeStreamEvent) => void) => () => void;
  terminalOpen: (request: TerminalOpenRequest) => Promise<void>;
  terminalWrite: (request: TerminalWriteRequest) => Promise<void>;
  terminalResize: (request: TerminalResizeRequest) => Promise<void>;
  terminalClose: (request: TerminalCloseRequest) => Promise<void>;
  onTerminalOutput: (handler: (event: TerminalOutputEvent) => void) => () => void;
  openMarkdownDocument: () => Promise<OpenMarkdownDocumentResult>;
  readMarkdownDocument: (request: ReadMarkdownDocumentRequest) => Promise<ReadMarkdownDocumentResult>;
}

declare global {
  interface Window {
    splitspace?: SplitspaceApi;
  }
}
