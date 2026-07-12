import { chmodSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { spawn as spawnPty } from 'node-pty';
import type { IPty } from 'node-pty';
import type { TerminalOpenRequest, TerminalOutputEvent, TerminalResizeRequest, TerminalWriteRequest } from '../../shared/domain.js';
import type { WorkspaceService } from './workspace-service.js';

const require = createRequire(import.meta.url);

type TerminalSession = {
  terminal: IPty;
  webContentsId: number;
};

export class TerminalService {
  private readonly terminalSessions = new Map<string, TerminalSession>();

  constructor(private readonly workspaceService: WorkspaceService) {}

  open(request: TerminalOpenRequest, webContentsId: number, emit: (event: TerminalOutputEvent) => void) {
    this.close(request.terminalId);

    const workspacePath = this.workspaceService.resolveWorkspacePath(request.workspaceId);
    const shell = this.resolveZshShell();
    this.ensureNodePtySpawnHelperExecutable();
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

    this.terminalSessions.set(request.terminalId, { terminal, webContentsId });
    emit({
      terminalId: request.terminalId,
      type: 'system',
      data: `\x1b[32mSplitspace zsh terminal opened in ${workspacePath}\x1b[0m\r\n`
    });

    terminal.onData((data) => {
      emit({ terminalId: request.terminalId, type: 'stdout', data });
    });

    terminal.onExit(({ exitCode }) => {
      const current = this.terminalSessions.get(request.terminalId);
      if (current?.terminal === terminal) {
        this.terminalSessions.delete(request.terminalId);
      }
      emit({ terminalId: request.terminalId, type: 'system', data: `\r\n\x1b[90mTerminal exited with code ${exitCode ?? 'unknown'}\x1b[0m\r\n` });
    });
  }

  write(request: TerminalWriteRequest) {
    const session = this.terminalSessions.get(request.terminalId);
    if (!session) {
      return;
    }
    session.terminal.write(request.data);
  }

  resize(request: TerminalResizeRequest) {
    const session = this.terminalSessions.get(request.terminalId);
    if (!session) {
      return;
    }
    session.terminal.resize(Math.max(1, request.cols), Math.max(1, request.rows));
  }

  close(terminalId: string) {
    const session = this.terminalSessions.get(terminalId);
    if (!session) {
      return;
    }
    this.terminalSessions.delete(terminalId);
    session.terminal.kill();
  }

  closeAll() {
    for (const terminalId of this.terminalSessions.keys()) {
      this.close(terminalId);
    }
  }

  private resolveZshShell() {
    if (process.env.SHELL?.endsWith('/zsh')) {
      return process.env.SHELL;
    }
    return '/bin/zsh';
  }

  private ensureNodePtySpawnHelperExecutable() {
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
}
