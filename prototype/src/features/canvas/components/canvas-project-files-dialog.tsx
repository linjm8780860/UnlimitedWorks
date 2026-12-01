'use client';

import {
  ArrowUp,
  Download,
  FileJson,
  FileText,
  Folder,
  FolderPlus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import {
  createProjectDirectory,
  listProjectDirectory,
  readProjectBinaryFile,
  readProjectTextFile,
  trashProjectFile,
  writeProjectBinaryFile,
  type ProjectFileEntry,
} from '@/features/workspace/project-file-repository';

export function CanvasProjectFilesDialog({
  open,
  projectId,
  onClose,
  onLoadCanvas,
}: {
  open: boolean;
  projectId?: string;
  onClose: () => void;
  onLoadCanvas: (value: unknown, fileName: string) => Promise<void>;
}) {
  const [path, setPath] = useState<string[]>([]);
  const [entries, setEntries] = useState<ProjectFileEntry[]>([]);
  const [selected, setSelected] = useState<ProjectFileEntry | null>(null);
  const [content, setContent] = useState('');
  const [binaryDataUrl, setBinaryDataUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [trashArmed, setTrashArmed] = useState(false);
  const [folderEditorOpen, setFolderEditorOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const refresh = async (nextPath = path) => {
    if (!projectId) return;
    setLoading(true);
    setError('');
    try {
      setEntries(await listProjectDirectory(projectId, nextPath));
      setPath(nextPath);
      setSelected(null);
      setContent('');
      setBinaryDataUrl('');
      setTrashArmed(false);
      setFolderEditorOpen(false);
      setFolderName('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setPath([]);
    void refresh([]);
  }, [open, projectId]);

  const openFile = async (entry: ProjectFileEntry) => {
    if (!projectId) return;
    setSelected(entry);
    setContent('');
    setBinaryDataUrl('');
    setError('');
    setTrashArmed(false);
    if (
      /\.(json|txt|md|markdown|csv|tsv|xml|ya?ml|log|ini|cfg|conf|env|sh|bash|zsh|bat|ps1|js|mjs|cjs|ts|tsx|jsx|py|java|c|cpp|h|hpp|go|rs|rb|php|swift|kt|kts|cs|html|css|scss|sass|less|sql|toml|properties|gradle|cmake)$/i.test(
        entry.name,
      )
    ) {
      const text = await readProjectTextFile(projectId, entry.path);
      if (text === null) {
        setError('无法读取该文件。');
        return;
      }
      setContent(text);
    } else {
      const dataUrl = await readProjectBinaryFile(projectId, entry.path);
      if (!dataUrl) {
        setError('无法读取该文件。');
        return;
      }
      setBinaryDataUrl(dataUrl);
    }
  };

  const parsedCanvas = (() => {
    if (!selected || !/\.json$/i.test(selected.name)) return null;
    try {
      const parsed = JSON.parse(content) as {
        nodes?: unknown[];
        workspace?: { documents?: unknown[] };
      };
      return Array.isArray(parsed.nodes) || parsed.workspace?.documents?.length
        ? parsed
        : null;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    if (!trashArmed) return;
    const timer = window.setTimeout(() => setTrashArmed(false), 3_000);
    return () => window.clearTimeout(timer);
  }, [trashArmed]);

  const createFolder = async () => {
    if (!projectId || creatingFolder) return;
    const name = folderName.trim();
    if (!name) {
      setError('文件夹名称不能为空。');
      return;
    }
    setCreatingFolder(true);
    setError('');
    try {
      await createProjectDirectory(projectId, [...path, name]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setCreatingFolder(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="项目文件"
      width="max-w-5xl"
    >
      <div className="flex h-[min(72vh,680px)] min-h-[420px]">
        <div className="flex w-[320px] shrink-0 flex-col border-r border-zinc-200 dark:border-white/10">
          <div className="flex h-11 items-center gap-1 border-b border-zinc-200 px-2 dark:border-white/10">
            <button
              type="button"
              disabled={path.length === 0}
              onClick={() => void refresh(path.slice(0, -1))}
              className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 disabled:opacity-30 dark:hover:bg-white/10"
              title="返回上级目录"
            >
              <ArrowUp size={14} />
            </button>
            <div className="min-w-0 flex-1 truncate text-[11px] text-zinc-500">
              /{path.join('/')}
            </div>
            <button
              type="button"
              aria-label="新建文件夹"
              title="新建文件夹"
              onClick={() => {
                setFolderEditorOpen((current) => !current);
                setFolderName('');
                setError('');
              }}
              className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <FolderPlus size={13} />
            </button>
            <label
              title="上传文件"
              className="grid size-8 cursor-pointer place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <Upload size={13} />
              <input
                type="file"
                aria-label="上传项目文件"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file || !projectId) return;
                  void writeProjectBinaryFile(
                    projectId,
                    [...path, file.name],
                    file,
                  )
                    .then(() => refresh())
                    .catch((cause) => {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : String(cause),
                      );
                    });
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => void refresh()}
              className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
              title="刷新"
            >
              <RefreshCw size={13} />
            </button>
          </div>
          {folderEditorOpen && (
            <div className="flex items-center gap-1 border-b border-zinc-200 px-2 py-1.5 dark:border-white/10">
              <input
                autoFocus
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void createFolder();
                  } else if (event.key === 'Escape') {
                    setFolderEditorOpen(false);
                  }
                }}
                aria-label="新文件夹名称"
                placeholder="文件夹名称"
                className="h-7 min-w-0 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] outline-none dark:border-white/10 dark:bg-white/[.05]"
              />
              <button
                type="button"
                disabled={creatingFolder}
                onClick={() => void createFolder()}
                className="h-7 rounded-md bg-zinc-900 px-2 text-[10px] text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
              >
                {creatingFolder ? '创建中…' : '创建'}
              </button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {entries.map((entry) => (
              <button
                key={`${entry.kind}:${entry.path.join('/')}`}
                type="button"
                onClick={() =>
                  entry.kind === 'directory'
                    ? void refresh(entry.path)
                    : void openFile(entry)
                }
                className={`flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-xs ${
                  selected?.path.join('/') === entry.path.join('/')
                    ? 'bg-black/[.06] text-zinc-950 dark:bg-white/[.09] dark:text-white'
                    : 'text-zinc-600 hover:bg-black/[.035] dark:text-zinc-300 dark:hover:bg-white/[.05]'
                }`}
              >
                {entry.kind === 'directory' ? (
                  <Folder size={14} className="shrink-0 text-amber-500" />
                ) : /\.json$/i.test(entry.name) ? (
                  <FileJson size={14} className="shrink-0 text-blue-500" />
                ) : (
                  <FileText size={14} className="shrink-0 text-zinc-400" />
                )}
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                {entry.size !== undefined && (
                  <span className="text-[9px] text-zinc-400">
                    {Math.max(1, Math.round(entry.size / 1024))} KB
                  </span>
                )}
              </button>
            ))}
            {!loading && entries.length === 0 && (
              <div className="px-3 py-10 text-center text-xs text-zinc-500">
                当前目录为空或没有读取权限
              </div>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 items-center gap-2 border-b border-zinc-200 px-3 dark:border-white/10">
            <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-500">
              {selected?.name ?? '选择一个文件进行预览'}
            </span>
            {parsedCanvas && (
              <button
                type="button"
                className="SettingsAction"
                onClick={() =>
                  void onLoadCanvas(parsedCanvas, selected?.name ?? 'canvas')
                }
              >
                加载为画布
              </button>
            )}
            {binaryDataUrl && selected && (
              <a
                href={binaryDataUrl}
                download={selected.name}
                className="SettingsAction inline-flex items-center gap-1"
              >
                <Download size={11} />
                下载
              </a>
            )}
            {selected?.kind === 'file' && (
              <button
                type="button"
                aria-label={
                  trashArmed ? '确认移到回收站' : '移到回收站'
                }
                title={
                  trashArmed
                    ? '再次点击确认；桌面宿主会移动文件到系统回收站'
                    : '移到系统回收站'
                }
                onClick={() => {
                  if (!projectId) return;
                  if (!trashArmed) {
                    setTrashArmed(true);
                    return;
                  }
                  setTrashArmed(false);
                  void trashProjectFile(projectId, selected.path)
                    .then(() => refresh())
                    .catch((cause) => {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : String(cause),
                      );
                    });
                }}
                className={`SettingsAction inline-flex items-center gap-1 ${
                  trashArmed
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-500'
                    : ''
                }`}
              >
                <Trash2 size={11} />
                {trashArmed ? '确认移到回收站' : '移到回收站'}
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-zinc-50 p-4 dark:bg-black/20">
            {error ? (
              <div className="text-xs text-rose-500">{error}</div>
            ) : binaryDataUrl ? (
              <div className="grid h-full place-items-center">
                {binaryDataUrl.startsWith('data:image/') ? (
                  <img
                    data-project-binary-preview="image"
                    src={binaryDataUrl}
                    alt={selected?.name ?? ''}
                    className="max-h-full max-w-full rounded-lg object-contain shadow-lg"
                  />
                ) : binaryDataUrl.startsWith('data:video/') ? (
                  <video
                    data-project-binary-preview="video"
                    src={binaryDataUrl}
                    controls
                    className="max-h-full max-w-full rounded-lg bg-black"
                  />
                ) : binaryDataUrl.startsWith('data:audio/') ? (
                  <audio
                    data-project-binary-preview="audio"
                    src={binaryDataUrl}
                    controls
                    className="w-full max-w-xl"
                  />
                ) : (
                  <div className="text-center text-xs text-zinc-500">
                    <FileText size={30} className="mx-auto mb-2 text-zinc-400" />
                    二进制文件可使用右上角下载按钮保存。
                  </div>
                )}
              </div>
            ) : content ? (
              <pre className="whitespace-pre-wrap font-mono text-[11px] leading-5 text-zinc-600 dark:text-zinc-300">
                {content.slice(0, 120_000)}
              </pre>
            ) : (
              <div className="grid h-full place-items-center text-xs text-zinc-500">
                {loading ? '正在读取项目目录…' : '文件预览'}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
