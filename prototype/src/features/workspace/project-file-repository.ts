import type { Project } from '@/lib/types';
import { useWorkspaceStore } from './workspace-store';
import {
  createDesktopDirectory,
  deleteDesktopFile,
  detectDesktopBridge,
  joinDesktopPath,
  listDesktopDirectory,
  moveDesktopPathToTrash,
  readDesktopBinaryFile,
  readDesktopTextFile,
  writeDesktopBinaryFileAtomic,
  writeDesktopTextFile,
  writeDesktopTextFileAtomic,
} from '@/platform/desktop-bridge';

const DB_NAME = 'unlimited-works-projects';
const DB_VERSION = 1;
const STORE_NAME = 'directory-handles';

type StoredHandle = {
  id: string;
  handle: FileSystemDirectoryHandle;
  updatedAt: number;
};

type PermissionMode = 'read' | 'readwrite';

function desktopProjectPath(projectId: string) {
  const bridge = detectDesktopBridge();
  if (bridge.kind === 'browser' || !bridge.capabilities.nativeFileSystem) {
    return null;
  }
  const project = useWorkspaceStore
    .getState()
    .projects.find((candidate) => candidate.id === projectId);
  return project?.path?.trim() || null;
}

async function copyDesktopFileToBackup(
  projectPath: string,
  fileName: string,
  maxBackups: number,
) {
  const workflowPath = joinDesktopPath(projectPath, 'Workflow');
  const current = await readDesktopTextFile(
    joinDesktopPath(workflowPath, fileName),
  );
  if (!current.exists || current.content === undefined) return null;
  const backupsPath = joinDesktopPath(workflowPath, 'Backups');
  const backupName = `${fileName}.${Date.now()}.bak`;
  await writeDesktopTextFile(
    joinDesktopPath(backupsPath, backupName),
    current.content,
  );
  const entries = await listDesktopDirectory(backupsPath);
  const names = entries
    .filter(
      (entry) =>
        entry.kind === 'file' &&
        entry.name.startsWith(`${fileName}.`) &&
        entry.name.endsWith('.bak'),
    )
    .map((entry) => entry.name)
    .sort();
  for (const stale of names.slice(
    0,
    Math.max(0, names.length - Math.max(1, maxBackups)),
  )) {
    await deleteDesktopFile(joinDesktopPath(backupsPath, stale));
  }
  return backupName;
}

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
      reject(request.error ?? new Error('Failed to open project database'));
  });
}

export async function storeProjectDirectoryHandle(
  projectId: string,
  handle: FileSystemDirectoryHandle,
) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({
        id: projectId,
        handle,
        updatedAt: Date.now(),
      } satisfies StoredHandle);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to store project directory'));
    });
  } finally {
    database.close();
  }
}

export async function getProjectDirectoryHandle(projectId: string) {
  const database = await openDatabase();
  try {
    const stored = await new Promise<StoredHandle | undefined>(
      (resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(projectId);
        request.onsuccess = () =>
          resolve(request.result as StoredHandle | undefined);
        request.onerror = () =>
          reject(request.error ?? new Error('Failed to read project directory'));
      },
    );
    return stored?.handle;
  } finally {
    database.close();
  }
}

export async function findProjectByDirectoryHandle(
  handle: FileSystemDirectoryHandle,
) {
  const projects = useWorkspaceStore.getState().projects;
  for (const project of projects) {
    const stored = await getProjectDirectoryHandle(project.id);
    if (
      stored &&
      typeof stored.isSameEntry === 'function' &&
      (await stored.isSameEntry(handle))
    ) {
      return project;
    }
  }
  return undefined;
}

export async function removeProjectDirectoryHandle(projectId: string) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(projectId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to remove project directory'));
    });
  } finally {
    database.close();
  }
}

export async function initializeDesktopProjectDirectory(path: string) {
  const root = path.trim().replace(/[\\/]+$/, '');
  if (!root) throw new Error('项目目录路径不能为空。');
  await createDesktopDirectory(root);
  const workflow = joinDesktopPath(root, 'Workflow');
  await Promise.all([
    createDesktopDirectory(workflow),
    createDesktopDirectory(joinDesktopPath(workflow, 'Backups')),
    createDesktopDirectory(joinDesktopPath(root, 'Content')),
    createDesktopDirectory(joinDesktopPath(root, 'Config')),
  ]);
}

export async function initializeProjectDirectoryHandle(
  handle: FileSystemDirectoryHandle,
) {
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('项目文件夹写权限已失效，请重新选择目录。');
  }
  const workflow = await handle.getDirectoryHandle('Workflow', {
    create: true,
  });
  await Promise.all([
    workflow.getDirectoryHandle('Backups', { create: true }),
    handle.getDirectoryHandle('Content', { create: true }),
    handle.getDirectoryHandle('Config', { create: true }),
  ]);
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: PermissionMode = 'readwrite',
) {
  const permissionHandle = handle as FileSystemDirectoryHandle & {
    queryPermission?: (options: {
      mode: PermissionMode;
    }) => Promise<PermissionState>;
    requestPermission?: (options: {
      mode: PermissionMode;
    }) => Promise<PermissionState>;
  };
  if (!permissionHandle.queryPermission) return true;
  const current = await permissionHandle.queryPermission({ mode });
  if (current === 'granted') return true;
  if (!permissionHandle.requestPermission) return false;
  return (await permissionHandle.requestPermission({ mode })) === 'granted';
}

async function directoryPermissionAlreadyGranted(
  handle: FileSystemDirectoryHandle,
  mode: PermissionMode = 'read',
) {
  const permissionHandle = handle as FileSystemDirectoryHandle & {
    queryPermission?: (options: {
      mode: PermissionMode;
    }) => Promise<PermissionState>;
  };
  if (!permissionHandle.queryPermission) return true;
  return (await permissionHandle.queryPermission({ mode })) === 'granted';
}

async function getWorkflowDirectory(
  handle: FileSystemDirectoryHandle,
  create: boolean,
) {
  return handle.getDirectoryHandle('Workflow', { create });
}

export async function writeProjectCanvasFile(
  projectId: string,
  fileName: string,
  content: unknown,
  options: { backup?: boolean; maxBackups?: number } = {},
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    const workflowPath = joinDesktopPath(projectPath, 'Workflow');
    if (options.backup) {
      await copyDesktopFileToBackup(
        projectPath,
        fileName,
        Math.max(1, options.maxBackups ?? 10),
      );
    }
    await writeDesktopTextFileAtomic(
      joinDesktopPath(workflowPath, fileName),
      JSON.stringify(content, null, 2),
    );
    return true;
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return false;
  if (!(await ensureDirectoryPermission(handle))) {
    throw new Error('项目文件夹写权限已失效，请重新打开文件夹。');
  }
  const directory = await getWorkflowDirectory(handle, true);
  if (options.backup) {
    await copyCurrentFileToBackup(
      directory,
      fileName,
      Math.max(1, options.maxBackups ?? 10),
    );
  }
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(JSON.stringify(content, null, 2));
  await writable.close();
  return true;
}

async function copyCurrentFileToBackup(
  workflowDirectory: FileSystemDirectoryHandle,
  fileName: string,
  maxBackups: number,
) {
  try {
    const existing = await workflowDirectory.getFileHandle(fileName);
    const text = await (await existing.getFile()).text();
    const backupsDirectory = await workflowDirectory.getDirectoryHandle(
      'Backups',
      { create: true },
    );
    const backupName = `${fileName}.${Date.now()}.bak`;
    const backupFile = await backupsDirectory.getFileHandle(backupName, {
      create: true,
    });
    const writable = await backupFile.createWritable();
    await writable.write(text);
    await writable.close();
    const names: string[] = [];
    const entries = (
      backupsDirectory as FileSystemDirectoryHandle & {
        entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries();
    for await (const [name] of entries) {
      if (name.startsWith(`${fileName}.`) && name.endsWith('.bak')) {
        names.push(name);
      }
    }
    names.sort();
    for (const stale of names.slice(0, Math.max(0, names.length - maxBackups))) {
      await backupsDirectory.removeEntry(stale);
    }
    return backupName;
  } catch {
    // A missing or unreadable current file needs no backup.
    return null;
  }
}

export async function createProjectCanvasBackup(
  projectId: string,
  fileName: string,
  maxBackups = 10,
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    return copyDesktopFileToBackup(projectPath, fileName, maxBackups);
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return null;
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('项目文件夹写权限已失效，请重新打开文件夹。');
  }
  const workflow = await getWorkflowDirectory(handle, false);
  return copyCurrentFileToBackup(
    workflow,
    fileName,
    Math.max(1, maxBackups),
  );
}

export async function listProjectCanvasBackups(
  projectId: string,
  fileName: string,
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const entries = await listDesktopDirectory(
        joinDesktopPath(projectPath, 'Workflow', 'Backups'),
      );
      return entries
        .filter(
          (entry) =>
            entry.kind === 'file' &&
            entry.name.startsWith(`${fileName}.`) &&
            entry.name.endsWith('.bak'),
        )
        .map((entry) => ({
          name: entry.name,
          updatedAt: entry.updatedAt ?? 0,
          size: entry.size ?? 0,
        }))
        .sort((left, right) => right.updatedAt - left.updatedAt);
    } catch {
      return [];
    }
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return [];
  if (!(await ensureDirectoryPermission(handle, 'read'))) return [];
  try {
    const workflow = await getWorkflowDirectory(handle, false);
    const backups = await workflow.getDirectoryHandle('Backups');
    const result: Array<{ name: string; updatedAt: number; size: number }> = [];
    const entries = (
      backups as FileSystemDirectoryHandle & {
        entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries();
    for await (const [name, entry] of entries) {
      if (!name.startsWith(`${fileName}.`) || !name.endsWith('.bak')) continue;
      const file = await (entry as FileSystemFileHandle).getFile();
      result.push({ name, updatedAt: file.lastModified, size: file.size });
    }
    return result.sort((left, right) => right.updatedAt - left.updatedAt);
  } catch {
    return [];
  }
}

export type ProjectBackupDiagnostics = {
  projectsScanned: number;
  connectedProjects: number;
  backupCount: number;
  backupBytes: number;
  latestBackupAt?: number;
  errors: string[];
  measuredAt: number;
};

export async function collectProjectBackupDiagnostics(): Promise<ProjectBackupDiagnostics> {
  const projects = useWorkspaceStore.getState().projects;
  let connectedProjects = 0;
  let backupCount = 0;
  let backupBytes = 0;
  let latestBackupAt: number | undefined;
  const errors: string[] = [];
  const bridge = detectDesktopBridge();

  for (const project of projects) {
    const desktopPath = desktopProjectPath(project.id);
    if (desktopPath && bridge.capabilities.nativeFileSystem) {
      connectedProjects += 1;
      try {
        const entries = await listDesktopDirectory(
          joinDesktopPath(desktopPath, 'Workflow', 'Backups'),
        );
        for (const entry of entries) {
          if (entry.kind !== 'file' || !entry.name.endsWith('.bak')) continue;
          backupCount += 1;
          backupBytes += Math.max(0, entry.size ?? 0);
          if (entry.updatedAt) {
            latestBackupAt = Math.max(latestBackupAt ?? 0, entry.updatedAt);
          }
        }
      } catch (error) {
        if (!String(error).toLowerCase().includes('not found')) {
          errors.push(`${project.name}: ${String(error)}`);
        }
      }
      continue;
    }

    const handle = await getProjectDirectoryHandle(project.id);
    if (!handle) continue;
    connectedProjects += 1;
    try {
      if (!(await directoryPermissionAlreadyGranted(handle, 'read'))) continue;
      const workflow = await getWorkflowDirectory(handle, false);
      const backups = await workflow.getDirectoryHandle('Backups');
      const iterator = (
        backups as FileSystemDirectoryHandle & {
          entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
        }
      ).entries();
      for await (const [name, entry] of iterator) {
        if (entry.kind !== 'file' || !name.endsWith('.bak')) continue;
        const file = await (entry as FileSystemFileHandle).getFile();
        backupCount += 1;
        backupBytes += file.size;
        latestBackupAt = Math.max(
          latestBackupAt ?? 0,
          file.lastModified,
        );
      }
    } catch (error) {
      const message = String(error).toLowerCase();
      if (!message.includes('not found') && !message.includes('could not be found')) {
        errors.push(`${project.name}: ${String(error)}`);
      }
    }
  }

  return {
    projectsScanned: projects.length,
    connectedProjects,
    backupCount,
    backupBytes,
    ...(latestBackupAt ? { latestBackupAt } : {}),
    errors: errors.slice(0, 20),
    measuredAt: Date.now(),
  };
}

export async function deleteProjectCanvasBackup(
  projectId: string,
  backupName: string,
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      await moveDesktopPathToTrash(
        joinDesktopPath(projectPath, 'Workflow', 'Backups', backupName),
      );
      return true;
    } catch {
      return false;
    }
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return false;
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('项目文件夹写权限已失效，请重新打开文件夹。');
  }
  try {
    const workflow = await getWorkflowDirectory(handle, false);
    const backups = await workflow.getDirectoryHandle('Backups');
    await backups.removeEntry(backupName);
    return true;
  } catch {
    return false;
  }
}

export async function readProjectCanvasBackup(
  projectId: string,
  backupName: string,
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const file = await readDesktopTextFile(
        joinDesktopPath(projectPath, 'Workflow', 'Backups', backupName),
      );
      return file.exists && file.content
        ? (JSON.parse(file.content) as unknown)
        : null;
    } catch {
      return null;
    }
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return null;
  if (!(await ensureDirectoryPermission(handle, 'read'))) return null;
  try {
    const workflow = await getWorkflowDirectory(handle, false);
    const backups = await workflow.getDirectoryHandle('Backups');
    const file = await backups.getFileHandle(backupName);
    return JSON.parse(await (await file.getFile()).text()) as unknown;
  } catch {
    return null;
  }
}

export type ProjectFileEntry = {
  name: string;
  kind: 'file' | 'directory';
  path: string[];
  size?: number;
  updatedAt?: number;
};

async function resolveProjectDirectory(
  projectId: string,
  path: string[],
) {
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return null;
  if (!(await ensureDirectoryPermission(handle, 'read'))) return null;
  let directory = handle;
  for (const segment of path) {
    directory = await directory.getDirectoryHandle(segment);
  }
  return directory;
}

export async function listProjectDirectory(
  projectId: string,
  path: string[] = [],
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const entries = await listDesktopDirectory(
        joinDesktopPath(projectPath, ...path),
      );
      return entries
        .map((entry) => ({
          name: entry.name,
          kind: entry.kind,
          path: [...path, entry.name],
          ...(entry.size !== undefined ? { size: entry.size } : {}),
          ...(entry.updatedAt !== undefined
            ? { updatedAt: entry.updatedAt }
            : {}),
        }))
        .sort((left, right) => {
          if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1;
          return left.name.localeCompare(right.name, 'zh-CN');
        });
    } catch {
      return [];
    }
  }
  const directory = await resolveProjectDirectory(projectId, path);
  if (!directory) return [];
  try {
    const entries = (
      directory as FileSystemDirectoryHandle & {
        entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
      }
    ).entries();
    const result: ProjectFileEntry[] = [];
    for await (const [name, entry] of entries) {
      if (entry.kind === 'file') {
        const file = await (entry as FileSystemFileHandle).getFile();
        result.push({
          name,
          kind: 'file',
          path: [...path, name],
          size: file.size,
          updatedAt: file.lastModified,
        });
      } else {
        result.push({
          name,
          kind: 'directory',
          path: [...path, name],
        });
      }
    }
    return result.sort((left, right) => {
      if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1;
      return left.name.localeCompare(right.name, 'zh-CN');
    });
  } catch {
    return [];
  }
}

export async function createProjectDirectory(
  projectId: string,
  path: string[],
) {
  if (path.length === 0) {
    throw new Error('Project directory path is required');
  }
  if (
    path.some(
      (segment) =>
        !segment ||
        segment === '.' ||
        segment === '..' ||
        segment.includes('/') ||
        segment.includes('\\'),
    )
  ) {
    throw new Error('Project directory path contains an invalid segment');
  }
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    await createDesktopDirectory(joinDesktopPath(projectPath, ...path));
    return true;
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) throw new Error('Project directory is not connected');
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('Project directory creation permission was denied');
  }
  let directory = handle;
  for (const segment of path) {
    directory = await directory.getDirectoryHandle(segment, {
      create: true,
    });
  }
  return true;
}

export async function readProjectCover(projectId: string) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const file = await readDesktopBinaryFile(
        joinDesktopPath(projectPath, 'cover.jpg'),
      );
      return file.exists ? file.dataUrl ?? null : null;
    } catch {
      return null;
    }
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return null;
  if (!(await directoryPermissionAlreadyGranted(handle, 'read'))) return null;
  try {
    const file = await (
      await handle.getFileHandle('cover.jpg')
    ).getFile();
    return await blobDataUrl(file);
  } catch {
    return null;
  }
}

export async function readProjectTextFile(
  projectId: string,
  path: string[],
) {
  if (path.length === 0) return null;
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const file = await readDesktopTextFile(
        joinDesktopPath(projectPath, ...path),
      );
      return file.exists ? file.content ?? '' : null;
    } catch {
      return null;
    }
  }
  const directoryPath = path.slice(0, -1);
  const fileName = path[path.length - 1];
  const directory = await resolveProjectDirectory(projectId, directoryPath);
  if (!directory) return null;
  try {
    const file = await directory.getFileHandle(fileName);
    return await (await file.getFile()).text();
  } catch {
    return null;
  }
}

export async function readProjectBinaryFile(
  projectId: string,
  path: string[],
) {
  if (path.length === 0) return null;
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const file = await readDesktopBinaryFile(
        joinDesktopPath(projectPath, ...path),
      );
      return file.exists ? file.dataUrl ?? null : null;
    } catch {
      return null;
    }
  }
  const directoryPath = path.slice(0, -1);
  const fileName = path[path.length - 1];
  const directory = await resolveProjectDirectory(projectId, directoryPath);
  if (!directory) return null;
  try {
    const file = await (
      await directory.getFileHandle(fileName)
    ).getFile();
    return await blobDataUrl(file);
  } catch {
    return null;
  }
}

export async function writeProjectTextFile(
  projectId: string,
  path: string[],
  content: string,
) {
  if (path.length === 0) throw new Error('Project file path is required');
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    await writeDesktopTextFileAtomic(
      joinDesktopPath(projectPath, ...path),
      content,
    );
    return true;
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) throw new Error('Project directory is not connected');
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('Project write permission was denied');
  }
  let directory = handle;
  for (const segment of path.slice(0, -1)) {
    directory = await directory.getDirectoryHandle(segment, { create: true });
  }
  const fileName = path[path.length - 1];
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(content);
  await writable.close();
  return true;
}

function blobDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsDataURL(blob);
  });
}

export async function writeProjectBinaryFile(
  projectId: string,
  path: string[],
  blob: Blob,
) {
  if (path.length === 0) throw new Error('Project file path is required');
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    await writeDesktopBinaryFileAtomic(
      joinDesktopPath(projectPath, ...path),
      await blobDataUrl(blob),
    );
    return true;
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) throw new Error('Project directory is not connected');
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('Project write permission was denied');
  }
  let directory = handle;
  for (const segment of path.slice(0, -1)) {
    directory = await directory.getDirectoryHandle(segment, { create: true });
  }
  const fileName = path[path.length - 1];
  const file = await directory.getFileHandle(fileName, { create: true });
  const writable = await file.createWritable();
  await writable.write(blob);
  await writable.close();
  return true;
}

export async function trashProjectFile(
  projectId: string,
  path: string[],
) {
  if (path.length === 0) throw new Error('Project file path is required');
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    await moveDesktopPathToTrash(joinDesktopPath(projectPath, ...path));
    return 'trash' as const;
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) throw new Error('Project directory is not connected');
  if (!(await ensureDirectoryPermission(handle, 'readwrite'))) {
    throw new Error('Project file removal permission was denied');
  }
  const directory = await resolveProjectDirectory(
    projectId,
    path.slice(0, -1),
  );
  if (!directory) throw new Error('Project directory is not connected');
  await directory.removeEntry(path[path.length - 1]);
  return 'deleted' as const;
}

export async function readProjectCanvasFile(
  projectId: string,
  fileName: string,
) {
  const projectPath = desktopProjectPath(projectId);
  if (projectPath) {
    try {
      const file = await readDesktopTextFile(
        joinDesktopPath(projectPath, 'Workflow', fileName),
      );
      return file.exists && file.content
        ? (JSON.parse(file.content) as unknown)
        : null;
    } catch {
      return null;
    }
  }
  const handle = await getProjectDirectoryHandle(projectId);
  if (!handle) return null;
  if (!(await ensureDirectoryPermission(handle, 'read'))) return null;
  try {
    const directory = await getWorkflowDirectory(handle, false);
    const fileHandle = await directory.getFileHandle(fileName);
    return JSON.parse(await (await fileHandle.getFile()).text()) as unknown;
  } catch {
    return null;
  }
}

export function safeProjectFileName(name: string) {
  return `${name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'canvas'}.uw.json`;
}

export async function bindDirectoryToProject(
  project: Project,
  handle: FileSystemDirectoryHandle,
) {
  await storeProjectDirectoryHandle(project.id, handle);
  return handle;
}
