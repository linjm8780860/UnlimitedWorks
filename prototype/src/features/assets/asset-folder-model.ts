import type { AssetFolder } from '@/lib/types';

export function normalizeAssetFolderPath(value: string) {
  return value
    .trim()
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .filter((segment) => segment !== '.' && segment !== '..')
    .join('/');
}

export function assetFolderParentPath(path: string) {
  const normalized = normalizeAssetFolderPath(path);
  const segments = normalized.split('/').filter(Boolean);
  segments.pop();
  return segments.join('/');
}

export function joinAssetFolderPath(parentPath: string, name: string) {
  const parent = normalizeAssetFolderPath(parentPath);
  const folderName = normalizeAssetFolderPath(name);
  return [parent, folderName].filter(Boolean).join('/');
}

export function isAssetPathWithin(path: string, parentPath: string) {
  const target = normalizeAssetFolderPath(path);
  const parent = normalizeAssetFolderPath(parentPath);
  return Boolean(parent) && (target === parent || target.startsWith(`${parent}/`));
}

export function assetFolderBreadcrumbs(path: string) {
  const segments = normalizeAssetFolderPath(path).split('/').filter(Boolean);
  return segments.map((label, index) => ({
    label,
    path: segments.slice(0, index + 1).join('/'),
  }));
}

export function renameAssetFolderPath(
  path: string,
  oldPath: string,
  newPath: string,
) {
  const normalized = normalizeAssetFolderPath(path);
  return isAssetPathWithin(normalized, oldPath)
    ? `${newPath}${normalized.slice(normalizeAssetFolderPath(oldPath).length)}`
    : normalized;
}

export function assetFolderChildren(
  folders: AssetFolder[],
  parentPath: string,
) {
  const parent = normalizeAssetFolderPath(parentPath);
  return folders
    .filter((folder) => folder.parentPath === parent)
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
}
