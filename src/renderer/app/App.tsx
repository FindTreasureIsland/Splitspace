import { FormEvent, Suspense, lazy, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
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
  Copy,
  Edit3,
  Eye,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  ListChecks,
  ListTree,
  Maximize2,
  MessageCircle,
  MessageSquare,
  MessageSquarePlus,
  Minimize2,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  ScanSearch,
  Search,
  Send,
  Settings,
  SquareTerminal,
  Workflow,
  X,
  Bot,
  Brain,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import type { ClaudeChatMessage, PersistedSessionState, Session, SplitspaceSnapshot, Workspace } from '../../shared/domain';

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
  blocks?: UiMessageBlock[];
};

type UiSession = {
  id: string;
  projectLabel?: string;
  title: string;
  updatedAt: string;
  status: 'idle' | 'running' | 'error' | 'archived';
  isNewTask?: boolean;
  claudeSessionId?: string;
  messages: UiMessage[];
};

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

type PreviewTab = {
  id: string;
  title: string;
  path: string;
  badge: string;
  description: string;
  markdown: string;
  isEmpty?: boolean;
};

type PreviewAnnotation = {
  id: string;
  tabId: string;
  lineRange: { startLine: number; endLine: number };
  body: string;
  createdAt: string;
};

type PreviewAnnotationDraft = {
  tabId: string;
  annotationId?: string;
  lineRange: { startLine: number; endLine: number };
  body: string;
} | null;

type RightPanelMode = 'preview' | 'terminal';

type SessionPersistenceState = Omit<PersistedSessionState, 'sessions'> & {
  version: 1;
  sessions: UiSession[];
  activeSessionId: string;
  openSessionTabIds: string[];
};

type XtermModules = {
  Terminal: typeof import('@xterm/xterm').Terminal;
  FitAddon: typeof import('@xterm/addon-fit').FitAddon;
};

let xtermModulesPromise: Promise<XtermModules> | null = null;

const MarkdownPreview = lazy(async () => {
  const module = await import('@uiw/react-md-editor/nohighlight');
  return {
    default: ({ source }: { source: string }) => <module.default.Markdown source={source} />
  };
});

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

const sessionPersistenceKey = 'splitspace.sessions.v1';

const emptyMarkdownTab: PreviewTab = {
  id: 'empty-markdown',
  title: '未打开文档',
  path: '请选择 Markdown 文档',
  badge: 'Markdown',
  description: '空白 Markdown 编辑器',
  markdown: '',
  isEmpty: true
};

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
  const [openPreviewTabIds, setOpenPreviewTabIds] = useState<string[]>([emptyMarkdownTab.id]);
  const [activePreviewTabId, setActivePreviewTabId] = useState(emptyMarkdownTab.id);
  const [previewAnnotations, setPreviewAnnotations] = useState<PreviewAnnotation[]>([]);
  const [previewAnnotationDraft, setPreviewAnnotationDraft] = useState<PreviewAnnotationDraft>(null);
  const [isLeftSidebarCollapsed, setIsLeftSidebarCollapsed] = useState(false);
  const [isRightSidebarCollapsed, setIsRightSidebarCollapsed] = useState(false);
  const [isRightSidebarMaximized, setIsRightSidebarMaximized] = useState(false);
  const [rightPanelMode, setRightPanelMode] = useState<RightPanelMode>('preview');
  const [rightSidebarWidth, setRightSidebarWidth] = useState(520);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [activeRunIds, setActiveRunIds] = useState<Record<string, string>>({});
  const [sessionsHydrated, setSessionsHydrated] = useState(false);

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
    const load = async () => {
      if (!window.splitspace) {
        return;
      }
      const nextSnapshot = await window.splitspace.getSnapshot();
      setSnapshot(nextSnapshot);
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
    void writePersistedSessions({
      version: 1,
      sessions,
      activeSessionId,
      openSessionTabIds
    });
  }, [activeSessionId, openSessionTabIds, sessions, sessionsHydrated]);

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
          if (event.type === 'started') {
            return { ...session, claudeSessionId: event.claudeSessionId ?? session.claudeSessionId, status: 'running', messages };
          }
          if (event.type === 'turn_started') {
            return { ...session, status: 'running', messages };
          }
          if (event.type === 'chunk' || event.type === 'status' || event.type === 'tool_started' || event.type === 'tool_completed') {
            messages[messageIndex] = appendClaudeEventBlock(target, event);
            return { ...session, status: 'running', messages };
          }
          if (event.type === 'done') {
            messages[messageIndex] = { ...target, status: 'complete' };
            return { ...session, status: 'idle', updatedAt: '刚刚', messages };
          }

          messages[messageIndex] = {
            ...target,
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
      }
    });
  }, []);

  const activeWorkspace = useMemo(
    () => snapshot.workspaces.find((workspace) => workspace.id === snapshot.activeWorkspaceId) ?? snapshot.workspaces[0],
    [snapshot]
  );
  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? sessions[0];
  const openSessionTabs = openSessionTabIds.map((id) => sessions.find((session) => session.id === id)).filter(Boolean) as UiSession[];
  const filteredSessions = sessions.filter((session) => session.title.toLowerCase().includes(query.toLowerCase()));
  const isNewTaskEmpty = Boolean(activeSession?.isNewTask && activeSession.messages.length === 0);
  const activeSessionRunId = activeSession ? activeRunIds[activeSession.id] : undefined;
  const previewTabs = useMemo(() => [emptyMarkdownTab, ...openedMarkdownTabs], [openedMarkdownTabs]);
  const openPreviewTabs = openPreviewTabIds.map((id) => previewTabs.find((tab) => tab.id === id)).filter(Boolean) as PreviewTab[];
  const activePreviewTab = openPreviewTabs.find((tab) => tab.id === activePreviewTabId) ?? openPreviewTabs[0];

  const openSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setOpenSessionTabIds((current) => (current.includes(sessionId) ? current : [...current, sessionId]));
  };

  const closeSessionTab = (sessionId: string) => {
    const fallbackId = openSessionTabIds.find((id) => id !== sessionId) ?? sessions.find((session) => session.id !== sessionId)?.id ?? '';
    setOpenSessionTabIds((current) => {
      const next = current.filter((id) => id !== sessionId);
      return next.length > 0 ? next : fallbackId ? [fallbackId] : [];
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(fallbackId);
    }
  };

  const closePreviewTab = (tabId: string) => {
    const fallbackId = openPreviewTabIds.find((id) => id !== tabId) ?? emptyMarkdownTab.id;
    setOpenPreviewTabIds((current) => {
      const next = current.filter((id) => id !== tabId);
      return next.length > 0 ? next : [emptyMarkdownTab.id];
    });
    if (activePreviewTabId === tabId) {
      setActivePreviewTabId(fallbackId);
    }
    if (previewAnnotationDraft?.tabId === tabId) {
      setPreviewAnnotationDraft(null);
    }
  };

  const openMarkdownDocument = async () => {
    if (!window.splitspace) {
      return;
    }

    const result = await window.splitspace.openMarkdownDocument();
    if (result.canceled || !result.path) {
      return;
    }

    const nextTab: PreviewTab = {
      id: `markdown:${result.path}`,
      title: result.title ?? result.path.split('/').pop() ?? 'Markdown 文档',
      path: result.path,
      badge: 'Markdown',
      description: '本地 Markdown 文档',
      markdown: result.markdown ?? ''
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
    setIsRightSidebarMaximized(false);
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

  const createTask = (projectLabel = 'Splitspace') => {
    const newSession: UiSession = {
      id: `session-${Date.now()}`,
      projectLabel,
      title: `新任务 ${sessions.length + 1}`,
      updatedAt: '刚刚',
      status: 'idle',
      isNewTask: true,
      messages: []
    };
    setSessions((current) => [newSession, ...current]);
    setActiveSessionId(newSession.id);
    setOpenSessionTabIds((current) => [...current, newSession.id]);
    setDraft('');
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

    setDraft('');
    setSessions((current) =>
      current.map((session) =>
        session.id === activeSession.id
          ? {
              ...session,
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
        prompt,
        workspacePath: activeWorkspace?.rootPath ?? '/Users/crio/Documents/GitHub/Splitspace',
        sessionTitle: nextSessionTitle,
        history: toClaudeHistory(activeSession.messages)
      });

      if (!response) {
        throw new Error('Splitspace preload API is unavailable.');
      }

      setActiveRunIds((current) => ({ ...current, [activeSession.id]: response.runId }));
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
        onOpenMarkdownDocument={openMarkdownDocument}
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
          sessions={filteredSessions}
          activeSessionId={activeSession?.id ?? ''}
          searchOpen={searchOpen}
          query={query}
          onQueryChange={setQuery}
          onCreateTask={createTask}
          onToggleSearch={() => setSearchOpen((open) => !open)}
          onSelectSession={openSession}
        />
      )}
      <WorkspacePanel
        activeSession={activeSession}
        draft={draft}
        isRunning={Boolean(activeSessionRunId)}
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
        <RulePreview
          tab={activePreviewTab}
          annotations={previewAnnotations.filter((annotation) => annotation.tabId === activePreviewTab.id)}
          annotationDraft={previewAnnotationDraft?.tabId === activePreviewTab.id ? previewAnnotationDraft : null}
          onStartAnnotation={startPreviewAnnotation}
          onDraftChange={(body) => setPreviewAnnotationDraft((draft) => (draft ? { ...draft, body } : draft))}
          onCancelDraft={() => setPreviewAnnotationDraft(null)}
          onConfirmDraft={confirmPreviewAnnotation}
          onRemoveAnnotation={(annotationId) => setPreviewAnnotations((current) => current.filter((annotation) => annotation.id !== annotationId))}
          onOpenDocument={openMarkdownDocument}
        />
      )}
    </main>
  );
}

function mapSessions(sourceSessions: Session[]): UiSession[] {
  return sourceSessions.map((session) => ({
    id: session.id,
    projectLabel: 'Splitspace',
    title: session.title,
    updatedAt: session.updatedAt,
    status: session.status,
    messages: session.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      status: message.status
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

function normalizePersistedSessionState(parsed: Partial<PersistedSessionState> | null): SessionPersistenceState | null {
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.sessions)) {
    return null;
  }
  const sessions = parsed.sessions.filter(isPersistedUiSession).map((session) => ({
    ...session,
    projectLabel: session.projectLabel ?? 'Splitspace',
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

function mergePersistedSessions(snapshotSessions: UiSession[], persistedSessions: UiSession[]) {
  const merged = [...persistedSessions];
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

function TitleBar({
  activeSessionId,
  sessionTabs,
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
  onOpenMarkdownDocument,
  onToggleLeftSidebar,
  onToggleRightSidebar,
  onToggleRightSidebarMaximized,
  onSelectRightPanelMode
}: {
  activeSessionId: string;
  sessionTabs: UiSession[];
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
  onOpenMarkdownDocument: () => void;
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
        {sessionTabs.map((tab) => (
          <button
            className={`conversation-tab ${tab.id === activeSessionId ? 'active' : ''} ${tab.status === 'running' ? 'running' : ''}`}
            key={tab.id}
            type="button"
            onClick={() => onSelectSessionTab(tab.id)}
          >
            {tab.status === 'running' ? <Loader2 size={13} className="spin" /> : <FileText size={13} />}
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
        ))}
        <button className="toolbar-button" aria-label="New conversation tab" type="button" onClick={onCreateSessionTab}>
          <Plus size={15} />
        </button>
      </nav>
      <div className="preview-topbar-region">
        {!isRightSidebarCollapsed && rightPanelMode === 'preview' && (
          <nav className="document-tab-strip" aria-label="Preview tabs">
            {previewTabs.map((tab) => (
              <button
                className={`document-tab ${tab.id === activePreviewTabId ? 'active' : ''}`}
                key={tab.id}
                type="button"
                onClick={() => onSelectPreviewTab(tab.id)}
              >
                <FileText size={13} />
                <span>{tab.title}</span>
                <span
                  className="tab-close"
                  role="button"
                  tabIndex={0}
                  aria-label={`Close ${tab.title}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClosePreviewTab(tab.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      onClosePreviewTab(tab.id);
                    }
                  }}
                >
                  <X size={11} />
                </span>
              </button>
            ))}
            <button className="toolbar-button document-open-button" aria-label="打开 Markdown 文档" title="打开 Markdown 文档" type="button" onClick={onOpenMarkdownDocument}>
              <FolderOpen size={15} />
            </button>
          </nav>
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
  sessions,
  activeSessionId,
  searchOpen,
  query,
  onQueryChange,
  onCreateTask,
  onToggleSearch,
  onSelectSession
}: {
  activeWorkspace?: Workspace;
  sessions: UiSession[];
  activeSessionId: string;
  searchOpen: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onCreateTask: (projectLabel?: string) => void;
  onToggleSearch: () => void;
  onSelectSession: (sessionId: string) => void;
}) {
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(() => new Set(['Splitspace']));
  const projectRows = [
    { kind: 'project', label: '工作' },
    { kind: 'project', label: '幻灯片' },
    { kind: 'project', label: 'Splitspace' }
  ];

  const toggleProject = (label: string) => {
    setExpandedProjects((current) => {
      const next = new Set(current);
      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }
      return next;
    });
  };

  const sessionsByProject = (projectLabel: string) => sessions.filter((session) => (session.projectLabel ?? 'Splitspace') === projectLabel);
  const activeSessionProjectLabel = sessions.find((session) => session.id === activeSessionId)?.projectLabel ?? 'Splitspace';

  useEffect(() => {
    if (!activeSessionProjectLabel) {
      return;
    }
    setExpandedProjects((current) => {
      if (current.has(activeSessionProjectLabel)) {
        return current;
      }
      const next = new Set(current);
      next.add(activeSessionProjectLabel);
      return next;
    });
  }, [activeSessionProjectLabel]);

  return (
    <aside className="left-nav">
      <div className="product-brand">
        <img src={splitspaceLogo} alt="Splitspace" />
        <span>Splitspace</span>
      </div>
      <div className="primary-actions">
        <button className="nav-action" onClick={() => onCreateTask('Splitspace')}>
          <MessageSquarePlus size={15} />
          <span>新建任务</span>
        </button>
        <button className="nav-action" onClick={onToggleSearch}>
          <Search size={15} />
          <span>搜索</span>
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
          <button aria-label="Add project"><Plus size={14} /></button>
        </div>
        <div className="project-tree">
          {projectRows.map((row) => {
            const expanded = expandedProjects.has(row.label);
            return (
              <div className="project-group" key={row.label}>
                <div className="tree-row project">
                  <button className="project-toggle" type="button" onClick={() => toggleProject(row.label)}>
                    {expanded ? <FolderOpen size={14} /> : <Folder size={14} />}
                    <span>{row.label}</span>
                  </button>
                  <div className="project-row-actions" aria-label={`${row.label} actions`}>
                    <button type="button" aria-label={`Add folder to ${row.label}`} title="增加子目录">
                      <FolderPlus size={13} />
                    </button>
                    <button type="button" aria-label={`Add task to ${row.label}`} title="增加任务" onClick={() => onCreateTask(row.label)}>
                      <MessageSquarePlus size={13} />
                    </button>
                  </div>
                </div>
                {expanded &&
                  sessionsByProject(row.label).map((session) => (
                    <button
                      className={`tree-row session ${session.id === activeSessionId ? 'active' : ''}`}
                      key={session.id}
                      onClick={() => onSelectSession(session.id)}
                    >
                      <img className="provider-icon" src={claudeLogo} alt="Claude Code" />
                      <span>{session.title}</span>
                      <time>{session.updatedAt}</time>
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </section>

      <div className="nav-footer">
        <Settings size={14} />
        <span>设置</span>
        <b>{activeWorkspace?.sessionCount ?? sessions.length}</b>
      </div>
    </aside>
  );
}

function WorkspacePanel({
  activeSession,
  draft,
  isRunning,
  onDraftChange,
  onSubmit
}: {
  activeSession?: UiSession;
  draft: string;
  isRunning: boolean;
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
          <ComposerModule draft={draft} isRunning={isRunning} variant="new-task" onDraftChange={onDraftChange} onSubmit={onSubmit} />
        </div>
      </section>
    );
  }

  if (isBlankSession) {
    return (
      <section className="workspace-panel">
        <div className="workspace-inner blank-session-inner">
          <div className="blank-session-canvas" aria-label="Empty conversation" />
          <ComposerModule draft={draft} isRunning={isRunning} onDraftChange={onDraftChange} onSubmit={onSubmit} />
        </div>
      </section>
    );
  }

  return (
      <section className="workspace-panel">
        <div className="workspace-inner">
          <ConversationTimeline messages={messages} />
          <ComposerModule draft={draft} isRunning={isRunning} onDraftChange={onDraftChange} onSubmit={onSubmit} />
        </div>
      </section>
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

function ConversationTimeline({ messages }: { messages: UiMessage[] }) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages]);

  return (
    <section className={`conversation-timeline agent-session-stream ${messages.length === 0 ? 'empty' : ''}`} aria-label="Conversation timeline">
      {messages.map((message) => (
        <SessionStreamRow key={message.id} message={message} />
      ))}
      <div ref={bottomRef} />
    </section>
  );
}

function SessionStreamRow({ message }: { message: UiMessage }) {
  if (message.role === 'user') {
    return (
      <article className="session-row user-session-row">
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
    <article className={`session-row agent-turn-row ${isError ? 'error' : ''}`}>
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
  onDraftChange,
  onSubmit
}: {
  draft: string;
  isRunning: boolean;
  variant?: 'default' | 'new-task';
  onDraftChange: (draft: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [cursorPosition, setCursorPosition] = useState(0);
  const [selectedSlashIndex, setSelectedSlashIndex] = useState(0);
  const [dismissedSlashStart, setDismissedSlashStart] = useState<number | null>(null);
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
        <PopoverPill icon={ListChecks} label="计划/智能体" />
        <PopoverPill icon={Brain} label="思考 Med" />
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

function RulePreview({
  tab,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation,
  onOpenDocument
}: {
  tab: PreviewTab;
  annotations: PreviewAnnotation[];
  annotationDraft: PreviewAnnotationDraft;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
  onOpenDocument: () => void;
}) {
  const [mode, setMode] = useState<'preview' | 'edit'>(tab.isEmpty ? 'edit' : 'preview');
  const [showOutline, setShowOutline] = useState(false);
  const [showCopyMenu, setShowCopyMenu] = useState(false);
  const [isWrapEnabled, setIsWrapEnabled] = useState(true);
  const [markdownValue, setMarkdownValue] = useState(tab.markdown);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMarkdownValue(tab.markdown);
    setMode(tab.isEmpty ? 'edit' : 'preview');
    setShowOutline(false);
    setShowCopyMenu(false);
  }, [tab.id, tab.markdown, tab.isEmpty]);

  const outline = useMemo(() => extractMarkdownOutline(markdownValue), [markdownValue]);
  const markdownStats = useMemo(() => getMarkdownStats(markdownValue), [markdownValue]);
  const breadcrumbPath = useMemo(() => formatBreadcrumbPath(tab.path), [tab.path]);
  const annotationCount = annotations.length;

  const copyMarkdown = () => {
    void navigator.clipboard?.writeText(markdownValue);
    setShowCopyMenu(false);
  };

  const copyPath = () => {
    void navigator.clipboard?.writeText(tab.path);
    setShowCopyMenu(false);
  };

  return (
    <aside className="rule-preview">
      <header className="markdown-window-header">
        <div className="markdown-header-title-block">
          <h2>{tab.title}</h2>
          <p title={breadcrumbPath}>{breadcrumbPath}</p>
        </div>
        <div className="markdown-header-actions">
          <button type="button" className="markdown-open-document-button" onClick={onOpenDocument}>
            <FolderOpen size={14} />
            <span>打开</span>
          </button>
          <span>{tab.badge}</span>
          <div className="markdown-copy-menu-wrap">
            <button
              type="button"
              className={`markdown-header-icon-button ${showCopyMenu ? 'active' : ''}`}
              onClick={() => setShowCopyMenu((open) => !open)}
              aria-label="打开拷贝菜单"
              title="拷贝"
            >
              <Copy size={14} />
            </button>
            {showCopyMenu && (
              <div className="markdown-copy-popover" role="menu">
                <button type="button" role="menuitem" onClick={copyPath}>拷贝路径</button>
                <button type="button" role="menuitem" onClick={copyMarkdown}>拷贝内容</button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={isWrapEnabled}
                  onClick={() => setIsWrapEnabled((enabled) => !enabled)}
                >
                  <span>自动换行</span>
                  <span className={`copy-menu-switch ${isWrapEnabled ? 'on' : ''}`} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <button type="button" className="markdown-header-icon-button" aria-label="用外部软件打开" title="用外部软件打开">
            <ExternalLink size={14} />
          </button>
        </div>
      </header>

      <section className="markdown-window-body" aria-label={`${tab.title} Markdown ${mode}`}>
        {showOutline && (
          <FloatingMarkdownOutline outline={outline} onClose={() => setShowOutline(false)} />
        )}
        <div className="markdown-document-scroll">
          {mode === 'edit' ? (
            <textarea
              ref={editorRef}
              className={`markdown-editor-textarea ${isWrapEnabled ? 'wrap-enabled' : 'wrap-disabled'}`}
              value={markdownValue}
              wrap={isWrapEnabled ? 'soft' : 'off'}
              onChange={(event) => setMarkdownValue(event.target.value)}
              placeholder="点击打开按钮选择 Markdown 文档，也可以先在这里输入内容。"
              aria-label={`${tab.title} Markdown 编辑器`}
            />
          ) : (
            <ContinuousMarkdownPreview
              tabId={tab.id}
              markdown={markdownValue}
              isWrapEnabled={isWrapEnabled}
              annotations={annotations}
              annotationDraft={annotationDraft}
              onStartAnnotation={onStartAnnotation}
              onDraftChange={onDraftChange}
              onCancelDraft={onCancelDraft}
              onConfirmDraft={onConfirmDraft}
              onRemoveAnnotation={onRemoveAnnotation}
            />
          )}
        </div>
      </section>

      <footer className="markdown-window-footer">
        <div className="markdown-footer-stats">
          <span>{markdownStats.lines} 行</span>
          <span>{markdownStats.characters} 字</span>
          <span>{annotationCount} 条批注</span>
        </div>
        <div className="markdown-footer-actions">
          <button type="button" onClick={copyMarkdown} aria-label="复制 Markdown 内容" title="复制 Markdown 内容">
            <Copy size={14} />
          </button>
          <button type="button" onClick={() => setMode((current) => (current === 'preview' ? 'edit' : 'preview'))} aria-label="切换编辑预览" title="切换编辑预览">
            {mode === 'preview' ? <Edit3 size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            className={showOutline ? 'active' : ''}
            onClick={() => setShowOutline((visible) => !visible)}
            aria-label="显示或隐藏大纲"
            title="显示或隐藏大纲"
          >
            <ListTree size={14} />
          </button>
        </div>
      </footer>
    </aside>
  );
}

function TerminalSidebar({ activeWorkspace }: { activeWorkspace: Workspace | undefined }) {
  const workspaceId = activeWorkspace?.id ?? 'workspace-splitspace';
  const workspacePath = activeWorkspace?.rootPath ?? '/Users/crio/Documents/GitHub/Splitspace';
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

type MarkdownBlock = {
  type: 'content' | 'blank';
  startLine: number;
  endLine: number;
  content: string;
};

function splitMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: MarkdownBlock[] = [];
  let blockStart = 0;
  let cursor = 0;

  const pushContentBlock = (endExclusive: number) => {
    if (endExclusive <= blockStart) {
      return;
    }
    const content = lines.slice(blockStart, endExclusive).join('\n').trim();
    if (!content) {
      return;
    }
    blocks.push({ type: 'content', startLine: blockStart + 1, endLine: endExclusive, content });
  };

  while (cursor < lines.length) {
    const isBlankLine = lines[cursor].trim() === '';
    if (isBlankLine) {
      pushContentBlock(cursor);
      blocks.push({ type: 'blank', startLine: cursor + 1, endLine: cursor + 1, content: '' });
      blockStart = cursor + 1;
    }
    cursor += 1;
  }

  pushContentBlock(lines.length);

  return blocks.length > 0 ? blocks : [{ type: 'blank', startLine: 1, endLine: 1, content: '' }];
}

function formatLineRange(lineRange: { startLine: number; endLine: number }) {
  return lineRange.startLine === lineRange.endLine ? `L${lineRange.startLine}` : `L${lineRange.startLine}-L${lineRange.endLine}`;
}

function formatLineRangeWithCount(lineRange: { startLine: number; endLine: number }) {
  const selectedLineCount = Math.max(1, lineRange.endLine - lineRange.startLine + 1);
  return `${formatLineRange(lineRange)} · ${selectedLineCount} 行`;
}

function getMarkdownStats(markdown: string) {
  return {
    lines: getMarkdownLineCount(markdown),
    characters: markdown.replace(/\s/g, '').length
  };
}

function getMarkdownLineCount(markdown: string) {
  return Math.max(1, markdown.split(/\r?\n/).length);
}

function extractMarkdownOutline(markdown: string) {
  return markdown
    .split('\n')
    .map((line, index) => {
      const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
      if (!match) {
        return null;
      }
      return {
        level: match[1].length,
        text: match[2].replace(/[#*_`]/g, '').trim(),
        line: index + 1
      };
    })
    .filter(Boolean) as Array<{ level: number; text: string; line: number }>;
}

function formatBreadcrumbPath(path: string) {
  const normalizedPath = path.replace(/^\.?\//, '').trim();
  const splitspaceIndex = normalizedPath.lastIndexOf('/Splitspace/');
  const relativePath = splitspaceIndex >= 0 ? normalizedPath.slice(splitspaceIndex + '/Splitspace/'.length) : normalizedPath;
  const segments = relativePath.split('/').map((segment) => segment.trim()).filter(Boolean);
  return segments.length > 0 ? segments.join(' > ') : path;
}

function FloatingMarkdownOutline({ outline, onClose }: { outline: Array<{ level: number; text: string; line: number }>; onClose: () => void }) {
  return (
    <aside className="markdown-outline-floating" aria-label="Markdown 浮动大纲">
      <div className="markdown-outline-floating-head">
        <strong>大纲</strong>
        <button type="button" onClick={onClose} aria-label="关闭大纲">
          <X size={12} />
        </button>
      </div>
      <div className="markdown-outline-floating-list">
        {outline.length > 0 ? (
          outline.map((item) => (
            <a key={`${item.line}-${item.text}`} style={{ paddingLeft: `${Math.max(0, item.level - 1) * 10}px` }} href={`#md-line-${item.line}`}>
              {item.text}
            </a>
          ))
        ) : (
          <span>暂无标题</span>
        )}
      </div>
    </aside>
  );
}

function ContinuousMarkdownPreview({
  tabId,
  markdown,
  isWrapEnabled,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  tabId: string;
  markdown: string;
  isWrapEnabled: boolean;
  annotations: PreviewAnnotation[];
  annotationDraft: PreviewAnnotationDraft;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  const paragraphs = useMemo(() => splitMarkdownBlocks(markdown), [markdown]);

  return (
    <div className={`continuous-markdown-preview ${isWrapEnabled ? 'wrap-enabled' : 'wrap-disabled'}`}>
      <article className="markdown-continuous-document">
        {paragraphs.map((paragraph) => {
          const paragraphAnnotations = paragraph.type === 'content'
            ? annotations.filter((annotation) => annotation.lineRange.startLine === paragraph.startLine && annotation.lineRange.endLine === paragraph.endLine)
            : [];
          const paragraphDraft = paragraph.type === 'content' && annotationDraft && annotationDraft.lineRange.startLine === paragraph.startLine && annotationDraft.lineRange.endLine === paragraph.endLine
              ? annotationDraft
              : null;

          return (
            <MarkdownParagraphPreview
              key={`${tabId}-${paragraph.startLine}-${paragraph.endLine}`}
              paragraph={paragraph}
              annotations={paragraphAnnotations}
              annotationDraft={paragraphDraft}
              onStartAnnotation={() => {
                if (paragraph.type === 'content') {
                  onStartAnnotation(tabId, { startLine: paragraph.startLine, endLine: paragraph.endLine });
                }
              }}
              onDraftChange={onDraftChange}
              onCancelDraft={onCancelDraft}
              onConfirmDraft={onConfirmDraft}
              onRemoveAnnotation={onRemoveAnnotation}
            />
          );
        })}
      </article>
    </div>
  );
}

function MarkdownParagraphPreview({
  paragraph,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  paragraph: MarkdownBlock;
  annotations: PreviewAnnotation[];
  annotationDraft: PreviewAnnotationDraft;
  onStartAnnotation: () => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  const visibleAnnotations = annotationDraft?.annotationId
    ? annotations.filter((annotation) => annotation.id !== annotationDraft.annotationId)
    : annotations;
  const lineNumbers = Array.from({ length: paragraph.endLine - paragraph.startLine + 1 }, (_, index) => paragraph.startLine + index);

  return (
    <section
      className={`markdown-paragraph-preview ${paragraph.type === 'blank' ? 'blank' : ''}`}
      aria-label={`Markdown ${formatLineRange(paragraph)}`}
      data-source-line-start={paragraph.startLine}
      data-source-line-end={paragraph.endLine}
    >
      <div className="markdown-line-gutter-block" aria-hidden="true">
        {lineNumbers.map((lineNumber) => <span key={lineNumber} id={`md-line-${lineNumber}`}>{lineNumber}</span>)}
      </div>
      <div className="markdown-paragraph-body">
        {paragraph.type === 'content' ? (
          <>
            <button
              type="button"
              className="paragraph-annotation-button"
              onClick={onStartAnnotation}
              aria-label={`批注 ${formatLineRange(paragraph)}`}
              title={`批注 ${formatLineRange(paragraph)}`}
            >
              批注
            </button>
            <div className="file-markdown-block-body splitspace-md-editor-preview" data-color-mode="light">
              <Suspense fallback={<div className="markdown-preview-loading">正在加载 Markdown 预览…</div>}>
                <MarkdownPreview source={paragraph.content} />
              </Suspense>
            </div>
          </>
        ) : (
          <div className="markdown-blank-line" aria-hidden="true" />
        )}
        {annotationDraft ? (
          <PreviewAnnotationDraftEditor
            draft={annotationDraft}
            onBodyChange={onDraftChange}
            onCancel={onCancelDraft}
            onConfirm={onConfirmDraft}
          />
        ) : null}
        {visibleAnnotations.length > 0 && (
          <div className="paragraph-annotations">
            {visibleAnnotations.map((annotation) => (
              <InlineAnnotationCard key={annotation.id} annotation={annotation} onRemove={onRemoveAnnotation} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function InlineAnnotationCard({ annotation, onRemove }: { annotation: PreviewAnnotation; onRemove: (annotationId: string) => void }) {
  return (
    <div className="inline-annotation-card" role="note">
      <div className="fvp-annotation-marker-head">
        <span className="fvp-annotation-title">
          <MessageCircle size={13} /> 批注
        </span>
        <span className="fvp-annotation-marker-tools">
          <code>{formatLineRangeWithCount(annotation.lineRange)}</code>
          <button type="button" className="fvp-annotation-remove" onClick={() => onRemove(annotation.id)} aria-label="删除批注">
            <X size={11} />
          </button>
        </span>
      </div>
      <p>{annotation.body}</p>
      <small>{annotation.createdAt}</small>
    </div>
  );
}

function MarkdownPreviewBlock({
  block,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation
}: {
  block: MarkdownBlock;
  annotations: PreviewAnnotation[];
  annotationDraft: PreviewAnnotationDraft;
  onStartAnnotation: () => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
}) {
  return (
    <article
      className="fvp-markdown-annotatable-block splitspace-markdown-block"
      id={`md-line-${block.startLine}`}
      data-source-line-start={block.startLine}
      data-source-line-end={block.endLine}
    >
      <button
        type="button"
        className="fvp-markdown-annotation-button"
        onClick={onStartAnnotation}
        aria-label={`批注 ${formatLineRange(block)}`}
        title={`批注 ${formatLineRange(block)}`}
      >
        批注
      </button>
      <div className="file-markdown-block-body splitspace-md-editor-preview" data-color-mode="light">
        <Suspense fallback={<div className="markdown-preview-loading">正在加载 Markdown 预览…</div>}>
          <MarkdownPreview source={block.content} />
        </Suspense>
      </div>
      {annotations.map((annotation) => (
        <PreviewAnnotationMarker key={annotation.id} annotation={annotation} onRemove={onRemoveAnnotation} />
      ))}
      {annotationDraft ? (
        <PreviewAnnotationDraftEditor
          draft={annotationDraft}
          onBodyChange={onDraftChange}
          onCancel={onCancelDraft}
          onConfirm={onConfirmDraft}
        />
      ) : null}
    </article>
  );
}

function PreviewAnnotationMarker({ annotation, onRemove }: { annotation: PreviewAnnotation; onRemove: (annotationId: string) => void }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="fvp-annotation-pin" role="note">
      <button
        type="button"
        className={`fvp-annotation-pin-button ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen((open) => !open)}
        aria-label={`查看 ${formatLineRange(annotation.lineRange)} 批注`}
        title={`查看 ${formatLineRange(annotation.lineRange)} 批注`}
      >
        <MessageCircle size={14} />
      </button>
      {isOpen && (
        <div className="fvp-annotation-popover">
          <div className="fvp-annotation-marker-head">
            <span className="fvp-annotation-title">
              <MessageCircle size={13} />
              批注
            </span>
            <span className="fvp-annotation-marker-tools">
              <code>{formatLineRangeWithCount(annotation.lineRange)}</code>
              <button type="button" className="fvp-annotation-remove" onClick={() => onRemove(annotation.id)} aria-label="删除批注">
                <X size={11} />
              </button>
            </span>
          </div>
          <p>{annotation.body}</p>
          <small>{annotation.createdAt}</small>
        </div>
      )}
    </div>
  );
}

function PreviewAnnotationDraftEditor({
  draft,
  onBodyChange,
  onCancel,
  onConfirm
}: {
  draft: NonNullable<PreviewAnnotationDraft>;
  onBodyChange: (body: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fvp-annotation-draft fvp-annotation-draft-inline" role="region" aria-label="Markdown 预览批注">
      <div className="fvp-annotation-draft-head">
        <span className="fvp-annotation-title">
          <MessageSquare size={13} />
          {draft.annotationId ? '编辑批注' : 'Markdown 预览批注'}
        </span>
        <code>{formatLineRangeWithCount(draft.lineRange)}</code>
      </div>
      <textarea
        className="fvp-annotation-draft-input"
        value={draft.body}
        onChange={(event) => onBodyChange(event.target.value)}
        placeholder="写下你想让 AI 注意的问题或要求"
      />
      <div className="fvp-annotation-draft-actions">
        <button type="button" className="ghost fvp-action-btn" onClick={onCancel}>取消</button>
        <button type="button" className="fvp-annotation-submit" disabled={!draft.body.trim()} onClick={onConfirm}>
          {draft.annotationId ? '保存修改' : '注释'}
        </button>
      </div>
    </div>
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
