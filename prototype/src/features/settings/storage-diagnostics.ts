'use client';

import { listAssetFolders, listAssets } from '@/features/assets/asset-repository';
import {
  collectProjectBackupDiagnostics,
  type ProjectBackupDiagnostics,
} from '@/features/workspace/project-file-repository';

export type LocalStorageDiagnostics = {
  usageBytes?: number;
  quotaBytes?: number;
  assetBytes: number;
  assetCount: number;
  folderCount: number;
  localStorageBytes: number;
  localStorageKeys: number;
  generationTaskBytes: number;
  generationTaskCount: number;
  projectBackups: ProjectBackupDiagnostics;
  measuredAt: number;
};

function textBytes(value: string) {
  return new TextEncoder().encode(value).byteLength;
}

export async function collectLocalStorageDiagnostics(): Promise<LocalStorageDiagnostics> {
  const [estimate, assets, folders, projectBackups] = await Promise.all([
    navigator.storage?.estimate
      ? navigator.storage.estimate()
      : Promise.resolve({ usage: undefined, quota: undefined }),
    listAssets(),
    listAssetFolders(),
    collectProjectBackupDiagnostics(),
  ]);
  let localStorageBytes = 0;
  let generationTaskBytes = 0;
  let generationTaskCount = 0;
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) continue;
    const value = localStorage.getItem(key) ?? '';
    const bytes = textBytes(key) + textBytes(value);
    localStorageBytes += bytes;
    if (key === 'uw-next-generation-tasks') {
      generationTaskBytes = bytes;
      try {
        const parsed = JSON.parse(value) as {
          state?: { tasks?: unknown[] };
        };
        generationTaskCount = Array.isArray(parsed.state?.tasks)
          ? parsed.state.tasks.length
          : 0;
      } catch {
        generationTaskCount = 0;
      }
    }
  }
  return {
    usageBytes: estimate.usage,
    quotaBytes: estimate.quota,
    assetBytes: assets.reduce((total, asset) => total + asset.size, 0),
    assetCount: assets.length,
    folderCount: folders.length,
    localStorageBytes,
    localStorageKeys: localStorage.length,
    generationTaskBytes,
    generationTaskCount,
    projectBackups,
    measuredAt: Date.now(),
  };
}

export function formatStorageBytes(bytes: number | undefined) {
  if (bytes === undefined) return '不可用';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
