import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { badRequest, notFound } from '../../shared/errors.js';
import { createId, nowIso } from '../../shared/ids.js';
import { artifactTypes, readString } from '../../shared/validation.js';
import type { JsonDataStore } from '../../db/store.js';
import type { ServerSharedContextArtifact, ServerState, SharedContextArtifactType, UserId, WorkspaceId } from '../../shared/types.js';

const maxArtifactBytes = 10 * 1024 * 1024;
const blockedExtensions = new Set(['.env', '.pem', '.key', '.crt', '.p12', '.pfx']);
const blockedFileNames = new Set(['.env', '.env.local', '.env.production', 'id_rsa', 'id_ed25519']);

export class ArtifactService {
  constructor(
    private readonly store: JsonDataStore,
    private readonly artifactRootPath: string,
  ) {}

  listArtifacts(state: ServerState, workspaceId: WorkspaceId, contextItemId?: string): ServerSharedContextArtifact[] {
    return state.sharedContextArtifacts
      .filter((artifact) => artifact.workspaceId === workspaceId)
      .filter((artifact) => !contextItemId || artifact.contextItemId === contextItemId)
      .sort((left, right) => left.serverVersion - right.serverVersion);
  }

  initUpload(state: ServerState, workspaceId: WorkspaceId, userId: UserId, input: Record<string, unknown>): ServerSharedContextArtifact {
    const contextItemId = readString(input, 'contextItemId');
    const artifactType = readArtifactType(input.artifactType);
    const contentHash = readString(input, 'contentHash');
    const mimeType = readString(input, 'mimeType');
    const fileName = readString(input, 'fileName', false);
    const byteSize = readByteSize(input.byteSize);

    if (!state.contextItems.some((item) => item.workspaceId === workspaceId && item.id === contextItemId && !item.deletedAt)) {
      throw notFound('Context item not found');
    }
    assertSafeArtifact(fileName, byteSize);

    const existing = state.sharedContextArtifacts.find(
      (artifact) => artifact.workspaceId === workspaceId && artifact.contextItemId === contextItemId && artifact.artifactType === artifactType && artifact.contentHash === contentHash && artifact.status !== 'deleted',
    );
    if (existing) return existing;

    for (const artifact of state.sharedContextArtifacts) {
      if (artifact.workspaceId === workspaceId && artifact.contextItemId === contextItemId && artifact.artifactType === artifactType && artifact.status === 'uploaded') {
        artifact.status = 'stale';
        artifact.serverVersion = this.store.nextWorkspaceVersion(state, workspaceId);
      }
    }

    const id = createId('art');
    const artifact: ServerSharedContextArtifact = {
      id,
      workspaceId,
      contextItemId,
      artifactType,
      storageKey: `${workspaceId}/${id}${fileName ? extname(fileName) : ''}`,
      contentHash,
      byteSize,
      mimeType,
      uploadedBy: userId,
      uploadedAt: nowIso(),
      status: 'pending',
      serverVersion: this.store.nextWorkspaceVersion(state, workspaceId),
    };
    state.sharedContextArtifacts.push(artifact);
    return artifact;
  }

  async writeContent(artifact: ServerSharedContextArtifact, content: Buffer) {
    if (content.byteLength > maxArtifactBytes) throw badRequest('artifact exceeds max size', 'artifact_too_large');
    if (content.byteLength !== artifact.byteSize) throw badRequest('artifact byteSize mismatch');
    const hash = createHash('sha256').update(content).digest('hex');
    if (hash !== artifact.contentHash) throw badRequest('artifact contentHash mismatch');
    const target = this.resolveStoragePath(artifact);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }

  completeUpload(state: ServerState, workspaceId: WorkspaceId, artifactId: string): ServerSharedContextArtifact {
    const artifact = this.getArtifact(state, workspaceId, artifactId);
    artifact.status = 'uploaded';
    artifact.uploadedAt = nowIso();
    artifact.serverVersion = this.store.nextWorkspaceVersion(state, workspaceId);
    return artifact;
  }

  getArtifact(state: ServerState, workspaceId: WorkspaceId, artifactId: string): ServerSharedContextArtifact {
    const artifact = state.sharedContextArtifacts.find((candidate) => candidate.workspaceId === workspaceId && candidate.id === artifactId);
    if (!artifact) throw notFound('Artifact not found');
    return artifact;
  }

  async readContent(artifact: ServerSharedContextArtifact): Promise<Buffer> {
    if (artifact.status !== 'uploaded' && artifact.status !== 'stale') throw badRequest('artifact is not uploaded');
    return readFile(this.resolveStoragePath(artifact));
  }

  async hasContent(artifact: ServerSharedContextArtifact): Promise<boolean> {
    try {
      const info = await stat(this.resolveStoragePath(artifact));
      return info.isFile();
    } catch {
      return false;
    }
  }

  private resolveStoragePath(artifact: ServerSharedContextArtifact) {
    return join(this.artifactRootPath, artifact.workspaceId, artifact.id);
  }
}

function readArtifactType(value: unknown): SharedContextArtifactType {
  if (typeof value !== 'string' || !artifactTypes.has(value)) {
    throw badRequest('artifactType is invalid');
  }
  return value as SharedContextArtifactType;
}

function readByteSize(value: unknown) {
  const byteSize = Number(value);
  if (!Number.isInteger(byteSize) || byteSize < 0 || byteSize > maxArtifactBytes) {
    throw badRequest('byteSize must be an integer from 0 to 10485760');
  }
  return byteSize;
}

function assertSafeArtifact(fileName: string | undefined, byteSize: number) {
  if (byteSize > maxArtifactBytes) throw badRequest('artifact exceeds max size', 'artifact_too_large');
  const normalized = (fileName ?? '').toLowerCase();
  const extension = extname(normalized);
  if (blockedExtensions.has(extension) || blockedFileNames.has(normalized)) {
    throw badRequest('artifact file type is blocked', 'artifact_blocked');
  }
}
