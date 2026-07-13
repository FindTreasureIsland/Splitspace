import { FileTreeNodeRow } from './FileTreeNode';
import type { FileTreeNode } from './types';

type FileTreeProps = {
  nodes: FileTreeNode[];
  selectedPath: string;
  expandedPaths: Set<string>;
  onSelect: (path: string, type: 'file' | 'directory') => void;
  onToggleDirectory: (path: string) => void;
  onOpenDirectory: (path: string) => void;
  onOpenFile: (path: string) => void;
};

export function FileTree({ nodes, selectedPath, expandedPaths, onSelect, onToggleDirectory, onOpenDirectory, onOpenFile }: FileTreeProps) {
  return (
    <div className="file-tree-list">
      {nodes.length > 0 ? (
        nodes.map((node) => (
          <FileTreeNodeRow
            key={node.path}
            node={node}
            depth={0}
            selectedPath={selectedPath}
            expandedPaths={expandedPaths}
            onSelect={onSelect}
            onToggleDirectory={onToggleDirectory}
            onOpenDirectory={onOpenDirectory}
            onOpenFile={onOpenFile}
          />
        ))
      ) : (
        <div className="file-tree-empty">暂无文件</div>
      )}
    </div>
  );
}
