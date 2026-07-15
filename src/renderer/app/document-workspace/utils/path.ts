import type { Workspace } from '../../../../shared/domain';

type BreadcrumbSegment = {
  label: string;
  directoryPath: string;
  clickable: boolean;
};

export function getBreadcrumbSegments(pathValue: string, workspace?: Workspace): BreadcrumbSegment[] {
  const normalizedPath = normalizeDocumentPath(pathValue, workspace);
  const segments = normalizedPath.split('/').map((segment) => segment.trim()).filter(Boolean);
  const workspaceRootPath = workspace?.rootPath?.replace(/\/$/, '');
  const workspaceRootLabel = workspaceRootPath ? `./${workspaceRootPath.split('/').filter(Boolean).pop() ?? workspace?.name ?? 'Workspace'}` : '';
  if (segments.length === 0) {
    return [{ label: workspaceRootLabel || workspace?.name || '当前项目', directoryPath: '', clickable: true }];
  }
  const relativeSegments = segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    const directoryPath = isLast ? segments.slice(0, index).join('/') : segments.slice(0, index + 1).join('/');
    return {
      label: segment,
      directoryPath,
      clickable: directoryPath !== '' || !isLast
    };
  });

  return workspaceRootLabel
    ? [{ label: workspaceRootLabel, directoryPath: '', clickable: true }, ...relativeSegments]
    : relativeSegments;
}

export function normalizeDocumentPath(pathValue: string, workspace?: Workspace) {
  const trimmedPath = pathValue.trim().replace(/^\.\//, '');
  const workspaceRootPath = workspace?.rootPath?.replace(/\/$/, '');
  if (workspaceRootPath && isPathInsideOrEqual(workspaceRootPath, trimmedPath)) {
    return trimmedPath.slice(workspaceRootPath.length).replace(/^\//, '');
  }
  return trimmedPath;
}

function isPathInsideOrEqual(rootPath: string, targetPath: string) {
  return targetPath === rootPath || targetPath.startsWith(`${rootPath}/`);
}
