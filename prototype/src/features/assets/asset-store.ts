'use client';

import { create } from 'zustand';
import type { AssetFolder, AssetItem } from '@/lib/types';
import {
  deleteAssetFolderTree,
  deleteAsset,
  importLegacyAssets,
  listAssetFolders,
  listAssets,
  moveAssetsToFolder,
  putAsset,
  putAssetFolder,
  renameAssetFolder,
} from './asset-repository';
import {
  joinAssetFolderPath,
  normalizeAssetFolderPath,
} from './asset-folder-model';

type AssetState = {
  assets: AssetItem[];
  folders: AssetFolder[];
  hydrated: boolean;
  persistenceError: string | null;
  hydrateAssets: () => Promise<void>;
  addAsset: (asset: AssetItem) => Promise<void>;
  updateAsset: (id: string, patch: Partial<AssetItem>) => Promise<void>;
  removeAsset: (id: string) => Promise<void>;
  trashAsset: (id: string) => Promise<void>;
  restoreAsset: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  createFolder: (name: string, parentPath: string) => Promise<AssetFolder>;
  renameFolder: (path: string, name: string) => Promise<void>;
  deleteFolder: (path: string) => Promise<void>;
  moveAssets: (ids: string[], folderPath: string) => Promise<void>;
  updateFolderTags: (path: string, tags: string[]) => Promise<void>;
  setFolderCover: (path: string, assetId: string) => Promise<void>;
};

let hydrationPromise: Promise<void> | null = null;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const useAssetStore = create<AssetState>((set, get) => ({
  assets: [],
  folders: [],
  hydrated: false,
  persistenceError: null,
  hydrateAssets: async () => {
    if (get().hydrated) return;
    if (hydrationPromise) return hydrationPromise;
    hydrationPromise = (async () => {
      try {
        const [existing, folders] = await Promise.all([
          listAssets(),
          listAssetFolders(),
        ]);
        const assets = existing.length ? existing : await importLegacyAssets();
        set({ assets, folders, hydrated: true, persistenceError: null });
      } catch (error) {
        set({ persistenceError: errorMessage(error), hydrated: true });
        throw error;
      } finally {
        hydrationPromise = null;
      }
    })();
    return hydrationPromise;
  },
  addAsset: async (asset) => {
    try {
      await putAsset(asset);
      set((state) => ({
        assets: [asset, ...state.assets.filter((item) => item.id !== asset.id)],
        persistenceError: null,
      }));
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  updateAsset: async (id, patch) => {
    const previous = get().assets.find((item) => item.id === id);
    if (!previous) return;
    const next = { ...previous, ...patch, id: previous.id };
    try {
      await putAsset(next);
      set((state) => ({
        assets: state.assets.map((item) => (item.id === id ? next : item)),
        persistenceError: null,
      }));
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  removeAsset: async (id) => {
    if (!get().assets.some((item) => item.id === id)) return;
    try {
      await deleteAsset(id);
      set((state) => ({
        assets: state.assets.filter((item) => item.id !== id),
        persistenceError: null,
      }));
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  trashAsset: async (id) => {
    const previous = get().assets.find((item) => item.id === id);
    if (!previous) return;
    await get().updateAsset(id, {
      trashedAt: Date.now(),
      trashedFromFolder: previous.folderPath,
      folderPath: undefined,
    });
  },
  restoreAsset: async (id) => {
    const previous = get().assets.find((item) => item.id === id);
    if (!previous) return;
    await get().updateAsset(id, {
      trashedAt: undefined,
      folderPath: previous.trashedFromFolder,
      trashedFromFolder: undefined,
    });
  },
  emptyTrash: async () => {
    const trashed = get().assets.filter((asset) => Boolean(asset.trashedAt));
    for (const asset of trashed) {
      await get().removeAsset(asset.id);
    }
  },
  createFolder: async (name, parentPath) => {
    const folderName = normalizeAssetFolderPath(name);
    if (!folderName || folderName.includes('/')) {
      throw new Error('文件夹名称不能为空，也不能包含路径分隔符。');
    }
    const path = joinAssetFolderPath(parentPath, folderName);
    if (get().folders.some((folder) => folder.path === path)) {
      throw new Error('同名文件夹已存在。');
    }
    const folder: AssetFolder = {
      path,
      name: folderName,
      parentPath: normalizeAssetFolderPath(parentPath),
      createdAt: Date.now(),
    };
    try {
      await putAssetFolder(folder);
      set((state) => ({
        folders: [...state.folders, folder],
        persistenceError: null,
      }));
      return folder;
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  renameFolder: async (path, name) => {
    try {
      const result = await renameAssetFolder(path, name);
      set({
        folders: result.folders,
        assets: result.assets,
        persistenceError: null,
      });
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  deleteFolder: async (path) => {
    try {
      const result = await deleteAssetFolderTree(path);
      set({
        folders: result.folders,
        assets: result.assets,
        persistenceError: null,
      });
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  moveAssets: async (ids, folderPath) => {
    const normalizedFolderPath = normalizeAssetFolderPath(folderPath);
    if (
      normalizedFolderPath &&
      !get().folders.some((folder) => folder.path === normalizedFolderPath)
    ) {
      throw new Error('目标文件夹不存在。');
    }
    try {
      const assets = await moveAssetsToFolder(ids, normalizedFolderPath);
      set({ assets, persistenceError: null });
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  updateFolderTags: async (path, tags) => {
    const folder = get().folders.find((item) => item.path === path);
    if (!folder) throw new Error('文件夹不存在。');
    const next = {
      ...folder,
      tags: Array.from(
        new Set(tags.map((tag) => tag.trim()).filter(Boolean)),
      ).sort((left, right) => left.localeCompare(right, 'zh-CN')),
    };
    try {
      await putAssetFolder(next);
      set((state) => ({
        folders: state.folders.map((item) =>
          item.path === path ? next : item,
        ),
        persistenceError: null,
      }));
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
  setFolderCover: async (path, assetId) => {
    const folder = get().folders.find((item) => item.path === path);
    const asset = get().assets.find((item) => item.id === assetId);
    if (!folder) throw new Error('文件夹不存在。');
    if (!asset || asset.kind !== 'image') {
      throw new Error('只有图片资产可以设为文件夹封面。');
    }
    if (normalizeAssetFolderPath(asset.folderPath ?? '') !== path) {
      throw new Error('封面资产必须位于当前文件夹。');
    }
    const next: AssetFolder = {
      ...folder,
      coverAssetId: assetId,
      coverRevision: (folder.coverRevision ?? 0) + 1,
      coverUpdatedAt: Date.now(),
    };
    try {
      await putAssetFolder(next);
      set((state) => ({
        folders: state.folders.map((item) =>
          item.path === path ? next : item,
        ),
        persistenceError: null,
      }));
    } catch (error) {
      set({ persistenceError: errorMessage(error) });
      throw error;
    }
  },
}));
