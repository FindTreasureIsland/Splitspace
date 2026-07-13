import { useEffect, useMemo, useState } from 'react';
import type { FileNode, Workspace } from '../../../../shared/domain';
import type { DocumentAnnotation, DocumentAnnotationDraft, DocumentMode, DocumentTab } from '../types';
import { DocumentCanvas } from './DocumentCanvas';
import { DocumentFooter } from './DocumentFooter';
import { DocumentHeader } from './DocumentHeader';
import { extractMarkdownOutline, getMarkdownStats } from '../renderers/markdown/MarkdownCanvas';

type DocumentWorkspaceProps = {
  tab: DocumentTab;
  workspace?: Workspace;
  fileNodes: FileNode[];
  annotations: DocumentAnnotation[];
  annotationDraft: DocumentAnnotationDraft;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
  onOpenDirectory: (directoryPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onSelectFileNode: (path: string, type: 'file' | 'directory') => void;
  onAddToContext?: (document: { title: string; path: string; markdown: string; kind?: string }) => void;
};

export function DocumentWorkspace({
  tab,
  workspace,
  fileNodes,
  annotations,
  annotationDraft,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation,
  onOpenDirectory,
  onOpenFile,
  onSelectFileNode,
  onAddToContext
}: DocumentWorkspaceProps) {
  const isDirectoryTab = tab.kind === 'directory';
  const [mode, setMode] = useState<DocumentMode>(tab.isEmpty ? 'edit' : 'preview');
  const [showOutline, setShowOutline] = useState(false);
  const [isWrapEnabled] = useState(true);
  const [markdownValue, setMarkdownValue] = useState(tab.markdown);

  useEffect(() => {
    setMarkdownValue(tab.markdown);
    setMode(tab.isEmpty ? 'edit' : 'preview');
    setShowOutline(false);
  }, [tab.id, tab.markdown, tab.isEmpty]);

  const outline = useMemo(() => extractMarkdownOutline(markdownValue), [markdownValue]);
  const markdownStats = useMemo(() => getMarkdownStats(markdownValue), [markdownValue]);

  const copyMarkdown = () => {
    void navigator.clipboard?.writeText(markdownValue);
  };

  return (
    <aside className="rule-preview">
      <DocumentHeader
        tab={tab}
        workspace={workspace}
        fileNodes={fileNodes}
        isDirectoryTab={isDirectoryTab}
        onOpenDirectory={onOpenDirectory}
        onOpenFile={onOpenFile}
        onSelectFileNode={onSelectFileNode}
      />

      <DocumentCanvas
        tab={tab}
        workspace={workspace}
        fileNodes={fileNodes}
        mode={mode}
        markdownValue={markdownValue}
        isWrapEnabled={isWrapEnabled}
        showOutline={showOutline}
        outline={outline}
        annotations={annotations}
        annotationDraft={annotationDraft}
        onMarkdownChange={setMarkdownValue}
        onCloseOutline={() => setShowOutline(false)}
        onStartAnnotation={onStartAnnotation}
        onDraftChange={onDraftChange}
        onCancelDraft={onCancelDraft}
        onConfirmDraft={onConfirmDraft}
        onRemoveAnnotation={onRemoveAnnotation}
        onOpenDirectory={onOpenDirectory}
        onOpenFile={onOpenFile}
        onSelectFileNode={onSelectFileNode}
      />

      {!isDirectoryTab && (
        <DocumentFooter
          lines={markdownStats.lines}
          characters={markdownStats.characters}
          annotationCount={annotations.length}
          mode={mode}
          showOutline={showOutline}
          onCopy={copyMarkdown}
          onAddToContext={() => onAddToContext?.({ title: tab.title, path: tab.path, markdown: markdownValue, kind: tab.kind })}
          onToggleMode={() => setMode((current) => (current === 'preview' ? 'edit' : 'preview'))}
          onToggleOutline={() => setShowOutline((visible) => !visible)}
        />
      )}
    </aside>
  );
}
