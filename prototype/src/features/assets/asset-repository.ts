import type { AssetFolder, AssetItem } from '@/lib/types';
import {
  assetFolderParentPath,
  isAssetPathWithin,
  joinAssetFolderPath,
  normalizeAssetFolderPath,
  renameAssetFolderPath,
} from './asset-folder-model';

const DB_NAME = 'unlimited-works-assets';
const DB_VERSION = 2;
const ASSET_STORE_NAME = 'assets';
const FOLDER_STORE_NAME = 'folders';
let mutationChain: Promise<unknown> = Promise.resolve();

function enqueueMutation<T>(action: () => Promise<T>) {
  const result = mutationChain.catch(() => undefined).then(action);
  mutationChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(ASSET_STORE_NAME)) {
        database.createObjectStore(ASSET_STORE_NAME, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(FOLDER_STORE_NAME)) {
        database.createObjectStore(FOLDER_STORE_NAME, { keyPath: 'path' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open asset database'));
  });
}

function readStore<T>(database: IDBDatabase, storeName: string) {
  return new Promise<T[]>((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly');
    const request = transaction.objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror =
      () => reject(request.error ?? new Error(`Failed to list ${storeName}`));
  });
}

function waitForTransaction(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Asset transaction failed'));
    transaction.onabort = () =>
      reject(transaction.error ?? new Error('Asset transaction was aborted'));
  });
}

export async function listAssets() {
  await mutationChain.catch(() => undefined);
  const database = await openDatabase();
  try {
    return await readStore<AssetItem>(database, ASSET_STORE_NAME);
  } finally {
    database.close();
  }
}

export function putAsset(asset: AssetItem) {
  return enqueueMutation(async () => {
    const database = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(ASSET_STORE_NAME, 'readwrite');
        transaction.objectStore(ASSET_STORE_NAME).put(asset);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
          reject(transaction.error ?? new Error('Failed to store asset'));
      });
    } finally {
      database.close();
    }
  });
}

export function deleteAsset(id: string) {
  return enqueueMutation(async () => {
    const database = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(ASSET_STORE_NAME, 'readwrite');
        transaction.objectStore(ASSET_STORE_NAME).delete(id);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () =>
          reject(transaction.error ?? new Error('Failed to delete asset'));
      });
    } finally {
      database.close();
    }
  });
}

export async function importLegacyAssets() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('uw-next-assets');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AssetItem[];
    if (!Array.isArray(parsed)) return [];
    await Promise.all(parsed.map((asset) => putAsset(asset)));
    return parsed;
  } catch {
    return [];
  }
}

export async function listAssetFolders() {
  await mutationChain.catch(() => undefined);
  const database = await openDatabase();
  try {
    return await readStore<AssetFolder>(database, FOLDER_STORE_NAME);
  } finally {
    database.close();
  }
}

export function putAssetFolder(folder: AssetFolder) {
  return enqueueMutation(async () => {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(
        FOLDER_STORE_NAME,
        'readwrite',
      );
      transaction.objectStore(FOLDER_STORE_NAME).put(folder);
      await waitForTransaction(transaction);
    } finally {
      database.close();
    }
  });
}

export function renameAssetFolder(oldPath: string, newName: string) {
  return enqueueMutation(async () => {
    const normalizedOldPath = normalizeAssetFolderPath(oldPath);
    const normalizedName = normalizeAssetFolderPath(newName);
    if (!normalizedOldPath || !normalizedName || normalizedName.includes('/')) {
      throw new Error('文件夹名称无效。');
    }
    const newPath = joinAssetFolderPath(
      assetFolderParentPath(normalizedOldPath),
      normalizedName,
    );
    const database = await openDatabase();
    try {
      const transaction = database.transaction(
        [ASSET_STORE_NAME, FOLDER_STORE_NAME],
        'readwrite',
      );
      const folderStore = transaction.objectStore(FOLDER_STORE_NAME);
      const assetStore = transaction.objectStore(ASSET_STORE_NAME);
      const [folders, assets] = await Promise.all([
        new Promise<AssetFolder[]>((resolve, reject) => {
          const request = folderStore.getAll();
          request.onsuccess = () => resolve(request.result as AssetFolder[]);
          request.onerror = () =>
            reject(request.error ?? new Error('Failed to list folders'));
        }),
        new Promise<AssetItem[]>((resolve, reject) => {
          const request = assetStore.getAll();
          request.onsuccess = () => resolve(request.result as AssetItem[]);
          request.onerror = () =>
            reject(request.error ?? new Error('Failed to list assets'));
        }),
      ]);
      if (folders.some((folder) => folder.path === newPath)) {
        throw new Error('目标文件夹已存在。');
      }
      const nextFolders = folders.map((folder) => {
        if (!isAssetPathWithin(folder.path, normalizedOldPath)) return folder;
        const path = renameAssetFolderPath(
          folder.path,
          normalizedOldPath,
          newPath,
        );
        if (path !== folder.path) folderStore.delete(folder.path);
        const next = {
          ...folder,
          path,
          name: folder.path === normalizedOldPath ? normalizedName : folder.name,
          parentPath:
            folder.path === normalizedOldPath
              ? assetFolderParentPath(newPath)
              : folder.parentPath,
        };
        folderStore.put(next);
        return next;
      });
      const nextAssets = assets.map((asset) => {
        const folderPath = normalizeAssetFolderPath(asset.folderPath ?? '');
        if (!isAssetPathWithin(folderPath, normalizedOldPath)) return asset;
        const next = {
          ...asset,
          folderPath: renameAssetFolderPath(
            folderPath,
            normalizedOldPath,
            newPath,
          ),
        };
        assetStore.put(next);
        return next;
      });
      await waitForTransaction(transaction);
      return { folders: nextFolders, assets: nextAssets };
    } finally {
      database.close();
    }
  });
}

export function deleteAssetFolderTree(path: string) {
  return enqueueMutation(async () => {
    const normalizedPath = normalizeAssetFolderPath(path);
    if (!normalizedPath) throw new Error('不能删除资产根目录。');
    const destinationPath = assetFolderParentPath(normalizedPath);
    const database = await openDatabase();
    try {
      const transaction = database.transaction(
        [ASSET_STORE_NAME, FOLDER_STORE_NAME],
        'readwrite',
      );
      const folderStore = transaction.objectStore(FOLDER_STORE_NAME);
      const assetStore = transaction.objectStore(ASSET_STORE_NAME);
      const [folders, assets] = await Promise.all([
        new Promise<AssetFolder[]>((resolve, reject) => {
          const request = folderStore.getAll();
          request.onsuccess = () => resolve(request.result as AssetFolder[]);
          request.onerror = () =>
            reject(request.error ?? new Error('Failed to list folders'));
        }),
        new Promise<AssetItem[]>((resolve, reject) => {
          const request = assetStore.getAll();
          request.onsuccess = () => resolve(request.result as AssetItem[]);
          request.onerror = () =>
            reject(request.error ?? new Error('Failed to list assets'));
        }),
      ]);
      const nextFolders = folders.filter(
        (folder) => !isAssetPathWithin(folder.path, normalizedPath),
      );
      folders.forEach((folder) => {
        if (isAssetPathWithin(folder.path, normalizedPath)) {
          folderStore.delete(folder.path);
        }
      });
      const nextAssets = assets.map((asset) => {
        const folderPath = normalizeAssetFolderPath(asset.folderPath ?? '');
        if (!isAssetPathWithin(folderPath, normalizedPath)) return asset;
        const next = {
          ...asset,
          folderPath: destinationPath || undefined,
        };
        assetStore.put(next);
        return next;
      });
      await waitForTransaction(transaction);
      return { folders: nextFolders, assets: nextAssets };
    } finally {
      database.close();
    }
  });
}

export function moveAssetsToFolder(ids: string[], folderPath: string) {
  return enqueueMutation(async () => {
    const normalizedFolderPath = normalizeAssetFolderPath(folderPath);
    const targetIds = Array.from(new Set(ids));
    const database = await openDatabase();
    try {
      const transaction = database.transaction(ASSET_STORE_NAME, 'readwrite');
      const assetStore = transaction.objectStore(ASSET_STORE_NAME);
      const assets = await new Promise<AssetItem[]>((resolve, reject) => {
        const request = assetStore.getAll();
        request.onsuccess = () => resolve(request.result as AssetItem[]);
        request.onerror = () =>
          reject(request.error ?? new Error('Failed to list assets'));
      });
      const nextAssets = assets.map((asset) => {
        if (!targetIds.includes(asset.id)) return asset;
        const next = {
          ...asset,
          folderPath: normalizedFolderPath || undefined,
        };
        assetStore.put(next);
        return next;
      });
      await waitForTransaction(transaction);
      return nextAssets;
    } finally {
      database.close();
    }
  });
}

