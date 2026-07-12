import path from 'node:path';
import type { Workspace } from '../../shared/domain.js';

export class WorkspaceService {
  constructor(private readonly workspaces: Workspace[]) {}

  list() {
    return this.workspaces;
  }

  resolveWorkspacePath(workspaceId: string) {
    const workspace = this.workspaces.find((item) => item.id === workspaceId);
    return path.resolve(workspace?.rootPath || process.cwd());
  }

  resolveWorkspaceDisplayPath(workspaceId: string) {
    const absolutePath = this.resolveWorkspacePath(workspaceId);
    const base = path.basename(absolutePath) || absolutePath;
    return `./${base}`;
  }
}
