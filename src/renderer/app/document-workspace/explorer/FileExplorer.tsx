import { useEffect, useMemo, useState } from 'react';
import type { FileNode, Workspace } from '../../../../shared/domain';
import { FileTree } from './FileTree';
import type { FileTreeNode } from './types';

type FileExplorerProps = {
  workspace?: Workspace;
  fileNodes: FileNode[];
  directoryPath: string;
  onOpenDirectory: (directoryPath: string) => void;
  onOpenFile: (filePath: string) => void;
  onSelectFileNode: (path: string, type: 'file' | 'directory') => void;
};

export function FileExplorer({ workspace, fileNodes, directoryPath, onOpenDirectory, onOpenFile, onSelectFileNode }: FileExplorerProps) {
  const treeNodes = useMemo(() => buildFileTree(fileNodes), [fileNodes]);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set(getDirectoryAncestorPaths(directoryPath)));
  const [selectedPath, setSelectedPath] = useState(directoryPath);

  useEffect(() => {
    setSelectedPath(directoryPath);
    setExpandedPaths((current) => {
      const next = new Set(current);
      for (const path of getDirectoryAncestorPaths(directoryPath)) {
        next.add(path);
      }
      if (directoryPath) {
        next.add(directoryPath);
      }
      return next;
    });
  }, [directoryPath]);

  const toggleDirectory = (path: string) => {
    setExpandedPaths((current) => {
      const next = new Set(current);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const openDirectory = (path: string) => {
    setSelectedPath(path);
    setExpandedPaths((current) => new Set([...current, ...getDirectoryAncestorPaths(path), path]));
    onOpenDirectory(path);
  };

  const selectNode = (path: string, type: 'file' | 'directory') => {
    setSelectedPath(path);
    onSelectFileNode(path, type);
  };

  return (
    <section className="project-directory-browser file-tree-panel" aria-label={`${workspace?.name ?? '项目'} 文件目录`}>
      <FileTree
        nodes={treeNodes}
        selectedPath={selectedPath}
        expandedPaths={expandedPaths}
        onSelect={selectNode}
        onToggleDirectory={toggleDirectory}
        onOpenDirectory={openDirectory}
        onOpenFile={onOpenFile}
      />
    </section>
  );
}

function getDirectoryAncestorPaths(directoryPath: string) {
  if (!directoryPath) {
    return [];
  }
  const segments = directoryPath.split('/').filter(Boolean);
  return segments.map((_, index) => segments.slice(0, index + 1).join('/'));
}

function buildFileTree(fileNodes: FileNode[]): FileTreeNode[] {
  const nodesByPath = new Map<string, FileTreeNode>();
  const roots: FileTreeNode[] = [];
  const sortedNodes = [...fileNodes].sort((first, second) => first.depth - second.depth || first.path.localeCompare(second.path));

  for (const fileNode of sortedNodes) {
    const node: FileTreeNode = {
      id: fileNode.id,
      name: fileNode.name,
      path: fileNode.path,
      type: fileNode.type,
      children: []
    };
    nodesByPath.set(node.path, node);
    const parentPath = node.path.split('/').slice(0, -1).join('/');
    const parent = parentPath ? nodesByPath.get(parentPath) : null;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (nodes: FileTreeNode[]) => {
    nodes.sort((first, second) => {
      if (first.type !== second.type) {
        return first.type === 'directory' ? -1 : 1;
      }
      return first.name.localeCompare(second.name);
    });
    nodes.forEach((node) => sortNodes(node.children));
  };
  sortNodes(roots);
  return roots;
}
