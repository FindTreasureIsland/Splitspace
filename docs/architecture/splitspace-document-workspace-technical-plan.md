# Splitspace 右侧 Document Workspace 技术方案

> 更新日期：2026-07-12  
> 依据：`splitspace-system-architecture.md` 的 Electron Client + 轻量服务端同步层技术框架。  
> 适用范围：Splitspace 桌面端右侧文档工作区、文件浏览、文档预览、Markdown 编辑、备注、AI 文档上下文访问。

## 1. 模块定位

Splitspace 右侧区域定义为 **Document Workspace（文档工作区）**，不是单纯的 Markdown 编辑器，也不是临时文件预览面板。

它负责把 Workspace 本地文件转化为可浏览、可引用、可备注、可被 Agent 使用的协作上下文：

- 浏览 Workspace 文件目录。
- 管理多个打开文档的 Tab。
- 预览 Markdown、PDF、DOCX、图片等文档。
- 编辑 Markdown，并保留未保存、AI 修改和备注状态。
- 为 Task、Message 和 Agent Run 创建 `ContextRef`。
- 通过 Note 记录人类与 Agent 围绕文档的工作备注。
- 将文档读取、修改和备注结果回写为 Workspace Context。

核心原则：

> Document 是 Workspace Context 的入口，右侧区域围绕 Document 展开文件浏览、编辑、备注和 AI 上下文访问。

## 2. 架构边界

Document Workspace 必须遵守 Splitspace 系统架构中的进程边界：

- Renderer 只负责 React UI、视图状态和用户交互投影。
- Renderer 不直接调用 `fs`、`child_process`、`process.env` 或拼接本地路径读写文件。
- Preload 通过 `window.splitspace` 暴露 typed IPC client。
- Main process 负责文件系统访问、路径 canonicalize、workspace-scoped 权限校验、文件监听和本地持久化。
- 文档备注、上下文引用、AI 修改记录必须能进入本地 store 和 sync outbox。
- Agent 只能通过受控 API 获取文档内容或片段，不能绕过 Workspace 权限边界访问磁盘。

## 3. 技术栈

右侧 Document Workspace 以 `splitspace-system-architecture.md` 中的技术栈为准。

| 层级 | 技术选型 | 用途 |
|---|---|---|
| Desktop shell | Electron + TypeScript | 桌面窗口、菜单、系统打开、IPC、文件权限能力 |
| Renderer | React + TypeScript + Vite | Document Workspace UI、Tab、Explorer、Canvas、Footer |
| Preload | Electron contextBridge + typed IPC client | 暴露安全文档和文件 API |
| Main process | Node.js、fs、chokidar、SQLite | 文件读写、文件树、watcher、文档状态、本地存储 |
| State | Zustand / Jotai / Redux Toolkit（二选一）+ TanStack Query | UI 状态、文档缓存、乐观更新、服务端同步状态 |
| Editor/View | CodeMirror、react-virtual | Markdown 编辑、长文档和大目录虚拟化 |
| Local storage | SQLite + JSON config + workspace sidecar metadata | 文档 Tab、Note、ContextRef、文件索引、同步 outbox |
| Server sync | Cloudflare Workers / Node API + Postgres/D1（二选一） | Note、Context Item、文档摘要、团队共享状态同步 |

不采用以下作为当前方案默认栈：

- 不采用 Next.js 作为桌面端 Renderer 框架。
- 不采用 Tauri File API 作为文件访问层。
- 不在第一阶段引入完整块编辑器或实时协同框架。

## 4. 布局结构

右侧 Document Workspace 沿用当前 Splitspace 原型的右边栏 UI 布局，不把现有 Topbar 内的 Tab 和控制按钮下沉到右侧面板内部。

布局原则：

- 全局 Topbar 继续承载会话 Tab、文档 Tab、右侧最大化、Terminal / Document Workspace 切换和右栏折叠按钮。
- 右侧面板主体继续承载 `DocumentHeader`、`DocumentCanvas` 和 `DocumentFooter`。
- 文档能力升级时只替换右侧主体内容和数据模型，不改变当前右栏在三栏 Shell 中的位置、宽度拖拽、折叠和最大化交互。
- Terminal 仍作为右侧区域的并列模式保留，通过 Topbar 按钮在 Terminal 和 Document Workspace 之间切换。

当前布局结构：

```text
Splitspace Shell

┌─────────────────────────────────────────────────────────────────────┐
│ Topbar                                                             │
│ left toggle | conversation tabs | document tabs | right actions     │
├──────────────┬──────────────────────────────┬──────────────────────┤
│ Left Sidebar │ Workspace Panel              │ Right Sidebar         │
│              │ Task / Message / Composer    │ Document Workspace    │
│              │                              │ or Terminal          │
├──────────────┴──────────────────────────────┴──────────────────────┤
│ Right Sidebar keeps resize / collapse / maximize shell behavior     │
└─────────────────────────────────────────────────────────────────────┘

Right Sidebar: Document Workspace mode

┌─────────────────────────────────────────────┐
│ DocumentHeader                              │
│ breadcrumb / status / document actions      │
├──────────────┬──────────────────────────────┤
│ FileExplorer │ DocumentCanvas               │
│              │ Markdown / PDF / DOCX / Image│
│              │ Note anchors / AI operations │
├──────────────┴──────────────────────────────┤
│ DocumentFooter                              │
│ lines words notes | copy edit outline context│
└─────────────────────────────────────────────┘
```

### 4.1 Topbar 保留约束

Topbar 上已有按钮和交互必须保留，不因为 Document Workspace 升级而删除或移动：

| 区域 | 必须保留的能力 |
|---|---|
| Left toggle | 显示或隐藏左侧 Sidebar |
| Conversation tabs | 切换、关闭 Task / Conversation Tab，创建新 Tab |
| Document tabs | 切换和关闭当前打开的 Document Tab |
| Right maximize | 最大化或恢复右侧栏 |
| Terminal mode | 切换到 Terminal 右栏模式 |
| Document mode | 切换到 Document Workspace 右栏模式 |
| Right toggle | 显示或隐藏右侧 Sidebar |

后续如果新增 Context、Note 或 AI 文档操作入口，优先放在 `DocumentHeader`、`DocumentFooter` 或文档内容区内；只有影响整个右栏模式的动作才进入 Topbar。

布局组件：

```text
src/renderer/app/document-workspace/
├── layout/
│   ├── DocumentWorkspace.tsx
│   ├── DocumentTabs.tsx
│   ├── DocumentHeader.tsx
│   ├── DocumentCanvas.tsx
│   └── DocumentFooter.tsx
├── explorer/
│   ├── FileExplorer.tsx
│   ├── FileTree.tsx
│   └── FileTreeNode.tsx
├── renderers/
│   ├── markdown/
│   ├── pdf/
│   ├── docx/
│   └── image/
├── notes/
├── store/
└── utils/
```

## 5. 核心组件职责

| 组件 | 职责 |
|---|---|
| `DocumentWorkspace` | 右侧区域总容器，协调 Tab、Explorer、Canvas、Footer 和文档状态 |
| `DocumentTabs` | 管理打开文档、激活文档、固定、关闭、dirty、AI editing 状态；渲染位置继续保留在全局 Topbar 的文档 Tab 区域 |
| `DocumentHeader` | 展示 breadcrumb、文档状态、打开外部软件、Reveal in Finder、加入 Context 等动作 |
| `FileExplorer` | 展示 workspace-scoped 文件树、搜索、选择、打开目录和文件 |
| `DocumentCanvas` | 根据文档类型选择对应 renderer，并承载 Note anchor、AI 操作入口 |
| `DocumentFooter` | 展示文档统计、备注数、编辑/预览模式、复制、大纲、加入 Context 等状态和动作 |
| `DocumentNotePanel` | 展示当前文档备注、解决状态和 AI 根据备注修改入口 |

## 6. 文档类型与渲染策略

Document Workspace 统一使用 `DocumentTab` 管理打开对象。第一阶段支持目录和 Markdown，第二阶段扩展 PDF、DOCX 和图片。

```ts
type DocumentKind = 'directory' | 'markdown' | 'pdf' | 'docx' | 'image' | 'text' | 'unsupported';

interface DocumentTab {
  id: string;
  workspaceId: string;
  path: string;
  title: string;
  kind: DocumentKind;
  pinned: boolean;
  dirty: boolean;
  aiEditing: boolean;
  selectedPath?: string;
  preview?: boolean;
  status?: 'idle' | 'loading' | 'ready' | 'error';
  errorMessage?: string;
}
```

Renderer registry：

```ts
const documentRenderers = {
  directory: DirectoryCanvas,
  markdown: MarkdownCanvas,
  pdf: PdfViewer,
  docx: DocxViewer,
  image: ImageViewer,
  text: TextViewer,
  unsupported: UnsupportedDocumentView
};
```

不同类型能力：

| 类型 | MVP 能力 | 后续能力 |
|---|---|---|
| Directory | 文件树、选择文件、打开文件、打开目录 | 大目录虚拟化、搜索高亮、Git/AI 状态 |
| Markdown | 预览、编辑、复制、大纲、备注、加入 Context | CodeMirror、AI Command、局部 diff、块级 Note |
| PDF | 预览、页码、缩放、复制文本、加入 Context | 搜索、页面引用、摘要、问答 |
| DOCX | 预览、文本抽取、加入 Context | 样式增强、表格结构抽取、摘要 |
| Image | 预览、缩放、尺寸信息、加入 Context | OCR、区域 Note、Vision Agent |

## 7. 文件系统与 IPC 设计

Renderer 只调用 `window.splitspace.documents` 和 `window.splitspace.files`，所有文件操作进入 Main process。

建议 preload API：

```ts
window.splitspace.documents = {
  openDocument(input: { workspaceId: string; path: string }): Promise<DocumentSnapshot>;
  saveMarkdown(input: { workspaceId: string; path: string; markdown: string; baseHash?: string }): Promise<DocumentSnapshot>;
  getDocumentText(input: { workspaceId: string; path: string }): Promise<DocumentTextSnapshot>;
  createContextRef(input: CreateDocumentContextRefInput): Promise<ContextRef>;
  listNotes(input: { workspaceId: string; path: string }): Promise<DocumentNote[]>;
  saveNote(input: SaveDocumentNoteInput): Promise<DocumentNote>;
  resolveNote(input: { workspaceId: string; noteId: string }): Promise<DocumentNote>;
};

window.splitspace.files = {
  listTree(input: { workspaceId: string; path?: string; depth?: number }): Promise<FileNode[]>;
  search(input: { workspaceId: string; query: string; limit?: number }): Promise<FileSearchResult[]>;
  revealInFinder(input: { workspaceId: string; path: string }): Promise<void>;
  openExternal(input: { workspaceId: string; path: string }): Promise<void>;
};
```

Main process 服务职责：

| Service | 职责 |
|---|---|
| `FileSystemService` | canonicalize path、校验路径在 Workspace 内、读取文件、写入 Markdown、打开系统软件 |
| `FileIndexService` | 建立 `file_index` 投影、文件类型识别、文件大小和 mtime 缓存 |
| `DocumentService` | 构造 `DocumentSnapshot`、Markdown hash、dirty 检测、文档文本抽取 |
| `DocumentNoteService` | 保存 Note、解决 Note、生成 Note 关联 Context Item |
| `ContextService` | 根据文档片段、文件路径、Note anchor 创建 `ContextRef` 和 `ContextItem` |

## 8. 本地数据模型

新增或扩展以下本地数据投影。

### 8.1 document_tabs

保存可恢复的打开文档状态。

| 字段 | 说明 |
|---|---|
| `id` | Tab ID |
| `workspaceId` | 所属 Workspace |
| `path` | workspace-relative path |
| `kind` | 文档类型 |
| `pinned` | 是否固定 |
| `dirty` | 是否有未保存修改 |
| `activeAt` | 最近激活时间 |

### 8.2 document_notes

保存文档备注，不直接等同传统 Comment。

| 字段 | 说明 |
|---|---|
| `id` | Note ID |
| `workspaceId` | 所属 Workspace |
| `documentPath` | workspace-relative path |
| `anchorJson` | 行号、quote、blockId、页面、图片区域等 anchor |
| `content` | 备注内容 |
| `status` | `open` / `resolved` |
| `source` | `human` / `agent` |
| `syncState` | 本地同步状态 |

### 8.3 context_refs

复用系统架构中的 `context_refs`，用于 Task 或 Message 引用文档片段。

| 字段 | 说明 |
|---|---|
| `type` | `file` / `document_range` / `document_note` |
| `path` | workspace-relative path |
| `rangeJson` | Markdown 行区间、PDF 页码、DOCX 文本范围、图片区域 |
| `snapshotHash` | 创建引用时的文档 hash，避免 Agent 使用过期上下文 |

## 9. Markdown 编辑策略

Markdown 是 MVP 中唯一可编辑文档格式。第一阶段不引入完整块编辑器，采用渐进增强策略。

### 9.1 第一阶段

- 使用现有 `textarea` 或升级为 CodeMirror。
- 支持 Markdown preview、编辑模式切换、复制、大纲、行数、字数、Note。
- 保存时调用 `documents.saveMarkdown`，由 Main process 写入文件并更新 hash。
- 创建 ContextRef 时记录行号、quote 和 snapshotHash。

### 9.2 第二阶段

- 引入 CodeMirror 作为主编辑器，支持更稳定的 selection、range、diff 和大文档性能。
- 引入 AI Command，而不是让 Agent 直接写文件。
- 支持局部替换、插入、重写建议和人工确认。

### 9.3 第三阶段

- 如需要块级 Note、blockId 和富文本交互，再评估 Plate Lite。
- Plate 只作为 Markdown 编辑内核增强，不改变 Markdown 文件仍是源格式的原则。

AI 修改命令模型：

```ts
type DocumentCommand =
  | {
      type: 'replace_range';
      path: string;
      range: { startLine: number; endLine: number };
      markdown: string;
      reason?: string;
    }
  | {
      type: 'insert_after';
      path: string;
      line: number;
      markdown: string;
      reason?: string;
    };
```

执行流程：

```text
User instruction / Note
→ Create DocumentCommand
→ Show diff in Document Workspace
→ Human accepts or rejects
→ Main process writes Markdown
→ ContextService records output / decision
→ SyncService appends outbox event
```

## 10. Note 系统

Document Note 是人与 Agent 围绕文档工作的备注，不等同于多人实时评论。

用途：

- 标记问题、风险和待确认点。
- 给 Agent 留局部修改任务。
- 记录审核意见和修改依据。
- 将文档局部问题转化为 Task 或 Context Item。

Note anchor：

```ts
type DocumentNoteAnchor =
  | { kind: 'markdown_range'; startLine: number; endLine: number; quote: string }
  | { kind: 'pdf_page'; page: number; quote?: string }
  | { kind: 'docx_text'; quote: string; occurrence?: number }
  | { kind: 'image_region'; x: number; y: number; width: number; height: number };

interface DocumentNote {
  id: string;
  workspaceId: string;
  documentPath: string;
  anchor: DocumentNoteAnchor;
  content: string;
  status: 'open' | 'resolved';
  source: 'human' | 'agent';
  createdAt: string;
  resolvedAt?: string;
}
```

第一阶段只实现 Markdown 行区间 Note；PDF 页码、DOCX 文本和图片区域作为扩展。

## 11. Agent 上下文访问

Document Workspace 与 Agent Runtime 的连接点不是直接文件读写，而是 `ContextRef` 和 `ContextItem`。

关键能力：

- 用户可以从右栏把整个文档、文档片段、Note 或目录加入当前 Task Context。
- Agent Run 启动前，TaskService 根据 ContextRef 请求 DocumentService 获取受控快照。
- DocumentService 返回内容、路径、hash、range、mime type 和必要元数据。
- Agent 输出如果修改文档，必须生成 DocumentCommand，并等待用户确认。
- 用户确认后，修改结果进入 ContextService，形成可同步、可追踪的 Context Item。

上下文输入结构：

```ts
interface DocumentContextSnapshot {
  workspaceId: string;
  path: string;
  kind: DocumentKind;
  hash: string;
  range?: { startLine?: number; endLine?: number; page?: number };
  contentText?: string;
  metadata: {
    size?: number;
    mtime?: string;
    mimeType?: string;
  };
}
```

## 12. 性能策略

- 文件树默认懒加载，避免一次性读取整个 Workspace。
- 大目录使用 `react-virtual` 虚拟化渲染。
- 文件索引由 Main process 维护，Renderer 只消费投影结果。
- 大 Markdown 文件优先静态预览，编辑时再加载编辑器。
- PDF、DOCX 和图片 renderer 按需 lazy import。
- 文档内容读取和文本抽取结果按 path + hash 缓存。
- 文件 watcher 只更新索引和脏状态，不直接刷新用户正在编辑的内容。

## 13. 安全策略

- 所有路径必须是 workspace-relative path；Main process 统一 canonicalize 后校验不能逃逸 Workspace root。
- Renderer 不接收绝对路径作为可执行读写依据，只显示必要路径信息。
- `openExternal` 和 `revealInFinder` 只能作用于已注册 Workspace 内文件。
- Markdown 保存必须带 baseHash 或 mtime，用于检测外部修改冲突。
- Agent 不能直接调用文件写入 API，只能产出 DocumentCommand。
- Secret、token、环境变量不得写入 Document Note、Context Item 或 Message。
- 文件内容进入 Context 前需要记录 snapshotHash，便于后续判断上下文是否过期。

## 14. 实施阶段

### Phase 1：Document Workspace 基座

- 扩展 `DocumentTab`，支持 `directory`、`markdown` 和文档状态字段。
- 稳定 `DocumentTabs`、`DocumentHeader`、`FileExplorer`、`DocumentCanvas`、`DocumentFooter` 的职责边界。
- 保留当前 Topbar 按钮和右侧栏 Shell 交互，只将右侧 `preview` 的产品语义升级为 Document Workspace。
- 实现 Markdown 预览、编辑、复制、大纲、备注和加入 Context。
- 文件读取、保存和打开外部软件全部走 typed IPC。

### Phase 2：多类型文档预览

- 引入 renderer registry。
- 增加 PDF、DOCX、Image、Text、Unsupported renderer。
- 增加每种文件类型的 footer 状态和 ContextRef range 模型。
- 增加大目录懒加载和虚拟化。

### Phase 3：AI 文档操作

- 引入 DocumentCommand 和局部 diff UI。
- 支持从 Note 生成 AI 修改指令。
- 支持用户接受、拒绝和回写修改结果。
- 将 AI 修改、人工确认和文档结果写入 ContextItem。

### Phase 4：团队共享与高级协作

- 同步 Document Note、文档摘要、重要上下文引用。
- 服务端 Pi Agent 可基于文档 Context 生成 Summary、风险和待决事项。
- 后续如需要多人实时编辑，再评估 Yjs / Hocuspocus。

## 15. 验收标准

| 能力 | 验收标准 |
|---|---|
| 文件浏览 | 用户能在右侧浏览当前 Workspace 目录，并打开 Markdown 文件 |
| 文档 Tab | 用户能打开多个文档、切换、关闭、固定，并恢复最近打开状态 |
| Markdown 编辑 | 用户能编辑并保存 Markdown，外部修改冲突不会被静默覆盖 |
| 文档备注 | 用户能对 Markdown 行区间添加、删除、解决 Note |
| 加入 Context | 用户能把文档或片段加入当前 Task Context，Agent Run 能读取受控快照 |
| 安全边界 | Renderer 无直接磁盘访问，越界路径被 Main process 拒绝 |
| 多类型预览 | PDF、DOCX、图片至少能预览，并可作为 Context 输入 |
| AI 修改 | Agent 修改以 Command + Diff 形式出现，必须经用户确认后写入文件 |

## 16. 当前代码迁移建议

当前代码已存在 `src/renderer/app/document-workspace/` 模块，可按增量方式迁移：

1. 保留现有 `DocumentWorkspace` 作为右栏总入口。
2. 先扩展 `DocumentTab` 类型，不急于重写布局。
3. 将现有 Markdown preview/editor 包装成 `MarkdownCanvas` renderer。
4. 将 annotation 命名逐步迁移到 Document Note，但保留兼容层。
5. 将文件读取、保存、打开目录等能力收敛到 preload IPC。
6. 最后再引入 PDF、DOCX、Image renderer 和虚拟化文件树。
