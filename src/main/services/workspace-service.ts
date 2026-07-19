import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, type Dirent } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { FileNode, UpdateWorkspaceSettingsRequest, Workspace } from '../../shared/domain.js';

interface WorkspaceStoreState {
  version: 1;
  activeWorkspaceId: string;
  workspaces: Workspace[];
  deletedWorkspaceIds: string[];
}

export class WorkspaceService {
  private readonly storePath: string;
  private state: WorkspaceStoreState;

  constructor(seedWorkspaces: Workspace[] = [], userDataPath = process.cwd(), seedActiveWorkspaceId?: string) {
    this.storePath = path.join(userDataPath, 'splitspace-workspaces.json');
    this.state = this.readStore(seedWorkspaces, seedActiveWorkspaceId);
    this.writeStore();
  }

  list() {
    return this.state.workspaces;
  }

  getActiveWorkspaceId() {
    return this.state.activeWorkspaceId;
  }

  setActiveWorkspace(workspaceId: string) {
    const workspace = this.findWorkspace(workspaceId);
    if (!workspace) {
      throw new Error(`Workspace not found: ${workspaceId}`);
    }

    workspace.lastOpenedAt = new Date().toISOString();
    this.state.activeWorkspaceId = workspace.id;
    this.writeStore();
    return workspace;
  }

  createFromDirectory(directoryPath: string) {
    const rootPath = this.canonicalizeDirectory(directoryPath);
    const existing = this.state.workspaces.find((workspace) => path.resolve(workspace.rootPath) === rootPath);
    if (existing) {
      this.setActiveWorkspace(existing.id);
      return existing;
    }

    const now = new Date().toISOString();
    const workspace: Workspace = {
      id: `workspace-${randomUUID()}`,
      name: path.basename(rootPath) || 'Workspace',
      rootPath,
      displayPath: this.createDisplayPath(rootPath),
      ownerId: 'local-user',
      syncState: 'local',
      settings: {
        ignoredGlobs: ['node_modules', '.git', 'dist'],
        defaultRuntimeProfileId: 'engine-codex'
      },
      createdAt: now,
      lastOpenedAt: now,
      fileCount: countWorkspaceFiles(rootPath),
      sessionCount: 0
    };

    this.state.workspaces.unshift(workspace);
    this.state.activeWorkspaceId = workspace.id;
    this.writeStore();
    return workspace;
  }

  updateSettings(request: UpdateWorkspaceSettingsRequest) {
    const workspace = this.findWorkspace(request.workspaceId);
    if (!workspace) {
      return null;
    }

    if (typeof request.name === 'string' && request.name.trim()) {
      workspace.name = request.name.trim();
    }

    if (request.settings) {
      workspace.settings = {
        ...workspace.settings,
        ...request.settings
      };
    }
    this.writeStore();
    return workspace;
  }

  upsertRemoteWorkspace(request: { remoteWorkspaceId: string; name: string; serverBaseUrl: string; serverAuthToken: string; syncClientId: string }) {
    const rootPath = path.join(this.getRemoteWorkspaceRootPath(), request.remoteWorkspaceId);
    mkdirSync(rootPath, { recursive: true });

    const existing = this.state.workspaces.find((workspace) => workspace.settings?.remoteWorkspaceId === request.remoteWorkspaceId);
    if (existing) {
      existing.name = request.name;
      existing.rootPath = rootPath;
      existing.syncState = 'synced';
      existing.settings = {
        ...existing.settings,
        serverBaseUrl: request.serverBaseUrl,
        serverAuthToken: request.serverAuthToken,
        syncClientId: request.syncClientId,
        remoteWorkspaceId: request.remoteWorkspaceId
      };
      this.writeStore();
      return existing;
    }

    const now = new Date().toISOString();
    const workspace: Workspace = {
      id: `workspace-remote-${request.remoteWorkspaceId}`,
      name: request.name,
      rootPath,
      displayPath: `remote://${request.name}`,
      ownerId: 'remote',
      syncState: 'synced',
      settings: {
        ignoredGlobs: [],
        defaultRuntimeProfileId: 'engine-codex',
        serverBaseUrl: request.serverBaseUrl,
        serverAuthToken: request.serverAuthToken,
        syncClientId: request.syncClientId,
        remoteWorkspaceId: request.remoteWorkspaceId
      },
      createdAt: now,
      lastOpenedAt: now,
      fileCount: 0,
      sessionCount: 0
    };
    this.state.workspaces.push(workspace);
    this.state.activeWorkspaceId = this.state.activeWorkspaceId || workspace.id;
    this.writeStore();
    return workspace;
  }

  deleteWorkspace(workspaceId: string) {
    const workspaceIndex = this.state.workspaces.findIndex((workspace) => workspace.id === workspaceId);
    if (workspaceIndex === -1) {
      throw new Error(`Workspace not found: ${workspaceId}`);
    }

    if (this.state.workspaces.length <= 1) {
      throw new Error('At least one workspace must remain registered in Splitspace.');
    }

    const [deletedWorkspace] = this.state.workspaces.splice(workspaceIndex, 1);
    if (!this.state.deletedWorkspaceIds.includes(workspaceId)) {
      this.state.deletedWorkspaceIds.push(workspaceId);
    }
    if (this.state.activeWorkspaceId === workspaceId) {
      this.state.activeWorkspaceId = this.state.workspaces[Math.max(0, workspaceIndex - 1)]?.id ?? this.state.workspaces[0]?.id ?? '';
    }

    this.writeStore();
    return deletedWorkspace;
  }

  resolveWorkspacePath(workspaceId: string) {
    const workspace = this.findWorkspace(workspaceId);
    if (!workspace) {
      throw new Error(`Workspace not found: ${workspaceId}`);
    }
    return path.resolve(workspace.rootPath);
  }

  resolveWorkspaceDisplayPath(workspaceId: string) {
    return this.createDisplayPath(this.resolveWorkspacePath(workspaceId));
  }

  resolveDocumentPath(workspaceId: string | undefined, pathValue: string) {
    if (workspaceId) {
      const rootPath = this.resolveWorkspacePath(workspaceId);
      const targetPath = path.isAbsolute(pathValue) ? path.resolve(pathValue) : path.resolve(rootPath, pathValue);
      this.assertInsideWorkspace(rootPath, targetPath);
      return targetPath;
    }

    const targetPath = path.resolve(pathValue);
    const allowed = this.state.workspaces.some((workspace) => {
      const rootPath = path.resolve(workspace.rootPath);
      return isPathInside(rootPath, targetPath);
    });

    if (!allowed) {
      throw new Error('File access is limited to registered Splitspace workspaces.');
    }

    return targetPath;
  }

  listFileNodes(workspaceId = this.state.activeWorkspaceId): FileNode[] {
    const workspace = this.findWorkspace(workspaceId);
    if (!workspace) {
      return [];
    }

    return scanWorkspaceFileNodes(workspace);
  }

  private readStore(seedWorkspaces: Workspace[], seedActiveWorkspaceId?: string): WorkspaceStoreState {
    try {
      const rawValue = readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(rawValue) as Partial<WorkspaceStoreState>;
      const deletedWorkspaceIds = Array.isArray(parsed.deletedWorkspaceIds) ? parsed.deletedWorkspaceIds.filter((id): id is string => typeof id === 'string') : [];
      const persistedWorkspaces = Array.isArray(parsed.workspaces) ? parsed.workspaces.filter(isWorkspaceLike).filter(isUserWorkspace).map(normalizeWorkspace) : [];
      const workspaces = persistedWorkspaces;
      const activeWorkspaceId = typeof parsed.activeWorkspaceId === 'string' && workspaces.some((workspace) => workspace.id === parsed.activeWorkspaceId)
        ? parsed.activeWorkspaceId
        : workspaces[0]?.id ?? '';

      return { version: 1, activeWorkspaceId, workspaces, deletedWorkspaceIds };
    } catch {
      // New user data directories intentionally start with no registered workspaces.
    }

    void seedWorkspaces;
    void seedActiveWorkspaceId;
    return { version: 1, activeWorkspaceId: '', workspaces: [], deletedWorkspaceIds: [] };
  }

  private writeStore() {
    mkdirSync(path.dirname(this.storePath), { recursive: true });
    writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  private findWorkspace(workspaceId: string) {
    return this.state.workspaces.find((workspace) => workspace.id === workspaceId);
  }

  private canonicalizeDirectory(directoryPath: string) {
    const rootPath = path.resolve(directoryPath);
    if (!existsSync(rootPath)) {
      throw new Error(`Workspace path does not exist: ${rootPath}`);
    }

    if (!statSync(rootPath).isDirectory()) {
      throw new Error(`Workspace path is not a directory: ${rootPath}`);
    }

    return rootPath;
  }

  private assertInsideWorkspace(rootPath: string, targetPath: string) {
    if (!isPathInside(rootPath, targetPath)) {
      throw new Error('File access is limited to the selected workspace.');
    }
  }

  private createDisplayPath(rootPath: string) {
    const base = path.basename(rootPath) || rootPath;
    return `./${base}`;
  }

  private getRemoteWorkspaceRootPath() {
    return path.join(os.homedir(), 'Downloads', 'Splitspace', 'remote-workspaces');
  }
}

function normalizeWorkspace(workspace: Workspace): Workspace {
  const rootPath = path.resolve(workspace.rootPath);
  return {
    ...workspace,
    rootPath,
    displayPath: workspace.displayPath ?? `./${path.basename(rootPath) || rootPath}`,
    settings: workspace.settings ?? {},
    lastOpenedAt: workspace.lastOpenedAt || new Date().toISOString(),
    fileCount: workspace.fileCount ?? 0,
    sessionCount: workspace.sessionCount ?? 0
  };
}

function isWorkspaceLike(value: unknown): value is Workspace {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<Workspace>;
  return typeof candidate.id === 'string' && typeof candidate.name === 'string' && typeof candidate.rootPath === 'string';
}

function isUserWorkspace(workspace: Workspace) {
  return workspace.id !== 'workspace-reference' && workspace.name !== 'desktop-cc-gui';
}

function mergeSeedAndPersistedWorkspaces(seedWorkspaces: Workspace[], persistedWorkspaces: Workspace[]) {
  const merged = persistedWorkspaces.map((persisted) => {
    const seedWorkspace = seedWorkspaces.find((workspace) => workspace.id === persisted.id || path.resolve(workspace.rootPath) === path.resolve(persisted.rootPath));
    if (!seedWorkspace) {
      return persisted;
    }

    return {
      ...seedWorkspace,
      ...persisted,
      rootPath: seedWorkspace.rootPath,
      displayPath: persisted.displayPath ?? seedWorkspace.displayPath,
      settings: {
        ...seedWorkspace.settings,
        ...persisted.settings
      }
    };
  });

  for (const seedWorkspace of seedWorkspaces) {
    if (!merged.some((workspace) => workspace.id === seedWorkspace.id || path.resolve(workspace.rootPath) === path.resolve(seedWorkspace.rootPath))) {
      merged.push(seedWorkspace);
    }
  }

  return merged;
}

function isPathInside(rootPath: string, targetPath: string) {
  const relativePath = path.relative(rootPath, targetPath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function countWorkspaceFiles(rootPath: string) {
  try {
    const entries = statSync(rootPath).isDirectory() ? 1 : 0;
    return entries;
  } catch {
    return 0;
  }
}

function scanWorkspaceFileNodes(workspace: Workspace): FileNode[] {
  const rootPath = path.resolve(workspace.rootPath);
  const ignoredNames = new Set([...(workspace.settings?.ignoredGlobs ?? []), 'node_modules', '.git', 'dist']);
  const nodes: FileNode[] = [];
  const maxNodes = 1200;
  const maxDepth = 6;

  const visit = (directoryPath: string, depth: number) => {
    if (nodes.length >= maxNodes || depth > maxDepth) {
      return;
    }

    let entries: Dirent[];
    try {
      entries = readdirSync(directoryPath, { withFileTypes: true });
    } catch {
      return;
    }

    const sortedEntries = entries
      .filter((entry) => !ignoredNames.has(entry.name) && !entry.name.startsWith('.'))
      .sort((left, right) => {
        if (left.isDirectory() !== right.isDirectory()) {
          return left.isDirectory() ? -1 : 1;
        }
        return left.name.localeCompare(right.name);
      });

    for (const entry of sortedEntries) {
      if (nodes.length >= maxNodes) {
        return;
      }

      const absolutePath = path.join(directoryPath, entry.name);
      const relativePath = toPosixPath(path.relative(rootPath, absolutePath));
      if (!relativePath || entry.isSymbolicLink()) {
        continue;
      }

      const type = entry.isDirectory() ? 'directory' : 'file';
      nodes.push({
        id: `${workspace.id}:${relativePath}`,
        path: relativePath,
        name: entry.name,
        type,
        depth
      });

      if (type === 'directory') {
        visit(absolutePath, depth + 1);
      }
    }
  };

  visit(rootPath, 0);
  return nodes;
}

function toPosixPath(value: string) {
  return value.replace(/\\/g, '/');
}
