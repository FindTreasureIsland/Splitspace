import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn as spawnPty } from 'node-pty';
import type { IPty } from 'node-pty';
import type {
  ClaudeChatMessage,
  ClaudeSendRequest,
  ClaudeStreamEvent,
  OpenMarkdownDocumentResult,
  PersistedSessionState,
  TerminalCloseRequest,
  TerminalOpenRequest,
  TerminalOutputEvent,
  TerminalResizeRequest,
  TerminalWriteRequest
} from '../shared/domain.js';
import { snapshot } from './fixture.js';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const isDev = process.env.VITE_DEV_SERVER_URL !== undefined || process.env.NODE_ENV === 'development';
const appIconPath = isDev ? path.join(dirname, '../../public/splitspace-logo.png') : path.join(dirname, '../renderer/splitspace-logo.png');

type TerminalSession = {
  terminal: IPty;
  webContentsId: number;
};

const terminalSessions = new Map<string, TerminalSession>();

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1160,
    minHeight: 760,
    title: 'Splitspace',
    icon: appIconPath,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#fbfaf7',
    webPreferences: {
      preload: path.join(dirname, '../preload/preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  if (isDev) {
    void window.loadURL('http://localhost:5173');
  } else {
    void window.loadFile(path.join(dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(() => {
  if (existsSync(appIconPath)) {
    app.dock?.setIcon(appIconPath);
  }

  ipcMain.handle('splitspace:getSnapshot', () => snapshot);
  ipcMain.handle('splitspace:sessions:get', () => readSessionState());
  ipcMain.handle('splitspace:sessions:save', (_, state: PersistedSessionState) => {
    writeSessionState(state);
  });
  ipcMain.handle('splitspace:markdown:open', async (): Promise<OpenMarkdownDocumentResult> => {
    const result = await dialog.showOpenDialog({
      title: '打开 Markdown 文档',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdown'] },
        { name: 'Text', extensions: ['txt'] }
      ]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    return {
      canceled: false,
      path: filePath,
      title: path.basename(filePath),
      markdown: readFileSync(filePath, 'utf8')
    };
  });
  ipcMain.handle('splitspace:claude:send', (event, request: ClaudeSendRequest) => {
    const runId = request.runId || randomUUID();
    runClaudeTurn(runId, request, (streamEvent) => {
      event.sender.send('splitspace:claude:stream', streamEvent);
    });

    return { runId };
  });
  ipcMain.handle('splitspace:terminal:open', (event, request: TerminalOpenRequest) => {
    openTerminalSession(request, event.sender.id, (outputEvent) => {
      event.sender.send('splitspace:terminal:output', outputEvent);
    });
  });
  ipcMain.handle('splitspace:terminal:write', (_, request: TerminalWriteRequest) => {
    const session = terminalSessions.get(request.terminalId);
    if (!session) {
      return;
    }
    session.terminal.write(request.data);
  });
  ipcMain.handle('splitspace:terminal:resize', (_, request: TerminalResizeRequest) => {
    const session = terminalSessions.get(request.terminalId);
    if (!session) {
      return;
    }
    session.terminal.resize(Math.max(1, request.cols), Math.max(1, request.rows));
  });
  ipcMain.handle('splitspace:terminal:close', (_, request: TerminalCloseRequest) => {
    closeTerminalSession(request.terminalId);
  });
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

function getSessionStatePath() {
  return path.join(app.getPath('userData'), 'splitspace-session-state.json');
}

function readSessionState(): PersistedSessionState | null {
  try {
    const rawValue = readFileSync(getSessionStatePath(), 'utf8');
    const parsed = JSON.parse(rawValue) as Partial<PersistedSessionState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.sessions)) {
      return null;
    }
    return {
      version: 1,
      sessions: parsed.sessions,
      activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : '',
      openSessionTabIds: Array.isArray(parsed.openSessionTabIds)
        ? parsed.openSessionTabIds.filter((id): id is string => typeof id === 'string')
        : []
    };
  } catch {
    return null;
  }
}

function writeSessionState(state: PersistedSessionState) {
  const storagePath = getSessionStatePath();
  mkdirSync(path.dirname(storagePath), { recursive: true });
  writeFileSync(storagePath, JSON.stringify(state, null, 2), 'utf8');
}

function openTerminalSession(request: TerminalOpenRequest, webContentsId: number, emit: (event: TerminalOutputEvent) => void) {
  closeTerminalSession(request.terminalId);

  const workspacePath = resolveWorkspacePath(request.workspaceId);
  const shell = resolveZshShell();
  ensureNodePtySpawnHelperExecutable();
  const terminalEnv = { ...process.env };
  delete terminalEnv.npm_config_prefix;
  delete terminalEnv.NPM_CONFIG_PREFIX;
  const terminal = spawnPty(shell, ['-il'], {
    name: 'xterm-256color',
    cols: request.cols ?? 80,
    rows: request.rows ?? 24,
    cwd: workspacePath,
    env: {
      ...terminalEnv,
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      SHELL: shell
    }
  });

  terminalSessions.set(request.terminalId, { terminal, webContentsId });
  emit({
    terminalId: request.terminalId,
    type: 'system',
    data: `\x1b[32mSplitspace zsh terminal opened in ${workspacePath}\x1b[0m\r\n`
  });

  terminal.onData((data) => {
    emit({ terminalId: request.terminalId, type: 'stdout', data });
  });

  terminal.onExit(({ exitCode }) => {
    const current = terminalSessions.get(request.terminalId);
    if (current?.terminal === terminal) {
      terminalSessions.delete(request.terminalId);
    }
    emit({ terminalId: request.terminalId, type: 'system', data: `\r\n\x1b[90mTerminal exited with code ${exitCode ?? 'unknown'}\x1b[0m\r\n` });
  });
}

function resolveZshShell() {
  if (process.env.SHELL?.endsWith('/zsh')) {
    return process.env.SHELL;
  }
  return '/bin/zsh';
}

function ensureNodePtySpawnHelperExecutable() {
  try {
    const nodePtyEntry = require.resolve('node-pty');
    const nodePtyRoot = nodePtyEntry.slice(0, nodePtyEntry.indexOf(`${path.sep}lib${path.sep}`));
    const helperPath = path.join(nodePtyRoot, 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
    if (existsSync(helperPath)) {
      chmodSync(helperPath, 0o755);
    }
  } catch {
    // If node-pty is packaged differently, let node-pty surface the underlying startup error.
  }
}

function closeTerminalSession(terminalId: string) {
  const session = terminalSessions.get(terminalId);
  if (!session) {
    return;
  }
  terminalSessions.delete(terminalId);
  session.terminal.kill();
}

function resolveWorkspacePath(workspaceId: string) {
  const workspace = snapshot.workspaces.find((item) => item.id === workspaceId);
  return path.resolve(workspace?.rootPath || process.cwd());
}

function runClaudeTurn(runId: string, request: ClaudeSendRequest, emit: (event: ClaudeStreamEvent) => void) {
  const workspacePath = path.resolve(request.workspacePath || process.cwd());
  const input = buildClaudeInput(request);
  const args = buildClaudeArgs(request, runId);

  const child = spawn(process.env.SHELL || '/bin/zsh', ['-lc', 'command claude "$@"', 'claude', ...args], {
    cwd: workspacePath,
    env: { ...process.env, CLAUDE_NON_INTERACTIVE: '1', NO_COLOR: '1' },
    stdio: ['pipe', 'pipe', 'pipe']
  });

  let buffered = '';
  let lastText = '';
  let stderr = '';
  let seenStatusKeys = new Set<string>();
  const seenTools = new Set<string>();

  emit({ runId, type: 'turn_started' });
  child.stdin.end(input);

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffered += chunk;
    const lines = buffered.split(/\r?\n/);
    buffered = lines.pop() ?? '';

    for (const line of lines) {
      const events = convertClaudeLine(line, runId, lastText, seenStatusKeys, seenTools);
      for (const event of events) {
        if (event.type === 'chunk' && event.text) {
          lastText += event.text;
        }
        emit(event);
      }
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk;
  });

  child.on('error', (error) => {
    emit({ runId, type: 'error', error: error.message });
  });

  child.on('close', (exitCode) => {
    if (buffered.trim()) {
      const events = convertClaudeLine(buffered, runId, lastText, seenStatusKeys, seenTools);
      for (const event of events) {
        emit(event);
      }
    }

    if (exitCode === 0) {
      emit({ runId, type: 'done', exitCode });
      return;
    }

    emit({
      runId,
      type: 'error',
      exitCode,
      error: stderr.trim() || `Claude Code exited with code ${exitCode ?? 'unknown'}`
    });
  });
}

function buildClaudeArgs(request: ClaudeSendRequest, runId: string) {
  const args = [
    '-p',
    '',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages'
  ];

  const permissionMode = request.permissionMode ?? 'acceptEdits';
  if (permissionMode === 'bypassPermissions') {
    args.push('--dangerously-skip-permissions');
  } else {
    args.push('--permission-mode', permissionMode);
  }

  if (request.model?.trim()) {
    args.push('--model', request.model.trim());
  }

  if (request.effort?.trim()) {
    args.push('--effort', request.effort.trim());
  }

  if (request.continueSession && request.claudeSessionId) {
    args.push('--resume', request.claudeSessionId);
  } else if (request.claudeSessionId) {
    args.push('--resume', request.claudeSessionId);
  } else {
    args.push('--session-id', runId);
  }

  return args;
}

function buildClaudeInput(request: ClaudeSendRequest) {
  return `${JSON.stringify({
    type: 'user',
    message: {
      role: 'user',
      content: [{ type: 'text', text: buildClaudePrompt(request) }]
    }
  })}\n`;
}

function buildClaudePrompt(request: ClaudeSendRequest) {
  const history = request.history
    .slice(-8)
    .map((message: ClaudeChatMessage) => `${message.role.toUpperCase()}: ${message.content}`)
    .join('\n\n');

  return [
    'You are Claude Code running inside Splitspace, an Electron AI-native project space.',
    'Answer in the user language. Be concise, actionable, and preserve repository safety boundaries.',
    `Current session: ${request.sessionTitle}`,
    history ? `Recent conversation:\n${history}` : '',
    `User message:\n${request.prompt}`
  ]
    .filter(Boolean)
    .join('\n\n');
}

function convertClaudeLine(
  line: string,
  runId: string,
  previousText: string,
  seenStatusKeys: Set<string>,
  seenTools: Set<string>
): ClaudeStreamEvent[] {
  const trimmed = line.trim();
  if (!trimmed) {
    return [];
  }

  try {
    const event = JSON.parse(trimmed) as Record<string, unknown>;
    const converted: ClaudeStreamEvent[] = [];
    const claudeSessionId = typeof event.session_id === 'string' ? event.session_id : undefined;

    if (event.type === 'system' && event.subtype === 'init' && claudeSessionId) {
      converted.push({ runId, type: 'started', claudeSessionId });
    }

    const statusText = readClaudeStatus(event);
    if (statusText) {
      const statusKey = `${event.subtype ?? event.type}:${statusText}`;
      if (!seenStatusKeys.has(statusKey)) {
        seenStatusKeys.add(statusKey);
        converted.push({ runId, type: 'status', text: statusText });
      }
    }

    const toolEvent = readToolEvent(event, seenTools);
    if (toolEvent) {
      converted.push({ runId, ...toolEvent });
    }

    const deltaText = readNestedText(event, ['delta', 'text']);
    if (deltaText) {
      converted.push({ runId, type: 'chunk', text: deltaText });
      return converted;
    }

    const contentText = readAssistantContent(event);
    if (contentText && contentText.startsWith(previousText)) {
      const delta = contentText.slice(previousText.length);
      if (delta) {
        converted.push({ runId, type: 'chunk', text: delta });
      }
      return converted;
    }
    if (contentText && contentText !== previousText) {
      converted.push({ runId, type: 'chunk', text: contentText });
      return converted;
    }

    const resultText = typeof event.result === 'string' ? event.result : '';
    if (resultText && resultText.startsWith(previousText)) {
      const delta = resultText.slice(previousText.length);
      if (delta) {
        converted.push({ runId, type: 'chunk', text: delta });
      }
      return converted;
    }
    if (resultText && resultText !== previousText) {
      converted.push({ runId, type: 'chunk', text: resultText });
    }
    return converted;
  } catch {
    return [{ runId, type: 'chunk', text: `${line}\n` }];
  }
}

function readClaudeStatus(event: Record<string, unknown>) {
  const type = event.type;
  if (type === 'system' && event.subtype === 'status') {
    const status = typeof event.status === 'string' ? event.status : 'working';
    return `\n\n> Claude Code ${status === 'requesting' ? '正在请求模型' : `状态：${status}`}…\n\n`;
  }

  if (type === 'system' && event.subtype === 'api_retry') {
    const attempt = typeof event.attempt === 'number' ? event.attempt : undefined;
    const maxRetries = typeof event.max_retries === 'number' ? event.max_retries : undefined;
    const attemptText = attempt && maxRetries ? `（第 ${attempt}/${maxRetries} 次）` : '';
    return `\n\n> Claude Code API 暂时不可用，正在重试${attemptText}…\n\n`;
  }

  if (type === 'result' && event.is_error === true) {
    const errors = Array.isArray(event.errors) ? event.errors.filter((error) => typeof error === 'string').join('\n') : '';
    return errors ? `\n\n> Claude Code 执行失败：${errors}\n\n` : '\n\n> Claude Code 执行失败。\n\n';
  }

  return '';
}

function readToolEvent(event: Record<string, unknown>, seenTools: Set<string>): Omit<ClaudeStreamEvent, 'runId'> | null {
  const message = event.message;
  if (!message || typeof message !== 'object') {
    return null;
  }

  const content = (message as Record<string, unknown>).content;
  if (!Array.isArray(content)) {
    return null;
  }

  for (const item of content) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const type = record.type;
    const id = typeof record.id === 'string' ? record.id : typeof record.tool_use_id === 'string' ? record.tool_use_id : '';
    const name = typeof record.name === 'string' ? record.name : 'tool';
    if (type === 'tool_use' && id && !seenTools.has(id)) {
      seenTools.add(id);
      return { type: 'tool_started', toolId: id, toolName: name, text: `\n\n> 正在调用工具：${name}\n\n` };
    }
    if (type === 'tool_result' && id) {
      return { type: 'tool_completed', toolId: id, toolName: name, text: `\n\n> 工具完成：${name}\n\n` };
    }
  }
  return null;
}

function readNestedText(input: Record<string, unknown>, pathSegments: string[]) {
  let value: unknown = input;
  for (const segment of pathSegments) {
    if (!value || typeof value !== 'object') {
      return '';
    }
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === 'string' ? value : '';
}

function readAssistantContent(event: Record<string, unknown>) {
  const message = event.message;
  if (!message || typeof message !== 'object') {
    return '';
  }

  const content = (message as Record<string, unknown>).content;
  if (!Array.isArray(content)) {
    return '';
  }

  return content
    .map((item) => {
      if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).text === 'string') {
        return (item as Record<string, string>).text;
      }
      return '';
    })
    .join('');
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  for (const terminalId of terminalSessions.keys()) {
    closeTerminalSession(terminalId);
  }
});
