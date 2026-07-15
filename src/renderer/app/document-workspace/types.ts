export type DocumentTab = {
  id: string;
  workspaceId?: string;
  title: string;
  path: string;
  badge: string;
  description: string;
  markdown: string;
  kind?: 'directory' | 'markdown';
  directoryPath?: string;
  selectedPath?: string;
  selectedType?: 'file' | 'directory';
  isEmpty?: boolean;
};

export type DocumentAnnotation = {
  id: string;
  tabId: string;
  lineRange: { startLine: number; endLine: number };
  body: string;
  createdAt: string;
};

export type DocumentAnnotationDraft = {
  tabId: string;
  annotationId?: string;
  lineRange: { startLine: number; endLine: number };
  body: string;
} | null;

export type DocumentMode = 'preview' | 'edit';

export type DocumentOutlineItem = {
  level: number;
  text: string;
  line: number;
};
