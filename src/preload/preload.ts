import { contextBridge, ipcRenderer } from 'electron';
import type {
  ClaudeSendRequest,
  ClaudeSendResponse,
  ClaudeStreamEvent,
  OpenMarkdownDocumentResult,
  PersistedSessionState,
  SplitspaceApi,
  SplitspaceSnapshot,
  TerminalCloseRequest,
  TerminalOpenRequest,
  TerminalOutputEvent,
  TerminalResizeRequest,
  TerminalWriteRequest
} from '../shared/domain.js';

const api: SplitspaceApi = {
  getSnapshot: () => ipcRenderer.invoke('splitspace:getSnapshot') as Promise<SplitspaceSnapshot>,
  getSessionState: () => ipcRenderer.invoke('splitspace:sessions:get') as Promise<PersistedSessionState | null>,
  saveSessionState: (state: PersistedSessionState) => ipcRenderer.invoke('splitspace:sessions:save', state) as Promise<void>,
  sendClaudeMessage: (request: ClaudeSendRequest) =>
    ipcRenderer.invoke('splitspace:claude:send', request) as Promise<ClaudeSendResponse>,
  onClaudeStream: (handler: (event: ClaudeStreamEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: ClaudeStreamEvent) => handler(event);
    ipcRenderer.on('splitspace:claude:stream', listener);
    return () => ipcRenderer.off('splitspace:claude:stream', listener);
  },
  terminalOpen: (request: TerminalOpenRequest) => ipcRenderer.invoke('splitspace:terminal:open', request) as Promise<void>,
  terminalWrite: (request: TerminalWriteRequest) => ipcRenderer.invoke('splitspace:terminal:write', request) as Promise<void>,
  terminalResize: (request: TerminalResizeRequest) => ipcRenderer.invoke('splitspace:terminal:resize', request) as Promise<void>,
  terminalClose: (request: TerminalCloseRequest) => ipcRenderer.invoke('splitspace:terminal:close', request) as Promise<void>,
  onTerminalOutput: (handler: (event: TerminalOutputEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, event: TerminalOutputEvent) => handler(event);
    ipcRenderer.on('splitspace:terminal:output', listener);
    return () => ipcRenderer.off('splitspace:terminal:output', listener);
  },
  openMarkdownDocument: () => ipcRenderer.invoke('splitspace:markdown:open') as Promise<OpenMarkdownDocumentResult>
};

contextBridge.exposeInMainWorld('splitspace', api);
