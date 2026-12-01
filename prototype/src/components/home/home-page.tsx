'use client';

import { ArrowUpRight, FolderOpen, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Composer } from '@/components/composer/composer';
import { useChatStore } from '@/features/chat/chat-store';
import { useHomeChatHandoffStore } from '@/features/chat/home-chat-handoff-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useWorkspaceStore } from '@/features/workspace/workspace-store';
import { useProjectCover } from '@/features/workspace/use-project-cover';
import { formatProjectOpenedAt } from '@/features/workspace/project-presentation';
import { useProjectDirectoryOpener } from '@/features/workspace/use-project-directory-opener';
import type { Project } from '@/lib/types';

export function HomePage() {
  const router = useRouter();
  const projects = useWorkspaceStore((state) => state.projects);
  const selectedProjectId = useWorkspaceStore(
    (state) => state.selectedProjectId,
  );
  const setSelectedProjectId = useWorkspaceStore(
    (state) => state.setSelectedProjectId,
  );
  const createConversation = useChatStore((state) => state.createConversation);
  const queueHomeChatHandoff = useHomeChatHandoffStore(
    (state) => state.queue,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const openProjectDirectory = useProjectDirectoryOpener();
  const [draft, setDraft] = useState('');
  const visibleProjects = useMemo(
    () =>
      [...projects]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 3),
    [projects],
  );
  const selectedProject = projects.find(
    (project) => project.id === selectedProjectId,
  );

  const send = async () => {
    if (!draft.trim()) return;
    const project = selectedProject;
    if (!project) {
      pushToast('发送前请选择一个项目文件夹。', 'error', '无法发送');
      return;
    }
    const prompt = draft.trim();
    const conversation = createConversation(
      prompt.slice(0, 28) || '新对话',
      project.id,
    );
    queueHomeChatHandoff({
      projectId: project.id,
      conversationId: conversation.id,
      prompt,
    });
    setDraft('');
    router.push(`/canvas?project=${encodeURIComponent(project.id)}`);
  };

  return (
    <main
      aria-label="首页"
      className="uw-workspace-page uw-workspace-dots h-full overflow-y-auto bg-white px-5 pb-12 pt-12 text-zinc-900 dark:bg-[#09090b] dark:text-zinc-100 sm:px-8"
    >
      <div className="mx-auto flex w-full max-w-[780px] flex-col">
        <h1 className="mb-6 flex items-center justify-start gap-1.5 text-[28px] font-normal leading-9 tracking-[-1.4px] sm:text-[36px] sm:leading-[44px] sm:tracking-[-1.8px]">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center" aria-hidden="true">
            <img
              src="/agent-motion/motion-slow.webp"
              alt=""
              draggable={false}
              width={36}
              height={36}
              className="h-9 w-9 object-contain"
            />
          </span>
          今天要做点什么？
        </h1>

        <Composer
          value={draft}
          onChange={setDraft}
          onSend={send}
          scopeProjectId={selectedProject?.id}
          onOpenSkills={() => router.push('/skills')}
        />

        <section
          aria-label="最近项目"
          className="mt-4 flex flex-col gap-4"
        >
          <h2 className="sr-only">最近项目</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => router.push('/projects?create=1')}
              className="flex aspect-square min-w-0 flex-col items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-white p-2 text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1d1d1d] dark:text-zinc-300 dark:hover:border-white/15 dark:hover:bg-[#222]"
            >
              <Plus size={28} />
              新建项目
            </button>
            {visibleProjects.map((project) => (
              <ProjectTile
                key={project.id}
                project={project}
                selected={selectedProjectId === project.id}
                onSelect={() => setSelectedProjectId(project.id)}
                onOpen={() =>
                  router.push(
                    `/canvas?project=${encodeURIComponent(project.id)}`,
                  )
                }
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                void openProjectDirectory().then((project) => {
                  if (project) {
                    setSelectedProjectId(project.id);
                    router.push(`/canvas?project=${encodeURIComponent(project.id)}`);
                  }
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100"
            >
              <FolderOpen size={14} />
              打开项目文件夹
            </button>
            <button
              type="button"
              onClick={() => router.push('/projects')}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100"
            >
              所有项目
              <ArrowUpRight size={14} />
            </button>
          </div>
          <p className="text-xs text-zinc-400">
            {projects.length === 0
              ? '还没有项目，从新建项目开始，或打开已有文件夹。'
              : `最近更新了 ${projects.length} 个本地项目。`}
          </p>
        </section>
      </div>
    </main>
  );
}

function ProjectTile({
  project,
  selected,
  onSelect,
  onOpen,
}: {
  project: Project;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const { coverUrl, clearCover } = useProjectCover(project);
  return (
    <div
      data-project-card={project.id}
      data-project-selected={selected || undefined}
      className={`min-w-0 rounded-xl border p-2 transition-colors ${
        selected
          ? 'border-zinc-400 bg-zinc-50 dark:border-white/30 dark:bg-[#252525]'
          : 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1d1d1d] dark:hover:border-white/15 dark:hover:bg-[#222]'
      }`}
    >
      <button
        type="button"
        aria-label={`选择项目 ${project.name}`}
        aria-pressed={selected}
        title={`${project.name}\n${project.path}\n最近打开：${formatProjectOpenedAt(project.updatedAt)}\n单击选择项目，双击进入画布`}
        onClick={onSelect}
        onDoubleClick={onOpen}
        className="flex aspect-square h-full w-full min-w-0 flex-col rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/40"
      >
        <div
          aria-hidden="true"
          data-project-cover={project.id}
          className="relative flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-violet-100 via-zinc-50 to-sky-100 text-zinc-500 dark:from-violet-400/10 dark:via-white/[.025] dark:to-sky-400/10 dark:text-zinc-400"
        >
          <FolderOpen size={36} strokeWidth={1.25} />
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
        <div className="min-w-0 px-1 pb-1 pt-3">
          <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
            {project.name}
          </p>
          <p className="mt-1 truncate text-[10px] text-zinc-400">
            最近打开：{formatProjectOpenedAt(project.updatedAt)}
          </p>
        </div>
      </button>
    </div>
  );
}

