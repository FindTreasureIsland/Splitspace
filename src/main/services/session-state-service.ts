import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PersistedSessionState } from '../../shared/domain.js';

export class SessionStateService {
  constructor(private readonly userDataPath: string) {}

  read(): PersistedSessionState | null {
    try {
      const rawValue = readFileSync(this.getStoragePath(), 'utf8');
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

  write(state: PersistedSessionState) {
    const storagePath = this.getStoragePath();
    mkdirSync(path.dirname(storagePath), { recursive: true });
    writeFileSync(storagePath, JSON.stringify(state, null, 2), 'utf8');
  }

  private getStoragePath() {
    return path.join(this.userDataPath, 'splitspace-session-state.json');
  }
}
