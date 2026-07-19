import { contextBridge, ipcRenderer } from 'electron';
import type {
  ClaudeSendRequest,
  ClaudeSendResponse,
  ClaudeStreamEvent,
  AddDocumentToTaskContextRequest,
  ContextItem,
  CreateContextItemRequest,
  CreateTaskContextLinkRequest,
  CreateTaskRequest,
  CreateTaskRunRequest,
  CreateWorkspaceFromDirectoryResult,
  DeleteTaskContextLinkRequest,
  InboxItem,
  ListContextItemsRequest,
  ListInboxItemsRequest,
  ListTaskRunsRequest,
  ListTasksRequest,
  OpenMarkdownDocumentResult,
  PersistedSessionState,
  ReadMarkdownDocumentRequest,
  ReadMarkdownDocumentResult,
  ReplyToInboxItemRequest,
  SplitspaceApi,
  SplitspaceSnapshot,
  SyncResult,
  SyncStatus,
  TerminalCloseRequest,
  TerminalOpenRequest,
  TerminalOutputEvent,
  TerminalResizeRequest,
  TerminalWriteRequest,
  Task,
  TaskRun,
  UpdateInboxItemStatusRequest,
  UpdateTaskRequest,
  UpdateTaskRunRequest,
  UpdateWorkspaceSettingsRequest,
  Workspace
} from '../shared/domain.js';

const workspaces: SplitspaceApi['workspaces'] = {
  getSnapshot: () => ipcRenderer.invoke('splitspace:workspaces:getSnapshot') as Promise<SplitspaceSnapshot>,
  createFromDirectory: () => ipcRenderer.invoke('splitspace:workspaces:createFromDirectory') as Promise<CreateWorkspaceFromDirectoryResult>,
  setActive: (workspaceId: string) => ipcRenderer.invoke('splitspace:workspaces:setActive', workspaceId) as Promise<SplitspaceSnapshot>,
  updateSettings: (request: UpdateWorkspaceSettingsRequest) => ipcRenderer.invoke('splitspace:workspaces:updateSettings', request) as Promise<Workspace | null>,
  delete: (workspaceId: string) => ipcRenderer.invoke('splitspace:workspaces:delete', workspaceId) as Promise<SplitspaceSnapshot>
};

const sessions: SplitspaceApi['sessions'] = {
  getState: () => ipcRenderer.invoke('splitspace:sessions:getState') as Promise<PersistedSessionState | null>,
  saveState: (state: PersistedSessionState) => ipcRenderer.invoke('splitspace:sessions:saveState', state) as Promise<void>
};

const tasks: SplitspaceApi['tasks'] = {
  list: (request?: ListTasksRequest) => ipcRenderer.invoke('splitspace:tasks:list', request) as Promise<Task[]>,
  get: (id: string) => ipcRenderer.invoke('splitspace:tasks:get', id) as Promise<Task | null>,
  create: (request: CreateTaskRequest) => ipcRenderer.invoke('splitspace:tasks:create', request) as Promise<Task>,
  update: (request: UpdateTaskRequest) => ipcRenderer.invoke('splitspace:tasks:update', request) as Promise<Task | null>
};

const taskRuns: SplitspaceApi['taskRuns'] = {
  list: (request?: ListTaskRunsRequest) => ipcRenderer.invoke('splitspace:taskRuns:list', request) as Promise<TaskRun[]>,
  get: (id: string) => ipcRenderer.invoke('splitspace:taskRuns:get', id) as Promise<TaskRun | null>,
  create: (request: CreateTaskRunRequest) => ipcRenderer.invoke('splitspace:taskRuns:create', request) as Promise<TaskRun>,
  update: (request: UpdateTaskRunRequest) => ipcRenderer.invoke('splitspace:taskRuns:update', request) as Promise<TaskRun | null>
};

const runtimes: SplitspaceApi['runtimes'] = {
  sendClaudeMessage: (request: ClaudeSendRequest) =>
    ipcRenderer.invoke('splitspace:runtimes:sendClaudeMessage', request) as Promise<ClaudeSendResponse>,
  onClaudeStream: (handler: (event: ClaudeStreamEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: ClaudeStreamEvent) => handler(event);
    ipcRenderer.on('splitspace:runtimes:claudeStream', listener);
    return () => ipcRenderer.off('splitspace:runtimes:claudeStream', listener);
  }
};

const terminal: SplitspaceApi['terminal'] = {
  open: (request: TerminalOpenRequest) => ipcRenderer.invoke('splitspace:terminal:open', request) as Promise<void>,
  write: (request: TerminalWriteRequest) => ipcRenderer.invoke('splitspace:terminal:write', request) as Promise<void>,
  resize: (request: TerminalResizeRequest) => ipcRenderer.invoke('splitspace:terminal:resize', request) as Promise<void>,
  close: (request: TerminalCloseRequest) => ipcRenderer.invoke('splitspace:terminal:close', request) as Promise<void>,
  onOutput: (handler: (event: TerminalOutputEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: TerminalOutputEvent) => handler(event);
    ipcRenderer.on('splitspace:terminal:onOutput', listener);
    return () => ipcRenderer.off('splitspace:terminal:onOutput', listener);
  }
};

const documents: SplitspaceApi['documents'] = {
  openMarkdown: () => ipcRenderer.invoke('splitspace:documents:openMarkdown') as Promise<OpenMarkdownDocumentResult>,
  readMarkdown: (request: ReadMarkdownDocumentRequest) => ipcRenderer.invoke('splitspace:documents:readMarkdown', request) as Promise<ReadMarkdownDocumentResult>
};

const context: SplitspaceApi['context'] = {
  listItems: (request?: ListContextItemsRequest) => ipcRenderer.invoke('splitspace:context:listItems', request) as Promise<ContextItem[]>,
  getItem: (id: string) => ipcRenderer.invoke('splitspace:context:getItem', id) as Promise<ContextItem | null>,
  createItem: (request: CreateContextItemRequest) => ipcRenderer.invoke('splitspace:context:createItem', request) as Promise<ContextItem>,
  listTaskLinks: (request) => ipcRenderer.invoke('splitspace:context:listTaskLinks', request),
  createTaskLink: (request: CreateTaskContextLinkRequest) => ipcRenderer.invoke('splitspace:context:createTaskLink', request),
  linkWorkspaceToTask: (request) => ipcRenderer.invoke('splitspace:context:linkWorkspaceToTask', request),
  deleteTaskLink: (request: DeleteTaskContextLinkRequest) => ipcRenderer.invoke('splitspace:context:deleteTaskLink', request),
  listLocalLinks: (workspaceId?: string) => ipcRenderer.invoke('splitspace:context:listLocalLinks', workspaceId),
  addDocumentToTask: (request: AddDocumentToTaskContextRequest) => ipcRenderer.invoke('splitspace:context:addDocumentToTask', request),
  resolveTaskContext: (request) => ipcRenderer.invoke('splitspace:context:resolveTaskContext', request),
  deleteItem: (id: string) => ipcRenderer.invoke('splitspace:context:deleteItem', id) as Promise<boolean>,
  deleteByTaskId: (taskId: string) => ipcRenderer.invoke('splitspace:context:deleteByTaskId', taskId) as Promise<number>
};

const inbox: SplitspaceApi['inbox'] = {
  listItems: (request?: ListInboxItemsRequest) => ipcRenderer.invoke('splitspace:inbox:listItems', request) as Promise<InboxItem[]>,
  updateStatus: (request: UpdateInboxItemStatusRequest) => ipcRenderer.invoke('splitspace:inbox:updateStatus', request) as Promise<InboxItem | null>,
  reply: (request: ReplyToInboxItemRequest) => ipcRenderer.invoke('splitspace:inbox:reply', request)
};

const sync: SplitspaceApi['sync'] = {
  getStatus: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:getStatus', workspaceId) as Promise<SyncStatus>,
  pushPending: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:pushPending', workspaceId) as Promise<SyncResult>,
  pullUpdates: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:pullUpdates', workspaceId) as Promise<SyncResult>,
  waitForInboxUpdates: (workspaceId: string, timeoutMs?: number) => ipcRenderer.invoke('splitspace:sync:waitForInboxUpdates', workspaceId, timeoutMs) as Promise<SyncResult>,
  bootstrapTeamWorkspaces: () => ipcRenderer.invoke('splitspace:sync:bootstrapTeamWorkspaces') as Promise<SyncResult>
};

const api: SplitspaceApi = {
  workspaces,
  sessions,
  tasks,
  taskRuns,
  runtimes,
  terminal,
  documents,
  context,
  inbox,
  sync,
  getSnapshot: workspaces.getSnapshot,
  getSessionState: sessions.getState,
  saveSessionState: sessions.saveState,
  sendClaudeMessage: runtimes.sendClaudeMessage,
  onClaudeStream: runtimes.onClaudeStream,
  terminalOpen: terminal.open,
  terminalWrite: terminal.write,
  terminalResize: terminal.resize,
  terminalClose: terminal.close,
  onTerminalOutput: terminal.onOutput,
  openMarkdownDocument: documents.openMarkdown,
  readMarkdownDocument: documents.readMarkdown
};

contextBridge.exposeInMainWorld('splitspace', api);
