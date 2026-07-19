import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, type MenuItemConstructorOptions } from 'electron';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ClaudeSendRequest,
  AddDocumentToTaskContextRequest,
  ContextContributionState,
  CreateTaskRequest,
  CreateContextItemRequest,
  CreateTaskContextLinkRequest,
  CreateTaskRunRequest,
  CreateWorkspaceFromDirectoryResult,
  DeleteTaskContextLinkRequest,
  ListContextItemsRequest,
  ListInboxItemsRequest,
  ListTaskRunsRequest,
  ListTasksRequest,
  OpenMarkdownDocumentResult,
  PersistedSessionState,
  ReadMarkdownDocumentRequest,
  ReplyToInboxItemRequest,
  TerminalCloseRequest,
  TerminalOpenRequest,
  TerminalResizeRequest,
  TerminalWriteRequest,
  Task,
  TaskContextFormationPolicy,
  TaskRun,
  UpdateTaskRequest,
  UpdateTaskRunRequest,
  UpdateInboxItemStatusRequest,
  UpdateWorkspaceSettingsRequest
} from '../shared/domain.js';
import { snapshot } from './fixture.js';
import { ClaudeRuntimeService } from './services/claude-runtime-service.js';
import { ContextService } from './services/context-service.js';
import { InboxService } from './services/inbox-service.js';
import { MarkdownDocumentService } from './services/markdown-document-service.js';
import { SessionStateService } from './services/session-state-service.js';
import { SyncService } from './services/sync-service.js';
import { TaskRunService } from './services/task-run-service.js';
import { TaskService } from './services/task-service.js';
import { TerminalService } from './services/terminal-service.js';
import { WorkspaceService } from './services/workspace-service.js';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = process.env.VITE_DEV_SERVER_URL !== undefined || process.env.NODE_ENV === 'development';
const appIconPath = isDev ? path.join(dirname, '../../public/splitspace-logo.png') : path.join(dirname, '../renderer/splitspace-logo.png');

let terminalService: TerminalService | undefined;

app.setName('Splitspace');

if (process.env.SPLITSPACE_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.SPLITSPACE_USER_DATA_DIR));
}

function createContextSummary(value: string) {
  const compactValue = value.replace(/\s+/g, ' ').trim();
  if (!compactValue) {
    return '无文本输出';
  }
  return compactValue.length > 80 ? `${compactValue.slice(0, 80)}…` : compactValue;
}

function configureApplicationMenu() {
  const aboutIcon = existsSync(appIconPath) ? nativeImage.createFromPath(appIconPath) : undefined;

  app.setAboutPanelOptions({
    applicationName: 'Splitspace',
    applicationVersion: app.getVersion(),
    iconPath: appIconPath
  });

  const template: MenuItemConstructorOptions[] = process.platform === 'darwin'
    ? [
        {
          label: 'Splitspace',
          submenu: [
            {
              label: '关于 Splitspace',
              click: () => {
                void dialog.showMessageBox({
                  type: 'info',
                  title: '关于 Splitspace',
                  message: 'Splitspace',
                  detail: `Version ${app.getVersion()}\n\nAI-native collaboration workspace for shared context and agent workflows.`,
                  icon: aboutIcon
                });
              }
            },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide', label: '隐藏 Splitspace' },
            { role: 'hideOthers', label: '隐藏其他' },
            { role: 'unhide', label: '全部显示' },
            { type: 'separator' },
            { role: 'quit', label: '退出 Splitspace' }
          ]
        },
        { role: 'editMenu', label: '编辑' },
        { role: 'viewMenu', label: '视图' },
        { role: 'windowMenu', label: '窗口' }
      ]
    : [
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' }
      ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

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

function registerIpcHandlers() {
  const workspaceService = new WorkspaceService(snapshot.workspaces, app.getPath('userData'), snapshot.activeWorkspaceId);
  const sessionStateService = new SessionStateService(app.getPath('userData'));
  const markdownDocumentService = new MarkdownDocumentService();
  const claudeRuntimeService = new ClaudeRuntimeService();
  const contextService = new ContextService(snapshot.contextItems, app.getPath('userData'), snapshot.taskContextLinks);
  const inboxService = new InboxService(snapshot.inboxItems, app.getPath('userData'));
  const syncService = new SyncService(contextService, workspaceService, inboxService);
  const taskService = new TaskService(snapshot.tasks, app.getPath('userData'));
  const taskRunService = new TaskRunService(snapshot.taskRuns, app.getPath('userData'));
  terminalService = new TerminalService(workspaceService);

  const getSnapshot = () => ({
    ...snapshot,
    activeWorkspaceId: workspaceService.getActiveWorkspaceId(),
    fileNodes: workspaceService.listFileNodes(),
    workspaces: workspaceService.list().map((workspace) => ({
      ...workspace,
      displayPath: workspaceService.resolveWorkspaceDisplayPath(workspace.id)
    })),
    contextItems: contextService.listItems(),
    taskContextLinks: contextService.listTaskLinks({ workspaceId: '', taskId: '' }, true),
    localContextLinks: contextService.listLocalLinks(),
    inboxItems: inboxService.listItems(),
    tasks: taskService.list(),
    taskRuns: taskRunService.list()
  });
  ipcMain.handle('splitspace:getSnapshot', getSnapshot);
  ipcMain.handle('splitspace:workspaces:getSnapshot', getSnapshot);
  ipcMain.handle('splitspace:workspaces:setActive', (_, workspaceId: string) => {
    workspaceService.setActiveWorkspace(workspaceId);
    return getSnapshot();
  });
  ipcMain.handle('splitspace:workspaces:updateSettings', (_, request: UpdateWorkspaceSettingsRequest) => workspaceService.updateSettings(request));
  ipcMain.handle('splitspace:workspaces:delete', (_, workspaceId: string) => {
    workspaceService.deleteWorkspace(workspaceId);
    const deletedTaskIds = taskService.deleteByWorkspace(workspaceId);
    taskRunService.deleteByTaskIds(deletedTaskIds);
    contextService.deleteByWorkspace(workspaceId);
    return getSnapshot();
  });
  ipcMain.handle('splitspace:workspaces:createFromDirectory', async (): Promise<CreateWorkspaceFromDirectoryResult> => {
    const result = await dialog.showOpenDialog({
      title: '创建 Workspace',
      properties: ['openDirectory']
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const workspace = workspaceService.createFromDirectory(result.filePaths[0]);
    return { canceled: false, workspace, snapshot: getSnapshot() };
  });

  const getSessionState = () => sessionStateService.read();
  const saveSessionState = (_: Electron.IpcMainInvokeEvent, state: PersistedSessionState) => {
    sessionStateService.write(state);
  };
  ipcMain.handle('splitspace:sessions:get', getSessionState);
  ipcMain.handle('splitspace:sessions:save', saveSessionState);
  ipcMain.handle('splitspace:sessions:getState', getSessionState);
  ipcMain.handle('splitspace:sessions:saveState', saveSessionState);

  const createTaskContextItem = (task: Task) => {
    const formation = getFormationDecision(task.workspaceId, 'taskGoal');
    if (!formation) {
      return null;
    }
    const item = contextService.createItem({
      workspaceId: task.workspaceId,
      type: 'task_goal',
      sourceId: task.id,
      sourceTaskId: task.id,
      source: 'user',
      contributionState: formation,
      summary: `创建任务：${task.title}`,
      payload: {
        taskId: task.id,
        title: task.title,
        goal: task.goal,
        status: task.status,
        runtimeProfileId: task.runtimeProfileId,
        createdBy: task.createdBy
      }
    });
    contextService.createTaskLink({ workspaceId: task.workspaceId, taskId: task.id, contextItemId: item.id, relation: 'input', createdBy: task.createdBy });
    return item;
  };

  const linkWorkspaceContextToTask = (task: Task, excludedContextItemId?: string) => {
    const workspaceContextItems = contextService.listItems({ workspaceId: task.workspaceId });
    const links: ReturnType<typeof contextService.createTaskLink>[] = [];
    for (const item of workspaceContextItems) {
      if (item.id === excludedContextItemId || item.contributionState === 'archived') {
        continue;
      }
      const link = contextService.createTaskLink({
        workspaceId: task.workspaceId,
        taskId: task.id,
        contextItemId: item.id,
        relation: 'reference',
        createdBy: task.createdBy
      });
      links.push(link);
    }
    return links;
  };

  const createAgentOutputContextItem = (task: Task, taskRun: TaskRun, fallbackSummary: string) => {
    if (taskRun.outputContextItemId) {
      return null;
    }

    const formation = getFormationDecision(task.workspaceId, 'agentOutput');
    if (!formation) {
      return null;
    }

    const output = taskRun.output?.trim() ?? '';
    const error = taskRun.error?.trim() ?? '';
    const summarySource = output || error || fallbackSummary;
    const contextItem = contextService.createItem({
      workspaceId: task.workspaceId,
      type: 'agent_output',
      sourceId: taskRun.id,
      sourceTaskId: task.id,
      sourceAgentRunId: taskRun.id,
      sourceContextItemIds: taskRun.inputContextItemIds,
      source: 'agent',
      contributionState: taskRun.status === 'success' ? formation : 'candidate',
      summary: `Agent 输出：${createContextSummary(summarySource)}`,
      payload: {
        taskId: task.id,
        taskRunId: taskRun.id,
        runtimeProfileId: taskRun.runtimeProfileId,
        status: taskRun.status,
        output,
        error
      }
    });
    taskRunService.update({ id: taskRun.id, outputContextItemId: contextItem.id });
    contextService.createTaskLink({ workspaceId: task.workspaceId, taskId: task.id, contextItemId: contextItem.id, relation: 'output' });
    return contextItem;
  };

  const getFormationDecision = (workspaceId: string, key: keyof TaskContextFormationPolicy): ContextContributionState | null => {
    const workspace = workspaceService.list().find((candidate) => candidate.id === workspaceId);
    const policy = workspace?.settings?.taskContextFormationPolicy;
    const mode = (typeof key === 'string' ? policy?.[key as keyof typeof policy] : undefined) ?? policy?.defaultMode ?? 'auto';
    if (mode === 'off') {
      return null;
    }
    return mode === 'candidate' ? 'candidate' : 'accepted';
  };

  ipcMain.handle('splitspace:tasks:list', (_, request?: ListTasksRequest) => taskService.list(request));
  ipcMain.handle('splitspace:tasks:get', (_, id: string) => taskService.get(id));
  ipcMain.handle('splitspace:tasks:create', (_, request: CreateTaskRequest) => {
    const task = taskService.create(request);
    const taskContextItem = createTaskContextItem(task);
    linkWorkspaceContextToTask(task, taskContextItem?.id);
    return task;
  });
  ipcMain.handle('splitspace:tasks:update', (_, request: UpdateTaskRequest) => taskService.update(request));
  ipcMain.handle('splitspace:taskRuns:list', (_, request?: ListTaskRunsRequest) => taskRunService.list(request));
  ipcMain.handle('splitspace:taskRuns:get', (_, id: string) => taskRunService.get(id));
  ipcMain.handle('splitspace:taskRuns:create', (_, request: CreateTaskRunRequest) => taskRunService.create(request));
  ipcMain.handle('splitspace:taskRuns:update', (_, request: UpdateTaskRunRequest) => taskRunService.update(request));

  const openMarkdownDocument = async (): Promise<OpenMarkdownDocumentResult> => {
    const activeWorkspaceId = workspaceService.getActiveWorkspaceId();
    const result = await dialog.showOpenDialog({
      title: '打开 Markdown 文档',
      defaultPath: activeWorkspaceId ? workspaceService.resolveWorkspacePath(activeWorkspaceId) : undefined,
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdown'] },
        { name: 'Text', extensions: ['txt'] }
      ]
    });

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const documentPath = activeWorkspaceId
      ? (() => {
          try {
            return workspaceService.resolveDocumentPath(activeWorkspaceId, result.filePaths[0]);
          } catch {
            return path.resolve(result.filePaths[0]);
          }
        })()
      : path.resolve(result.filePaths[0]);
    return { canceled: false, ...markdownDocumentService.read(documentPath) };
  };
  const readMarkdownDocument = (_: Electron.IpcMainInvokeEvent, request: ReadMarkdownDocumentRequest) => {
    try {
      return markdownDocumentService.read(workspaceService.resolveDocumentPath(request.workspaceId, request.path));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Markdown document is not accessible.';
      return {
        path: request.path,
        title: path.basename(request.path),
        markdown: `> Splitspace 无法读取该文档。\n>\n> ${message}`
      };
    }
  };
  ipcMain.handle('splitspace:markdown:open', openMarkdownDocument);
  ipcMain.handle('splitspace:markdown:read', readMarkdownDocument);
  ipcMain.handle('splitspace:documents:openMarkdown', openMarkdownDocument);
  ipcMain.handle('splitspace:documents:readMarkdown', readMarkdownDocument);

  ipcMain.handle('splitspace:context:listItems', (_, request?: ListContextItemsRequest) => contextService.listItems(request));
  ipcMain.handle('splitspace:context:getItem', (_, id: string) => contextService.getItem(id));
  ipcMain.handle('splitspace:context:createItem', (_, request: CreateContextItemRequest) => contextService.createItem(request));
  ipcMain.handle('splitspace:context:listTaskLinks', (_, request: { workspaceId: string; taskId: string }) => contextService.listTaskLinks(request));
  ipcMain.handle('splitspace:context:createTaskLink', (_, request: CreateTaskContextLinkRequest) => contextService.createTaskLink(request));
  ipcMain.handle('splitspace:context:linkWorkspaceToTask', (_, request: { workspaceId: string; taskId: string }) => {
    const task = taskService.get(request.taskId);
    if (!task || task.workspaceId !== request.workspaceId) {
      throw new Error('Task must belong to the selected workspace before linking Workspace Context.');
    }
    return linkWorkspaceContextToTask(task);
  });
  ipcMain.handle('splitspace:context:deleteTaskLink', (_, request: DeleteTaskContextLinkRequest) => contextService.deleteTaskLink(request));
  ipcMain.handle('splitspace:context:listLocalLinks', (_, workspaceId?: string) => contextService.listLocalLinks(workspaceId));
  ipcMain.handle('splitspace:context:addDocumentToTask', (_, request: AddDocumentToTaskContextRequest) =>
    contextService.addDocumentToTaskContext(request, workspaceService.resolveWorkspacePath(request.workspaceId))
  );
  ipcMain.handle('splitspace:context:resolveTaskContext', (_, request: { workspaceId: string; taskId: string }) =>
    contextService.resolveTaskContextPackage(request, workspaceService.resolveWorkspacePath(request.workspaceId))
  );
  ipcMain.handle('splitspace:context:deleteItem', (_, id: string) => contextService.deleteItem(id));
  ipcMain.handle('splitspace:context:deleteByTaskId', (_, taskId: string) => contextService.deleteByTaskId(taskId));

  ipcMain.handle('splitspace:inbox:listItems', (_, request?: ListInboxItemsRequest) => inboxService.listItems(request));
  ipcMain.handle('splitspace:inbox:updateStatus', (_, request: UpdateInboxItemStatusRequest) => syncService.updateInboxItemStatus(request));
  ipcMain.handle('splitspace:inbox:reply', (_, request: ReplyToInboxItemRequest) => syncService.replyToInboxItem(request));

  ipcMain.handle('splitspace:sync:getStatus', (_, workspaceId?: string) => syncService.getStatus(workspaceId));
  ipcMain.handle('splitspace:sync:pushPending', (_, workspaceId?: string) => syncService.pushPending(workspaceId));
  ipcMain.handle('splitspace:sync:pullUpdates', (_, workspaceId?: string) => syncService.pullUpdates(workspaceId));
  ipcMain.handle('splitspace:sync:waitForInboxUpdates', (_, workspaceId: string, timeoutMs?: number) => syncService.waitForInboxUpdates(workspaceId, timeoutMs));
  ipcMain.handle('splitspace:sync:bootstrapTeamWorkspaces', () => syncService.bootstrapTeamWorkspaces());

  const sendClaudeMessage = (event: Electron.IpcMainInvokeEvent, request: ClaudeSendRequest) => {
    const runId = request.runId || randomUUID();
    const task = request.taskId ? taskService.get(request.taskId) : null;
    const agentContext = task ? contextService.resolveTaskContextPackage({ workspaceId: task.workspaceId, taskId: task.id }, workspaceService.resolveWorkspacePath(task.workspaceId)) : undefined;
    const taskRun = task
      ? request.taskRunId
        ? taskRunService.update({ id: request.taskRunId, status: 'running', inputContextItemIds: agentContext?.items.map((item) => item.contextItemId) }) ??
          taskRunService.create({ taskId: task.id, runtimeProfileId: task.runtimeProfileId, inputContextItemIds: agentContext?.items.map((item) => item.contextItemId) })
        : taskRunService.create({ taskId: task.id, runtimeProfileId: task.runtimeProfileId, inputContextItemIds: agentContext?.items.map((item) => item.contextItemId) })
      : null;

    if (task) {
      taskService.update({ id: task.id, status: 'running', title: request.sessionTitle, goal: request.prompt });
    }

    claudeRuntimeService.runTurn(runId, { ...request, agentContext }, (streamEvent) => {
      const enrichedEvent = taskRun ? { ...streamEvent, taskRunId: taskRun.id } : streamEvent;

      if (taskRun && streamEvent.type === 'chunk' && streamEvent.text) {
        taskRunService.appendOutput(taskRun.id, streamEvent.text);
      }

      if (task && taskRun && streamEvent.type === 'done') {
        const completedRun = taskRunService.update({ id: taskRun.id, status: 'success', endedAt: new Date().toISOString(), exitCode: streamEvent.exitCode ?? 0 });
        if (completedRun) {
          createAgentOutputContextItem(task, completedRun, request.prompt);
        }
        taskService.update({ id: task.id, status: 'completed' });
      }

      if (task && taskRun && streamEvent.type === 'error') {
        const failedRun = taskRunService.update({
          id: taskRun.id,
          status: 'failed',
          endedAt: new Date().toISOString(),
          exitCode: streamEvent.exitCode,
          error: streamEvent.error ?? 'Runtime execution failed.'
        });
        if (failedRun) {
          createAgentOutputContextItem(task, failedRun, request.prompt);
        }
        taskService.update({ id: task.id, status: 'failed' });
      }

      event.sender.send('splitspace:claude:stream', enrichedEvent);
      event.sender.send('splitspace:runtimes:claudeStream', enrichedEvent);
    });

    return { runId, taskRunId: taskRun?.id };
  };
  ipcMain.handle('splitspace:claude:send', sendClaudeMessage);
  ipcMain.handle('splitspace:runtimes:sendClaudeMessage', sendClaudeMessage);

  const openTerminal = (event: Electron.IpcMainInvokeEvent, request: TerminalOpenRequest) => {
    terminalService?.open(request, event.sender.id, (outputEvent) => {
      event.sender.send('splitspace:terminal:output', outputEvent);
      event.sender.send('splitspace:terminal:onOutput', outputEvent);
    });
  };
  ipcMain.handle('splitspace:terminal:open', openTerminal);
  ipcMain.handle('splitspace:terminal:write', (_, request: TerminalWriteRequest) => terminalService?.write(request));
  ipcMain.handle('splitspace:terminal:resize', (_, request: TerminalResizeRequest) => terminalService?.resize(request));
  ipcMain.handle('splitspace:terminal:close', (_, request: TerminalCloseRequest) => terminalService?.close(request.terminalId));
}

app.whenReady().then(() => {
  configureApplicationMenu();

  if (existsSync(appIconPath)) {
    app.dock?.setIcon(appIconPath);
  }

  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  terminalService?.closeAll();
});
