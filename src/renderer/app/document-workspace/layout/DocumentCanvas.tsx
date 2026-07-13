import type { FileNode, Workspace } from '../../../../shared/domain';
import type { DocumentAnnotation, DocumentAnnotationDraft, DocumentMode, DocumentOutlineItem, DocumentTab } from '../types';
import { FileExplorer } from '../explorer/FileExplorer';
import { MarkdownCanvas } from '../renderers/markdown/MarkdownCanvas';
import { FloatingMarkdownOutline } from './FloatingMarkdownOutline';

type DocumentCanvasProps = {
  tab: DocumentTab;
  workspace?: Workspace;
  fileNodes: FileNode[];
  mode: DocumentMode;
  markdownValue: string;
  isWrapEnabled: boolean;
  showOutline: boolean;
  outline: DocumentOutlineItem[];
  annotations: DocumentAnnotation[];
  annotationDraft: DocumentAnnotationDraft;
  onMarkdownChange: (value: string) => void;
  onCloseOutline: () => void;
  onStartAnnotation: (tabId: string, lineRange: { startLine: number; endLine: number }) => void;
  onDraftChange: (body: string) => void;
  onCancelDraft: () => void;
  onConfirmDraft: () => void;
  onRemoveAnnotation: (annotationId: string) => void;
  onOpenDirectory: (directoryPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onSelectFileNode: (path: string, type: 'file' | 'directory') => void;
};

export function DocumentCanvas({
  tab,
  workspace,
  fileNodes,
  mode,
  markdownValue,
  isWrapEnabled,
  showOutline,
  outline,
  annotations,
  annotationDraft,
  onMarkdownChange,
  onCloseOutline,
  onStartAnnotation,
  onDraftChange,
  onCancelDraft,
  onConfirmDraft,
  onRemoveAnnotation,
  onOpenDirectory,
  onOpenFile,
  onSelectFileNode
}: DocumentCanvasProps) {
  const isDirectoryTab = tab.kind === 'directory';

  if (isDirectoryTab) {
    return (
      <FileExplorer
        workspace={workspace}
        fileNodes={fileNodes}
        directoryPath={tab.directoryPath ?? ''}
        onOpenDirectory={onOpenDirectory}
        onOpenFile={onOpenFile}
        onSelectFileNode={onSelectFileNode}
      />
    );
  }

  return (
    <>
      {showOutline && (
        <FloatingMarkdownOutline outline={outline} onClose={onCloseOutline} />
      )}
      <MarkdownCanvas
        tabId={tab.id}
        title={tab.title}
        mode={mode}
        markdownValue={markdownValue}
        isWrapEnabled={isWrapEnabled}
        annotations={annotations}
        annotationDraft={annotationDraft}
        onMarkdownChange={onMarkdownChange}
        onStartAnnotation={onStartAnnotation}
        onDraftChange={onDraftChange}
        onCancelDraft={onCancelDraft}
        onConfirmDraft={onConfirmDraft}
        onRemoveAnnotation={onRemoveAnnotation}
      />
    </>
  );
}
