'use client';

import {
  Folder,
  FolderOpen,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useWorkspaceStore } from '@/features/workspace/workspace-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  findProjectByDirectoryHandle,
  initializeDesktopProjectDirectory,
  initializeProjectDirectoryHandle,
  removeProjectDirectoryHandle,
  storeProjectDirectoryHandle,
} from '@/features/workspace/project-file-repository';
import { useProjectCover } from '@/features/workspace/use-project-cover';
import { formatProjectOpenedAt } from '@/features/workspace/project-presentation';
import { useProjectDirectoryOpener } from '@/features/workspace/use-project-directory-opener';
import { Modal } from '@/components/ui/modal';
import type { Project } from '@/lib/types';
import {
  detectDesktopBridge,
  selectDesktopPath,
} from '@/platform/desktop-bridge';

export function ProjectsPage({ startCreating = false }: { startCreating?: boolean }) {
  const projects = useWorkspaceStore((state) => state.projects);
  const addProject = useWorkspaceStore((state) => state.addProject);
  const updateProject = useWorkspaceStore((state) => state.updateProject);
  const removeProject = useWorkspaceStore((state) => state.removeProject);
  const pushToast = useShellStore((state) => state.pushToast);
  const openProjectDirectory = useProjectDirectoryOpener();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<
    'recent-desc' | 'recent-asc' | 'name'
  >('recent-desc');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [createOpen, setCreateOpen] = useState(startCreating);
  const [projectName, setProjectName] = useState('');
  const [projectPath, setProjectPath] = useState('');
  const [projectDirectoryHandle, setProjectDirectoryHandle] =
    useState<FileSystemDirectoryHandle | null>(null);
  const [creatingProject, setCreatingProject] = useState(false);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return [...projects]
      .filter(
        (project) =>
          !normalized ||
          project.name.toLowerCase().includes(normalized) ||
          project.path.toLowerCase().includes(normalized),
      )
      .sort((a, b) => {
        if (sort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
        if (sort === 'recent-asc') return a.updatedAt - b.updatedAt;
        return b.updatedAt - a.updatedAt;
      });
  }, [projects, query, sort]);

  const chooseProjectDirectory = async () => {
    const bridge = detectDesktopBridge();
    if (
      bridge.kind !== 'browser' &&
      bridge.capabilities.nativeDialogs &&
      bridge.capabilities.nativeFileSystem
    ) {
      try {
        const selection = await selectDesktopPath(
          'directory',
          '选择新项目目录',
        );
        if (selection.canceled || !selection.path) return;
        const name =
          selection.path.split(/[\\/]/).filter(Boolean).pop() ?? '';
        setProjectDirectoryHandle(null);
        setProjectPath(selection.path);
        if (name) {
          setProjectName((current) => current.trim() || name);
        }
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '选择项目目录失败',
        );
      }
      return;
    }
    const picker = (
      window as Window & {
        showDirectoryPicker?: (options?: {
          mode?: 'read' | 'readwrite';
        }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      pushToast(
        '当前浏览器不支持目录选择，请使用支持 File System Access 的浏览器或桌面宿主。',
        'error',
        '选择项目目录失败',
      );
      return;
    }
    try {
      const handle = await picker({ mode: 'readwrite' });
      setProjectDirectoryHandle(handle);
      setProjectPath(handle.name);
      setProjectName((current) => current.trim() || handle.name);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '选择项目目录失败',
      );
    }
  };

  const createProject = async () => {
    const name = projectName.trim();
    if (!name) {
      pushToast('项目名称不能为空。', 'error', '无法创建项目');
      return;
    }
    if (creatingProject) return;
    setCreatingProject(true);
    try {
      const path = projectPath.trim();
      if (projectDirectoryHandle) {
        const existing = await findProjectByDirectoryHandle(
          projectDirectoryHandle,
        );
        if (existing) {
          updateProject(existing.id, {});
          setCreateOpen(false);
          setProjectName('');
          setProjectPath('');
          setProjectDirectoryHandle(null);
          pushToast(`已打开文件夹「${existing.name}」`, 'success');
          return;
        }
        await initializeProjectDirectoryHandle(projectDirectoryHandle);
      } else if (
        path &&
        detectDesktopBridge().capabilities.nativeFileSystem
      ) {
        const normalizedPath = path.replace(/[\\/]+$/, '');
        const existing = projects.find(
          (project) =>
            project.path.replace(/[\\/]+$/, '') === normalizedPath,
        );
        if (existing) {
          updateProject(existing.id, {});
          setCreateOpen(false);
          setProjectName('');
          setProjectPath('');
          pushToast(`已打开文件夹「${existing.name}」`, 'success');
          return;
        }
        await initializeDesktopProjectDirectory(path);
      }
      const project = addProject(name, path);
      if (projectDirectoryHandle) {
        await storeProjectDirectoryHandle(project.id, projectDirectoryHandle);
      }
      setCreateOpen(false);
      setProjectName('');
      setProjectPath('');
      setProjectDirectoryHandle(null);
      pushToast(`已创建项目「${name}」`, 'success', '项目已保存');
    } catch (error) {
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '创建项目失败',
      );
    } finally {
      setCreatingProject(false);
    }
  };

  return (
    <main className="uw-workspace-page h-full overflow-y-auto bg-white px-8 py-9 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100">
      <div className="w-full">
        <header className="flex items-start justify-between gap-4">
          <h1 className="text-2xl font-medium">项目</h1>
          <div className="relative -top-1 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void openProjectDirectory()}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-black/5 px-3 text-sm text-zinc-600 transition-colors hover:bg-black/10 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              <FolderOpen size={16} />
              打开文件夹
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-3 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-200 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus size={16} />
              新建项目
            </button>
          </div>
        </header>

        <div className="mb-6 mt-5 flex flex-wrap items-center gap-2">
          <div className="relative h-10 w-full min-w-[240px] sm:max-w-[320px]">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-3 text-zinc-400"
            />
            <input
              aria-label="搜索项目名称或路径"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索项目名称或路径"
              className="h-10 w-full rounded-lg bg-white pl-9 pr-9 text-sm text-zinc-800 outline-none placeholder:text-gray-400 dark:bg-white/[.05] dark:text-zinc-300 dark:placeholder:text-gray-400"
            />
            {query ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery('')}
                className="absolute right-2 top-2 rounded p-1 text-zinc-400 hover:bg-black/5 hover:text-zinc-600 dark:hover:bg-white/10 dark:hover:text-zinc-200"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>
          <select
            aria-label="项目排序"
            value={sort}
            onChange={(event) =>
              setSort(
                event.target.value as
                  | 'recent-desc'
                  | 'recent-asc'
                  | 'name',
              )
            }
            className="h-10 w-[166px] rounded-lg bg-white px-3 text-sm text-zinc-500 outline-none dark:bg-white/[.05] dark:text-zinc-300"
          >
            <option value="recent-desc">最近打开：从新到旧</option>
            <option value="recent-asc">最近打开：从旧到新</option>
            <option value="name">项目名称</option>
          </select>
          <div className="ml-auto flex gap-1">
            <button
              type="button"
              aria-label="网格视图"
              aria-pressed={view === 'grid'}
              onClick={() => setView('grid')}
              className={`grid size-10 place-items-center rounded-lg bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/[.05] dark:text-zinc-300 dark:hover:bg-white/10 ${
                view === 'grid'
                  ? 'ring-1 ring-black/20 dark:ring-white/25'
                  : ''
              }`}
            >
              <LayoutGrid size={17} />
            </button>
            <button
              type="button"
              aria-label="列表视图"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              className={`grid size-10 place-items-center rounded-lg bg-black/5 text-zinc-600 hover:bg-black/10 dark:bg-white/[.05] dark:text-zinc-300 dark:hover:bg-white/10 ${
                view === 'list'
                  ? 'ring-1 ring-black/20 dark:ring-white/25'
                  : ''
              }`}
            >
              <List size={17} />
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 px-5 py-12 text-center dark:border-white/10">
            <Folder
              size={36}
              strokeWidth={1.25}
              className="text-zinc-400 dark:text-zinc-500"
            />
            <h2 className="mt-4 text-base font-medium">
              {projects.length > 0
                ? '没有找到匹配的项目'
                : '还没有最近项目'}
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-zinc-500">
              {projects.length > 0
                ? '试试其他项目名称或文件夹路径。'
                : '新建项目，或打开已有项目文件夹。你的创作保存在本地。'}
            </p>
            {projects.length > 0 && query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-5 h-9 rounded-lg border border-zinc-200 px-4 text-sm text-zinc-600 hover:bg-black/5 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/10"
              >
                清空搜索
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className={
              view === 'grid'
                ? 'mt-6 grid grid-cols-2 gap-4 md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]'
                : 'mt-6 flex flex-col gap-2'
            }
          >
            {filtered.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                list={view === 'list'}
                onRemove={() => {
                  removeProject(project.id);
                  void removeProjectDirectoryHandle(project.id);
                  pushToast(
                    `已从最近项目中移除「${project.name}」，本地文件未删除。`,
                    'success',
                  );
                }}
              />
            ))}
          </div>
        )}
        {projects.length > 0 ? (
          <p className="mt-5 text-xs text-zinc-400">
            显示 {filtered.length} 个项目 · 移除记录不会删除本地文件
          </p>
        ) : null}
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setProjectDirectoryHandle(null);
        }}
        title="新建项目"
        width="max-w-md"
      >
        <div className="space-y-4 p-5">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-zinc-500">项目名称</span>
            <input
              value={projectName}
              onChange={(event) => setProjectName(event.target.value)}
              autoFocus
              placeholder="例如：角色概念设计"
              className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm outline-none focus:border-zinc-400 dark:border-white/10 dark:bg-white/[.04] dark:focus:border-white/30"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-zinc-500">
              <span>本地路径</span>
              <button
                type="button"
                aria-label="选择文件夹"
                onClick={() => void chooseProjectDirectory()}
                className="rounded-md border border-zinc-200 px-2 py-1 text-[10px] text-zinc-500 hover:bg-black/5 dark:border-white/10 dark:text-zinc-400 dark:hover:bg-white/10"
              >
                选择文件夹
              </button>
            </span>
            <input
              value={projectPath}
              onChange={(event) => setProjectPath(event.target.value)}
              placeholder="留空则使用默认路径"
              className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm outline-none focus:border-zinc-400 dark:border-white/10 dark:bg-white/[.04] dark:focus:border-white/30"
            />
          </label>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCreateOpen(false);
                setProjectDirectoryHandle(null);
              }}
              className="h-9 rounded-lg px-3 text-sm text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void createProject()}
              disabled={creatingProject}
              className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              创建项目
            </button>
          </div>
        </div>
      </Modal>

    </main>
  );
}

function ProjectCard({
  project,
  list,
  onRemove,
}: {
  project: Project;
  list: boolean;
  onRemove: () => void;
}) {
  const openedAt = formatProjectOpenedAt(project.updatedAt);
  const { coverUrl, clearCover } = useProjectCover(project);
  return (
    <article
      data-project-card={project.id}
      className={`group relative min-w-0 rounded-xl border p-2 transition-colors ${
        list
          ? 'flex items-center gap-4'
          : ''
      } border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1d1d1d] dark:hover:border-white/15 dark:hover:bg-[#222222] ${
        list ? 'min-h-[68px]' : ''
      }`}
    >
      <Link
        href={`/canvas?project=${encodeURIComponent(project.id)}`}
        aria-label={`打开项目 ${project.name}`}
        className={`flex h-full min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/40 ${
          list ? 'items-center gap-4 pr-9' : 'flex-col'
        }`}
      >
        <div
          aria-hidden="true"
          data-project-cover={project.id}
          className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-violet-100 via-zinc-50 to-sky-100 text-zinc-500 dark:from-violet-400/10 dark:via-white/[.025] dark:to-sky-400/10 dark:text-zinc-400 ${
            list ? 'h-12 w-16' : 'aspect-[16/10] w-full'
          }`}
        >
          <Folder size={list ? 24 : 36} strokeWidth={1.25} />
          {coverUrl ? (
            <img
              data-project-cover-image={project.id}
              src={coverUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onError={clearCover}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : null}
        </div>
        <div
          className={`min-w-0 ${
            list ? 'flex-1' : 'w-full px-1 pb-1 pt-3'
          }`}
        >
          <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
            {project.name}
          </p>
          <p className="mt-1 truncate text-xs text-zinc-400">
            {list ? project.path : `最近打开：${openedAt}`}
          </p>
        </div>
        {list ? (
          <p className="hidden shrink-0 text-xs text-zinc-400 sm:block">
            最近打开：{openedAt}
          </p>
        ) : null}
      </Link>
      <button
        type="button"
        title="从最近项目中移除（不会删除文件）"
        aria-label={`从最近项目中移除 ${project.name}，不会删除文件`}
        onClick={onRemove}
        className="absolute right-3 top-3 rounded-md bg-white/90 p-1.5 text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:bg-[#1d1d1d]/90 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-white"
      >
        <X size={14} />
      </button>
    </article>
  );
}

