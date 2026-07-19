import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { renderContextAdminPage } from './admin/context-admin-page.js';
import type { ServerEnv } from './config/env.js';
import { JsonDataStore } from './db/store.js';
import { AuthService } from './modules/auth/auth.service.js';
import { ArtifactService } from './modules/artifacts/artifact.service.js';
import { ContextService } from './modules/context/context.service.js';
import { InboxService } from './modules/inbox/inbox.service.js';
import { PiAgentService } from './modules/pi-agent/pi-agent.service.js';
import { WorkspaceService } from './modules/workspaces/workspace.service.js';
import { badRequest, HttpError, notFound } from './shared/errors.js';
import { assertObject, readLimit, readRecord, readString } from './shared/validation.js';
import type { ServerState, SyncEntityType, SyncOperation, User } from './shared/types.js';

type Params = Record<string, string>;
type RouteHandler = (request: ApiRequest, params: Params) => Promise<unknown> | unknown;

interface ApiRequest {
  raw: IncomingMessage;
  url: URL;
  body: Record<string, unknown>;
  rawBody?: Buffer;
  user?: User;
}

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: RouteHandler;
}

interface BinaryResponse {
  body: Buffer;
  contentType: string;
  fileName?: string;
}

export class SplitspaceServerApp {
  private readonly authService = new AuthService();
  private readonly workspaceService = new WorkspaceService();
  private readonly artifactService: ArtifactService;
  private readonly contextService: ContextService;
  private readonly inboxService = new InboxService();
  private readonly piAgentService: PiAgentService;
  private readonly routes: Route[] = [];

  constructor(private readonly store: JsonDataStore, env: Pick<ServerEnv, 'artifactRootPath' | 'systemAgentRuntime' | 'systemAgentProvider' | 'systemAgentModel' | 'systemAgentModelId' | 'systemAgentBaseUrl' | 'systemAgentApiKey' | 'systemAgentApiKeyEnv'>) {
    this.artifactService = new ArtifactService(store, env.artifactRootPath);
    this.contextService = new ContextService(store);
    this.piAgentService = new PiAgentService(this.contextService, this.inboxService, env);
    this.registerRoutes();
  }

  createHttpServer() {
    return createServer(async (rawRequest, response) => {
      try {
        this.applyCors(response);
        if (rawRequest.method === 'OPTIONS') {
          response.writeHead(204);
          response.end();
          return;
        }

        const url = new URL(rawRequest.url ?? '/', 'http://localhost');
        if (rawRequest.method === 'GET' && (url.pathname === '/' || url.pathname === '/admin/context')) {
          this.sendHtml(response, renderContextAdminPage());
          return;
        }

        const route = this.matchRoute(rawRequest.method ?? 'GET', url.pathname);
        if (!route) throw notFound('Route not found');

        const readRaw = this.shouldReadRawBody(rawRequest.method ?? 'GET', url.pathname);
        const request: ApiRequest = {
          raw: rawRequest,
          url,
          body: readRaw ? {} : await this.readJsonBody(rawRequest),
          rawBody: readRaw ? await this.readRawBody(rawRequest) : undefined,
        };

        const match = route.pattern.exec(url.pathname);
        const params = Object.fromEntries(route.keys.map((key, index) => [key, decodeURIComponent(match?.[index + 1] ?? '')]));
        const result = await route.handler(request, params);
        this.sendResult(response, result ?? { ok: true });
      } catch (error) {
        this.sendError(response, error);
      }
    });
  }

  private registerRoutes() {
    this.route('GET', '/health', async () => ({ ok: true, service: 'splitspace-server-api' }));

    this.route('POST', '/auth/dev-login', async (request) =>
      this.store.mutate((state) => {
        const body = assertObject(request.body, 'body');
        const email = readString(body, 'email');
        const displayName = readString(body, 'displayName', false);
        const avatarUrl = readString(body, 'avatarUrl', false);
        return this.authService.devLogin(state, { email, displayName, avatarUrl });
      }),
    );
    this.route('GET', '/auth/me', async (request) => this.withAuth(request, (state, user) => ({ user })));

    this.route('GET', '/workspaces', async (request) =>
      this.withAuth(request, (state, user) => ({ workspaces: this.workspaceService.listForUser(state, user.id) })),
    );
    this.route('POST', '/workspaces', async (request) =>
      this.withAuthMutation(request, (state, user) => ({ workspace: this.workspaceService.create(state, user, request.body) })),
    );
    this.route('GET', '/workspaces/:workspaceId', async (request, params) =>
      this.withAuth(request, (state, user) => ({ workspace: this.workspaceService.getVisible(state, params.workspaceId, user.id) })),
    );
    this.route('PATCH', '/workspaces/:workspaceId', async (request, params) =>
      this.withAuthMutation(request, (state, user) => ({ workspace: this.workspaceService.update(state, params.workspaceId, user.id, request.body) })),
    );

    this.route('GET', '/workspaces/:workspaceId/members', async (request, params) =>
      this.withAuth(request, (state, user) => ({ members: this.workspaceService.listMembers(state, params.workspaceId, user.id) })),
    );
    this.route('POST', '/workspaces/:workspaceId/members', async (request, params) =>
      this.withAuthMutation(request, (state, user) => ({ member: this.workspaceService.addMember(state, params.workspaceId, user.id, request.body) })),
    );
    this.route('DELETE', '/workspaces/:workspaceId/members/:userId', async (request, params) =>
      this.withAuthMutation(request, (state, user) => ({ member: this.workspaceService.removeMember(state, params.workspaceId, user.id, params.userId) })),
    );

    this.route('GET', '/workspaces/:workspaceId/context-items', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({
        ...this.contextService.listContextItems(state, params.workspaceId, {
          limit: request.url.searchParams.get('limit'),
          cursor: request.url.searchParams.get('cursor'),
          type: request.url.searchParams.get('type'),
          taskId: request.url.searchParams.get('taskId'),
          includeDeleted: request.url.searchParams.get('includeDeleted'),
        }),
      })),
    );
    this.route('POST', '/workspaces/:workspaceId/context-items', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => ({ item: this.contextService.createContextItem(state, params.workspaceId, user.id, request.body) })),
    );
    this.route('GET', '/workspaces/:workspaceId/context-items/:contextItemId', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({ item: this.contextService.getContextItem(state, params.workspaceId, params.contextItemId) })),
    );
    this.route('DELETE', '/workspaces/:workspaceId/context-items/:contextItemId', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state) => ({ item: this.contextService.deleteContextItem(state, params.workspaceId, params.contextItemId) })),
    );

    this.route('GET', '/workspaces/:workspaceId/tasks/:taskId/context-links', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({ links: this.contextService.listLinks(state, params.workspaceId, params.taskId, request.url.searchParams.get('includeDeleted') === 'true') })),
    );
    this.route('POST', '/workspaces/:workspaceId/tasks/:taskId/context-links', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => ({ link: this.contextService.createLink(state, params.workspaceId, params.taskId, user.id, request.body) })),
    );
    this.route('DELETE', '/workspaces/:workspaceId/tasks/:taskId/context-links/:linkId', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state) => ({ link: this.contextService.deleteLink(state, params.workspaceId, params.taskId, params.linkId) })),
    );

    this.route('GET', '/workspaces/:workspaceId/artifacts', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({ artifacts: this.artifactService.listArtifacts(state, params.workspaceId, request.url.searchParams.get('contextItemId') ?? undefined) })),
    );
    this.route('POST', '/workspaces/:workspaceId/artifacts/init-upload', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => ({ artifact: this.artifactService.initUpload(state, params.workspaceId, user.id, request.body) })),
    );
    this.route('PUT', '/workspaces/:workspaceId/artifacts/:artifactId/content', async (request, params) => this.uploadArtifactContent(request, params.workspaceId, params.artifactId));
    this.route('POST', '/workspaces/:workspaceId/artifacts/:artifactId/complete', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, async (state) => {
        const artifact = this.artifactService.getArtifact(state, params.workspaceId, params.artifactId);
        if (!(await this.artifactService.hasContent(artifact))) throw badRequest('artifact content has not been uploaded');
        return { artifact: this.artifactService.completeUpload(state, params.workspaceId, params.artifactId) };
      }),
    );
    this.route('GET', '/workspaces/:workspaceId/artifacts/:artifactId/metadata', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({ artifact: this.artifactService.getArtifact(state, params.workspaceId, params.artifactId) })),
    );
    this.route('GET', '/workspaces/:workspaceId/artifacts/:artifactId/content', async (request, params) => this.downloadArtifactContent(request, params.workspaceId, params.artifactId));

    this.route('POST', '/workspaces/:workspaceId/system-agent/context-pack', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => this.piAgentService.createContextPack(state, params.workspaceId, user.id, request.body)),
    );
    this.route('POST', '/workspaces/:workspaceId/system-agent/qa', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => this.piAgentService.answerQuestion(state, params.workspaceId, user.id, request.body)),
    );
    this.route('POST', '/workspaces/:workspaceId/system-agent/risks', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => this.piAgentService.generateRisks(state, params.workspaceId, user.id)),
    );
    this.route('GET', '/workspaces/:workspaceId/system-agent/runs', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({ runs: this.piAgentService.listRuns(state, params.workspaceId) })),
    );

    this.route('GET', '/inbox', async (request) =>
      this.withAuth(request, (state, user) => this.inboxService.listItems(state, user.id, {
        workspaceId: request.url.searchParams.get('workspaceId') ?? undefined,
        status: request.url.searchParams.get('status'),
        limit: request.url.searchParams.get('limit'),
        cursor: request.url.searchParams.get('cursor'),
      })),
    );
    this.route('GET', '/workspaces/:workspaceId/inbox', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state, user) => this.inboxService.listItems(state, user.id, {
        workspaceId: params.workspaceId,
        status: request.url.searchParams.get('status'),
        limit: request.url.searchParams.get('limit'),
        cursor: request.url.searchParams.get('cursor'),
      })),
    );
    this.route('GET', '/workspaces/:workspaceId/inbox/wait', async (request, params) => this.waitForInbox(request, params.workspaceId));
    this.route('GET', '/inbox/:inboxItemId', async (request, params) =>
      this.withAuth(request, (state, user) => ({ item: this.inboxService.getItem(state, user.id, params.inboxItemId) })),
    );
    this.route('PATCH', '/inbox/:inboxItemId', async (request, params) =>
      this.withAuthMutation(request, (state, user) => ({ item: this.inboxService.updateItem(state, user.id, params.inboxItemId, request.body) })),
    );
    this.route('POST', '/inbox/:inboxItemId/reply', async (request, params) => this.replyToInbox(request, params.inboxItemId));

    this.route('POST', '/sync/push', async (request) => this.pushSync(request));
    this.route('GET', '/sync/pull', async (request) => this.pullSync(request));
    this.route('POST', '/sync/ack', async (request) => this.ackSync(request));
  }

  private async pushSync(request: ApiRequest) {
    return this.withAuthMutation(request, (state, user) => {
      const body = assertObject(request.body, 'body');
      const workspaceId = readString(body, 'workspaceId');
      const clientId = readString(body, 'clientId');
      const outboxItemId = readString(body, 'outboxItemId');
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);

      const existing = state.syncOutboxRecords.find(
        (record) => record.clientId === clientId && record.outboxItemId === outboxItemId && record.workspaceId === workspaceId,
      );
      if (existing) return { idempotent: true, serverVersion: existing.serverVersion, entityId: existing.entityId };

      const entityType = readString(body, 'entityType') as SyncEntityType;
      const operation = readString(body, 'operation') as SyncOperation;
      const payload = readRecord(body, 'payload');
      const entity = this.applySyncChange(state, user.id, workspaceId, entityType, operation, payload);
      state.syncOutboxRecords.push({
        clientId,
        outboxItemId,
        workspaceId,
        entityType,
        entityId: entity.id,
        serverVersion: entity.serverVersion,
        createdAt: new Date().toISOString(),
      });
      return { idempotent: false, entity, serverVersion: entity.serverVersion };
    });
  }

  private async pullSync(request: ApiRequest) {
    return this.withAuth(request, (state, user) => {
      const workspaceId = request.url.searchParams.get('workspaceId');
      if (!workspaceId) throw badRequest('workspaceId is required');
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);
      const afterVersion = Number(request.url.searchParams.get('afterVersion') ?? 0);
      if (!Number.isFinite(afterVersion) || afterVersion < 0) throw badRequest('afterVersion must be a non-negative number');
      const limit = readLimit(request.url.searchParams.get('limit'), 100, 500);
      const contextChanges = this.contextService.collectChanges(state, workspaceId, afterVersion, limit);
      const artifactChanges = state.sharedContextArtifacts
        .filter((artifact) => artifact.workspaceId === workspaceId && artifact.serverVersion > afterVersion)
        .map((artifact) => ({ entityType: 'artifact_metadata', operation: artifact.status === 'deleted' ? 'delete' : 'create', serverVersion: artifact.serverVersion, entity: artifact }));
      const changes = [...contextChanges, ...artifactChanges].sort((left, right) => left.serverVersion - right.serverVersion).slice(0, limit);
      const latestVersion = state.workspaceVersionCounters[workspaceId] ?? 0;
      return { changes, latestVersion, hasMore: changes.length === limit };
    });
  }

  private async ackSync(request: ApiRequest) {
    return this.withAuthMutation(request, (state, user) => {
      const body = assertObject(request.body, 'body');
      const workspaceId = readString(body, 'workspaceId');
      const clientId = readString(body, 'clientId');
      const lastServerVersion = Number(body.lastServerVersion);
      if (!Number.isInteger(lastServerVersion) || lastServerVersion < 0) throw badRequest('lastServerVersion must be a non-negative integer');
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);
      const existing = state.syncAcks.find((ack) => ack.workspaceId === workspaceId && ack.clientId === clientId);
      if (existing) {
        existing.lastServerVersion = Math.max(existing.lastServerVersion, lastServerVersion);
        existing.updatedAt = new Date().toISOString();
        return { ack: existing };
      }
      const ack = { workspaceId, clientId, lastServerVersion, updatedAt: new Date().toISOString() };
      state.syncAcks.push(ack);
      return { ack };
    });
  }

  private async uploadArtifactContent(request: ApiRequest, workspaceId: string, artifactId: string) {
    return this.withWorkspaceMember(request, workspaceId, async (state) => {
      const artifact = this.artifactService.getArtifact(state, workspaceId, artifactId);
      await this.artifactService.writeContent(artifact, request.rawBody ?? Buffer.alloc(0));
      return { artifact };
    });
  }

  private async downloadArtifactContent(request: ApiRequest, workspaceId: string, artifactId: string): Promise<BinaryResponse> {
    return this.withWorkspaceMember(request, workspaceId, async (state) => {
      const artifact = this.artifactService.getArtifact(state, workspaceId, artifactId);
      const body = await this.artifactService.readContent(artifact);
      return { body, contentType: artifact.mimeType, fileName: artifact.storageKey.split('/').at(-1) };
    });
  }

  private async replyToInbox(request: ApiRequest, inboxItemId: string) {
    return this.withAuthMutation(request, async (state, user) => {
      const body = assertObject(request.body, 'body');
      const question = readString(body, 'body');
      const item = this.inboxService.getItem(state, user.id, inboxItemId);
      this.workspaceService.assertActiveMember(state, item.workspaceId, user.id);
      const userReply = this.inboxService.addReply(state, user.id, inboxItemId, question);
      const answer = await this.piAgentService.answerQuestion(state, item.workspaceId, user.id, { question });
      const agentReply = this.inboxService.addReply(state, user.id, inboxItemId, answer.answer ?? answer.run.error ?? 'System Agent 暂时无法回答这个问题。', answer.run.id);
      return { item, userReply, agentReply, answer };
    });
  }

  private async waitForInbox(request: ApiRequest, workspaceId: string) {
    const after = request.url.searchParams.get('after') ?? '';
    const timeoutMs = Math.min(Math.max(Number(request.url.searchParams.get('timeoutMs') ?? 30000), 1000), 60000);
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeoutMs) {
      const state = await this.store.read();
      const user = this.authService.authenticate(state, request.raw.headers.authorization);
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);
      const result = this.inboxService.listItems(state, user.id, { workspaceId, limit: '100' });
      const changedItems = result.items.filter((item) => (item.updatedAt ?? item.createdAt) > after || item.createdAt > after);
      if (changedItems.length > 0) {
        return { items: changedItems };
      }
      await delay(1500);
    }

    return { items: [] };
  }

  private applySyncChange(state: ServerState, userId: string, workspaceId: string, entityType: SyncEntityType, operation: SyncOperation, payload: Record<string, unknown>) {
    if (entityType === 'context_item' && operation === 'create') return this.contextService.createContextItem(state, workspaceId, userId, payload);
    if (entityType === 'context_item' && operation === 'delete') return this.contextService.deleteContextItem(state, workspaceId, readString(payload, 'id'));
    if (entityType === 'task_context_link' && operation === 'create') return this.contextService.createLink(state, workspaceId, readString(payload, 'taskId'), userId, payload);
    if (entityType === 'task_context_link' && operation === 'delete') return this.contextService.deleteLinkForSync(state, workspaceId, userId, payload);
    throw badRequest('unsupported sync entityType or operation');
  }

  private async withAuth<T>(request: ApiRequest, callback: (state: ServerState, user: User) => T | Promise<T>): Promise<T> {
    const state = await this.store.read();
    const user = this.authService.authenticate(state, request.raw.headers.authorization);
    return callback(state, user);
  }

  private async withAuthMutation<T>(request: ApiRequest, callback: (state: ServerState, user: User) => T | Promise<T>): Promise<T> {
    return this.store.mutate((state) => {
      const user = this.authService.authenticate(state, request.raw.headers.authorization);
      return callback(state, user);
    });
  }

  private async withWorkspaceMember<T>(request: ApiRequest, workspaceId: string, callback: (state: ServerState, user: User) => T | Promise<T>): Promise<T> {
    return this.withAuth(request, (state, user) => {
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);
      return callback(state, user);
    });
  }

  private async withWorkspaceMemberMutation<T>(request: ApiRequest, workspaceId: string, callback: (state: ServerState, user: User) => T | Promise<T>): Promise<T> {
    return this.withAuthMutation(request, (state, user) => {
      this.workspaceService.assertActiveMember(state, workspaceId, user.id);
      return callback(state, user);
    });
  }

  private route(method: string, path: string, handler: RouteHandler) {
    const keys: string[] = [];
    const pattern = new RegExp(
      `^${path
        .split('/')
        .map((part) => {
          if (!part) return '';
          if (part.startsWith(':')) {
            keys.push(part.slice(1));
            return '([^/]+)';
          }
          return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('/')}$`,
    );
    this.routes.push({ method, pattern, keys, handler });
  }

  private matchRoute(method: string, pathname: string): Route | undefined {
    return this.routes.find((route) => route.method === method && route.pattern.test(pathname));
  }

  private async readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'DELETE') return {};
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.byteLength;
      if (totalBytes > 1024 * 1024) throw badRequest('request body exceeds 1MB');
      chunks.push(buffer);
    }
    if (chunks.length === 0) return {};
    try {
      return assertObject(JSON.parse(Buffer.concat(chunks).toString('utf8')), 'body');
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw badRequest('request body must be valid JSON');
    }
  }

  private shouldReadRawBody(method: string, pathname: string) {
    return method === 'PUT' && /\/workspaces\/[^/]+\/artifacts\/[^/]+\/content$/.test(pathname);
  }

  private async readRawBody(request: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    for await (const chunk of request) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buffer.byteLength;
      if (totalBytes > 10 * 1024 * 1024) throw badRequest('request body exceeds 10MB');
      chunks.push(buffer);
    }
    return Buffer.concat(chunks);
  }

  private applyCors(response: ServerResponse) {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  }

  private sendResult(response: ServerResponse, payload: unknown) {
    if (isBinaryResponse(payload)) {
      response.writeHead(200, {
        'content-type': payload.contentType,
        ...(payload.fileName ? { 'content-disposition': `attachment; filename="${payload.fileName}"` } : {}),
      });
      response.end(payload.body);
      return;
    }
    this.sendJson(response, 200, payload);
  }

  private sendJson(response: ServerResponse, statusCode: number, payload: unknown) {
    response.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify(payload));
  }

  private sendHtml(response: ServerResponse, html: string) {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
  }

  private sendError(response: ServerResponse, error: unknown) {
    const httpError = error instanceof HttpError ? error : new HttpError(500, 'internal_error', error instanceof Error ? error.message : 'Internal error');
    this.sendJson(response, httpError.statusCode, { error: { code: httpError.code, message: httpError.message } });
  }
}

function isBinaryResponse(value: unknown): value is BinaryResponse {
  return Boolean(value && typeof value === 'object' && Buffer.isBuffer((value as BinaryResponse).body) && typeof (value as BinaryResponse).contentType === 'string');
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
