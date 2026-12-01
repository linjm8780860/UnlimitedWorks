'use client';

import { create } from 'zustand';
import type { AssetLibrary } from '@/lib/types';
import { useAssetStore } from './asset-store';
import {
  createAssetFromDataUrl,
  createAssetFromFile,
} from './asset-service';
import {
  collectDesktopAssetLibraryFiles,
  collectAssetLibraryFiles,
  createDesktopAssetLibrary,
  createAssetLibraryFromHandle,
  listAssetLibraryRecords,
  putAssetLibraryRecord,
  removeAssetLibraryRecord,
  type StoredAssetLibrary,
} from './asset-library-repository';

type AssetLibraryState = {
  libraries: AssetLibrary[];
  hydrated: boolean;
  scanningId: string | null;
  persistenceError: string | null;
  hydrateLibraries: () => Promise<void>;
  addLibrary: (handle: FileSystemDirectoryHandle) => Promise<AssetLibrary>;
  addDesktopLibrary: (path: string) => Promise<AssetLibrary>;
  scanLibrary: (id: string) => Promise<{ imported: number; scanned: number }>;
  removeLibrary: (id: string) => Promise<void>;
};

function metadata(record: StoredAssetLibrary): AssetLibrary {
  const { handle: _handle, ...library } = record;
  return library;
}

let hydrationPromise: Promise<void> | null = null;

export const useAssetLibraryStore = create<AssetLibraryState>((set, get) => ({
  libraries: [],
  hydrated: false,
  scanningId: null,
  persistenceError: null,
  hydrateLibraries: async () => {
    if (get().hydrated) return;
    if (hydrationPromise) return hydrationPromise;
    hydrationPromise = (async () => {
      try {
        const records = await listAssetLibraryRecords();
        set({
          libraries: records
            .map(metadata)
            .sort((left, right) => left.createdAt - right.createdAt),
          hydrated: true,
          persistenceError: null,
        });
      } catch (error) {
        set({
          hydrated: true,
          persistenceError:
            error instanceof Error ? error.message : String(error),
        });
      } finally {
        hydrationPromise = null;
      }
    })();
    return hydrationPromise;
  },
  addLibrary: async (handle) => {
    const record = await createAssetLibraryFromHandle(handle);
    const library = metadata(record);
    set((state) => ({
      libraries: [...state.libraries, library],
      persistenceError: null,
    }));
    return library;
  },
  addDesktopLibrary: async (path) => {
    const record = await createDesktopAssetLibrary(path);
    const library = metadata(record);
    set((state) => ({
      libraries: [...state.libraries, library],
      persistenceError: null,
    }));
    return library;
  },
  scanLibrary: async (id) => {
    set({ scanningId: id, persistenceError: null });
    try {
      const records = await listAssetLibraryRecords();
      const record = records.find((item) => item.id === id);
      if (!record) throw new Error('资产库不存在。');
      const isDesktop = record.source === 'desktop' || !record.handle;
      if (isDesktop && !record.path) {
        throw new Error('桌面资产库目录路径已丢失。');
      }
      const files = isDesktop
        ? await collectDesktopAssetLibraryFiles(record.path!)
        : await collectAssetLibraryFiles(record.handle!);
      const existing = new Set(
        useAssetStore
          .getState()
          .assets.filter((asset) => asset.libraryId === id)
          .map((asset) => asset.libraryPath),
      );
      let imported = 0;
      const failures: string[] = [];
      for (const entry of files) {
        if (existing.has(entry.path)) continue;
        try {
          const asset =
            'file' in entry
              ? await createAssetFromFile(entry.file)
              : await createAssetFromDataUrl({
                  name: entry.name,
                  mimeType: entry.mimeType,
                  dataUrl: entry.dataUrl,
                  size: entry.size,
                });
          await useAssetStore.getState().addAsset({
            ...asset,
            libraryId: id,
            libraryPath: entry.path,
            tags: Array.from(
              new Set([
                ...(asset.tags ?? []),
                'asset-library',
                record.name,
                ...entry.path.split('/').slice(0, -1),
              ]),
            ),
          });
          existing.add(entry.path);
          imported += 1;
        } catch (error) {
          failures.push(
            `${entry.path}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      const nextRecord: StoredAssetLibrary = {
        ...record,
        lastScannedAt: Date.now(),
        fileCount: files.length,
        importedCount: existing.size,
        lastError: failures.length ? failures.slice(0, 3).join('\n') : undefined,
      };
      await putAssetLibraryRecord(nextRecord);
      set((state) => ({
        libraries: state.libraries.map((item) =>
          item.id === id ? metadata(nextRecord) : item,
        ),
      }));
      return { imported, scanned: files.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ persistenceError: message });
      throw error;
    } finally {
      set({ scanningId: null });
    }
  },
  removeLibrary: async (id) => {
    try {
      await removeAssetLibraryRecord(id);
      set((state) => ({
        libraries: state.libraries.filter((library) => library.id !== id),
      }));
    } catch (error) {
      set({
        persistenceError:
          error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  },
}));
