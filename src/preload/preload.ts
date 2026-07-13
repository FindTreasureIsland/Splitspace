import { contextBridge, ipcRenderer } from 'electron';
import type {
  ClaudeSendRequest,
  ClaudeSendResponse,
  ClaudeStreamEvent,
  ContextItem,
  CreateContextItemRequest,
  CreateWorkspaceFromDirectoryResult,
  InboxItem,
  ListContextItemsRequest,
  ListInboxItemsRequest,
  OpenMarkdownDocumentResult,
  PersistedSessionState,
  ReadMarkdownDocumentRequest,
  ReadMarkdownDocumentResult,
  SplitspaceApi,
  SplitspaceSnapshot,
  SyncResult,
  SyncStatus,
  TerminalCloseRequest,
  TerminalOpenRequest,
  TerminalOutputEvent,
  TerminalResizeRequest,
  TerminalWriteRequest,
  UpdateInboxItemStatusRequest,
  UpdateWorkspaceSettingsRequest,
  Workspace
} from '../shared/domain.js';

const workspaces: SplitspaceApi['workspaces'] = {
  getSnapshot: () => ipcRenderer.invoke('splitspace:workspaces:getSnapshot') as Promise<SplitspaceSnapshot>,
  createFromDirectory: () => ipcRenderer.invoke('splitspace:workspaces:createFromDirectory') as Promise<CreateWorkspaceFromDirectoryResult>,
  setActive: (workspaceId: string) => ipcRenderer.invoke('splitspace:workspaces:setActive', workspaceId) as Promise<SplitspaceSnapshot>,
  updateSettings: (request: UpdateWorkspaceSettingsRequest) => ipcRenderer.invoke('splitspace:workspaces:updateSettings', request) as Promise<Workspace | null>
};

const sessions: SplitspaceApi['sessions'] = {
  getState: () => ipcRenderer.invoke('splitspace:sessions:getState') as Promise<PersistedSessionState | null>,
  saveState: (state: PersistedSessionState) => ipcRenderer.invoke('splitspace:sessions:saveState', state) as Promise<void>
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
  createItem: (request: CreateContextItemRequest) => ipcRenderer.invoke('splitspace:context:createItem', request) as Promise<ContextItem>
};

const inbox: SplitspaceApi['inbox'] = {
  listItems: (request?: ListInboxItemsRequest) => ipcRenderer.invoke('splitspace:inbox:listItems', request) as Promise<InboxItem[]>,
  updateStatus: (request: UpdateInboxItemStatusRequest) => ipcRenderer.invoke('splitspace:inbox:updateStatus', request) as Promise<InboxItem | null>
};

const sync: SplitspaceApi['sync'] = {
  getStatus: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:getStatus', workspaceId) as Promise<SyncStatus>,
  pushPending: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:pushPending', workspaceId) as Promise<SyncResult>,
  pullUpdates: (workspaceId?: string) => ipcRenderer.invoke('splitspace:sync:pullUpdates', workspaceId) as Promise<SyncResult>
};

const api: SplitspaceApi = {
  workspaces,
  sessions,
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
