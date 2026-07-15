import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { renderContextAdminPage } from './admin/context-admin-page.js';
import { JsonDataStore } from './db/store.js';
import { AuthService } from './modules/auth/auth.service.js';
import { ContextService } from './modules/context/context.service.js';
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
  user?: User;
}

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: RouteHandler;
}

export class SplitspaceServerApp {
  private readonly authService = new AuthService();
  private readonly workspaceService = new WorkspaceService();
  private readonly contextService: ContextService;
  private readonly routes: Route[] = [];

  constructor(private readonly store: JsonDataStore) {
    this.contextService = new ContextService(store);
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

        const request: ApiRequest = {
          raw: rawRequest,
          url,
          body: await this.readJsonBody(rawRequest),
        };

        const match = route.pattern.exec(url.pathname);
        const params = Object.fromEntries(route.keys.map((key, index) => [key, decodeURIComponent(match?.[index + 1] ?? '')]));
        const result = await route.handler(request, params);
        this.sendJson(response, 200, result ?? { ok: true });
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
      this.withWorkspaceMember(request, params.workspaceId, (state) => this.contextService.listContextItems(state, params.workspaceId, {
        limit: request.url.searchParams.get('limit'),
        cursor: request.url.searchParams.get('cursor'),
        type: request.url.searchParams.get('type'),
        taskId: request.url.searchParams.get('taskId'),
        includeDeleted: request.url.searchParams.get('includeDeleted'),
      })),
    );
    this.route('POST', '/workspaces/:workspaceId/context-items', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => ({
        item: this.contextService.createContextItem(state, params.workspaceId, user.id, request.body),
      })),
    );
    this.route('GET', '/workspaces/:workspaceId/context-items/:contextItemId', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({
        item: this.contextService.getContextItem(state, params.workspaceId, params.contextItemId),
      })),
    );
    this.route('DELETE', '/workspaces/:workspaceId/context-items/:contextItemId', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state) => ({
        item: this.contextService.deleteContextItem(state, params.workspaceId, params.contextItemId),
      })),
    );

    this.route('GET', '/workspaces/:workspaceId/tasks/:taskId/context-links', async (request, params) =>
      this.withWorkspaceMember(request, params.workspaceId, (state) => ({
        links: this.contextService.listLinks(state, params.workspaceId, params.taskId, request.url.searchParams.get('includeDeleted') === 'true'),
      })),
    );
    this.route('POST', '/workspaces/:workspaceId/tasks/:taskId/context-links', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state, user) => ({
        link: this.contextService.createLink(state, params.workspaceId, params.taskId, user.id, request.body),
      })),
    );
    this.route('DELETE', '/workspaces/:workspaceId/tasks/:taskId/context-links/:linkId', async (request, params) =>
      this.withWorkspaceMemberMutation(request, params.workspaceId, (state) => ({
        link: this.contextService.deleteLink(state, params.workspaceId, params.taskId, params.linkId),
      })),
    );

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
      const changes = this.contextService.collectChanges(state, workspaceId, afterVersion, limit);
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

  private applySyncChange(
    state: ServerState,
    userId: string,
    workspaceId: string,
    entityType: SyncEntityType,
    operation: SyncOperation,
    payload: Record<string, unknown>,
  ) {
    if (entityType === 'context_item' && operation === 'create') {
      return this.contextService.createContextItem(state, workspaceId, userId, payload);
    }
    if (entityType === 'context_item' && operation === 'delete') {
      return this.contextService.deleteContextItem(state, workspaceId, readString(payload, 'id'));
    }
    if (entityType === 'task_context_link' && operation === 'create') {
      return this.contextService.createLink(state, workspaceId, readString(payload, 'taskId'), userId, payload);
    }
    if (entityType === 'task_context_link' && operation === 'delete') {
      return this.contextService.deleteLinkForSync(state, workspaceId, userId, payload);
    }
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

  private async withWorkspaceMemberMutation<T>(
    request: ApiRequest,
    workspaceId: string,
    callback: (state: ServerState, user: User) => T | Promise<T>,
  ): Promise<T> {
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

  private applyCors(response: ServerResponse) {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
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
