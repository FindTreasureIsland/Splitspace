import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { ClaudeChatMessage, ClaudeSendRequest, ClaudeStreamEvent } from '../../shared/domain.js';

export class ClaudeRuntimeService {
  runTurn(runId: string, request: ClaudeSendRequest, emit: (event: ClaudeStreamEvent) => void) {
    const workspacePath = path.resolve(request.workspacePath || process.cwd());
    const workspaceError = validateWorkspacePath(workspacePath);
    if (workspaceError) {
      emit({ runId, type: 'turn_started' });
      emit({ runId, type: 'error', error: workspaceError });
      return;
    }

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
    const seenStatusKeys = new Set<string>();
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
        error: stderr.trim() || createClaudeExitMessage(exitCode, workspacePath)
      });
    });
  }
}

function validateWorkspacePath(workspacePath: string) {
  try {
    if (!existsSync(workspacePath)) {
      return `Claude Code cannot start because the workspace path does not exist: ${workspacePath}`;
    }

    if (!statSync(workspacePath).isDirectory()) {
      return `Claude Code cannot start because the workspace path is not a directory: ${workspacePath}`;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `Claude Code cannot start because Splitspace cannot access the workspace path: ${workspacePath}. ${message}`;
  }

  return null;
}

function createClaudeExitMessage(exitCode: number | null, workspacePath: string) {
  if (typeof exitCode === 'number' && exitCode < 0) {
    return `Claude Code failed to start in workspace ${workspacePath}. Please verify the workspace directory exists and the claude CLI is available in the shell PATH.`;
  }

  return `Claude Code exited with code ${exitCode ?? 'unknown'}`;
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

  for (const directory of request.agentContext?.allowedDirectories ?? []) {
    if (directory.trim()) {
      args.push('--add-dir', directory.trim());
    }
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
    'If Splitspace provides context files, read those files directly before answering questions that depend on their full content.',
    `Current session: ${request.sessionTitle}`,
    request.agentContext?.promptText ? `Resolved task context:\n${request.agentContext.promptText}` : '',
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
