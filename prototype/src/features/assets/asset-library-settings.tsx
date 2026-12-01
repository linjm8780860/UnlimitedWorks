'use client';

import { FolderPlus, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAssetLibraryStore } from './asset-library-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  detectDesktopBridge,
  selectDesktopPath,
} from '@/platform/desktop-bridge';

type DirectoryPickerWindow = Window & {
  showDirectoryHandle?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
};

export function AssetLibrarySettings() {
  const libraries = useAssetLibraryStore((state) => state.libraries);
  const hydrateLibraries = useAssetLibraryStore(
    (state) => state.hydrateLibraries,
  );
  const addLibrary = useAssetLibraryStore((state) => state.addLibrary);
  const addDesktopLibrary = useAssetLibraryStore(
    (state) => state.addDesktopLibrary,
  );
  const scanLibrary = useAssetLibraryStore((state) => state.scanLibrary);
  const removeLibrary = useAssetLibraryStore((state) => state.removeLibrary);
  const scanningId = useAssetLibraryStore((state) => state.scanningId);
  const pushToast = useShellStore((state) => state.pushToast);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    void hydrateLibraries();
  }, [hydrateLibraries]);

  const addDirectory = async () => {
    const bridge = detectDesktopBridge();
    if (
      bridge.kind !== 'browser' &&
      bridge.capabilities.nativeDialogs &&
      bridge.capabilities.nativeFileSystem
    ) {
      setAdding(true);
      try {
        const selection = await selectDesktopPath(
          'directory',
          '添加外部资产库目录',
        );
        if (selection.canceled || !selection.path) return;
        const library = await addDesktopLibrary(selection.path);
        pushToast(`已添加资产库「${library.name}」。`, 'success');
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '添加资产库失败',
        );
      } finally {
        setAdding(false);
      }
      return;
    }
    const picker = (window as DirectoryPickerWindow).showDirectoryHandle;
    if (!picker) {
      pushToast('当前浏览器不支持目录选择。', 'error', '资产库目录');
      return;
    }
    setAdding(true);
    try {
      const handle = await picker({ mode: 'read' });
      const library = await addLibrary(handle);
      pushToast(`已添加资产库「${library.name}」。`, 'success');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '添加资产库失败',
      );
    } finally {
      setAdding(false);
    }
  };

  const scan = async (id: string, name: string) => {
    try {
      const result = await scanLibrary(id);
      pushToast(
        `「${name}」扫描 ${result.scanned} 个文件，新增 ${result.imported} 个资产。`,
        'success',
        '资产库扫描完成',
      );
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '资产库扫描失败',
      );
    }
  };

  return (
    <div className="space-y-4 px-6 py-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold">外部资产库</h3>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            连接本地目录，递归扫描图片、视频、音频和 3D 文件并导入为可引用资产。
          </p>
        </div>
        <button
          type="button"
          aria-label="添加资产库目录"
          disabled={adding}
          onClick={() => void addDirectory()}
          className="SettingsAction shrink-0 disabled:opacity-40"
        >
          <FolderPlus size={13} />
          {adding ? '选择中…' : '添加目录'}
        </button>
      </div>
      {libraries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-200 py-10 text-center text-xs text-zinc-500 dark:border-white/10">
          尚未连接外部资产库目录
        </div>
      ) : (
        <div className="space-y-2">
          {libraries.map((library) => (
            <article
              key={library.id}
              className="rounded-xl border border-zinc-200 p-3 dark:border-white/10"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-cyan-500/10 text-cyan-500">
                  <FolderPlus size={16} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">
                    {library.name}
                  </div>
                  <div className="mt-1 text-[10px] text-zinc-500">
                    {library.fileCount ?? 0} 个文件 ·{' '}
                    {library.importedCount ?? 0} 个已导入
                    {library.lastScannedAt
                      ? ` · ${new Date(library.lastScannedAt).toLocaleString('zh-CN')}`
                      : ' · 尚未扫描'}
                  </div>
                  {library.lastError ? (
                    <div className="mt-1 line-clamp-2 text-[9px] text-rose-500">
                      {library.lastError}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label={`扫描资产库 ${library.name}`}
                  disabled={scanningId !== null}
                  onClick={() => void scan(library.id, library.name)}
                  className="SettingsAction disabled:opacity-40"
                >
                  <RefreshCw
                    size={12}
                    className={
                      scanningId === library.id ? 'animate-spin' : undefined
                    }
                  />
                  {scanningId === library.id ? '扫描中…' : '扫描'}
                </button>
                <button
                  type="button"
                  aria-label={`移除资产库 ${library.name}`}
                  onClick={() => {
                    void removeLibrary(library.id).catch((error) =>
                      pushToast(
                        error instanceof Error ? error.message : String(error),
                        'error',
                        '移除资产库失败',
                      ),
                    );
                  }}
                  className="grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
