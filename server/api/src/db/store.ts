import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { ServerState, WorkspaceId } from '../shared/types.js';

const emptyState = (): ServerState => ({
  users: [],
  workspaces: [],
  workspaceMembers: [],
  contextItems: [],
  taskContextLinks: [],
  sharedContextArtifacts: [],
  systemAgentRuns: [],
  inboxItems: [],
  syncAcks: [],
  syncOutboxRecords: [],
  workspaceVersionCounters: {},
});

export class JsonDataStore {
  private state: ServerState | undefined;
  private writeQueue = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async read(): Promise<ServerState> {
    if (this.state) return this.state;

    try {
      const content = await readFile(this.filePath, 'utf8');
      this.state = { ...emptyState(), ...JSON.parse(content) } as ServerState;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.state = emptyState();
      await this.persist();
    }

    return this.state;
  }

  async mutate<T>(callback: (state: ServerState) => T | Promise<T>): Promise<T> {
    const state = await this.read();
    const result = await callback(state);
    await this.persist();
    return result;
  }

  nextWorkspaceVersion(state: ServerState, workspaceId: WorkspaceId): number {
    const next = (state.workspaceVersionCounters[workspaceId] ?? 0) + 1;
    state.workspaceVersionCounters[workspaceId] = next;
    return next;
  }

  private async persist(): Promise<void> {
    if (!this.state) return;
    const content = `${JSON.stringify(this.state, null, 2)}\n`;
    this.writeQueue = this.writeQueue.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const tempPath = `${this.filePath}.tmp`;
      await writeFile(tempPath, content, 'utf8');
      await rename(tempPath, this.filePath);
    });
    await this.writeQueue;
  }
}
