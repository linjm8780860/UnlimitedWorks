const DB_NAME = 'unlimited-works-skills';
const DB_VERSION = 2;
const STORE_NAME = 'directories';
const RESOURCE_STORE_NAME = 'resources';

export type SkillResourceSnapshot = {
  path: string;
  size: number;
  text?: string;
  dataUrl?: string;
};

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(RESOURCE_STORE_NAME)) {
        database.createObjectStore(RESOURCE_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open skill database'));
  });
}

export async function storeSkillDirectoryHandle(
  skillId: string,
  handle: FileSystemDirectoryHandle,
) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({
        id: skillId,
        handle,
        updatedAt: Date.now(),
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error('Failed to store skill directory'));
    });
  } finally {
    database.close();
  }
}

export async function getSkillDirectoryHandle(skillId: string) {
  const database = await openDatabase();
  try {
    return await new Promise<FileSystemDirectoryHandle | undefined>(
      (resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(skillId);
        request.onsuccess = () =>
          resolve(
            (request.result as { handle?: FileSystemDirectoryHandle } | undefined)
              ?.handle,
          );
        request.onerror = () =>
          reject(request.error ?? new Error('Failed to read skill directory'));
      },
    );
  } finally {
    database.close();
  }
}

export async function storeSkillResourceSnapshot(
  skillId: string,
  resources: SkillResourceSnapshot[],
) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        RESOURCE_STORE_NAME,
        'readwrite',
      );
      transaction.objectStore(RESOURCE_STORE_NAME).put({
        id: skillId,
        resources,
        updatedAt: Date.now(),
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(
          transaction.error ?? new Error('Failed to store skill resources'),
        );
    });
  } finally {
    database.close();
  }
}

export async function getSkillResourceSnapshot(skillId: string) {
  const database = await openDatabase();
  try {
    return await new Promise<SkillResourceSnapshot[] | undefined>(
      (resolve, reject) => {
        const transaction = database.transaction(
          RESOURCE_STORE_NAME,
          'readonly',
        );
        const request = transaction
          .objectStore(RESOURCE_STORE_NAME)
          .get(skillId);
        request.onsuccess = () =>
          resolve(
            (
              request.result as
                | { resources?: SkillResourceSnapshot[] }
                | undefined
            )?.resources,
          );
        request.onerror = () =>
          reject(request.error ?? new Error('Failed to read skill resources'));
      },
    );
  } finally {
    database.close();
  }
}

function safeResourceSegments(path: string) {
  const normalized = path.trim().replace(/\\/g, '/');
  if (
    !normalized ||
    normalized.startsWith('/') ||
    normalized.includes('..') ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    throw new Error(`资源路径越界：${path}`);
  }
  return normalized.split('/').filter(Boolean);
}

async function readFromDirectory(
  handle: FileSystemDirectoryHandle,
  path: string,
) {
  const segments = safeResourceSegments(path);
  let directory = handle;
  for (const segment of segments.slice(0, -1)) {
    directory = await directory.getDirectoryHandle(segment);
  }
  const fileHandle = await directory.getFileHandle(segments.at(-1) ?? '');
  return fileHandle.getFile();
}

export async function readSkillResourceText(
  skillId: string,
  path: string,
) {
  try {
    const snapshot = await getSkillResourceSnapshot(skillId);
    const stored = snapshot?.find(
      (resource) =>
        resource.path.replace(/\\/g, '/') === path.replace(/\\/g, '/'),
    );
    if (stored?.text !== undefined) return stored.text;
    const handle = await getSkillDirectoryHandle(skillId);
    if (!handle) return undefined;
    const file = await readFromDirectory(handle, path);
    if (
      !file.type.startsWith('text/') &&
      !/\.(md|txt|json|yaml|yml|js|mjs|cjs|ts|tsx|css|html|xml|csv)$/i.test(
        file.name,
      )
    ) {
      return undefined;
    }
    return file.text();
  } catch {
    return undefined;
  }
}

export async function deleteSkillDirectoryData(skillId: string) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        [STORE_NAME, RESOURCE_STORE_NAME],
        'readwrite',
      );
      transaction.objectStore(STORE_NAME).delete(skillId);
      transaction.objectStore(RESOURCE_STORE_NAME).delete(skillId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(
          transaction.error ?? new Error('Failed to delete skill resources'),
        );
    });
  } finally {
    database.close();
  }
}
