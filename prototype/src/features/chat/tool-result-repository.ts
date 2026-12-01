import { createId } from '@/lib/id';

const DB_NAME = 'unlimited-works-chat-tools';
const DB_VERSION = 1;
const STORE_NAME = 'tool-results';
const MAX_STORED_RESULTS = 100;

export type StoredToolResult = {
  id: string;
  conversationId: string;
  toolCallId: string;
  toolName: string;
  createdAt: number;
  content: string;
  bytes: number;
};

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: 'id',
        });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function waitForTransaction(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function pruneResults(database: IDBDatabase) {
  const transaction = database.transaction(STORE_NAME, 'readwrite');
  const store = transaction.objectStore(STORE_NAME);
  const request = store.getAll();
  request.onsuccess = () => {
    const records = (request.result as StoredToolResult[]).sort(
      (left, right) => right.createdAt - left.createdAt,
    );
    for (const record of records.slice(MAX_STORED_RESULTS)) {
      store.delete(record.id);
    }
  };
  await waitForTransaction(transaction);
}

export function measureToolResultBytes(content: string) {
  return new TextEncoder().encode(content).byteLength;
}

export async function storeToolResult(input: {
  conversationId: string;
  toolCallId: string;
  toolName: string;
  content: string;
}) {
  const record: StoredToolResult = {
    id: createId('tool-result'),
    conversationId: input.conversationId,
    toolCallId: input.toolCallId,
    toolName: input.toolName,
    createdAt: Date.now(),
    content: input.content,
    bytes: measureToolResultBytes(input.content),
  };
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(record);
    await waitForTransaction(transaction);
    await pruneResults(database);
    return record;
  } finally {
    database.close();
  }
}

export async function readStoredToolResult(id: string) {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(id);
    const record = await new Promise<StoredToolResult | undefined>(
      (resolve, reject) => {
        request.onsuccess = () =>
          resolve(request.result as StoredToolResult | undefined);
        request.onerror = () => reject(request.error);
      },
    );
    await waitForTransaction(transaction);
    return record;
  } finally {
    database.close();
  }
}

export async function readStoredToolResultSlice(
  id: string,
  offset = 0,
  limit = 6000,
) {
  const record = await readStoredToolResult(id);
  if (!record) {
    throw new Error(`工具结果不存在或已清理：${id}`);
  }
  const safeOffset = Number.isFinite(offset)
    ? Math.max(0, Math.min(record.content.length, Math.floor(offset)))
    : 0;
  const safeLimit = Number.isFinite(limit)
    ? Math.max(200, Math.min(12_000, Math.floor(limit)))
    : 6000;
  const end = Math.min(record.content.length, safeOffset + safeLimit);
  return {
    resultId: record.id,
    toolName: record.toolName,
    createdAt: record.createdAt,
    bytes: record.bytes,
    offset: safeOffset,
    limit: safeLimit,
    totalChars: record.content.length,
    nextOffset: end < record.content.length ? end : null,
    eof: end >= record.content.length,
    content: record.content.slice(safeOffset, end),
  };
}
