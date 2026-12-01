import { createId } from '@/lib/id';
import type { AssetLibrary } from '@/lib/types';
import { ensureDirectoryPermission } from '@/features/workspace/project-file-repository';
import {
  joinDesktopPath,
  listDesktopDirectory,
  readDesktopBinaryFile,
} from '@/platform/desktop-bridge';

const DB_NAME = 'unlimited-works-asset-libraries';
const DB_VERSION = 1;
const STORE_NAME = 'libraries';

type StoredAssetLibrary = AssetLibrary & {
  handle?: FileSystemDirectoryHandle;
};

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open asset library database'));
  });
}

export async function listAssetLibraryRecords() {
  const database = await openDatabase();
  try {
    return await new Promise<StoredAssetLibrary[]>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).getAll();
      request.onsuccess = () =>
        resolve(request.result as StoredAssetLibrary[]);
      request.onerror = () =>
        reject(request.error ?? new Error('Failed to list asset libraries'));
    });
  } finally {
    database.close();
  }
}

export async function putAssetLibraryRecord(record: StoredAssetLibrary) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to save asset library'));
    });
  } finally {
    database.close();
  }
}

export async function removeAssetLibraryRecord(id: string) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to remove asset library'));
    });
  } finally {
    database.close();
  }
}

export async function createAssetLibraryFromHandle(
  handle: FileSystemDirectoryHandle,
) {
  const now = Date.now();
  const record: StoredAssetLibrary = {
    id: createId('asset-library'),
    name: handle.name,
    source: 'fsa',
    createdAt: now,
    handle,
  };
  await putAssetLibraryRecord(record);
  return record;
}

export async function createDesktopAssetLibrary(path: string) {
  const normalized = path.trim();
  if (!normalized) throw new Error('资产库目录路径不能为空。');
  const now = Date.now();
  const record: StoredAssetLibrary = {
    id: createId('asset-library'),
    name:
      normalized.split(/[\\/]/).filter(Boolean).pop() ?? '桌面资产库',
    path: normalized,
    source: 'desktop',
    createdAt: now,
  };
  await putAssetLibraryRecord(record);
  return record;
}

const supportedName = /\.(png|jpe?g|webp|gif|bmp|mp4|mov|webm|m4v|mp3|wav|ogg|m4a|flac|glb|gltf|obj|fbx)$/i;

export async function collectAssetLibraryFiles(
  handle: FileSystemDirectoryHandle,
  maxFiles = 400,
) {
  if (!(await ensureDirectoryPermission(handle, 'read'))) {
    throw new Error('资产库目录读取权限已失效。');
  }
  const files: Array<{ file: File; path: string }> = [];
  const walk = async (
    directory: FileSystemDirectoryHandle,
    prefix: string[],
    depth: number,
  ) => {
    if (depth > 8 || files.length >= maxFiles) return;
    const entries = (
      directory as FileSystemDirectoryHandle & {
        entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries();
    for await (const [name, entry] of entries) {
      if (files.length >= maxFiles) break;
      if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, [...prefix, name], depth + 1);
        continue;
      }
      if (!supportedName.test(name)) continue;
      const file = await (entry as FileSystemFileHandle).getFile();
      files.push({ file, path: [...prefix, name].join('/') });
    }
  };
  await walk(handle, [], 0);
  return files;
}

const desktopMimeTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  m4v: 'video/x-m4v',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  fbx: 'model/fbx',
};

export async function collectDesktopAssetLibraryFiles(
  rootPath: string,
  maxFiles = 400,
) {
  const files: Array<{
    name: string;
    path: string;
    mimeType: string;
    dataUrl: string;
    size: number;
  }> = [];
  const walk = async (directoryPath: string, prefix: string[], depth: number) => {
    if (depth > 8 || files.length >= maxFiles) return;
    const entries = await listDesktopDirectory(directoryPath);
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      if (entry.kind === 'directory') {
        await walk(
          joinDesktopPath(directoryPath, entry.name),
          [...prefix, entry.name],
          depth + 1,
        );
        continue;
      }
      if (!supportedName.test(entry.name)) continue;
      const extension = entry.name.split('.').pop()?.toLowerCase() ?? '';
      const mimeType =
        desktopMimeTypes[extension] ?? 'application/octet-stream';
      const file = await readDesktopBinaryFile(
        joinDesktopPath(directoryPath, entry.name),
      );
      if (!file.exists || !file.dataUrl) continue;
      files.push({
        name: entry.name,
        path: [...prefix, entry.name].join('/'),
        mimeType,
        dataUrl: file.dataUrl,
        size: file.size ?? 0,
      });
    }
  };
  await walk(rootPath, [], 0);
  return files;
}

export type { StoredAssetLibrary };
