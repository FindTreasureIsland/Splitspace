import { FileText, Folder, FolderOpen } from 'lucide-react';
import type { FileTreeNode } from './types';

type FileTreeNodeRowProps = {
  node: FileTreeNode;
  depth: number;
  selectedPath: string;
  expandedPaths: Set<string>;
  onSelect: (path: string, type: 'file' | 'directory') => void;
  onToggleDirectory: (path: string) => void;
  onOpenDirectory: (path: string) => void;
  onOpenFile: (path: string) => void;
};

export function FileTreeNodeRow({ node, depth, selectedPath, expandedPaths, onSelect, onToggleDirectory, onOpenDirectory, onOpenFile }: FileTreeNodeRowProps) {
  const isFolder = node.type === 'directory';
  const isExpanded = isFolder && expandedPaths.has(node.path);
  const hasChildren = node.children.length > 0;

  return (
    <div>
      <div className="file-tree-row-wrap">
        <button
          type="button"
          className={`file-tree-row ${isFolder ? 'is-folder' : 'is-file'} ${isExpanded ? 'is-expanded' : ''} ${selectedPath === node.path ? 'is-selected' : ''}`}
          style={{ paddingLeft: `${depth * 10}px` }}
          onClick={() => onSelect(node.path, node.type)}
          onDoubleClick={() => {
            if (isFolder) {
              onOpenDirectory(node.path);
            } else {
              onOpenFile(node.path);
            }
          }}
          title={node.path}
        >
          {isFolder && hasChildren ? <span className={`file-tree-chevron ${isExpanded ? 'is-open' : ''}`}>›</span> : <span className="file-tree-spacer" />}
          <span className="file-tree-icon" aria-hidden="true">
            {isFolder ? (isExpanded ? <FolderOpen size={15} /> : <Folder size={15} />) : <FileText size={14} />}
          </span>
          <span className="file-tree-name">{node.name}</span>
        </button>
        {isFolder && hasChildren && (
          <button type="button" className="file-tree-toggle-overlay" onClick={() => onToggleDirectory(node.path)} aria-label={`${isExpanded ? '收起' : '展开'} ${node.name}`}>
            <span className={`file-tree-chevron ${isExpanded ? 'is-open' : ''}`}>›</span>
          </button>
        )}
      </div>
      {isFolder && isExpanded && hasChildren && (
        <div>
          {node.children.map((child) => (
            <FileTreeNodeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              expandedPaths={expandedPaths}
              onSelect={onSelect}
              onToggleDirectory={onToggleDirectory}
              onOpenDirectory={onOpenDirectory}
              onOpenFile={onOpenFile}
            />
          ))}
        </div>
      )}
    </div>
  );
}
