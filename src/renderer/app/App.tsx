import { FormEvent, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';
import '@uiw/react-markdown-preview/markdown.css';
import claudeLogo from '../assets/claude-color.png';
import splitspaceLogo from '../assets/splitspace-logo.png';
import type { Terminal as XtermTerminal } from '@xterm/xterm';
import type { FitAddon } from '@xterm/addon-fit';
import {
  ChevronDown,
  ChevronUp,
  Circle,
  FileCode2,
  Folder,
  FolderOpen,
  Inbox as InboxIcon,
  ListChecks,
  Maximize2,
  MessageSquare,
  MessageSquarePlus,
  Minimize2,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  ScanSearch,
  Search,
  Send,
  Settings,
  SquareTerminal,
  Trash2,
  Workflow,
  X,
  Bot,
  Brain,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import type {
  ClaudeChatMessage,
  ContextContributionState,
  ContextItem,
  EngineProfile,
  FileNode,
  InboxItem,
  LocalContextLink,
  PersistedSessionState,
  Session,
  SplitspaceSnapshot,
  SyncStatus,
  TaskContextFormationPolicy,
  TaskContextLink,
  Workspace
} from '../../shared/domain';
import { DocumentTabs, DocumentWorkspace, type DocumentAnnotation as PreviewAnnotation, type DocumentAnnotationDraft as PreviewAnnotationDraft, type DocumentTab as PreviewTab } from './document-workspace';

const fallbackSnapshot: SplitspaceSnapshot = {
  activeWorkspaceId: 'workspace-splitspace',
  workspaces: [],
  engineProfiles: [],
  sessions: [],
  fileNodes: [],
  documentPreview: ''
};

type UiMessageBlock =
  | { id: string; type: 'text'; content: string }
  | { id: string; type: 'status'; content: string }
  | { id: string; type: 'tool'; toolId?: string; toolName?: string; status: 'running' | 'complete'; content: string };

type UiMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'error';
  content: string;
  status: 'complete' | 'streaming' | 'error';
  inboxItemId?: string;
  taskRunId?: string;
  blocks?: UiMessageBlock[];
};

type UiSession = {
  id: string;
  workspaceId: string;
  taskId?: string;
  activeTaskRunId?: string;
  projectLabel?: string;
  kind?: 'task' | 'inbox';
  engineProfileId?: string;
  title: string;
  updatedAt: string;
  status: 'idle' | 'running' | 'error' | 'archived';
  isNewTask?: boolean;
  claudeSessionId?: string;
  messages: UiMessage[];
};

const defaultWorkspaceIdByLabel: Record<string, string> = {
  工作: 'workspace-work',
  幻灯片: 'workspace-slides',
  Splitspace: 'workspace-splitspace'
};

function resolveWorkspaceIdFromLabel(label?: string) {
  return label ? defaultWorkspaceIdByLabel[label] ?? 'workspace-splitspace' : 'workspace-splitspace';
}

type SlashItem = {
  id: string;
  trigger: string;
  title: string;
  group: '命令' | '技能';
  description: string;
  insertText: string;
};

type SlashMatch = {
  start: number;
  end: number;
  query: string;
};

type RightPanelMode = 'preview' | 'terminal';

type SessionPersistenceState = Omit<PersistedSessionState, 'sessions'> & {
  version: 1;
  sessions: UiSession[];
  activeSessionId: string;
  openSessionTabIds: string[];
};

type PreviewPersistenceState = {
  version: 1;
  projectDirectoryPath: string;
  openDocuments: Array<{ id: string; path: string; title: string; workspaceId?: string }>;
  openPreviewTabIds: string[];
  activePreviewTabId: string;
  rightPanelMode: RightPanelMode;
  isRightSidebarCollapsed: boolean;
  isRightSidebarMaximized: boolean;
  rightSidebarWidth: number;
};

type XtermModules = {
  Terminal: typeof import('@xterm/xterm').Terminal;
  FitAddon: typeof import('@xterm/addon-fit').FitAddon;
};

let xtermModulesPromise: Promise<XtermModules> | null = null;

function loadXtermModules() {
  if (!xtermModulesPromise) {
    xtermModulesPromise = Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit'), import('@xterm/xterm/css/xterm.css')]).then(
      ([xterm, fit]) => ({ Terminal: xterm.Terminal, FitAddon: fit.FitAddon })
    );
  }
  return xtermModulesPromise;
}

const sidebarResizeLimits = {
  rightMin: 360,
  rightMaxRatio: 0.6,
  rightMaxRatioWhenLeftCollapsed: 0.7
};

const rightSidebarAutoCollapseWidth = 1180;

const defaultSyncIntervalMs = 30_000;

const sessionPersistenceKey = 'splitspace.sessions.v1';

const previewPersistenceKey = 'splitspace.preview.v1';

const projectFilesTabId = 'project-files';

const inboxSessionId = 'session-inbox-pi-agent';

function createProjectFilesTab(workspace?: Workspace, fileNodes: FileNode[] = fallbackSnapshot.fileNodes, directoryPath = ''): PreviewTab {
  const selectedNode = resolveProjectFileNode(fileNodes, directoryPath);
  const fallbackPath = directoryPath || workspace?.rootPath || '当前项目';
  return {
    id: projectFilesTabId,
    workspaceId: workspace?.id,
    title: selectedNode?.name ?? workspace?.name ?? '项目文件',
    path: selectedNode?.path ?? fallbackPath,
    badge: 'Files',
    description: '当前项目文件目录',
    markdown: '',
    kind: 'directory',
    directoryPath,
    selectedPath: directoryPath,
    selectedType: selectedNode?.type
  };
}

function resolveProjectFileNode(fileNodes: FileNode[], path: string) {
  if (!path) {
    return null;
  }
  return fileNodes.find((fileNode) => fileNode.path === path) ?? null;
}

const slashItems: SlashItem[] = [
  {
    id: 'plan',
    trigger: '/plan',
    title: '制定执行计划',
    group: '命令',
    description: '让 Claude Code 先拆解目标、步骤和风险。',
    insertText: '/plan'
  },
  {
    id: 'review',
    trigger: '/review',
    title: '审查当前改动',
    group: '命令',
    description: '检查代码质量、风险点和后续验证项。',
    insertText: '/review'
  },
  {
    id: 'summarize',
    trigger: '/summarize',
    title: '总结会话',
    group: '命令',
    description: '提炼当前任务进展、决策和待办事项。',
    insertText: '/summarize'
  },
  {
    id: 'fix',
    trigger: '/fix',
    title: '修复问题',
    group: '命令',
    description: '围绕报错或现象定位根因并修改代码。',
    insertText: '/fix'
  },
  {
    id: 'explain',
    trigger: '/explain',
    title: '解释代码',
    group: '命令',
    description: '说明选定文件、模块或实现机制。',
    insertText: '/explain'
  },
  {
    id: 'test',
    trigger: '/test',
    title: '补充测试',
    group: '命令',
    description: '为当前功能添加或运行针对性测试。',
    insertText: '/test'
  },
  {
    id: 'refactor',
    trigger: '/refactor',
    title: '重构代码',
    group: '命令',
    description: '在不改变行为的前提下整理结构。',
    insertText: '/refactor'
  },
  {
    id: 'docs',
    trigger: '/docs',
    title: '更新文档',
    group: '命令',
    description: '补充 README、开发日志或架构说明。',
    insertText: '/docs'
  },
  {
    id: 'commit-message',
    trigger: '/commit-message',
    title: '生成提交说明',
    group: '命令',
    description: '根据当前变更整理提交信息。',
    insertText: '/commit-message'
  },
  {
    id: 'search',
    trigger: '/search',
    title: '搜索项目',
    group: '命令',
    description: '在当前工作区查找文件、符号或实现。',
    insertText: '/search'
  },
  {
    id: 'frontend-design',
    trigger: '/skill frontend-design',
    title: 'Frontend Design',
    group: '技能',
    description: '用于界面视觉、布局和交互体验优化。',
    insertText: '/skill frontend-design'
  },
  {
    id: 'pencil-to-code',
    trigger: '/skill pencil-to-code',
    title: 'Pencil to Code',
    group: '技能',
    description: '引用 Pencil 原型并落地到前端实现。',
    insertText: '/skill pencil-to-code'
  },
  {
    id: 'systematic-debugging',
    trigger: '/skill systematic-debugging',
    title: 'Systematic Debugging',
    group: '技能',
    description: '按假设、证据和验证步骤排查复杂问题。',
    insertText: '/skill systematic-debugging'
  },
  {
    id: 'verification',
    trigger: '/skill verification-before-completion',
    title: 'Verification Before Completion',
    group: '技能',
    description: '完成前运行类型检查、构建或必要验证。',
    insertText: '/skill verification-before-completion'
  },
  {
    id: 'root-cause-tracing',
    trigger: '/skill root-cause-tracing',
    title: 'Root Cause Tracing',
    group: '技能',
    description: '从表象一路追踪到真正的根因。',
    insertText: '/skill root-cause-tracing'
  },
  {
    id: 'code-review-reception',
    trigger: '/skill receiving-code-review',
    title: 'Code Review Reception',
    group: '技能',
    description: '处理 review 意见并验证改动。',
    insertText: '/skill receiving-code-review'
  }
];

export function App() {
  const [snapshot, setSnapshot] = useState<SplitspaceSnapshot>(fallbackSnapshot);
  const [sessions, setSessions] = useState<UiSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [openSessionTabIds, setOpenSessionTabIds] = useState<string[]>([]);
  const [openedMarkdownTabs, setOpenedMarkdownTabs] = useState<PreviewTab[]>([]);
  const [projectDirectoryPath, setProjectDirectoryPath] = useState('');
  const [openPreviewTabIds, setOpenPreviewTabIds] = useState<string[]>([projectFilesTabId]);
  const [activePreviewTabId, setActivePreviewTabId] = useState(projectFilesTabId);
  const [previewAnnotations, setPreviewAnnotations] = useState<PreviewAnnotation[]>([]);
  const [previewAnnotationDraft, setPreviewAnnotationDraft] = useState<PreviewAnnotationDraft>(null);
  const [isLeftSidebarCollapsed, setIsLeftSidebarCollapsed] = useState(false);
  const [isRightSidebarCollapsed, setIsRightSidebarCollapsed] = useState(false);
  const [isRightSidebarMaximized, setIsRightSidebarMaximized] = useState(false);
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>('preview');
  const [rightSidebarWidth, setRightSidebarWidth] = useState(520);
  const [searchOpen, setSearchOpen] = useState(false);
  const [inboxItems, setInboxItems] = useState<InboxItem[]>([]);
  const [contextItems, setContextItems] = useState<ContextItem[]>([]);
  const [taskContextLinks, setTaskContextLinks] = useState<TaskContextLink[]>([]);
  const [localContextLinks, setLocalContextLinks] = useState<LocalContextLink[]>([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [activeRunIds, setActiveRunIds] = useState<Record<string, string>>({});
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [sessionsHydrated, setSessionsHydrated] = useState(false);
  const [previewHydrated, setPreviewHydrated] = useState(false);
  const readingInboxItemIdsRef = useRef<Set<string>>(new Set());
  const syncInFlightRef = useRef(false);

  const getRightSidebarMaxWidth = (leftCollapsed = isLeftSidebarCollapsed) => {
    const ratio = leftCollapsed ? sidebarResizeLimits.rightMaxRatioWhenLeftCollapsed : sidebarResizeLimits.rightMaxRatio;
    return Math.floor(window.innerWidth * ratio);
  };

  useEffect(() => {
    if (isRightSidebarCollapsed) {
      return undefined;
    }

    const clampRightSidebarWidth = () => {
      setRightSidebarWidth((currentWidth) => Math.min(getRightSidebarMaxWidth(), Math.max(sidebarResizeLimits.rightMin, currentWidth)));
    };

    clampRightSidebarWidth();
    window.addEventListener('resize', clampRightSidebarWidth);

    return () => {
      window.removeEventListener('resize', clampRightSidebarWidth);
    };
  }, [isLeftSidebarCollapsed, isRightSidebarCollapsed]);

  useEffect(() => {
    const collapseRightSidebarOnNarrowWindow = () => {
      if (window.innerWidth < rightSidebarAutoCollapseWidth) {
        setIsRightSidebarMaximized(false);
        setIsRightSidebarCollapsed(true);
      }
    };

    collapseRightSidebarOnNarrowWindow();
    window.addEventListener('resize', collapseRightSidebarOnNarrowWindow);

    return () => {
      window.removeEventListener('resize', collapseRightSidebarOnNarrowWindow);
    };
  }, []);

  useEffect(() => {
    const loadPreviewState = async () => {
      const persisted = readPersistedPreviewState();
      if (!persisted) {
        setPreviewHydrated(true);
        return;
      }

      const restoredDocuments = await restorePreviewDocuments(persisted.openDocuments);
      const availableTabs = new Set([projectFilesTabId, ...restoredDocuments.map((tab) => tab.id)]);
      const nextOpenPreviewTabIds = normalizeOpenPreviewTabs(persisted.openPreviewTabIds, availableTabs, persisted.activePreviewTabId);
      const nextActivePreviewTabId = availableTabs.has(persisted.activePreviewTabId)
        ? persisted.activePreviewTabId
        : nextOpenPreviewTabIds[0] ?? projectFilesTabId;

      setOpenedMarkdownTabs(restoredDocuments);
      setProjectDirectoryPath(persisted.projectDirectoryPath);
      setOpenPreviewTabIds(nextOpenPreviewTabIds);
      setActivePreviewTabId(nextActivePreviewTabId);
      setRightPanelMode(persisted.rightPanelMode);
      setIsRightSidebarCollapsed(window.innerWidth < rightSidebarAutoCollapseWidth ? true : persisted.isRightSidebarCollapsed);
      setIsRightSidebarMaximized(window.innerWidth < rightSidebarAutoCollapseWidth ? false : persisted.isRightSidebarMaximized);
      setRightSidebarWidth(Math.min(getRightSidebarMaxWidth(), Math.max(sidebarResizeLimits.rightMin, persisted.rightSidebarWidth)));
      setPreviewHydrated(true);
    };

    void loadPreviewState();
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!window.splitspace) {
        return;
      }
      const nextSnapshot = await window.splitspace.getSnapshot();
      setSnapshot(nextSnapshot);
      setInboxItems(nextSnapshot.inboxItems ?? []);
      setContextItems(nextSnapshot.contextItems ?? []);
      setTaskContextLinks(nextSnapshot.taskContextLinks ?? []);
      setLocalContextLinks(nextSnapshot.localContextLinks ?? []);
      const mappedSessions = mapSessions(nextSnapshot.sessions);
      const persisted = await readPersistedSessions();
      const nextSessions = mergePersistedSessions(mappedSessions, persisted?.sessions ?? []);
      const nextActiveSessionId = persisted?.activeSessionId && nextSessions.some((session) => session.id === persisted.activeSessionId)
        ? persisted.activeSessionId
        : nextSessions[0]?.id ?? '';
      const nextOpenSessionTabIds = normalizeOpenSessionTabs(persisted?.openSessionTabIds ?? [], nextSessions, nextActiveSessionId);
      setSessions(nextSessions);
      setActiveSessionId(nextActiveSessionId);
      setOpenSessionTabIds(nextOpenSessionTabIds);
      setSessionsHydrated(true);
    };

    void load();
  }, []);

  useEffect(() => {
    if (!sessionsHydrated) {
      return;
    }
    const persistedSessions = sessions.filter((session) => session.kind !== 'inbox');
    const activePersistedSession = persistedSessions.find((session) => session.id === activeSessionId);
    void writePersistedSessions({
      version: 1,
      sessions: persistedSessions,
      activeSessionId: activePersistedSession?.id ?? persistedSessions[0]?.id ?? '',
      openSessionTabIds: openSessionTabIds.filter((id) => id !== inboxSessionId)
    });
  }, [activeSessionId, openSessionTabIds, sessions, sessionsHydrated]);

  useEffect(() => {
    if (!previewHydrated) {
      return;
    }
    writePersistedPreviewState({
      version: 1,
      projectDirectoryPath,
      openDocuments: openedMarkdownTabs.map((tab) => ({ id: tab.id, path: tab.path, title: tab.title, workspaceId: tab.workspaceId })),
      openPreviewTabIds,
      activePreviewTabId,
      rightPanelMode,
      isRightSidebarCollapsed,
      isRightSidebarMaximized,
      rightSidebarWidth
    });
  }, [activePreviewTabId, isRightSidebarCollapsed, isRightSidebarMaximized, openPreviewTabIds, openedMarkdownTabs, previewHydrated, projectDirectoryPath, rightPanelMode, rightSidebarWidth]);

  useEffect(() => {
    if (!window.splitspace) {
      return undefined;
    }

    return window.splitspace.onClaudeStream((event) => {
      setSessions((current) =>
        current.map((session) => {
          const messageIndex = session.messages.findIndex((message) => message.id === event.runId);
          if (messageIndex === -1) {
            return session;
          }

          const messages = [...session.messages];
          const target = messages[messageIndex];
          const sessionWithTaskRun = event.taskRunId ? { ...session, activeTaskRunId: event.taskRunId } : session;
          if (event.type === 'started') {
            messages[messageIndex] = { ...target, taskRunId: event.taskRunId ?? target.taskRunId };
            return { ...sessionWithTaskRun, claudeSessionId: event.claudeSessionId ?? session.claudeSessionId, status: 'running', messages };
          }
          if (event.type === 'turn_started') {
            messages[messageIndex] = { ...target, taskRunId: event.taskRunId ?? target.taskRunId };
            return { ...sessionWithTaskRun, status: 'running', messages };
          }
          if (event.type === 'chunk' || event.type === 'status' || event.type === 'tool_started' || event.type === 'tool_completed') {
            messages[messageIndex] = { ...appendClaudeEventBlock(target, event), taskRunId: event.taskRunId ?? target.taskRunId };
            return { ...sessionWithTaskRun, status: 'running', messages };
          }
          if (event.type === 'done') {
            messages[messageIndex] = { ...target, taskRunId: event.taskRunId ?? target.taskRunId, status: 'complete' };
            return { ...sessionWithTaskRun, status: 'idle', updatedAt: '刚刚', messages };
          }

          messages[messageIndex] = {
            ...target,
            taskRunId: event.taskRunId ?? target.taskRunId,
            role: 'error',
            status: 'error',
            content: event.error || 'Claude Code 调用失败。'
          };
          return { ...session, status: 'error', messages };
        })
      );

      if (event.type === 'done' || event.type === 'error') {
        setActiveRunIds((current) => {
          const next = { ...current };
          for (const [sessionId, runId] of Object.entries(next)) {
            if (runId === event.runId) {
              delete next[sessionId];
            }
          }
          return next;
        });
        void refreshContextItems();
      }
    });
  }, []);

  const activeWorkspace = useMemo(
    () => snapshot.workspaces.find((workspace) => workspace.id === snapshot.activeWorkspaceId) ?? snapshot.workspaces[0],
    [snapshot]
  );
  const workspaceSyncIntervalMs = normalizeSyncIntervalMs(activeWorkspace?.settings?.syncIntervalMs);
  const inboxSyncIntervalMs = normalizeSyncIntervalMs(activeWorkspace?.settings?.inboxSyncIntervalMs);
  const refreshSyncStatus = async (workspaceId = activeWorkspace?.id) => {
    if (!workspaceId || !window.splitspace?.sync) {
      setSyncStatus(null);
      return;
    }
    const status = await window.splitspace.sync.getStatus(workspaceId);
    setSyncStatus(status);
  };
  const getContextFormationDecision = (workspace: Workspace | undefined, key: keyof TaskContextFormationPolicy): ContextContributionState | null => {
    const policy = workspace?.settings?.taskContextFormationPolicy;
    const mode = policy?.[key] ?? policy?.defaultMode ?? 'auto';
    if (mode === 'off') {
      return null;
    }
    return mode === 'candidate' ? 'candidate' : 'accepted';
  };
  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? sessions[0];
  const openSessionTabs = openSessionTabIds.map((id) => sessions.find((session) => session.id === id)).filter(Boolean) as UiSession[];
  const workspaceSessions = sessions.filter((session) => session.kind !== 'inbox');
  const filteredSessions = workspaceSessions.filter((session) => session.title.toLowerCase().includes(query.toLowerCase()));
  const isNewTaskEmpty = Boolean(activeSession?.isNewTask && activeSession.messages.length === 0);
  const activeSessionRunId = activeSession ? activeRunIds[activeSession.id] : undefined;
  const visibleInboxItems = inboxItems.filter((item) => !activeWorkspace?.id || item.workspaceId === activeWorkspace.id);
  const unreadInboxCount = visibleInboxItems.filter((item) => item.status === 'unread').length;

  useEffect(() => {
    setSessions((current) =>
      current.map((session) => {
        if (session.id !== inboxSessionId) {
          return session;
        }
        const nextSession = mergeInboxSessionMessages(session, visibleInboxItems, activeWorkspace);
        return areMessagesEqual(session.messages, nextSession.messages) && session.workspaceId === nextSession.workspaceId ? session : nextSession;
      })
    );
  }, [inboxItems, activeWorkspace?.id, activeWorkspace?.name]);

  useEffect(() => {
    void refreshSyncStatus(activeWorkspace?.id);
  }, [activeWorkspace?.id, contextItems, taskContextLinks]);

  const activeContextItems = contextItems.filter((item) => {
    if (!activeSession || item.workspaceId !== activeSession.workspaceId) {
      return false;
    }
    if (!activeSession.taskId) {
      return false;
    }
    const linkedContextItemIds = new Set(
      taskContextLinks
        .filter((link) => !link.deletedAt && link.workspaceId === activeSession.workspaceId && link.taskId === activeSession.taskId)
        .map((link) => link.contextItemId)
    );
    return linkedContextItemIds.has(item.id) || item.payload.taskId === activeSession.taskId || item.sourceId === activeSession.taskId;
  });
  const workspaceContextItems = contextItems.filter((item) => (activeSession ? item.workspaceId === activeSession.workspaceId : item.workspaceId === activeWorkspace?.id));
  const projectFilesTab = useMemo(() => createProjectFilesTab(activeWorkspace, snapshot.fileNodes, projectDirectoryPath), [activeWorkspace, projectDirectoryPath, snapshot.fileNodes]);
  useEffect(() => {
    if (projectDirectoryPath && !snapshot.fileNodes.some((fileNode) => fileNode.path === projectDirectoryPath)) {
      setProjectDirectoryPath('');
    }
  }, [projectDirectoryPath, snapshot.activeWorkspaceId, snapshot.fileNodes]);
  const previewTabs = useMemo(() => [projectFilesTab, ...openedMarkdownTabs], [openedMarkdownTabs, projectFilesTab]);
  const openPreviewTabs = openPreviewTabIds.map((id) => previewTabs.find((tab) => tab.id === id)).filter(Boolean) as PreviewTab[];
  const activePreviewTab = openPreviewTabs.find((tab) => tab.id === activePreviewTabId) ?? openPreviewTabs[0];
  const activePreviewWorkspace = activePreviewTab
    ? findWorkspaceForDocumentPath(
        snapshot.workspaces,
        activePreviewTab.path,
        activePreviewTab.workspaceId ? snapshot.workspaces.find((workspace) => workspace.id === activePreviewTab.workspaceId) : activeWorkspace
      )
    : activeWorkspace;

  const openSession = (sessionId: string) => {
    const session = sessions.find((item) => item.id === sessionId);
    if (session?.workspaceId && session.workspaceId !== snapshot.activeWorkspaceId) {
      void selectWorkspace(session.workspaceId);
    }
    setActiveSessionId(sessionId);
    setOpenSessionTabIds((current) => (current.includes(sessionId) ? current : [...current, sessionId]));
    void runWorkspaceSync({ silent: true, workspaceId: session?.workspaceId, reason: 'session-activate' });
  };

  const closeSessionTab = (sessionId: string) => {
    const sessionToClose = sessions.find((session) => session.id === sessionId);
    const fallbackId = openSessionTabIds.find((id) => id !== sessionId) ?? sessions.find((session) => session.id !== sessionId)?.id ?? '';
    setOpenSessionTabIds((current) => {
      const next = current.filter((id) => id !== sessionId);
      return next.length > 0 ? next : fallbackId ? [fallbackId] : [];
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(fallbackId);
    }
    void runWorkspaceSync({ silent: true, workspaceId: sessionToClose?.workspaceId, reason: 'session-close' });
  };

  const deleteSession = (sessionId: string) => {
    const sessionToDelete = sessions.find((session) => session.id === sessionId);
    const fallbackId = openSessionTabIds.find((id) => id !== sessionId) ?? sessions.find((session) => session.id !== sessionId)?.id ?? '';
    if (sessionToDelete?.taskId) {
      void window.splitspace?.context?.deleteByTaskId(sessionToDelete.taskId);
      setTaskContextLinks((current) => current.filter((link) => link.taskId !== sessionToDelete.taskId));
      setContextItems((current) => current.filter((item) => item.payload.taskId !== sessionToDelete.taskId && item.sourceId !== sessionToDelete.taskId));
    }
    setSessions((current) => current.filter((session) => session.id !== sessionId));
    setOpenSessionTabIds((current) => {
      const next = current.filter((id) => id !== sessionId);
      return next.length > 0 ? next : fallbackId ? [fallbackId] : [];
    });
    setActiveRunIds((current) => {
      const next = { ...current };
      delete next[sessionId];
      return next;
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(fallbackId);
    }
  };

  const closePreviewTab = (tabId: string) => {
    const fallbackId = openPreviewTabIds.find((id) => id !== tabId) ?? projectFilesTabId;
    setOpenPreviewTabIds((current) => {
      const next = current.filter((id) => id !== tabId);
      return next.length > 0 ? next : [projectFilesTabId];
    });
    if (activePreviewTabId === tabId) {
      setActivePreviewTabId(fallbackId);
    }
    if (previewAnnotationDraft?.tabId === tabId) {
      setPreviewAnnotationDraft(null);
    }
  };

  const openMarkdownResult = (result: { path?: string; title?: string; markdown?: string }, workspaceId?: string) => {
    if (!result.path) {
      return;
    }
    const owningWorkspace = findWorkspaceForDocumentPath(snapshot.workspaces, result.path, workspaceId ? snapshot.workspaces.find((workspace) => workspace.id === workspaceId) : activeWorkspace);

    const nextTab: PreviewTab = {
      id: `markdown:${result.path}`,
      workspaceId: owningWorkspace?.id,
      title: result.title ?? result.path.split('/').pop() ?? 'Markdown 文档',
      path: result.path,
      badge: 'Markdown',
      description: '本地 Markdown 文档',
      markdown: result.markdown ?? '',
      kind: 'markdown'
    };

    setOpenedMarkdownTabs((current) => {
      const existingIndex = current.findIndex((tab) => tab.id === nextTab.id);
      if (existingIndex === -1) {
        return [...current, nextTab];
      }
      const next = [...current];
      next[existingIndex] = nextTab;
      return next;
    });
    setOpenPreviewTabIds((current) => (current.includes(nextTab.id) ? current : [...current, nextTab.id]));
    setActivePreviewTabId(nextTab.id);
    setRightPanelMode('preview');
    setIsRightSidebarCollapsed(false);
  };

  const openMarkdownPath = async (documentPath: string) => {
    if (!window.splitspace) {
      return;
    }
    const result = await window.splitspace.readMarkdownDocument({ workspaceId: activePreviewWorkspace?.id ?? activeWorkspace?.id, path: documentPath });
    openMarkdownResult(result, activePreviewWorkspace?.id ?? activeWorkspace?.id);
  };

  const openProjectDirectory = (directoryPath: string, workspaceId = activePreviewWorkspace?.id ?? activeWorkspace?.id) => {
    if (workspaceId && workspaceId !== snapshot.activeWorkspaceId) {
      void selectWorkspace(workspaceId);
    }
    setProjectDirectoryPath(directoryPath);
    setOpenPreviewTabIds((current) => (current.includes(projectFilesTabId) ? current : [projectFilesTabId, ...current]));
    setActivePreviewTabId(projectFilesTabId);
    setRightPanelMode('preview');
    setIsRightSidebarCollapsed(false);
  };

  const selectProjectFileNode = (path: string, _type: 'file' | 'directory') => {
    setProjectDirectoryPath(path);
    setOpenPreviewTabIds((current) => (current.includes(projectFilesTabId) ? current : [projectFilesTabId, ...current]));
    setActivePreviewTabId(projectFilesTabId);
    setRightPanelMode('preview');
    setIsRightSidebarCollapsed(false);
  };

  const startPreviewAnnotation = (tabId: string, lineRange: { startLine: number; endLine: number }) => {
    const existingAnnotation = previewAnnotations.find(
      (annotation) =>
        annotation.tabId === tabId &&
        annotation.lineRange.startLine === lineRange.startLine &&
        annotation.lineRange.endLine === lineRange.endLine
    );
    setPreviewAnnotationDraft({
      tabId,
      annotationId: existingAnnotation?.id,
      lineRange,
      body: existingAnnotation?.body ?? ''
    });
  };

  const confirmPreviewAnnotation = () => {
    if (!previewAnnotationDraft?.body.trim()) {
      return;
    }
    if (previewAnnotationDraft.annotationId) {
      setPreviewAnnotations((current) =>
        current.map((annotation) =>
          annotation.id === previewAnnotationDraft.annotationId
            ? { ...annotation, body: previewAnnotationDraft.body.trim(), createdAt: '刚刚更新' }
            : annotation
        )
      );
      setPreviewAnnotationDraft(null);
      return;
    }
    setPreviewAnnotations((current) => [
      ...current,
      {
        id: `annotation-${Date.now()}`,
        tabId: previewAnnotationDraft.tabId,
        lineRange: previewAnnotationDraft.lineRange,
        body: previewAnnotationDraft.body.trim(),
        createdAt: '刚刚'
      }
    ]);
    setPreviewAnnotationDraft(null);
  };

  const shellStyle = {
    '--left-sidebar-width': '220px',
    '--right-sidebar-width': `${rightSidebarWidth}px`
  } as CSSProperties;

  const startRightSidebarResize = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = rightSidebarWidth;
    document.body.classList.add('is-resizing-sidebar');

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const maxWidth = getRightSidebarMaxWidth();
      const nextWidth = Math.min(maxWidth, Math.max(sidebarResizeLimits.rightMin, startWidth - delta));
      setRightSidebarWidth(nextWidth);
    };

    const handleMouseUp = () => {
      document.body.classList.remove('is-resizing-sidebar');
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const createTask = async (workspaceId = activeWorkspace?.id ?? 'workspace-splitspace') => {
    const targetWorkspace = snapshot.workspaces.find((workspace) => workspace.id === workspaceId) ?? activeWorkspace;
    const engineProfileId = targetWorkspace?.settings?.defaultRuntimeProfileId ?? activeSession?.engineProfileId ?? snapshot.engineProfiles[0]?.id ?? 'engine-codex';
    const title = `新任务 ${sessions.length + 1}`;
    const task = window.splitspace?.tasks
      ? await window.splitspace.tasks.create({
          workspaceId,
          title,
          goal: '等待用户输入任务说明。',
          runtimeProfileId: engineProfileId,
          createdBy: 'local-user',
          status: 'draft'
        })
      : null;
    if (task && window.splitspace?.context) {
      await refreshContextItems();
    }
    const newSession: UiSession = {
      id: `session-${Date.now()}`,
      workspaceId: workspaceId,
      taskId: task?.id ?? `task-local-${Date.now()}`,
      projectLabel: targetWorkspace?.name ?? 'Splitspace',
      title,
      updatedAt: '刚刚',
      status: 'idle',
      engineProfileId,
      isNewTask: true,
      messages: []
    };
    if (workspaceId !== snapshot.activeWorkspaceId) {
      void selectWorkspace(workspaceId);
    }
    setSessions((current) => [newSession, ...current]);
    setActiveSessionId(newSession.id);
    setOpenSessionTabIds((current) => [...current, newSession.id]);
    setDraft('');
  };

  const createWorkspace = async () => {
    if (!window.splitspace?.workspaces?.createFromDirectory) {
      return;
    }

    const result = await window.splitspace.workspaces.createFromDirectory();
    if (result.canceled || !result.snapshot) {
      return;
    }

    setSnapshot(result.snapshot);
    setInboxItems(result.snapshot.inboxItems ?? []);
    setContextItems(result.snapshot.contextItems ?? []);
    setTaskContextLinks(result.snapshot.taskContextLinks ?? []);
    setLocalContextLinks(result.snapshot.localContextLinks ?? []);
    setProjectDirectoryPath('');
  };

  const selectWorkspace = async (workspaceId: string) => {
    if (!window.splitspace?.workspaces?.setActive || workspaceId === snapshot.activeWorkspaceId) {
      return;
    }

    const nextSnapshot = await window.splitspace.workspaces.setActive(workspaceId);
    setSnapshot(nextSnapshot);
    setInboxItems(nextSnapshot.inboxItems ?? []);
    setContextItems(nextSnapshot.contextItems ?? []);
    setTaskContextLinks(nextSnapshot.taskContextLinks ?? []);
    setLocalContextLinks(nextSnapshot.localContextLinks ?? []);
    setProjectDirectoryPath('');
  };

  const renameWorkspace = async (workspaceId: string, name: string) => {
    if (!window.splitspace?.workspaces?.updateSettings) {
      return;
    }

    const workspace = await window.splitspace.workspaces.updateSettings({ workspaceId, name });
    if (!workspace) {
      return;
    }

    const nextSnapshot = await window.splitspace.workspaces.getSnapshot();
    setSnapshot(nextSnapshot);
    setContextItems(nextSnapshot.contextItems ?? []);
    setTaskContextLinks(nextSnapshot.taskContextLinks ?? []);
    setLocalContextLinks(nextSnapshot.localContextLinks ?? []);
    setSessions((current) => current.map((session) => (session.workspaceId === workspaceId ? { ...session, projectLabel: workspace.name } : session)));
  };

  const deleteWorkspace = async (workspaceId: string) => {
    if (!window.splitspace?.workspaces?.delete) {
      return;
    }

    const nextSnapshot = await window.splitspace.workspaces.delete(workspaceId);
    const nextSessions = sessions.filter((session) => session.workspaceId !== workspaceId);
    const fallbackSessionId = nextSessions.find((session) => session.id !== inboxSessionId)?.id ?? '';

    setSnapshot(nextSnapshot);
    setInboxItems(nextSnapshot.inboxItems ?? []);
    setContextItems(nextSnapshot.contextItems ?? []);
    setTaskContextLinks(nextSnapshot.taskContextLinks ?? []);
    setLocalContextLinks(nextSnapshot.localContextLinks ?? []);
    setSessions(nextSessions);
    setOpenSessionTabIds((current) => {
      const nextOpenIds = current.filter((id) => nextSessions.some((session) => session.id === id));
      return nextOpenIds.length > 0 || !fallbackSessionId ? nextOpenIds : [fallbackSessionId];
    });
    if (activeSessionId && !nextSessions.some((session) => session.id === activeSessionId)) {
      setActiveSessionId(fallbackSessionId);
    }
    setProjectDirectoryPath('');
  };

  const openInboxSession = () => {
    const inboxSession = createInboxSession(visibleInboxItems, activeWorkspace);
    setSessions((current) => {
      const existing = current.find((session) => session.id === inboxSessionId);
      if (existing) {
        return current.map((session) => (session.id === inboxSessionId ? mergeInboxSessionMessages(session, visibleInboxItems, activeWorkspace) : session));
      }
      return [inboxSession, ...current];
    });
    setActiveSessionId(inboxSessionId);
    setOpenSessionTabIds((current) => (current.includes(inboxSessionId) ? current : [...current, inboxSessionId]));
    setDraft('');
  };

  const markInboxItemAsRead = (inboxItemId: string) => {
    const inboxItem = inboxItems.find((item) => item.id === inboxItemId);
    if (!inboxItem || inboxItem.status !== 'unread' || readingInboxItemIdsRef.current.has(inboxItemId)) {
      return;
    }

    readingInboxItemIdsRef.current.add(inboxItemId);
    setInboxItems((current) => current.map((item) => (item.id === inboxItemId ? { ...item, status: 'read' } : item)));

    void window.splitspace?.inbox
      ?.updateStatus({ id: inboxItemId, status: 'read' })
      .then((updated) => {
        if (!updated) {
          return;
        }
        setInboxItems((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      })
      .catch((error) => {
        console.warn('Failed to mark inbox item as read.', error);
      })
      .finally(() => {
        readingInboxItemIdsRef.current.delete(inboxItemId);
      });
  };

  const refreshContextItems = async () => {
    if (!window.splitspace?.context) {
      return;
    }
    const [items, snapshotValue] = await Promise.all([
      window.splitspace.context.listItems(),
      window.splitspace.workspaces.getSnapshot()
    ]);
    setSnapshot(snapshotValue);
    setContextItems(items);
    setInboxItems(snapshotValue.inboxItems ?? []);
    setTaskContextLinks(snapshotValue.taskContextLinks ?? []);
    setLocalContextLinks(snapshotValue.localContextLinks ?? []);
  };

  const linkWorkspaceContextIntoTask = async (workspaceId?: string, taskId?: string) => {
    if (!workspaceId || !taskId || !window.splitspace?.context?.linkWorkspaceToTask) {
      return;
    }
    await window.splitspace.context.linkWorkspaceToTask({ workspaceId, taskId });
  };

  const pullAndLinkTaskContext = async (workspaceId?: string, taskId?: string) => {
    if (!workspaceId || !taskId) {
      return;
    }

    try {
      if (window.splitspace?.sync?.pullUpdates) {
        const pulled = await window.splitspace.sync.pullUpdates(workspaceId);
        if (pulled.error) {
          console.warn(`Workspace Context pull incomplete: ${pulled.error}`);
        }
      }
    } catch (error) {
      console.warn('Workspace Context pull failed before sending message.', error);
    }
    await linkWorkspaceContextIntoTask(workspaceId, taskId);
    await refreshContextItems();
  };

  const syncActiveWorkspace = () => {
    void runWorkspaceSync({ silent: false, reason: 'manual' });
  };

  async function runWorkspaceSync(options: { silent?: boolean; workspaceId?: string; reason?: string } = {}) {
    if (!window.splitspace?.sync) {
      return;
    }
    if (syncInFlightRef.current) {
      return;
    }

    const silent = options.silent ?? false;
    const targetWorkspace = options.workspaceId ? snapshot.workspaces.find((workspace) => workspace.id === options.workspaceId) : activeWorkspace;
    syncInFlightRef.current = true;
    if (!silent) {
      setIsSyncing(true);
    }
    try {
      if (!targetWorkspace?.id) {
        const bootstrapped = await window.splitspace.sync.bootstrapTeamWorkspaces();
        const snapshotValue = await window.splitspace.workspaces.getSnapshot();
        setSnapshot(snapshotValue);
        await linkWorkspaceContextIntoTask(activeSession?.workspaceId, activeSession?.taskId);
        await refreshContextItems();
        await refreshSyncStatus(snapshotValue.activeWorkspaceId || snapshotValue.workspaces[0]?.id);
        if (bootstrapped.error) {
          reportSyncMessage(`同步未完全完成：${bootstrapped.error}`, silent);
        }
        return;
      }
      const pushed = await window.splitspace.sync.pushPending(targetWorkspace.id);
      const pulled = await window.splitspace.sync.pullUpdates(targetWorkspace.id);
      await linkWorkspaceContextIntoTask(activeSession?.workspaceId === targetWorkspace.id ? targetWorkspace.id : undefined, activeSession?.taskId);
      await refreshContextItems();
      await refreshSyncStatus(targetWorkspace.id);
      const error = pushed.error ?? pulled.error;
      if (error) {
        reportSyncMessage(`同步未完全完成：${error}`, silent);
      } else if (pushed.warning ?? pulled.warning) {
        reportSyncMessage(`上下文已同步，但文件材料同步未完成：${pushed.warning ?? pulled.warning}`, silent);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知同步错误';
      if (targetWorkspace?.id) {
        await refreshSyncStatus(targetWorkspace.id);
      }
      reportSyncMessage(`同步失败：${message}`, silent);
    } finally {
      syncInFlightRef.current = false;
      if (!silent) {
        setIsSyncing(false);
      }
    }
  }

  useEffect(() => {
    if (!activeWorkspace?.id || !window.splitspace?.sync) {
      return undefined;
    }

    void runWorkspaceSync({ silent: true, workspaceId: activeWorkspace.id, reason: 'auto-start' });
    const intervalId = window.setInterval(() => {
      void runWorkspaceSync({ silent: true, workspaceId: activeWorkspace.id, reason: 'auto-interval' });
    }, workspaceSyncIntervalMs);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [activeWorkspace?.id, workspaceSyncIntervalMs]);

  useEffect(() => {
    const handleFocus = () => {
      if (activeWorkspace?.id) {
        void runWorkspaceSync({ silent: true, workspaceId: activeWorkspace.id, reason: 'window-focus' });
      }
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [activeWorkspace?.id]);

  useEffect(() => {
    const syncApi = window.splitspace?.sync;
    if (!activeWorkspace?.id || !syncApi?.waitForInboxUpdates) {
      return undefined;
    }

    let canceled = false;
    const waitLoop = async () => {
      while (!canceled) {
        try {
          const result = await syncApi.waitForInboxUpdates(activeWorkspace.id, inboxSyncIntervalMs);
          if (canceled) {
            break;
          }
          if ((result.pulled ?? 0) > 0) {
            await refreshContextItems();
            await refreshSyncStatus(activeWorkspace.id);
          }
        } catch (error) {
          if (!canceled) {
            console.warn('Inbox push wait failed.', error);
            await delayInRenderer(Math.min(inboxSyncIntervalMs, defaultSyncIntervalMs));
          }
        }
      }
    };

    void waitLoop();
    return () => {
      canceled = true;
    };
  }, [activeWorkspace?.id, inboxSyncIntervalMs]);

  const addActiveDocumentToContext = async (document: { title: string; path: string; markdown: string; kind?: string }) => {
    if (!activeSession || !activeWorkspace || !activeSession.taskId || !window.splitspace?.context) {
      window.alert('请先选择一个任务会话，再将文档加入 Context。');
      return;
    }

    try {
      const result = await window.splitspace.context.addDocumentToTask({
        workspaceId: activeWorkspace.id,
        taskId: activeSession.taskId,
        title: document.title,
        path: document.path,
        markdown: document.markdown,
        kind: document.kind ?? 'markdown',
        createdBy: 'local-user'
      });
      await refreshContextItems();
      const modeText = result.localContextLink ? '外部文档已作为 Local Context 加入当前任务。' : 'Workspace 文档已作为 Context Reference 加入当前任务。';
      window.alert(result.reusedContextItem ? `该文档已存在于 Workspace Context，已关联到当前任务。${result.localContextLink ? ' 已更新本机 Local Link。' : ''}` : modeText);
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      window.alert(`文档加入 Context 失败：${message}`);
    }
  };

  const createDecisionContextItem = async () => {
    if (!activeSession || !activeWorkspace || !activeSession.taskId || !window.splitspace?.context) {
      return;
    }

    const contributionState = getContextFormationDecision(activeWorkspace, 'decision');
    if (!contributionState) {
      window.alert('当前 Workspace 已关闭决策类 Task Context 自动沉淀。');
      return;
    }

    const decision = window.prompt('记录当前任务的一条决策：');
    if (!decision?.trim()) {
      return;
    }

    const item = await window.splitspace.context.createItem({
      workspaceId: activeWorkspace.id,
      type: 'decision',
      sourceId: activeSession.taskId,
      sourceTaskId: activeSession.taskId,
      source: 'user',
      contributionState,
      summary: `决策：${decision.trim()}`,
      payload: {
        taskId: activeSession.taskId,
        decision: decision.trim(),
        recordedBy: 'local-user'
      }
    });
    const link = await window.splitspace.context.createTaskLink({
      workspaceId: activeWorkspace.id,
      taskId: activeSession.taskId,
      contextItemId: item.id,
      relation: 'input',
      createdBy: 'local-user'
    });
    setContextItems((current) => [item, ...current.filter((contextItem) => contextItem.id !== item.id)]);
    setTaskContextLinks((current) => [link, ...current.filter((candidate) => candidate.id !== link.id)]);
  };

  const removeContextItem = async (contextItem: ContextItem, scope: 'task' | 'all' = 'task') => {
    if (!window.splitspace?.context) {
      return;
    }

    const activeLink = scope === 'task' && activeSession?.taskId
      ? taskContextLinks.find(
          (link) => !link.deletedAt && link.workspaceId === contextItem.workspaceId && link.taskId === activeSession.taskId && link.contextItemId === contextItem.id
        )
      : null;
    const confirmed = window.confirm(activeLink ? '从当前 Task 移除该 Context 引用？Workspace ContextItem 会保留。' : '从 Workspace Context 删除该记录？外部文件本身不会删除，但本地镜像会同步清理。');
    if (!confirmed) {
      return;
    }

    if (activeLink && activeSession?.taskId) {
      const deletedLink = await window.splitspace.context.deleteTaskLink({ workspaceId: contextItem.workspaceId, taskId: activeSession.taskId, linkId: activeLink.id });
      if (deletedLink) {
        setTaskContextLinks((current) => current.map((link) => (link.id === deletedLink.id ? deletedLink : link)));
      }
      return;
    }

    if (await window.splitspace.context.deleteItem(contextItem.id)) {
      setContextItems((current) => current.filter((item) => item.id !== contextItem.id));
      setTaskContextLinks((current) => current.filter((link) => link.contextItemId !== contextItem.id));
      setLocalContextLinks((current) => current.filter((link) => link.contextItemId !== contextItem.id));
    }
  };

  const sendMessage = async (event: FormEvent) => {
    event.preventDefault();
    const prompt = draft.trim();
    if (!prompt || !activeSession || activeSessionRunId) {
      return;
    }

    const userMessage: UiMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      status: 'complete',
      content: prompt
    };
    const runId = globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}`;
    const assistantMessage: UiMessage = {
      id: runId,
      role: 'assistant',
      status: 'streaming',
      content: ''
    };
    const shouldUsePromptAsTitle = Boolean(activeSession.isNewTask && activeSession.messages.length === 0);
    const nextSessionTitle = shouldUsePromptAsTitle ? createTaskTitleFromPrompt(prompt) : activeSession.title;
    const sessionWorkspace = snapshot.workspaces.find((workspace) => workspace.id === activeSession.workspaceId) ?? activeWorkspace;
    const runtimeProfileId = activeSession.engineProfileId ?? sessionWorkspace?.settings?.defaultRuntimeProfileId ?? snapshot.engineProfiles[0]?.id ?? 'engine-codex';

    if (activeSession.kind === 'inbox') {
      const targetInboxItem = selectInboxConversationItem(visibleInboxItems);
      const agentMessage: UiMessage = {
        id: `inbox-agent-${Date.now()}`,
        role: 'assistant',
        status: targetInboxItem ? 'streaming' : 'complete',
        content: targetInboxItem ? '正在请求 Server Agent…' : '当前 Workspace 暂无可对话的 Inbox Item。请先在 Admin 页面生成 Context Pack、风险提醒或 QA 推送，然后同步到桌面端。'
      };

      setDraft('');
      setSessions((current) =>
        current.map((session) =>
          session.id === activeSession.id
            ? {
                ...session,
                updatedAt: '刚刚',
                messages: [...session.messages, userMessage, agentMessage]
              }
            : session
        )
      );

      if (!targetInboxItem) {
        return;
      }

      if (!window.splitspace?.inbox?.reply) {
        setSessions((current) =>
          current.map((session) =>
            session.id === activeSession.id
              ? {
                  ...session,
                  status: 'error',
                  messages: session.messages.map((item) =>
                    item.id === agentMessage.id
                      ? { ...item, role: 'error', status: 'error', content: 'Server Agent 回复接口不可用。' }
                      : item
                  )
                }
              : session
          )
        );
        return;
      }

      try {
        const result = await window.splitspace.inbox.reply({
          workspaceId: targetInboxItem.workspaceId,
          inboxItemId: targetInboxItem.id,
          body: prompt
        });
        if (result.item) {
          setInboxItems((current) => [result.item!, ...current.filter((item) => item.id !== result.item?.id)]);
        }
        const replyContent = result.agentReply?.body ?? result.answer ?? 'Server Agent 暂时没有返回内容。';
        setSessions((current) =>
          current.map((session) =>
            session.id === activeSession.id
              ? {
                  ...session,
                  updatedAt: '刚刚',
                  messages: session.messages.map((message) => (message.id === agentMessage.id ? { ...message, status: 'complete', content: replyContent } : message))
                }
              : session
          )
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : '未知错误';
        setSessions((current) =>
          current.map((session) =>
            session.id === activeSession.id
              ? {
                  ...session,
                  status: 'error',
                  messages: session.messages.map((item) =>
                    item.id === agentMessage.id
                      ? { ...item, role: 'error', status: 'error', content: `Server Agent 调用失败：${message}` }
                      : item
                  )
                }
              : session
          )
        );
      }
      return;
    }

    let taskId = activeSession.taskId;
    if (window.splitspace?.tasks) {
      if (taskId) {
        await window.splitspace.tasks.update({ id: taskId, title: nextSessionTitle, goal: prompt, status: 'running', runtimeProfileId });
      } else {
        const task = await window.splitspace.tasks.create({
          workspaceId: activeSession.workspaceId,
          title: nextSessionTitle,
          goal: prompt,
          runtimeProfileId,
          createdBy: 'local-user',
          status: 'running'
        });
        taskId = task.id;
        await refreshContextItems();
      }
    }

    taskId = taskId ?? `task-local-${Date.now()}`;
    await pullAndLinkTaskContext(activeSession.workspaceId, taskId);

    setDraft('');
    setSessions((current) =>
      current.map((session) =>
        session.id === activeSession.id
          ? {
              ...session,
              taskId,
              title: nextSessionTitle,
              status: 'running',
              updatedAt: '刚刚',
              messages: [...session.messages, userMessage, assistantMessage]
            }
          : session
      )
    );

    try {
      const response = await window.splitspace?.sendClaudeMessage({
        runId,
        claudeSessionId: activeSession.claudeSessionId,
        continueSession: Boolean(activeSession.claudeSessionId),
        permissionMode: 'acceptEdits',
        taskId,
        prompt,
        workspacePath: sessionWorkspace?.rootPath ?? '/Users/crio/Documents/GitHub/Splitspace',
        sessionTitle: nextSessionTitle,
        history: toClaudeHistory(activeSession.messages)
      });

      if (!response) {
        throw new Error('Splitspace preload API is unavailable.');
      }

      setActiveRunIds((current) => ({ ...current, [activeSession.id]: response.runId }));
      setSessions((current) =>
        current.map((session) =>
          session.id === activeSession.id
            ? {
                ...session,
                activeTaskRunId: response.taskRunId,
                messages: session.messages.map((message) => (message.id === assistantMessage.id ? { ...message, taskRunId: response.taskRunId } : message))
              }
            : session
        )
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Claude Code 调用失败。';
      setActiveRunIds((current) => {
        const next = { ...current };
        delete next[activeSession.id];
        return next;
      });
      setSessions((current) =>
        current.map((session) =>
          session.id === activeSession.id
            ? {
                ...session,
                status: 'error',
                messages: session.messages.map((item) =>
                  item.id === assistantMessage.id ? { ...item, role: 'error', status: 'error', content: message } : item
                )
              }
            : session
        )
      );
    }
  };

  return (
    <main
      className={`splitspace-shell ${isNewTaskEmpty ? 'new-task-shell' : ''} ${isLeftSidebarCollapsed ? 'left-collapsed' : ''} ${
        isRightSidebarCollapsed ? 'right-collapsed' : ''
      } ${isRightSidebarMaximized ? 'right-maximized' : ''}`}
      style={shellStyle}
    >
      <TitleBar
        activeSessionId={activeSession?.id ?? ''}
        sessionTabs={openSessionTabs}
        engineProfiles={snapshot.engineProfiles}
        previewTabs={openPreviewTabs}
        activePreviewTabId={activePreviewTab?.id ?? ''}
        isLeftSidebarCollapsed={isLeftSidebarCollapsed}
        isRightSidebarCollapsed={isRightSidebarCollapsed}
        isRightSidebarMaximized={isRightSidebarMaximized}
        rightPanelMode={rightPanelMode}
        onSelectSessionTab={openSession}
        onCloseSessionTab={closeSessionTab}
        onCreateSessionTab={createTask}
        onSelectPreviewTab={setActivePreviewTabId}
        onClosePreviewTab={closePreviewTab}
        onToggleLeftSidebar={() => setIsLeftSidebarCollapsed((collapsed) => !collapsed)}
        onToggleRightSidebar={() => {
          setIsRightSidebarMaximized(false);
          setIsRightSidebarCollapsed((collapsed) => !collapsed);
        }}
        onToggleRightSidebarMaximized={() => setIsRightSidebarMaximized((maximized) => !maximized)}
        onSelectRightPanelMode={setRightPanelMode}
      />
      {!isLeftSidebarCollapsed && (
        <LeftNavigation
          activeWorkspace={activeWorkspace}
          workspaces={snapshot.workspaces}
          activeWorkspaceId={snapshot.activeWorkspaceId}
          sessions={filteredSessions}
          activeSessionId={activeSession?.id ?? ''}
          searchOpen={searchOpen}
          unreadInboxCount={unreadInboxCount}
          query={query}
          onQueryChange={setQuery}
          onCreateTask={createTask}
          onOpenInboxSession={openInboxSession}
          onToggleSearch={() => setSearchOpen((open) => !open)}
          onCreateWorkspace={createWorkspace}
          onSelectWorkspace={selectWorkspace}
          onRenameWorkspace={renameWorkspace}
          onDeleteWorkspace={deleteWorkspace}
          onSelectSession={openSession}
          onDeleteSession={deleteSession}
          syncStatus={syncStatus}
          isSyncing={isSyncing}
          onSyncWorkspace={syncActiveWorkspace}
        />
      )}
      <WorkspacePanel
        activeSession={activeSession}
        taskContextItems={activeContextItems}
        workspaceContextItems={workspaceContextItems}
        localContextLinks={localContextLinks}
        draft={draft}
        isRunning={Boolean(activeSessionRunId)}
        onCreateDecision={createDecisionContextItem}
        onRemoveContextItem={removeContextItem}
        onMarkInboxItemRead={markInboxItemAsRead}
        onDraftChange={setDraft}
        onSubmit={sendMessage}
      />
      {!isRightSidebarCollapsed && !isRightSidebarMaximized && (
        <div
          className="sidebar-resize-handle right-sidebar-resize-handle"
          role="separator"
          aria-label="Resize right sidebar"
          aria-orientation="vertical"
          onMouseDown={startRightSidebarResize}
        />
      )}
      {!isRightSidebarCollapsed && rightPanelMode === 'terminal' && <TerminalSidebar activeWorkspace={activeWorkspace} />}
      {!isRightSidebarCollapsed && rightPanelMode === 'preview' && activePreviewTab && (
        <DocumentWorkspace
          tab={activePreviewTab}
          workspace={activePreviewWorkspace}
          fileNodes={snapshot.fileNodes}
          annotations={previewAnnotations.filter((annotation) => annotation.tabId === activePreviewTab.id)}
          annotationDraft={previewAnnotationDraft?.tabId === activePreviewTab.id ? previewAnnotationDraft : null}
          onStartAnnotation={startPreviewAnnotation}
          onDraftChange={(body) => setPreviewAnnotationDraft((draft) => (draft ? { ...draft, body } : draft))}
          onCancelDraft={() => setPreviewAnnotationDraft(null)}
          onConfirmDraft={confirmPreviewAnnotation}
          onRemoveAnnotation={(annotationId) => setPreviewAnnotations((current) => current.filter((annotation) => annotation.id !== annotationId))}
          onOpenDirectory={(directoryPath) => openProjectDirectory(directoryPath, activePreviewWorkspace?.id)}
          onOpenFile={(filePath) => openMarkdownPath(filePath)}
          onSelectFileNode={selectProjectFileNode}
          onAddToContext={addActiveDocumentToContext}
        />
      )}
    </main>
  );
}

function mapSessions(sourceSessions: Session[]): UiSession[] {
  return sourceSessions.map((session) => ({
    id: session.id,
    workspaceId: session.workspaceId,
    projectLabel: undefined,
    engineProfileId: session.engineProfileId,
    title: session.title,
    updatedAt: session.updatedAt,
    status: session.status,
    messages: session.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      status: message.status,
      taskRunId: message.taskRunId
    }))
  }));
}

async function readPersistedSessions(): Promise<SessionPersistenceState | null> {
  try {
    const storedState = window.splitspace ? await window.splitspace.getSessionState() : readLocalSessionState();
    return normalizePersistedSessionState(storedState);
  } catch {
    return normalizePersistedSessionState(readLocalSessionState());
  }
}

async function writePersistedSessions(state: SessionPersistenceState) {
  try {
    if (window.splitspace) {
      await window.splitspace.saveSessionState(state);
      return;
    }
    writeLocalSessionState(state);
  } catch {
    writeLocalSessionState(state);
  }
}

function readLocalSessionState(): Partial<PersistedSessionState> | null {
  try {
    const rawValue = window.localStorage.getItem(sessionPersistenceKey);
    return rawValue ? (JSON.parse(rawValue) as Partial<PersistedSessionState>) : null;
  } catch {
    return null;
  }
}

function writeLocalSessionState(state: SessionPersistenceState) {
  try {
    window.localStorage.setItem(sessionPersistenceKey, JSON.stringify(state));
  } catch {
    // Ignore quota or private-mode failures; runtime state remains available in memory.
  }
}

function readPersistedPreviewState(): PreviewPersistenceState | null {
  try {
    const rawValue = window.localStorage.getItem(previewPersistenceKey);
    const parsed = rawValue ? (JSON.parse(rawValue) as Partial<PreviewPersistenceState>) : null;
    if (!parsed || parsed.version !== 1) {
      return null;
    }
    return {
      version: 1,
      projectDirectoryPath: typeof parsed.projectDirectoryPath === 'string' ? parsed.projectDirectoryPath : '',
      openDocuments: Array.isArray(parsed.openDocuments)
        ? parsed.openDocuments.filter(
            (document): document is { id: string; path: string; title: string; workspaceId?: string } =>
              typeof document?.id === 'string' && typeof document.path === 'string' && typeof document.title === 'string'
          )
        : [],
      openPreviewTabIds: Array.isArray(parsed.openPreviewTabIds) ? parsed.openPreviewTabIds.filter((id): id is string => typeof id === 'string') : [],
      activePreviewTabId: typeof parsed.activePreviewTabId === 'string' ? parsed.activePreviewTabId : projectFilesTabId,
      rightPanelMode: parsed.rightPanelMode === 'terminal' ? 'terminal' : 'preview',
      isRightSidebarCollapsed: Boolean(parsed.isRightSidebarCollapsed),
      isRightSidebarMaximized: Boolean(parsed.isRightSidebarMaximized),
      rightSidebarWidth: typeof parsed.rightSidebarWidth === 'number' ? parsed.rightSidebarWidth : 520
    };
  } catch {
    return null;
  }
}

function writePersistedPreviewState(state: PreviewPersistenceState) {
  try {
    window.localStorage.setItem(previewPersistenceKey, JSON.stringify(state));
  } catch {
    // Ignore quota or private-mode failures; runtime state remains available in memory.
  }
}

async function restorePreviewDocuments(documents: PreviewPersistenceState['openDocuments']): Promise<PreviewTab[]> {
  const restoredDocuments = await Promise.all(
    documents.map(async (document) => {
      try {
        const result = await window.splitspace?.readMarkdownDocument({ workspaceId: document.workspaceId, path: document.path });
        return {
          id: document.id,
          workspaceId: document.workspaceId,
          title: result?.title ?? document.title,
          path: result?.path ?? document.path,
          badge: 'Markdown',
          description: '本地 Markdown 文档',
          markdown: result?.markdown ?? ''
        } satisfies PreviewTab;
      } catch {
        return {
          id: document.id,
          workspaceId: document.workspaceId,
          title: document.title,
          path: document.path,
          badge: 'Markdown',
          description: '本地 Markdown 文档',
          markdown: `# 无法重新打开文档\n\n${document.path}`
        } satisfies PreviewTab;
      }
    })
  );
  return restoredDocuments;
}

function normalizeOpenPreviewTabs(openIds: string[], availableTabs: Set<string>, activePreviewTabId: string) {
  const normalized = openIds.filter((id, index, source) => availableTabs.has(id) && source.indexOf(id) === index);
  if (activePreviewTabId && availableTabs.has(activePreviewTabId) && !normalized.includes(activePreviewTabId)) {
    normalized.unshift(activePreviewTabId);
  }
  return normalized.length > 0 ? normalized : [projectFilesTabId];
}

function normalizePersistedSessionState(parsed: Partial<PersistedSessionState> | null): SessionPersistenceState | null {
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.sessions)) {
    return null;
  }
  const sessions = parsed.sessions.filter(isPersistedUiSession).map((session) => ({
    ...session,
    workspaceId: session.workspaceId ?? resolveWorkspaceIdFromLabel(session.projectLabel),
    taskId: typeof session.taskId === 'string' ? session.taskId : undefined,
    activeTaskRunId: typeof session.activeTaskRunId === 'string' ? session.activeTaskRunId : undefined,
    projectLabel: session.projectLabel ?? 'Splitspace',
    engineProfileId: session.engineProfileId ?? 'engine-codex',
    status: session.status === 'running' ? 'idle' : session.status,
    messages: session.messages.map((message) => (message.status === 'streaming' ? { ...message, status: 'error' as const } : message))
  }));
  return {
    version: 1,
    sessions,
    activeSessionId: typeof parsed.activeSessionId === 'string' ? parsed.activeSessionId : '',
    openSessionTabIds: Array.isArray(parsed.openSessionTabIds) ? parsed.openSessionTabIds.filter((id): id is string => typeof id === 'string') : []
  };
}

function resolveWorkspaceDocumentPath(workspace: Workspace | undefined, documentPath: string) {
  if (!workspace || documentPath.startsWith('/')) {
    return documentPath;
  }
  return `${workspace.rootPath.replace(/\/$/, '')}/${documentPath.replace(/^\//, '')}`;
}

function findWorkspaceForDocumentPath(workspaces: Workspace[], documentPath: string, fallback?: Workspace) {
  const normalizedPath = documentPath.replace(/\/+$|^\.\//g, '');
  if (!normalizedPath.startsWith('/')) {
    return fallback;
  }
  return workspaces.find((workspace) => isPathInsideOrEqual(workspace.rootPath, normalizedPath));
}

function isPathInsideOrEqual(rootPath: string, targetPath: string) {
  const normalizedRoot = rootPath.replace(/\/$/, '');
  return targetPath === normalizedRoot || targetPath.startsWith(`${normalizedRoot}/`);
}

function mergePersistedSessions(snapshotSessions: UiSession[], persistedSessions: UiSession[]) {
  const merged = persistedSessions.filter((session) => session.id !== inboxSessionId && session.kind !== 'inbox');
  const seenIds = new Set(merged.map((session) => session.id));
  for (const session of snapshotSessions) {
    if (!seenIds.has(session.id)) {
      merged.push(session);
    }
  }
  return merged;
}

function normalizeOpenSessionTabs(openIds: string[], sessions: UiSession[], activeSessionId: string) {
  const validIds = new Set(sessions.map((session) => session.id));
  const normalized = openIds.filter((id, index, source) => validIds.has(id) && source.indexOf(id) === index);
  if (activeSessionId && validIds.has(activeSessionId) && !normalized.includes(activeSessionId)) {
    normalized.unshift(activeSessionId);
  }
  if (normalized.length > 0) {
    return normalized;
  }
  return sessions.slice(0, 2).map((session) => session.id);
}

function isPersistedUiSession(value: unknown): value is UiSession {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const session = value as Partial<UiSession>;
  return (
    typeof session.id === 'string' &&
    typeof session.title === 'string' &&
    typeof session.updatedAt === 'string' &&
    typeof session.status === 'string' &&
    Array.isArray(session.messages) &&
    session.messages.every(isPersistedUiMessage)
  );
}

function isPersistedUiMessage(value: unknown): value is UiMessage {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const message = value as Partial<UiMessage>;
  return typeof message.id === 'string' && typeof message.role === 'string' && typeof message.status === 'string' && typeof message.content === 'string';
}

function appendClaudeEventBlock(message: UiMessage, event: { type: string; text?: string; toolId?: string; toolName?: string }): UiMessage {
  const blocks = [...(message.blocks ?? [])];
  const text = event.text ?? '';

  if (event.type === 'chunk') {
    const last = blocks.at(-1);
    if (last?.type === 'text') {
      blocks[blocks.length - 1] = { ...last, content: last.content + text };
    } else if (text) {
      blocks.push({ id: `text-${blocks.length}-${Date.now()}`, type: 'text', content: text });
    }
  }

  if (event.type === 'status' && text) {
    const normalized = text.replace(/^>\s*/gm, '').trim();
    if (!blocks.some((block) => block.type === 'status' && block.content === normalized)) {
      blocks.push({ id: `status-${blocks.length}-${Date.now()}`, type: 'status', content: normalized });
    }
  }

  if (event.type === 'tool_started') {
    blocks.push({
      id: event.toolId ?? `tool-${blocks.length}-${Date.now()}`,
      type: 'tool',
      toolId: event.toolId,
      toolName: event.toolName ?? 'Tool',
      status: 'running',
      content: text.replace(/^>\s*/gm, '').trim() || '正在调用工具'
    });
  }

  if (event.type === 'tool_completed') {
    const index = event.toolId ? blocks.findIndex((block) => block.type === 'tool' && block.toolId === event.toolId) : -1;
    if (index >= 0) {
      const block = blocks[index];
      if (block.type === 'tool') {
        blocks[index] = { ...block, status: 'complete', content: text.replace(/^>\s*/gm, '').trim() || '工具调用完成' };
      }
    } else {
      blocks.push({
        id: event.toolId ?? `tool-${blocks.length}-${Date.now()}`,
        type: 'tool',
        toolId: event.toolId,
        toolName: event.toolName ?? 'Tool',
        status: 'complete',
        content: text.replace(/^>\s*/gm, '').trim() || '工具调用完成'
      });
    }
  }

  return {
    ...message,
    content: event.type === 'chunk' ? message.content + text : message.content,
    blocks,
    status: 'streaming'
  };
}

function toClaudeHistory(messages: UiMessage[]): ClaudeChatMessage[] {
  return messages
    .filter((message) => message.role === 'user' || message.role === 'assistant' || message.role === 'system')
    .map((message) => ({ role: message.role as ClaudeChatMessage['role'], content: message.content }));
}

function buildPreviewTabs(documentPreview: string): PreviewTab[] {
  return [
    {
      id: 'agents',
      title: 'AGENTS.md',
      path: 'AGENTS.md',
      badge: 'Project instruction',
      description: 'Follow repository rules before editing source, docs, or generated prototype assets.',
      markdown: documentPreview
    },
    {
      id: 'architecture',
      title: 'splitspace-system-architecture.md',
      path: 'docs/architecture/splitspace-system-architecture.md',
      badge: 'Architecture',
      description: 'Electron process boundaries, preload bridge, domain model, storage, and security constraints.',
      markdown: `# Splitspace System Architecture\n\n## Purpose\n\nDefines the Electron architecture for Splitspace, including Renderer, Main, Preload, and shared domain boundaries.\n\n## Key constraints\n\n- Renderer never reads local files directly.\n- Main owns workspace path validation and process execution.\n- Preload exposes a typed \`window.splitspace\` bridge.\n- Claude Code runs as a local CLI process and streams normalized events back to the UI.`
    },
    {
      id: 'mvp',
      title: 'splitspace-mvp-functional-inventory.md',
      path: 'docs/architecture/splitspace-mvp-functional-inventory.md',
      badge: 'MVP scope',
      description: 'Phase 1 scope, acceptance framing, page inventory, and feature priorities.',
      markdown: `# Splitspace MVP Functional Inventory\n\n## Phase 1 focus\n\nDeliver an AI-native project space for personal developers and small teams.\n\n## Core surfaces\n\n- Workspace and session navigation.\n- Composer-driven Claude Code interaction.\n- Markdown preview and project file context.\n- Safe local workspace boundaries.`
    }
  ];
}

function createTaskTitleFromPrompt(prompt: string) {
  const normalized = prompt
    .replace(/^\/[\w-]+\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim();
  const fallback = normalized || prompt.trim() || '新任务';
  return fallback.length > 28 ? `${fallback.slice(0, 28)}…` : fallback;
}

function formatSessionUpdatedAt(value: string) {
  const normalized = value.trim();
  const lower = normalized.toLowerCase();
  if (lower === 'now' || normalized === '刚刚') {
    return '刚刚';
  }
  if (lower === 'today') {
    return '今天';
  }
  if (lower === 'yesterday') {
    return '昨天';
  }
  return normalized.replace(/^jun\s+/i, '6/').replace(/^jul\s+/i, '7/');
}

function getSessionProviderIcon(session: UiSession, engineProfiles: EngineProfile[]) {
  const profile = engineProfiles.find((engineProfile) => engineProfile.id === session.engineProfileId);
  return {
    src: claudeLogo,
    label: profile?.displayName ?? profile?.provider ?? 'Claude Code'
  };
}

function getInboxTypeLabel(item: InboxItem) {
  const labels: Record<InboxItem['type'], string> = {
    summary: '摘要',
    risk: '风险',
    pending_decision: '待决',
    mention: '提及',
    task_update: '任务',
    qa: '问答'
  };

  return labels[item.type];
}

function createInboxPushMessages(items: InboxItem[]): UiMessage[] {
  const intro: UiMessage = {
    id: 'inbox-intro',
    role: 'system',
    status: 'complete',
    content: '这里是收件箱会话。Server 端 Pi Agent 会把团队共享 Context 中的摘要、风险和待决事项持续推送到这里。你可以直接在下方 Composer 里追问这些团队信息。'
  };

  if (items.length === 0) {
    return [
      intro,
      {
        id: 'inbox-empty',
        role: 'assistant',
        status: 'complete',
        content: '目前还没有新的团队推送。后续 Server 端 Pi Agent 产生摘要、风险或待决事项后，会进入这个会话。'
      }
    ];
  }

  return [
    intro,
    ...items.map((item) => ({
      id: `inbox-push-${item.id}`,
      role: 'assistant' as const,
      status: 'complete' as const,
      inboxItemId: item.id,
      content: `**${getInboxTypeLabel(item)}｜${item.title}**\n\n${item.summary}\n\n> priority: ${item.priority} · status: ${item.status}`
    }))
  ];
}

function createInboxSession(items: InboxItem[], workspace?: Workspace): UiSession {
  return {
    id: inboxSessionId,
    workspaceId: workspace?.id ?? items[0]?.workspaceId ?? 'workspace-splitspace',
    projectLabel: workspace?.name ?? 'Splitspace',
    kind: 'inbox',
    engineProfileId: 'server-pi-agent',
    title: '收件箱 · Pi Agent',
    updatedAt: '刚刚',
    status: 'idle',
    messages: createInboxPushMessages(items)
  };
}

function mergeInboxSessionMessages(session: UiSession, items: InboxItem[], workspace?: Workspace): UiSession {
  const generatedMessages = createInboxPushMessages(items);
  const userConversationMessages = session.messages.filter((message) => !isInboxGeneratedMessage(message));
  return {
    ...session,
    workspaceId: workspace?.id ?? session.workspaceId,
    projectLabel: workspace?.name ?? session.projectLabel,
    updatedAt: items[0]?.updatedAt ?? items[0]?.createdAt ?? session.updatedAt,
    messages: [...generatedMessages, ...userConversationMessages]
  };
}

function isInboxGeneratedMessage(message: UiMessage) {
  return message.id === 'inbox-intro' || message.id === 'inbox-empty' || message.id.startsWith('inbox-push-');
}

function areMessagesEqual(left: UiMessage[], right: UiMessage[]) {
  if (left.length !== right.length) return false;
  return left.every((message, index) => {
    const other = right[index];
    return other && message.id === other.id && message.content === other.content && message.status === other.status && message.role === other.role;
  });
}

function selectInboxConversationItem(items: InboxItem[]) {
  const openItems = items.filter((item) => item.status !== 'dismissed' && item.status !== 'resolved');
  const candidates = openItems.length > 0 ? openItems : items;
  return [...candidates].sort((left, right) => (right.updatedAt ?? right.createdAt).localeCompare(left.updatedAt ?? left.createdAt))[0] ?? null;
}

function createInboxAgentReply(prompt: string, items: InboxItem[]) {
  const unreadItems = items.filter((item) => item.status === 'unread');
  const focusItems = unreadItems.length > 0 ? unreadItems : items;
  const itemSummary = focusItems.length > 0
    ? focusItems.slice(0, 3).map((item) => `- ${getInboxTypeLabel(item)}：${item.title}`).join('\n')
    : '- 暂无新的团队推送';

  return `我是 Server 端 Pi Agent。你刚才问的是：${prompt}\n\n我会基于当前收件箱里的团队推送来回答。当前可参考的信息有：\n${itemSummary}\n\n后续接入 Server 后，这里会基于真实 Workspace Context、团队任务、决策和摘要进行回答。`;
}

function TitleBar({
  activeSessionId,
  sessionTabs,
  engineProfiles,
  previewTabs,
  activePreviewTabId,
  isLeftSidebarCollapsed,
  isRightSidebarCollapsed,
  isRightSidebarMaximized,
  rightPanelMode,
  onSelectSessionTab,
  onCloseSessionTab,
  onCreateSessionTab,
  onSelectPreviewTab,
  onClosePreviewTab,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onToggleRightSidebarMaximized,
  onSelectRightPanelMode
}: {
  activeSessionId: string;
  sessionTabs: UiSession[];
  engineProfiles: EngineProfile[];
  previewTabs: PreviewTab[];
  activePreviewTabId: string;
  isLeftSidebarCollapsed: boolean;
  isRightSidebarCollapsed: boolean;
  isRightSidebarMaximized: boolean;
  rightPanelMode: RightPanelMode;
  onSelectSessionTab: (sessionId: string) => void;
  onCloseSessionTab: (sessionId: string) => void;
  onCreateSessionTab: () => void;
  onSelectPreviewTab: (tabId: string) => void;
  onClosePreviewTab: (tabId: string) => void;
  onToggleLeftSidebar: () => void;
  onToggleRightSidebar: () => void;
  onToggleRightSidebarMaximized: () => void;
  onSelectRightPanelMode: (mode: RightPanelMode) => void;
}) {
  return (
    <header className="topbar">
      <button
        className="toolbar-button sidebar-toggle"
        aria-label={isLeftSidebarCollapsed ? 'Show left sidebar' : 'Hide left sidebar'}
        type="button"
        onClick={onToggleLeftSidebar}
      >
        {isLeftSidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
      </button>
      <nav className="tab-strip" aria-label="Conversation tabs">
        {sessionTabs.map((tab) => {
          const providerIcon = getSessionProviderIcon(tab, engineProfiles);
          return (
            <button
              className={`conversation-tab ${tab.id === activeSessionId ? 'active' : ''} ${tab.status === 'running' ? 'running' : ''}`}
              key={tab.id}
              type="button"
              onClick={() => onSelectSessionTab(tab.id)}
              onDoubleClick={() => onCloseSessionTab(tab.id)}
            >
              {tab.status === 'running' ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <img className="tab-provider-icon" src={providerIcon.src} alt={providerIcon.label} />
              )}
              <span>{tab.title}</span>
              <span className="tab-status-dot" aria-hidden="true" />
              <span
                className="tab-close"
                role="button"
                tabIndex={0}
                aria-label={`Close ${tab.title}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onCloseSessionTab(tab.id);
                }}
                onDoubleClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    event.stopPropagation();
                    onCloseSessionTab(tab.id);
                  }
                }}
              >
                <X size={11} />
              </span>
            </button>
          );
        })}
        <button className="toolbar-button" aria-label="New conversation tab" type="button" onClick={onCreateSessionTab}>
          <Plus size={15} />
        </button>
      </nav>
      <div className="preview-topbar-region">
        {!isRightSidebarCollapsed && rightPanelMode === 'preview' && (
          <DocumentTabs
            tabs={previewTabs}
            activeTabId={activePreviewTabId}
            onSelectTab={onSelectPreviewTab}
            onCloseTab={onClosePreviewTab}
          />
        )}
        {!isRightSidebarCollapsed && rightPanelMode === 'terminal' && (
          <nav className="terminal-tab-strip" aria-label="Terminal tabs">
            <button className="terminal-tab active" type="button">
              <SquareTerminal size={13} />
              <span>Splitspace Terminal</span>
            </button>
          </nav>
        )}
        <div className="topbar-actions">
          {!isRightSidebarCollapsed && (
            <>
              <button
                className="toolbar-button"
                type="button"
                aria-label={isRightSidebarMaximized ? 'Restore right sidebar' : 'Maximize right sidebar'}
                onClick={onToggleRightSidebarMaximized}
              >
                {isRightSidebarMaximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button
                className={`toolbar-button ${rightPanelMode === 'terminal' ? 'active' : ''}`}
                type="button"
                aria-label="Show terminal panel"
                onClick={() => onSelectRightPanelMode('terminal')}
              >
                <SquareTerminal size={15} />
              </button>
              <button
                className={`toolbar-button ${rightPanelMode === 'preview' ? 'active' : ''}`}
                type="button"
                aria-label="Show markdown preview panel"
                onClick={() => onSelectRightPanelMode('preview')}
              >
                <FileCode2 size={15} />
              </button>
            </>
          )}
          <button
            className="toolbar-button right-sidebar-toggle"
            type="button"
            aria-label={isRightSidebarCollapsed ? 'Show right sidebar' : 'Hide right sidebar'}
            onClick={onToggleRightSidebar}
          >
            {isRightSidebarCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
          </button>
        </div>
      </div>
    </header>
  );
}

function LeftNavigation({
  activeWorkspace,
  workspaces,
  activeWorkspaceId,
  sessions,
  activeSessionId,
  searchOpen,
  unreadInboxCount,
  query,
  onQueryChange,
  onCreateTask,
  onOpenInboxSession,
  onToggleSearch,
  onCreateWorkspace,
  onSelectWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onSelectSession,
  onDeleteSession,
  syncStatus,
  isSyncing,
  onSyncWorkspace
}: {
  activeWorkspace?: Workspace;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  sessions: UiSession[];
  activeSessionId: string;
  searchOpen: boolean;
  unreadInboxCount: number;
  query: string;
  onQueryChange: (query: string) => void;
  onCreateTask: (workspaceId?: string) => void;
  onOpenInboxSession: () => void;
  onToggleSearch: () => void;
  onCreateWorkspace: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onRenameWorkspace: (workspaceId: string, name: string) => void;
  onDeleteWorkspace: (workspaceId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  syncStatus: SyncStatus | null;
  isSyncing: boolean;
  onSyncWorkspace: () => void;
}) {
  const [expandedWorkspaces, setExpandedWorkspaces] = useState<Set<string>>(() => new Set(['workspace-splitspace']));
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string>('');
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState('');

  const toggleWorkspace = (workspaceId: string) => {
    onSelectWorkspace(workspaceId);
    setExpandedWorkspaces((current) => {
      const next = new Set(current);
      if (next.has(workspaceId)) {
        next.delete(workspaceId);
      } else {
        next.add(workspaceId);
      }
      return next;
    });
  };

  const sessionsByWorkspace = (workspaceId: string) => sessions.filter((session) => session.workspaceId === workspaceId);
  const activeSessionWorkspaceId = sessions.find((session) => session.id === activeSessionId)?.workspaceId ?? activeWorkspaceId;

  const confirmDeleteSession = (session: UiSession) => {
    if (window.confirm(`删除任务会话「${session.title}」？`)) {
      onDeleteSession(session.id);
    }
  };

  const startEditingWorkspace = (workspace: Workspace) => {
    setEditingWorkspaceId(workspace.id);
    setWorkspaceNameDraft(workspace.name);
  };

  const cancelEditingWorkspace = () => {
    setEditingWorkspaceId('');
    setWorkspaceNameDraft('');
  };

  const submitWorkspaceName = (workspace: Workspace) => {
    const name = workspaceNameDraft.trim();
    if (!name || name === workspace.name) {
      cancelEditingWorkspace();
      return;
    }
    onRenameWorkspace(workspace.id, name);
    cancelEditingWorkspace();
  };

  const confirmDeleteWorkspace = (workspace: Workspace) => {
    if (workspaces.length <= 1) {
      window.alert('至少需要保留一个 Workspace。');
      return;
    }

    const confirmed = window.confirm(
      [
        `确认从 Splitspace 中删除 Workspace「${workspace.name}」？`,
        '',
        '本操作不会删除本地文件或本地目录。',
        `本地目录仍会保留：${workspace.rootPath}`,
        '',
        '本操作会从 Splitspace 中删除该 Workspace 下的任务会话，以及与这些任务关联的上下文信息。',
        '',
        '请确认是否继续。'
      ].join('\n')
    );
    if (!confirmed) {
      return;
    }

    onDeleteWorkspace(workspace.id);
  };

  useEffect(() => {
    if (!activeSessionWorkspaceId) {
      return;
    }
    setExpandedWorkspaces((current) => {
      if (current.has(activeSessionWorkspaceId)) {
        return current;
      }
      const next = new Set(current);
      next.add(activeSessionWorkspaceId);
      return next;
    });
  }, [activeSessionWorkspaceId]);

  useEffect(() => {
    if (!searchOpen || !query.trim()) {
      return;
    }

    const matchedWorkspaceIds = workspaces.map((workspace) => workspace.id).filter((workspaceId) => sessionsByWorkspace(workspaceId).length > 0);
    if (matchedWorkspaceIds.length === 0) {
      return;
    }

    setExpandedWorkspaces((current) => {
      const next = new Set(current);
      for (const workspaceId of matchedWorkspaceIds) {
        next.add(workspaceId);
      }
      return next;
    });
  }, [query, searchOpen, sessions, workspaces]);

  return (
    <aside className="left-nav">
      <div className="product-brand">
        <img src={splitspaceLogo} alt="Splitspace" />
        <span>Splitspace</span>
      </div>
      <div className="primary-actions">
        <button className="nav-action" onClick={() => onCreateTask(activeWorkspaceId)}>
          <MessageSquarePlus size={15} />
          <span>新建任务</span>
        </button>
        <button className="nav-action" onClick={onToggleSearch}>
          <Search size={15} />
          <span>搜索</span>
        </button>
        <button className="nav-action inbox-action" type="button" onClick={onOpenInboxSession}>
          <InboxIcon size={15} />
          <span>收件箱</span>
          {unreadInboxCount > 0 && <b className="nav-badge">{unreadInboxCount}</b>}
        </button>
        <button className="nav-action disabled" title="自动化功能暂未实现">
          <Workflow size={15} />
          <span>自动化</span>
        </button>
      </div>

      {searchOpen && (
        <div className="sidebar-search">
          <Search size={13} />
          <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索任务" />
        </div>
      )}

      <section className="space-section">
        <div className="section-title-row">
          <strong>我的空间</strong>
          <span />
          <button aria-label="Add workspace" title="创建 Workspace" type="button" onClick={onCreateWorkspace}><Plus size={14} /></button>
        </div>
        <WorkspaceSyncStatus status={syncStatus} isSyncing={isSyncing} onSync={onSyncWorkspace} />
        <div className="project-tree">
          {workspaces.map((workspace) => {
            const expanded = expandedWorkspaces.has(workspace.id);
            const workspaceSessions = sessionsByWorkspace(workspace.id);
            return (
              <div className="project-group" key={workspace.id}>
                <div className="tree-row project">
                  {editingWorkspaceId === workspace.id ? (
                    <form
                      className="workspace-name-editor"
                      onSubmit={(event) => {
                        event.preventDefault();
                        submitWorkspaceName(workspace);
                      }}
                    >
                      <input
                        autoFocus
                        value={workspaceNameDraft}
                        onBlur={() => submitWorkspaceName(workspace)}
                        onChange={(event) => setWorkspaceNameDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            cancelEditingWorkspace();
                          }
                        }}
                      />
                    </form>
                  ) : (
                    <button
                      className="project-toggle"
                      type="button"
                      title={`${workspace.rootPath}\n双击名称可重命名空间`}
                      onClick={() => toggleWorkspace(workspace.id)}
                      onDoubleClick={() => startEditingWorkspace(workspace)}
                    >
                      {expanded ? <FolderOpen size={14} /> : <Folder size={14} />}
                      <span>{workspace.name}</span>
                    </button>
                  )}
                  <div className="project-row-actions" aria-label={`${workspace.name} actions`}>
                    <button type="button" aria-label={`Delete ${workspace.name}`} title="移除 Workspace" onClick={() => confirmDeleteWorkspace(workspace)}>
                      <Trash2 size={13} />
                    </button>
                    <button type="button" aria-label={`Add task to ${workspace.name}`} title="增加任务" onClick={() => onCreateTask(workspace.id)}>
                      <MessageSquarePlus size={13} />
                    </button>
                  </div>
                </div>
                {expanded &&
                  workspaceSessions.map((session) => (
                    <div
                      className={`sidebar-session-row ${session.id === activeSessionId ? 'active' : ''}`}
                      key={session.id}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        confirmDeleteSession(session);
                      }}
                    >
                      <button className="tree-row session" type="button" onClick={() => onSelectSession(session.id)}>
                        <img className="provider-icon" src={claudeLogo} alt="Claude Code" />
                        <span>{session.title}</span>
                        <time>{formatSessionUpdatedAt(session.updatedAt)}</time>
                      </button>
                      <button className="session-delete-button" type="button" aria-label={`删除 ${session.title}`} onClick={() => confirmDeleteSession(session)}>
                        <X size={12} />
                      </button>
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      </section>

      <div className="nav-footer">
        <Settings size={14} />
        <span>设置</span>
        <b>{sessionsByWorkspace(activeWorkspaceId).length}</b>
      </div>
    </aside>
  );
}

function WorkspaceSyncStatus({ status, isSyncing, onSync }: { status: SyncStatus | null; isSyncing: boolean; onSync: () => void }) {
  const state = status && status.failed > 0 ? 'failed' : status && status.pending > 0 ? 'pending' : 'synced';
  const label = state === 'failed' ? `${status?.failed ?? 0} 失败` : state === 'pending' ? `${status?.pending ?? 0} 待同步` : '已同步';

  return (
    <div className={`workspace-sync-status ${state}`}>
      <span className="workspace-sync-dot" />
      <span>{label}</span>
      {status && status.synced > 0 && <small>{status.synced} 已入库</small>}
      <button type="button" onClick={onSync} disabled={isSyncing} title="同步当前 Workspace Context">
        {isSyncing ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
        <span>{isSyncing ? '同步中' : '同步'}</span>
      </button>
    </div>
  );
}

function WorkspacePanel({
  activeSession,
  taskContextItems,
  workspaceContextItems,
  localContextLinks,
  draft,
  isRunning,
  onCreateDecision,
  onRemoveContextItem,
  onMarkInboxItemRead,
  onDraftChange,
  onSubmit
}: {
  activeSession?: UiSession;
  taskContextItems: ContextItem[];
  workspaceContextItems: ContextItem[];
  localContextLinks: LocalContextLink[];
  draft: string;
  isRunning: boolean;
  onCreateDecision: () => void;
  onRemoveContextItem: (item: ContextItem, scope?: 'task' | 'all') => void;
  onMarkInboxItemRead: (inboxItemId: string) => void;
  onDraftChange: (draft: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const messages = activeSession?.messages ?? [];
  const isNewTaskEmpty = Boolean(activeSession?.isNewTask && messages.length === 0);
  const isBlankSession = messages.length === 0;

  if (isNewTaskEmpty) {
    return (
      <section className="workspace-panel new-task-panel">
        <div className="new-task-stage">
          <NewTaskHero />
          <NewTaskSuggestions onSelectPrompt={onDraftChange} />
          <ComposerModule
            draft={draft}
            isRunning={isRunning}
            variant="new-task"
            taskContextItems={taskContextItems}
            workspaceContextItems={workspaceContextItems}
            localContextLinks={localContextLinks}
            onCreateDecision={onCreateDecision}
            onRemoveContextItem={onRemoveContextItem}
            onDraftChange={onDraftChange}
            onSubmit={onSubmit}
          />
        </div>
      </section>
    );
  }

  if (isBlankSession) {
    return (
      <section className="workspace-panel">
        <div className="workspace-inner blank-session-inner">
          <div className="blank-session-canvas" aria-label="Empty conversation" />
          <ComposerModule
            draft={draft}
            isRunning={isRunning}
            taskContextItems={taskContextItems}
            workspaceContextItems={workspaceContextItems}
            localContextLinks={localContextLinks}
            onCreateDecision={onCreateDecision}
            onRemoveContextItem={onRemoveContextItem}
            onDraftChange={onDraftChange}
            onSubmit={onSubmit}
          />
        </div>
      </section>
    );
  }

  return (
      <section className="workspace-panel">
        <div className="workspace-inner">
          <ConversationTimeline messages={messages} onMarkInboxItemRead={onMarkInboxItemRead} />
          <ComposerModule
            draft={draft}
            isRunning={isRunning}
            taskContextItems={taskContextItems}
            workspaceContextItems={workspaceContextItems}
            localContextLinks={localContextLinks}
            onCreateDecision={onCreateDecision}
            onRemoveContextItem={onRemoveContextItem}
            onDraftChange={onDraftChange}
            onSubmit={onSubmit}
          />
        </div>
      </section>
    );
  }

function ContextFeed({
  items,
  localContextLinks,
  scope,
  onScopeChange,
  onClose,
  onRemoveItem,
  onCreateDecision
}: {
  items: ContextItem[];
  localContextLinks: LocalContextLink[];
  scope: 'task' | 'all';
  onScopeChange: (scope: 'task' | 'all') => void;
  onClose?: () => void;
  onRemoveItem: (item: ContextItem, scope: 'task' | 'all') => void;
  onCreateDecision: () => void;
}) {
  return (
    <section className="context-feed" aria-label="Workspace Context Feed">
      <header>
        <div className="context-feed-heading">
          <strong>Context Feed</strong>
          <span>{scope === 'task' ? '当前任务上下文' : '当前 Workspace 全部上下文'}</span>
        </div>
        <div className="context-feed-scope" role="group" aria-label="Context Feed 范围">
          <button type="button" className={scope === 'task' ? 'active' : ''} onClick={() => onScopeChange('task')}>
            Task
          </button>
          <button type="button" className={scope === 'all' ? 'active' : ''} onClick={() => onScopeChange('all')}>
            Workspace
          </button>
        </div>
        <div className="context-feed-actions">
          <button type="button" onClick={onCreateDecision} title="记录决策" aria-label="记录决策">
            <ListChecks size={14} />
          </button>
          {onClose && (
            <button type="button" onClick={onClose} title="关闭 Context Feed" aria-label="关闭 Context Feed">
              <X size={14} />
            </button>
          )}
        </div>
      </header>
      {items.length > 0 ? (
        <div className="context-feed-list">
          {items.map((item) => (
            <article key={item.id} className={`context-feed-item ${item.type}`}>
              <span>{formatContextType(item.type)}</span>
              <p>{item.summary}</p>
              {getLocalContextLinkForItem(localContextLinks, item)?.status && (
                <small className={`context-feed-local-status ${getLocalContextLinkForItem(localContextLinks, item)?.status}`}>
                  {formatLocalContextStatus(getLocalContextLinkForItem(localContextLinks, item)?.status)}
                </small>
              )}
              <button type="button" className="context-feed-remove" onClick={() => onRemoveItem(item, scope)} title="从 Context 移除" aria-label="从 Context 移除">
                <Trash2 size={13} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="context-feed-empty">当前任务还没有沉淀上下文。</p>
      )}
    </section>
  );
}

function getLocalContextLinkForItem(localContextLinks: LocalContextLink[], item: ContextItem) {
  return localContextLinks.find((link) => link.contextItemId === item.id && link.workspaceId === item.workspaceId) ?? null;
}

function formatLocalContextStatus(status?: LocalContextLink['status']) {
  const labels: Record<LocalContextLink['status'], string> = {
    available: 'Local available',
    changed: 'Local changed',
    missing: 'Source missing · mirror retained',
    permission_denied: 'Permission denied · mirror retained'
  };
  return status ? labels[status] : '';
}

function formatContextType(type: ContextItem['type']) {
  const labels: Record<ContextItem['type'], string> = {
    task: 'Task',
    task_goal: 'Goal',
    message: 'Message',
    working_note: 'Note',
    change_event: 'Change',
    agent_output: 'Agent',
    document: 'Document',
    decision: 'Decision',
    file_ref: 'File',
    validation: 'Validation',
    follow_up: 'Follow-up',
    summary: 'Summary',
    notification: 'Notice',
    workspace_context_pack: 'Context Pack'
  };
  return labels[type];
}

function ContextComposerControl({
  isOpen,
  count,
  scope,
  taskItems,
  workspaceItems,
  localContextLinks,
  onToggle,
  onScopeChange,
  onRemoveItem,
  onCreateDecision
}: {
  isOpen: boolean;
  count: number;
  scope: 'task' | 'all';
  taskItems: ContextItem[];
  workspaceItems: ContextItem[];
  localContextLinks: LocalContextLink[];
  onToggle: () => void;
  onScopeChange: (scope: 'task' | 'all') => void;
  onRemoveItem: (item: ContextItem, scope: 'task' | 'all') => void;
  onCreateDecision: () => void;
}) {
  const visibleItems = scope === 'task' ? taskItems : workspaceItems;

  return (
    <div className="composer-context-control">
      {isOpen && (
        <>
          <button className="composer-context-backdrop" type="button" aria-label="关闭 Context Feed" onClick={onToggle} />
          <div className="composer-context-popover">
            <ContextFeed
              items={visibleItems}
              localContextLinks={localContextLinks}
              scope={scope}
              onScopeChange={onScopeChange}
              onClose={onToggle}
              onRemoveItem={onRemoveItem}
              onCreateDecision={onCreateDecision}
            />
          </div>
        </>
      )}
      <button className={`popover-pill context-stat-pill ${isOpen ? 'active' : ''}`} type="button" onClick={onToggle} aria-label="打开 Context Feed">
        <ListChecks size={12} />
        <span>Context</span>
        <RollingCount value={count} />
      </button>
    </div>
  );
}

function RollingCount({ value }: { value: number }) {
  return (
    <span className="context-rolling-count" aria-label={`${value} 条 Context`}>
      <span key={value}>{value}</span>
    </span>
  );
}

function NewTaskHero() {
  return (
    <section className="new-task-hero" aria-label="New task start">
      <img className="claude-orb" src={claudeLogo} alt="Claude Code" />
      <h1>凡事皆有解，只待找到正确的问题。</h1>
      <p>从一个任务、文件或想法开始，Splitspace 会把 Claude Code 的执行过程整理成清晰的信息流。</p>
      <button className="new-task-profile" type="button">
        <span>个人</span>
        <ChevronDown size={18} />
      </button>
    </section>
  );
}

function NewTaskSuggestions({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  const suggestions = [
    {
      title: '实现一个功能',
      description: '描述目标、约束和验收标准',
      prompt: '请根据当前项目结构，实现一个新功能，并说明你的计划。'
    },
    {
      title: '检查一个问题',
      description: '粘贴报错或异常现象开始排查',
      prompt: '请帮我排查这个问题，先定位可能原因，再给出修复方案。'
    },
    {
      title: '阅读项目文档',
      description: '总结架构、待办和下一步建议',
      prompt: '请阅读当前项目文档，总结已完成内容和下一步开发重点。'
    }
  ];

  return (
    <section className="new-task-suggestions" aria-label="New task prompt suggestions">
      {suggestions.map((suggestion) => (
        <button key={suggestion.title} type="button" onClick={() => onSelectPrompt(suggestion.prompt)}>
          <strong>{suggestion.title}</strong>
          <span>{suggestion.description}</span>
        </button>
      ))}
    </section>
  );
}

function ConversationTimeline({ messages, onMarkInboxItemRead }: { messages: UiMessage[]; onMarkInboxItemRead?: (inboxItemId: string) => void }) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages]);

  return (
    <section className={`conversation-timeline agent-session-stream ${messages.length === 0 ? 'empty' : ''}`} aria-label="Conversation timeline">
      {messages.map((message) => (
        <SessionStreamRow key={message.id} message={message} onMarkInboxItemRead={onMarkInboxItemRead} />
      ))}
      <div ref={bottomRef} />
    </section>
  );
}

function SessionStreamRow({ message, onMarkInboxItemRead }: { message: UiMessage; onMarkInboxItemRead?: (inboxItemId: string) => void }) {
  const rowRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!message.inboxItemId || !onMarkInboxItemRead || !rowRef.current) {
      return undefined;
    }

    let hasMarked = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!hasMarked && entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          hasMarked = true;
          onMarkInboxItemRead(message.inboxItemId!);
          observer.disconnect();
        }
      },
      { threshold: [0.6] }
    );

    observer.observe(rowRef.current);
    return () => observer.disconnect();
  }, [message.inboxItemId, onMarkInboxItemRead]);

  if (message.role === 'user') {
    return (
      <article ref={rowRef} className="session-row user-session-row">
        <div className="user-message-card">
          <MessageSquare size={14} />
          <span>{message.content}</span>
        </div>
      </article>
    );
  }

  const isError = message.role === 'error' || message.status === 'error';
  const blocks = message.blocks?.length ? message.blocks : message.content ? [{ id: `${message.id}-text`, type: 'text' as const, content: message.content }] : [];

  return (
    <article ref={rowRef} className={`session-row agent-turn-row ${isError ? 'error' : ''}`}>
      <div className="agent-turn-rail">
        <span className="agent-dot" />
        <span className="agent-rail-line" />
      </div>
      <div className="agent-turn-card">
        <header className="agent-turn-header">
          <div>
            <strong>{isError ? 'Claude Code 调用失败' : 'Claude Code'}</strong>
            <span>{message.status === 'streaming' ? '正在工作' : '本轮完成'}</span>
          </div>
          {message.status === 'streaming' ? <Loader2 size={14} className="spin" /> : isError ? <AlertTriangle size={14} /> : <Circle size={10} />}
        </header>

        <div className="agent-block-stack">
          {blocks.length === 0 ? (
            <StatusBlock content="正在等待 Claude Code 输出…" />
          ) : (
            blocks.map((block) => <AgentMessageBlock key={block.id} block={block} isStreaming={message.status === 'streaming'} />)
          )}
        </div>
      </div>
    </article>
  );
}

function AgentMessageBlock({ block, isStreaming }: { block: UiMessageBlock; isStreaming: boolean }) {
  if (block.type === 'status') {
    return <StatusBlock content={block.content} isActive={isStreaming} />;
  }

  if (block.type === 'tool') {
    return <ToolEventBlock block={block} />;
  }

  return (
    <div className="agent-text-block rendered-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSanitize]}>{block.content}</ReactMarkdown>
    </div>
  );
}

function StatusBlock({ content, isActive = true }: { content: string; isActive?: boolean }) {
  return (
    <div className={`agent-status-block ${isActive ? 'active' : 'complete'}`}>
      {isActive ? <Loader2 size={13} className="spin" /> : <Circle size={9} />}
      <span>{content}</span>
    </div>
  );
}

function ToolEventBlock({ block }: { block: Extract<UiMessageBlock, { type: 'tool' }> }) {
  return (
    <div className={`agent-tool-block ${block.status}`}>
      <SquareTerminal size={14} />
      <div>
        <strong>{block.toolName ?? 'Tool'}</strong>
        <span>{block.status === 'running' ? '运行中' : '已完成'}</span>
      </div>
      <p>{block.content}</p>
    </div>
  );
}

function ComposerModule({
  draft,
  isRunning,
  variant = 'default',
  taskContextItems,
  workspaceContextItems,
  localContextLinks,
  onCreateDecision,
  onRemoveContextItem,
  onDraftChange,
  onSubmit
}: {
  draft: string;
  isRunning: boolean;
  variant?: 'default' | 'new-task';
  taskContextItems: ContextItem[];
  workspaceContextItems: ContextItem[];
  localContextLinks: LocalContextLink[];
  onCreateDecision: () => void;
  onRemoveContextItem: (item: ContextItem, scope?: 'task' | 'all') => void;
  onDraftChange: (draft: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [selectedSlashIndex, setSelectedSlashIndex] = useState(0);
  const [dismissedSlashStart, setDismissedSlashStart] = useState<number | null>(null);
  const [contextFeedOpen, setContextFeedOpen] = useState(false);
  const [contextFeedScope, setContextFeedScope] = useState<'task' | 'all'>('task');
  const placeholder =
    variant === 'new-task'
      ? '向新会话发送消息，支持引用文件、选择模型、切换模式与思考强度。'
      : '向当前会话发送消息，支持按项目上下文调用本地 Claude Code 智能体。';
  const slashMatch = useMemo(() => findSlashMatch(draft, cursorPosition), [cursorPosition, draft]);
  const slashOptions = useMemo(() => filterSlashItems(slashMatch?.query ?? ''), [slashMatch?.query]);
  const slashOpen = Boolean(slashMatch && slashMatch.start !== dismissedSlashStart && slashOptions.length > 0);

  useEffect(() => {
    setSelectedSlashIndex(0);
  }, [slashMatch?.query]);

  const updateCursor = () => {
    const position = textareaRef.current?.selectionStart ?? 0;
    setCursorPosition(position);
  };

  const insertSlashItem = (item: SlashItem) => {
    if (!slashMatch) {
      return;
    }

    const insertText = `${item.insertText} `;
    const nextDraft = `${draft.slice(0, slashMatch.start)}${insertText}${draft.slice(slashMatch.end)}`;
    const nextCursor = slashMatch.start + insertText.length;
    onDraftChange(nextDraft);
    setCursorPosition(nextCursor);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
    });
  };

  return (
    <form className={`composer-module ${variant === 'new-task' ? 'new-task-composer' : ''}`} onSubmit={onSubmit}>
      <div className="composer-prompt-area">
        {slashOpen && (
          <SlashCommandMenu
            items={slashOptions}
            selectedIndex={selectedSlashIndex}
            query={slashMatch?.query ?? ''}
            onSelect={insertSlashItem}
            onHover={setSelectedSlashIndex}
          />
        )}
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(event) => {
            onDraftChange(event.target.value);
            setCursorPosition(event.target.selectionStart);
            setDismissedSlashStart(null);
          }}
          onClick={updateCursor}
          onKeyUp={updateCursor}
          placeholder={placeholder}
          onKeyDown={(event) => {
            if (slashOpen) {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setSelectedSlashIndex((index) => (index + 1) % slashOptions.length);
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setSelectedSlashIndex((index) => (index - 1 + slashOptions.length) % slashOptions.length);
                return;
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                insertSlashItem(slashOptions[selectedSlashIndex]);
                return;
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setDismissedSlashStart(slashMatch?.start ?? null);
                return;
              }
            }
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </div>
      <div className="composer-popover-controls">
        <PopoverPill icon={Bot} label={variant === 'new-task' ? 'Claude Code · 选择模型' : 'Claude Code'} strong />
        <PopoverPill icon={Paperclip} label="附件" />
        <PopoverPill icon={Brain} label="思考 Med" />
        <ContextComposerControl
          isOpen={contextFeedOpen}
          count={contextFeedScope === 'task' ? taskContextItems.length : workspaceContextItems.length}
          scope={contextFeedScope}
          taskItems={taskContextItems}
          workspaceItems={workspaceContextItems}
          localContextLinks={localContextLinks}
          onToggle={() => setContextFeedOpen((open) => !open)}
          onScopeChange={setContextFeedScope}
          onRemoveItem={onRemoveContextItem}
          onCreateDecision={onCreateDecision}
        />
        <span className="composer-control-spacer" />
        <button className="composer-send-button" aria-label="Send message" disabled={isRunning || !draft.trim()}>
          {isRunning ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
        </button>
      </div>
    </form>
  );
}

function SlashCommandMenu({
  items,
  selectedIndex,
  query,
  onSelect,
  onHover
}: {
  items: SlashItem[];
  selectedIndex: number;
  query: string;
  onSelect: (item: SlashItem) => void;
  onHover: (index: number) => void;
}) {
  return (
    <div className="slash-command-menu" role="listbox" aria-label="Slash commands and skills">
      <header>
        <strong>引用命令或技能</strong>
        <span>{query ? `/${query}` : '输入关键词筛选'}</span>
      </header>
      <div className="slash-command-list">
        {items.map((item, index) => (
          <button
            key={item.id}
            className={`slash-command-item ${index === selectedIndex ? 'selected' : ''}`}
            type="button"
            role="option"
            aria-selected={index === selectedIndex}
            onMouseEnter={() => onHover(index)}
            onMouseDown={(event) => {
              event.preventDefault();
              onSelect(item);
            }}
          >
            <span className="slash-command-trigger">{item.trigger}</span>
            <span className="slash-command-copy">
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </span>
            <span className="slash-command-group">{item.group}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function findSlashMatch(value: string, cursorPosition: number): SlashMatch | null {
  if (cursorPosition < 0) {
    return null;
  }

  const beforeCursor = value.slice(0, cursorPosition);
  const slashIndex = beforeCursor.lastIndexOf('/');
  if (slashIndex === -1) {
    return null;
  }

  const previousCharacter = slashIndex > 0 ? value[slashIndex - 1] : '';
  if (previousCharacter && !/\s/.test(previousCharacter)) {
    return null;
  }

  const fragment = value.slice(slashIndex + 1, cursorPosition);
  if (/\n/.test(fragment) || /\s$/.test(fragment) || fragment.length > 40) {
    return null;
  }

  return {
    start: slashIndex,
    end: cursorPosition,
    query: fragment.trim().toLowerCase()
  };
}

function filterSlashItems(query: string): SlashItem[] {
  if (!query) {
    return slashItems;
  }

  return slashItems.filter((item) => {
    const haystack = `${item.trigger} ${item.title} ${item.group} ${item.description}`.toLowerCase();
    return haystack.includes(query);
  });
}

function PopoverPill({ icon: Icon, label, strong = false }: { icon: typeof Bot; label: string; strong?: boolean }) {
  return (
    <button className={`popover-pill ${strong ? 'strong' : ''}`} type="button">
      <Icon size={12} />
      <span>{label}</span>
      <ChevronUp size={10} />
    </button>
  );
}

function TerminalSidebar({ activeWorkspace }: { activeWorkspace: Workspace | undefined }) {
  const workspaceId = activeWorkspace?.id ?? 'workspace-splitspace';
  const workspacePath = activeWorkspace?.displayPath ?? activeWorkspace?.rootPath ?? './Splitspace';
  const terminalId = useMemo(() => `right-sidebar:${workspaceId}`, [workspaceId]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const terminalRef = useRef<XtermTerminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('Starting terminal session…');

  useEffect(() => {
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    let dataDisposable: { dispose: () => void } | null = null;
    const removeOutputListener = window.splitspace?.onTerminalOutput((event) => {
      if (event.terminalId !== terminalId) {
        return;
      }
      terminalRef.current?.write(event.data);
    });

    const resizeTerminal = () => {
      const terminal = terminalRef.current;
      const fitAddon = fitAddonRef.current;
      if (!terminal || !fitAddon || !window.splitspace) {
        return;
      }
      fitAddon.fit();
      void window.splitspace.terminalResize({ terminalId, cols: terminal.cols, rows: terminal.rows });
    };

    const start = async () => {
      try {
        const container = containerRef.current;
        if (!container) {
          return;
        }

        const { Terminal, FitAddon } = await loadXtermModules();
        if (disposed) {
          return;
        }

        const terminal = new Terminal({
          cursorBlink: true,
          convertEol: true,
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
          fontSize: 12,
          lineHeight: 1.35,
          theme: {
            background: '#11151b',
            foreground: '#d9dee7',
            cursor: '#d9dee7',
            selectionBackground: 'rgba(60, 140, 220, 0.4)'
          }
        });
        const fitAddon = new FitAddon();
        terminal.loadAddon(fitAddon);
        terminal.open(container);
        terminalRef.current = terminal;
        fitAddonRef.current = fitAddon;
        fitAddon.fit();
        terminal.focus();

        dataDisposable = terminal.onData((data) => {
          void window.splitspace?.terminalWrite({ terminalId, data });
        });

        resizeObserver = new ResizeObserver(resizeTerminal);
        resizeObserver.observe(container);

        if (!window.splitspace) {
          terminal.write('Splitspace terminal API is only available inside Electron.\r\n');
          setStatus('error');
          setMessage('Electron terminal bridge is unavailable.');
          return;
        }

        await window.splitspace.terminalOpen({ terminalId, workspaceId, cols: terminal.cols, rows: terminal.rows });
        terminal.focus();
        setStatus('ready');
        setMessage('Terminal ready.');
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        terminalRef.current?.write(`\r\nTerminal failed to start: ${errorMessage}\r\n`);
        setStatus('error');
        setMessage(errorMessage);
      }
    };

    void start();

    return () => {
      disposed = true;
      dataDisposable?.dispose();
      resizeObserver?.disconnect();
      removeOutputListener?.();
      terminalRef.current?.dispose();
      terminalRef.current = null;
      fitAddonRef.current = null;
      void window.splitspace?.terminalClose({ terminalId });
    };
  }, [terminalId, workspaceId]);

  return (
    <aside className="terminal-sidebar" aria-label="Terminal panel">
      <header className="terminal-header-card">
        <div>
          <span className="terminal-eyebrow"><SquareTerminal size={14} /> Terminal</span>
          <h2>Splitspace Terminal</h2>
          <p>{workspacePath}</p>
        </div>
        <span className="terminal-badge">{status === 'ready' ? 'Live' : status}</span>
      </header>
      <section className="terminal-shell" aria-label="Terminal surface" onMouseDown={() => terminalRef.current?.focus()}>
        <div ref={containerRef} className="terminal-surface splitspace-terminal-surface" />
        {status !== 'ready' && (
          <div className="terminal-overlay">
            <div className="terminal-status">{message}</div>
          </div>
        )}
      </section>
    </aside>
  );
}

function InsightCard({ icon: Icon, label, value }: { icon: typeof ScanSearch; label: string; value: string }) {
  return (
    <div className="insight-card">
      <Icon size={16} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function normalizeSyncIntervalMs(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1000 ? value : defaultSyncIntervalMs;
}

function delayInRenderer(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function reportSyncMessage(message: string, silent: boolean) {
  if (silent) {
    console.warn(message);
    return;
  }
  window.alert(message);
}
