import { useState } from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import type { FileNode, Workspace } from '../../../../shared/domain';
import type { DocumentTab } from '../types';
import { FileExplorer } from '../explorer/FileExplorer';
import { getBreadcrumbSegments, normalizeDocumentPath } from '../utils/path';

type DocumentHeaderProps = {
  tab: DocumentTab;
  workspace?: Workspace;
  fileNodes: FileNode[];
  isDirectoryTab: boolean;
  onOpenDirectory: (directoryPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onSelectFileNode: (path: string, type: 'file' | 'directory') => void;
};

type BreadcrumbSegment = {
  label: string;
  directoryPath: string;
  clickable: boolean;
};

export function DocumentHeader({ tab, workspace, fileNodes, isDirectoryTab, onOpenDirectory, onOpenFile, onSelectFileNode }: DocumentHeaderProps) {
  const [showDirectoryPopover, setShowDirectoryPopover] = useState(false);
  const breadcrumbSegments = getBreadcrumbSegments(tab.path, workspace);
  const directoryTreePath = tab.directoryPath ?? tab.selectedPath ?? normalizeDocumentPath(tab.path, workspace);

  return (
    <header className="markdown-window-header">
      <div className="markdown-header-title-block">
        <BreadcrumbPath
          segments={breadcrumbSegments}
          onOpenDirectory={onOpenDirectory}
        />
      </div>
      <div className="markdown-header-actions">
        <div className="directory-popover-wrap">
          <button
            type="button"
            className={`markdown-header-icon-button ${showDirectoryPopover ? 'active' : ''}`}
            onClick={() => setShowDirectoryPopover((open) => !open)}
            aria-label="打开目录"
            title="打开目录"
          >
            <FolderOpen size={14} />
          </button>
          {showDirectoryPopover && (
            <div className="directory-tree-popover" role="dialog" aria-label="当前文件目录树">
              <FileExplorer
                workspace={workspace}
                fileNodes={fileNodes}
                directoryPath={directoryTreePath}
                onOpenDirectory={onOpenDirectory}
                onOpenFile={(filePath) => {
                  setShowDirectoryPopover(false);
                  onOpenFile(filePath);
                }}
                onSelectFileNode={onSelectFileNode}
              />
            </div>
          )}
        </div>
        {!isDirectoryTab && <button type="button" className="markdown-header-icon-button" aria-label="外部打开" title="外部打开">
          <ExternalLink size={14} />
        </button>}
      </div>
    </header>
  );
}

function BreadcrumbPath({ segments, onOpenDirectory }: { segments: BreadcrumbSegment[]; onOpenDirectory: (directoryPath: string) => void }) {
  return (
    <nav className="markdown-breadcrumb-path" aria-label="文档路径">
      {segments.map((segment, index) => (
        <span key={`${segment.directoryPath}-${segment.label}-${index}`} className="markdown-breadcrumb-segment">
          {index > 0 && <span className="markdown-breadcrumb-separator">&gt;</span>}
          {segment.clickable ? (
            <button type="button" title={`打开目录 ${segment.directoryPath || '项目根目录'}`} onClick={() => onOpenDirectory(segment.directoryPath)}>
              {segment.label}
            </button>
          ) : (
            <span title={segment.label}>{segment.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
