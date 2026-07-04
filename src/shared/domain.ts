export type EngineStatus = 'available' | 'checking' | 'unavailable' | 'error';
export type SessionStatus = 'running' | 'idle' | 'archived' | 'error';

export interface Workspace {
  id: string;
  name: string;
  rootPath: string;
  lastOpenedAt: string;
  fileCount: number;
  sessionCount: number;
}

export interface EngineProfile {
  id: string;
  provider: string;
  displayName: string;
  command: string;
  args: string[];
  status: EngineStatus;
}

export interface ContextRef {
  id: string;
  type: 'file' | 'directory' | 'selection';
  path: string;
  label: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'error';
  content: string;
  status: 'complete' | 'streaming' | 'error';
  createdAt: string;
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
  engineProfiles: EngineProfile[];
  sessions: Session[];
  fileNodes: FileNode[];
  documentPreview: string;
}

export interface ClaudeChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ClaudeSendRequest {
  runId?: string;
  claudeSessionId?: string;
  continueSession?: boolean;
  permissionMode?: 'plan' | 'default' | 'acceptEdits' | 'bypassPermissions' | 'dontAsk';
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  prompt: string;
  workspacePath: string;
  sessionTitle: string;
  history: ClaudeChatMessage[];
}

export interface ClaudeSendResponse {
  runId: string;
}

export interface ClaudeStreamEvent {
  runId: string;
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

export interface PersistedSessionState {
  version: 1;
  sessions: unknown[];
  activeSessionId: string;
  openSessionTabIds: string[];
}

export interface SplitspaceApi {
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
}

declare global {
  interface Window {
    splitspace?: SplitspaceApi;
  }
}
