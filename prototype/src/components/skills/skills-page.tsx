'use client';

import {
  Check,
  ChevronDown,
  FileArchive,
  FolderOpen,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import { useSkillsStore } from '@/features/skills/skills-store';
import {
  loadDesktopSkillDirectory,
  loadSkillDirectory,
} from '@/features/skills/skill-directory-loader';
import {
  storeSkillDirectoryHandle,
  storeSkillResourceSnapshot,
} from '@/features/skills/skill-directory-repository';
import { parseSkillMarkdown } from '@/features/skills/skill-markdown';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  skillCategories,
  skillCategoryLabel,
} from '@/features/skills/builtin-skills';
import {
  detectDesktopBridge,
  selectDesktopPath,
} from '@/platform/desktop-bridge';
import type { Skill } from '@/lib/types';

export function SkillsPage() {
  const skills = useSkillsStore((state) => state.skills);
  const addSkill = useSkillsStore((state) => state.addSkill);
  const updateSkill = useSkillsStore((state) => state.updateSkill);
  const removeSkill = useSkillsStore((state) => state.removeSkill);
  const restoreBuiltInSkills = useSkillsStore((state) => state.restoreBuiltInSkills);
  const pushToast = useShellStore((state) => state.pushToast);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'all' | Skill['source']>('all');
  const [status, setStatus] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [category, setCategory] = useState('all');
  const [selectedSkillId, setSelectedSkillId] = useState('');
  const [installOpen, setInstallOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [skillName, setSkillName] = useState('');
  const [description, setDescription] = useState('');
  const [whenToUse, setWhenToUse] = useState('');
  const [content, setContent] = useState('');
  const [slash, setSlash] = useState(true);
  const [implicit, setImplicit] = useState(true);
  const [installScope, setInstallScope] = useState<'global' | 'project'>('global');
  const [projectId, setProjectId] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const selectedProjectId =
      new URLSearchParams(window.location.search).get('project')?.trim() ?? '';
    setProjectId(selectedProjectId);
    if (!selectedProjectId) setInstallScope('global');
  }, []);

  const visibleSkills = useMemo(
    () => skills.filter((skill) => skill.userVisible !== false),
    [skills],
  );
  const categories = useMemo(() => skillCategories(visibleSkills), [visibleSkills]);
  const selectedSkill = skills.find((skill) => skill.id === selectedSkillId);

  const filtered = visibleSkills.filter((skill) => {
    const normalized = query.trim().toLowerCase();
    return (
      (!normalized ||
        skill.name.toLowerCase().includes(normalized) ||
        skill.description.toLowerCase().includes(normalized)) &&
      (source === 'all' || skill.source === source) &&
      (status === 'all' || (status === 'enabled' ? skill.enabled : !skill.enabled)) &&
      (category === 'all' || skill.category === category)
    );
  });

  const generatedSkill = `---\nname: ${skillName || 'my-skill'}\ndescription: ${description || '描述这个技能的能力'}\nwhen_to_use: ${whenToUse || '说明什么时候使用'}\nuser-invocable: ${slash}\nallow_implicit_invocation: ${implicit}\n---\n\n${content || '# 工作流程\\n\\n在这里编写技能正文。'}`;

  const createSkill = () => {
    if (!/^[a-z0-9-]+$/.test(skillName)) {
      pushToast('技能名只能包含小写字母、数字和连字符。', 'error', '无法创建技能');
      return;
    }
    addSkill({
      name: skillName,
      description,
      whenToUse,
      content,
      source: installScope === 'project' && projectId ? 'project' : 'global',
      ...(installScope === 'project' && projectId ? { projectId } : {}),
      category: '自定义',
      enabled: true,
      slash,
      implicit,
    });
    setWizardOpen(false);
    setInstallOpen(false);
    setSkillName('');
    setDescription('');
    setWhenToUse('');
    setContent('');
    pushToast(`技能「${skillName}」已创建。`, 'success');
  };

  const importDirectory = async () => {
    const bridge = detectDesktopBridge();
    if (
      bridge.kind !== 'browser' &&
      bridge.capabilities.nativeDialogs &&
      bridge.capabilities.nativeFileSystem
    ) {
      try {
        const selection = await selectDesktopPath(
          'directory',
          '选择技能目录',
        );
        if (selection.canceled || !selection.path) return;
        const loaded = await loadDesktopSkillDirectory(selection.path);
        const skill = addSkill({
          name: loaded.name,
          description: loaded.description,
          whenToUse: loaded.whenToUse,
          content: loaded.content,
          resources: loaded.resources,
          source:
            installScope === 'project' && projectId ? 'project' : 'global',
          ...(installScope === 'project' && projectId ? { projectId } : {}),
          category: loaded.category,
          enabled: true,
          slash: loaded.slash,
          implicit: loaded.implicit,
        });
        await storeSkillResourceSnapshot(skill.id, loaded.resourceContents);
        setInstallOpen(false);
        pushToast(
          `技能「${loaded.name}」已安装，包含 ${loaded.resources.length} 个资源文件。`,
          'success',
        );
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '安装失败',
        );
      }
      return;
    }
    const picker = (
      window as Window & {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      setWizardOpen(true);
      return;
    }
    try {
      const directory = await picker();
      const loaded = await loadSkillDirectory(directory);
      const skill = addSkill({
        name: loaded.name,
        description: loaded.description,
        whenToUse: loaded.whenToUse,
        content: loaded.content,
        resources: loaded.resources,
        source: installScope === 'project' && projectId ? 'project' : 'global',
        ...(installScope === 'project' && projectId ? { projectId } : {}),
        category: loaded.category,
        enabled: true,
        slash: loaded.slash,
        implicit: loaded.implicit,
      });
      await storeSkillDirectoryHandle(skill.id, directory);
      await storeSkillResourceSnapshot(skill.id, loaded.resourceContents);
      setInstallOpen(false);
      pushToast(
        `技能「${loaded.name}」已安装，包含 ${loaded.resources.length} 个资源文件。`,
        'success',
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      pushToast(error instanceof Error ? error.message : String(error), 'error', '安装失败');
    }
  };

  return (
    <main
      aria-label="技能"
      className="uw-workspace-page h-full overflow-y-auto px-10 py-8 text-zinc-100"
    >
      <div className="flex w-full flex-col gap-9">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-medium leading-8">技能</h1>
            <p className="mt-2 text-sm text-zinc-400">通过任务专用技能扩展 UW</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="刷新技能"
              onClick={() => {
                void Promise.resolve(
                  useSkillsStore.persist.rehydrate(),
                ).then(() => {
                  pushToast('技能列表已刷新。', 'success');
                });
              }}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-white/5 px-3 text-sm text-zinc-300 transition-colors hover:bg-white/10"
            >
              <RefreshCw size={16} />
              刷新
            </button>
            <button
              type="button"
              onClick={() => setInstallOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-200"
            >
              <Sparkles size={16} />
              安装技能
            </button>
          </div>
        </header>

        <section aria-label="已安装技能">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-medium">
              已安装{' '}
              <span
                aria-live="polite"
                className="ml-1 text-sm font-normal text-zinc-400"
              >
                {visibleSkills.length}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => {
                void restoreBuiltInSkills().then(() => {
                  pushToast('已恢复程序内置技能。', 'success');
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-100"
            >
              <RefreshCw size={13} />
              恢复内置技能
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                category === 'all'
                  ? 'bg-white text-zinc-900'
                  : 'bg-white/5 text-zinc-400 hover:bg-white/10'
              }`}
            >
              全部分类
            </button>
            {categories.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => setCategory(item.id)}
                className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                  category === item.id
                    ? 'bg-white text-zinc-900'
                    : 'bg-white/5 text-zinc-400 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mb-5 mt-4 flex flex-wrap gap-2">
            <div className="relative min-w-[180px] flex-1 text-zinc-400">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-3"
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="搜索技能"
                placeholder="搜索名称、描述或分类"
                className="h-10 w-full rounded-xl bg-white/5 pl-9 pr-9 text-sm outline-none placeholder:text-zinc-500 focus-visible:ring-2 focus-visible:ring-violet-400"
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空技能搜索"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-zinc-500 hover:bg-white/10 hover:text-zinc-200"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select
              aria-label="技能来源"
              value={source === 'built-in' ? 'bundled' : source}
              onChange={(event) => {
                const value = event.target.value;
                setSource(
                  value === 'bundled'
                    ? 'built-in'
                    : (value as typeof source),
                );
              }}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-black/[.04] px-3 text-sm text-zinc-600 transition-colors hover:bg-black/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              {([
                ['all', '全部来源'],
                ['bundled', '内置'],
                ['global', '全局自定义'],
                ['project', '项目自定义'],
              ] as const).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="技能启用状态"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as typeof status)
              }
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-black/[.04] px-3 text-sm text-zinc-600 transition-colors hover:bg-black/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 dark:bg-white/5 dark:text-zinc-300 dark:hover:bg-white/10"
            >
              {([
                ['all', '全部状态'],
                ['enabled', '已启用'],
                ['disabled', '已停用'],
              ] as const).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-14 flex flex-col items-center text-center">
              <div className="grid size-14 place-items-center rounded-2xl bg-zinc-100 text-zinc-400 dark:bg-white/[.05] dark:text-zinc-500">
                <WandSparkles size={24} />
              </div>
              <h3 className="mt-4 text-sm font-semibold">还没有可用技能</h3>
              <p className="mt-1.5 text-xs text-zinc-500">安装自己的技能，或恢复程序内置技能。</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((skill) => {
                const displayName = skill.displayName || skill.name;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    aria-label={`查看技能 ${displayName}`}
                    title={`${displayName} · ${skillCategoryLabel(skill.category)} · ${
                      skill.source === 'built-in'
                        ? '内置'
                        : skill.source === 'global'
                          ? '全局自定义'
                          : '项目自定义'
                    } · ${skill.enabled ? '已启用' : '已停用'}`}
                    onClick={() => setSelectedSkillId(skill.id)}
                    className="flex min-h-[148px] min-w-0 flex-col rounded-2xl border border-white/[.04] bg-white/[.045] p-4 text-left transition duration-200 hover:-translate-y-0.5 hover:bg-white/[.075] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 motion-reduce:transform-none"
                  >
                  <span className="flex w-full items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="relative block size-8 shrink-0 overflow-hidden rounded-[25%]"
                    >
                      <img
                        src="/icons/tapnow-skills/background.png"
                        alt=""
                        draggable={false}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium leading-5">
                      {displayName}
                    </span>
                    {skill.enabled && (
                      <Check
                        size={16}
                        aria-hidden="true"
                        className="shrink-0 text-zinc-400"
                      />
                    )}
                  </span>
                  <span className="mt-3 line-clamp-3 text-sm leading-5 text-zinc-400">
                    {skill.description || skill.whenToUse}
                  </span>
                  <span className="sr-only">
                    {skill.enabled ? '已启用' : '已停用'}
                  </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(selectedSkill)}
        onClose={() => {
          setSelectedSkillId('');
          setSkillMenuOpen(false);
        }}
        showCloseButton={false}
        ariaLabel="对话框"
        width="max-w-xl"
        className="border-white/10 bg-[#1d1d1d] text-zinc-100 shadow-2xl"
        overlayClassName="items-center justify-center bg-black/60 backdrop-blur-sm"
      >
        {selectedSkill && (
          <div className="flex max-h-[85vh] flex-col">
            <div className="flex items-start justify-between gap-4 p-6 pb-0">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="relative block size-12 shrink-0 overflow-hidden rounded-[25%]"
                >
                  <img
                    src="/icons/tapnow-skills/background.png"
                    alt=""
                    draggable={false}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                </span>
                <div
                  title={selectedSkill.enabled ? '停用技能' : '启用技能'}
                  className="mr-1 flex h-9 items-center gap-2 rounded-lg px-1 text-xs text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  <Switch
                    checked={selectedSkill.enabled}
                    onChange={(checked) =>
                      updateSkill(selectedSkill.id, { enabled: checked })
                    }
                    label={`启用技能 ${selectedSkill.name}`}
                  />
                  {selectedSkill.enabled ? '已启用' : '已停用'}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <div className="relative">
                  <button
                    type="button"
                    aria-label="更多技能操作"
                    onClick={() => setSkillMenuOpen((open) => !open)}
                    className="flex size-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {skillMenuOpen && (
                    <div className="absolute right-0 top-10 z-10 w-40 rounded-xl border border-white/10 bg-[#242424] p-1 shadow-2xl">
                      <button
                        type="button"
                        aria-label={`删除技能 ${selectedSkill.name}`}
                        onClick={() => {
                          removeSkill(selectedSkill.id);
                          setSelectedSkillId('');
                          setSkillMenuOpen(false);
                        }}
                        className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 size={14} />
                        删除技能
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="关闭技能详情"
                  onClick={() => {
                    setSelectedSkillId('');
                    setSkillMenuOpen(false);
                  }}
                  className="flex size-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
                >
                  <X size={17} />
                </button>
              </div>
            </div>
            <div className="overflow-y-auto p-6 pt-5">
              <h2 className="break-words text-2xl font-medium leading-8">
                {selectedSkill.displayName || selectedSkill.name}
              </h2>
              <p className="mt-3 text-sm leading-6 text-zinc-300">
                {selectedSkill.description || selectedSkill.whenToUse}
              </p>
              <div className="mt-5 grid grid-cols-[48px_1fr] gap-y-2 text-xs">
                <span className="text-zinc-500">来源</span>
                <span className="text-zinc-200">
                  {selectedSkill.source === 'built-in'
                    ? '内置'
                    : selectedSkill.source === 'global'
                      ? '全局自定义'
                      : '项目自定义'}
                </span>
                <span className="text-zinc-500">分类</span>
                <span className="text-zinc-200">
                  {skillCategoryLabel(selectedSkill.category)}
                </span>
              </div>
              <code className="mt-5 block rounded-xl bg-white/[.04] px-3 py-2.5 text-xs text-zinc-300">
                {selectedSkill.name}
              </code>
              <p className="mt-4 text-xs leading-5 text-zinc-500">
                {selectedSkill.source === 'built-in'
                  ? '内置技能正文不开放编辑，删除后可在技能页恢复。'
                  : `${selectedSkill.resources?.length ?? 0} 个资源文件`}
              </p>
              {selectedSkill.source !== 'built-in' && (
                <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-black/30 p-3 text-xs leading-5 text-zinc-300">
                  {selectedSkill.content}
                </pre>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={installOpen}
        onClose={() => {
          setInstallOpen(false);
          setWizardOpen(false);
        }}
        title="安装技能"
        width="max-w-2xl"
      >
        <div className="p-5">
          {!wizardOpen ? (
            <>
              <div className="mb-4 flex items-center gap-2 rounded-lg bg-black/[.035] p-1 dark:bg-white/[.05]">
                {[
                  ['global', '全局技能'],
                  ['project', '当前项目'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    disabled={value === 'project' && !projectId}
                    onClick={() => setInstallScope(value as typeof installScope)}
                    className={`h-8 flex-1 rounded-md text-xs transition-colors ${
                      installScope === value
                        ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                        : 'text-zinc-500 disabled:cursor-not-allowed disabled:opacity-40'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3">
                <InstallMethod
                  icon={<FolderOpen size={20} />}
                  title="本地文件夹"
                  onClick={() => void importDirectory()}
                />
                <InstallMethod
                  icon={<FileArchive size={20} />}
                  title="文件导入"
                  onClick={() => fileRef.current?.click()}
                />
                <InstallMethod
                  icon={<WandSparkles size={20} />}
                  title="向导新建"
                  onClick={() => setWizardOpen(true)}
                />
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".md,text/markdown"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  const parsed = parseSkillMarkdown(
                    text,
                    file.name.replace(/\.md$/i, ''),
                  );
                  addSkill({
                    name: parsed.name,
                    description: parsed.description,
                    whenToUse: parsed.whenToUse,
                    content: parsed.content,
                    source:
                      installScope === 'project' && projectId
                        ? 'project'
                        : 'global',
                    ...(installScope === 'project' && projectId
                      ? { projectId }
                      : {}),
                    category: parsed.category,
                    enabled: true,
                    slash: parsed.slash,
                    implicit: parsed.implicit,
                  });
                  setInstallOpen(false);
                  pushToast(`技能「${parsed.name}」已导入。`, 'success');
                  event.target.value = '';
                }}
              />
              <div className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-white/10 dark:bg-white/[.03]">
                <div className="text-sm font-medium">技能目录要求</div>
                <p className="mt-1.5 text-xs leading-5 text-zinc-500">
                  顶层目录名将作为技能名，仅支持小写字母、数字和连字符。目录中需包含
                  <code className="mx-1 rounded bg-black/5 px-1 py-0.5 dark:bg-white/10">
                    skill.md
                  </code>
                  主文件，可附带子目录与资源文件。
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="技能名 (仅小写字母/数字/连字符)">
                  <input
                    value={skillName}
                    onChange={(event) => setSkillName(event.target.value.toLowerCase())}
                    placeholder="story-planning"
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 text-sm outline-none dark:border-white/10"
                  />
                </Field>
                <Field label="描述">
                  <input
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="一句话说明技能能力"
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 text-sm outline-none dark:border-white/10"
                  />
                </Field>
              </div>
              <Field label="使用场景 (when_to_use)">
                <input
                  value={whenToUse}
                  onChange={(event) => setWhenToUse(event.target.value)}
                  placeholder="用户提出什么需求时应使用"
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-transparent px-2.5 text-sm outline-none dark:border-white/10"
                />
              </Field>
              <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2.5 dark:border-white/10">
                <span className="text-sm">允许用户通过 / 调用</span>
                <Switch checked={slash} onChange={setSlash} label="允许通过斜杠调用" />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2.5 dark:border-white/10">
                <span className="text-sm">允许 Agent 按场景自动调用</span>
                <Switch
                  checked={implicit}
                  onChange={setImplicit}
                  label="允许 Agent 自动调用"
                />
              </div>
              <Field label="正文 (Markdown,可使用 {{file:rel/path}} 引用嵌套资源)">
                <textarea
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  className="h-44 w-full resize-none rounded-lg border border-zinc-200 bg-transparent p-3 font-mono text-xs leading-5 outline-none dark:border-white/10"
                  placeholder="# 工作流程&#10;&#10;..."
                />
              </Field>
              <button
                type="button"
                onClick={() => setPreviewOpen((current) => !current)}
                className="flex items-center gap-2 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              >
                <ChevronDown
                  size={13}
                  className={`transition-transform ${previewOpen ? 'rotate-180' : ''}`}
                />
                预览生成的 skill.md
              </button>
              {previewOpen && (
                <pre className="max-h-48 overflow-auto rounded-lg bg-zinc-950 p-3 text-[11px] leading-5 text-zinc-300">
                  {generatedSkill}
                </pre>
              )}
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setWizardOpen(false)}
                  className="h-9 rounded-lg px-3 text-sm text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  返回
                </button>
                <button
                  type="button"
                  onClick={createSkill}
                  className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
                >
                  创建技能
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </main>
  );
}

function InstallMethod({
  icon,
  title,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-28 flex-col items-center justify-center gap-3 rounded-xl border border-zinc-200 text-sm text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:border-white/20 dark:hover:bg-white/[.04]"
    >
      <span className="text-zinc-400">{icon}</span>
      {title}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs text-zinc-500">{label}</span>
      {children}
    </label>
  );
}

