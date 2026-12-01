'use client';

import {
  Download,
  FileArchive,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Switch } from '@/components/ui/switch';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  loadDesktopSkillDirectory,
  loadSkillDirectory,
  type LoadedSkillDirectory,
} from '@/features/skills/skill-directory-loader';
import { loadSkillZip } from '@/features/skills/skill-archive';
import {
  storeSkillDirectoryHandle,
  storeSkillResourceSnapshot,
} from '@/features/skills/skill-directory-repository';
import {
  parseSkillMarkdown,
  skillMarkdown,
} from '@/features/skills/skill-markdown';
import { useSkillsStore } from '@/features/skills/skills-store';
import type { Skill } from '@/lib/types';
import {
  detectDesktopBridge,
  selectDesktopPath,
} from '@/platform/desktop-bridge';

export function SkillsSettings() {
  const skills = useSkillsStore((state) => state.skills);
  const updateSkill = useSkillsStore((state) => state.updateSkill);
  const removeSkill = useSkillsStore((state) => state.removeSkill);
  const resetBuiltInSkills = useSkillsStore((state) => state.resetBuiltInSkills);
  const pushToast = useShellStore((state) => state.pushToast);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [installOpen, setInstallOpen] = useState(false);
  const [editing, setEditing] = useState<Skill | null>(null);
  const [projectId, setProjectId] = useState('');

  useEffect(() => {
    setProjectId(
      new URLSearchParams(window.location.search).get('project')?.trim() ?? '',
    );
  }, []);

  const visibleSkills = useMemo(
    () => skills.filter((skill) => skill.userVisible !== false),
    [skills],
  );
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return visibleSkills.filter(
      (skill) =>
        !normalized ||
        `${skill.name} ${skill.description} ${skill.whenToUse} ${skill.category}`
          .toLowerCase()
          .includes(normalized),
    );
  }, [query, visibleSkills]);
  const allSelected =
    filtered.length > 0 && filtered.every((skill) => selected.has(skill.id));

  const toggleAll = (checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const skill of filtered) {
        if (checked) next.add(skill.id);
        else next.delete(skill.id);
      }
      return next;
    });
  };

  const exportSelected = () => {
    const exported = skills.filter((skill) => selected.has(skill.id));
    if (exported.length === 0) {
      pushToast('请先选择要导出的技能。', 'error', '技能导出');
      return;
    }
    const blob = new Blob(
      [
        JSON.stringify(
          {
            version: 1,
            exportedAt: new Date().toISOString(),
            skills: exported.map((skill) => ({
              ...skill,
              markdown: skillMarkdown(skill),
            })),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'uw-skills.json';
    anchor.click();
    URL.revokeObjectURL(url);
    pushToast(`已导出 ${exported.length} 个技能。`, 'success', '技能导出');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="text-[15px] font-medium">技能</h2>
          <span className="text-[12px] text-zinc-500">
            控制 Agent 的领域行为和评估规则
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            title="刷新"
            aria-label="刷新技能"
            onClick={() => {
              void useSkillsStore.persist.rehydrate();
              setSelected(new Set());
            }}
            className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={() => setInstallOpen(true)}
            className="flex h-8 items-center gap-1.5 rounded-md bg-zinc-900 px-3 text-[13px] font-medium text-white shadow-sm hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Plus size={14} />
            安装
          </button>
        </div>
      </div>

      <label className="relative block">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
        />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索技能名称、显示名、描述或分类"
          aria-label="搜索设置技能"
          className="h-9 w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-4 text-[13px] text-zinc-800 outline-none transition-colors focus:border-zinc-400 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-200"
        />
      </label>

      <div className="flex items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-1.5 dark:border-white/10 dark:bg-white/5">
        <label className="flex cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            aria-label="全选技能"
            checked={allSelected}
            onChange={(event) => toggleAll(event.target.checked)}
            className="size-3.5 rounded"
          />
          <span className="text-[13px] font-medium text-zinc-600 dark:text-zinc-400">
            全选 (共 {filtered.length} 项)
          </span>
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void resetBuiltInSkills().then(() => {
                pushToast(
                  '内置技能已恢复到出厂版本。',
                  'success',
                  '技能重置',
                );
              });
            }}
            className="flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-[13px] text-zinc-600 hover:border-zinc-300 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300"
          >
            <RotateCcw size={14} />
            重置
          </button>
          <button
            type="button"
            onClick={exportSelected}
            className="flex h-7 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-[13px] text-zinc-600 hover:border-zinc-300 dark:border-white/10 dark:bg-zinc-800 dark:text-zinc-300"
          >
            <Download size={14} />
            导出
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-6 text-center text-xs text-zinc-500">
          {visibleSkills.length === 0 ? '暂无技能' : '没有匹配的技能'}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((skill) => (
            <SkillSettingsRow
              key={skill.id}
              skill={skill}
              checked={selected.has(skill.id)}
              onChecked={(checked) =>
                setSelected((current) => {
                  const next = new Set(current);
                  if (checked) next.add(skill.id);
                  else next.delete(skill.id);
                  return next;
                })
              }
              onEnabled={(enabled) => updateSkill(skill.id, { enabled })}
              onEdit={() => setEditing(skill)}
              onDelete={() => {
                removeSkill(skill.id);
                setSelected((current) => {
                  const next = new Set(current);
                  next.delete(skill.id);
                  return next;
                });
              }}
            />
          ))}
        </div>
      )}

      <SkillInstallDialog
        open={installOpen}
        projectId={projectId}
        onClose={() => setInstallOpen(false)}
      />
      <SkillEditDialog skill={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function SkillSettingsRow({
  skill,
  checked,
  onChecked,
  onEnabled,
  onEdit,
  onDelete,
}: {
  skill: Skill;
  checked: boolean;
  onChecked: (checked: boolean) => void;
  onEnabled: (enabled: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group flex items-start gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 transition-all hover:border-zinc-300 hover:shadow-sm dark:border-white/10 dark:bg-white/5 dark:hover:border-white/20">
      <input
        type="checkbox"
        aria-label={`选择技能 ${skill.name}`}
        checked={checked}
        onChange={(event) => onChecked(event.target.checked)}
        className="mt-1 size-3.5 rounded"
      />
      <div className="min-w-0 flex-1 pr-2">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-semibold">{skill.name}</span>
          {skill.source === 'built-in' && (
            <span className="rounded-sm bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
              [内部]
            </span>
          )}
          {skill.projectId && (
            <span className="rounded-sm bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-500">
              项目
            </span>
          )}
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
            {skill.category}
          </span>
        </div>
        <p className="line-clamp-2 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          {skill.description}
        </p>
      </div>
      <div className="flex items-center gap-1.5 pt-0.5">
        <div className="mr-1.5">
          <Switch
            checked={skill.enabled}
            onChange={onEnabled}
            label={`启用技能 ${skill.name}`}
          />
        </div>
        {skill.source !== 'built-in' && (
          <button
            type="button"
            title="编辑"
            aria-label={`编辑技能 ${skill.name}`}
            onClick={onEdit}
            className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          >
            <Pencil size={16} />
          </button>
        )}
        <button
          type="button"
          title="删除"
          aria-label={`删除技能 ${skill.name}`}
          onClick={onDelete}
          className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10 dark:hover:text-red-400"
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function SkillInstallDialog({
  open,
  projectId,
  onClose,
}: {
  open: boolean;
  projectId: string;
  onClose: () => void;
}) {
  const addSkill = useSkillsStore((state) => state.addSkill);
  const pushToast = useShellStore((state) => state.pushToast);
  const [method, setMethod] = useState<'folder' | 'file' | 'wizard'>('folder');
  const [scope, setScope] = useState<'global' | 'project'>('global');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [whenToUse, setWhenToUse] = useState('');
  const [content, setContent] = useState('');
  const [slash, setSlash] = useState(true);
  const [implicit, setImplicit] = useState(true);
  const [error, setError] = useState('');
  const directoryRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setMethod('folder');
    setScope('global');
    setError('');
  }, [open]);

  const source = scope === 'project' && projectId ? 'project' : 'global';

  const installLoaded = async (
    loaded: LoadedSkillDirectory,
    handle?: FileSystemDirectoryHandle,
  ) => {
    const skill = addSkill({
      name: loaded.name,
      description: loaded.description,
      whenToUse: loaded.whenToUse,
      content: loaded.content,
      category: loaded.category,
      enabled: true,
      slash: loaded.slash,
      implicit: loaded.implicit,
      resources: loaded.resources,
      source,
      ...(source === 'project' ? { projectId } : {}),
    });
    if (handle) await storeSkillDirectoryHandle(skill.id, handle);
    await storeSkillResourceSnapshot(skill.id, loaded.resourceContents);
    onClose();
    pushToast(
      `技能「${loaded.name}」已安装，包含 ${loaded.resources.length} 个资源文件。`,
      'success',
      '技能安装',
    );
  };

  const chooseDirectory = async () => {
    setError('');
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
        await installLoaded(await loadDesktopSkillDirectory(selection.path));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
      return;
    }
    const picker = (
      window as Window & {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      directoryRef.current?.click();
      return;
    }
    try {
      const handle = await picker();
      await installLoaded(await loadSkillDirectory(handle), handle);
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const installDirectoryFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    try {
      const fileList = Array.from(files);
      const rootName =
        fileList[0].webkitRelativePath.split('/')[0] ??
        fileList[0].name.replace(/\.md$/i, '');
      const main =
        fileList.find((file) =>
          /(^|\/)(skill|SKILL)\.md$/.test(file.webkitRelativePath),
        ) ?? fileList.find((file) => /\.md$/i.test(file.name));
      if (!main) throw new Error('文件夹中缺少 skill.md / SKILL.md');
      const parsed = parseSkillMarkdown(await main.text(), rootName);
      const resourceFiles = fileList.filter((file) => file !== main);
      const resources = resourceFiles.map((file) => ({
        path: file.webkitRelativePath.split('/').slice(1).join('/'),
        size: file.size,
      }));
      const resourceContents = await Promise.all(
        resourceFiles.map(async (file) => {
          const path = file.webkitRelativePath.split('/').slice(1).join('/');
          return {
            path,
            size: file.size,
            ...(file.size <= 512 * 1024 ? { text: await file.text() } : {}),
          };
        }),
      );
      await installLoaded({
        ...parsed,
        resources,
        resourceContents,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (directoryRef.current) directoryRef.current.value = '';
    }
  };

  const installFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      if (/\.zip$/i.test(file.name)) {
        await installLoaded(await loadSkillZip(file));
      } else if (/\.md$/i.test(file.name)) {
        const parsed = parseSkillMarkdown(
          await file.text(),
          file.name.replace(/\.md$/i, ''),
        );
        await installLoaded({
          ...parsed,
          resources: [],
          resourceContents: [],
        });
      } else {
        throw new Error('请选择 Markdown (.md) 或 ZIP 技能文件。');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const createSkill = async () => {
    if (!/^[a-z0-9-]{1,64}$/.test(name)) {
      setError('技能名仅允许 1-64 位小写字母、数字和连字符。');
      return;
    }
    setError('');
    try {
      await installLoaded({
        name,
        description,
        whenToUse,
        content,
        category: '自定义',
        slash,
        implicit,
        resources: [],
        resourceContents: [],
      });
      setName('');
      setDescription('');
      setWhenToUse('');
      setContent('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="安装技能" width="max-w-2xl">
      <div className="space-y-4 p-5">
        <div className="flex items-center gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-white/5">
          {[
            ['folder', '本地文件夹'],
            ['file', '文件导入'],
            ['wizard', '向导新建'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setMethod(value as typeof method);
                setError('');
              }}
              className={`flex h-8 flex-1 items-center justify-center gap-2 rounded-lg text-xs transition-colors ${
                method === value
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {value === 'folder' ? (
                <FolderOpen size={12} />
              ) : value === 'file' ? (
                <FileArchive size={12} />
              ) : (
                <Sparkles size={12} />
              )}
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-black/[.035] p-1 dark:bg-white/[.05]">
          {[
            ['global', '全局技能'],
            ['project', '当前项目'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={value === 'project' && !projectId}
              onClick={() => setScope(value as typeof scope)}
              className={`h-8 flex-1 rounded-md text-xs transition-colors ${
                scope === value
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                  : 'text-zinc-500 disabled:cursor-not-allowed disabled:opacity-40'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {method === 'folder' && (
          <div className="space-y-3">
            <p className="text-xs leading-5 text-zinc-500">
              顶层目录名作为技能名，目录中需包含 skill.md 或 SKILL.md，可通过{' '}
              <code>{'{{file:rel/path}}'}</code> 引用嵌套文本资源。
            </p>
            <input
              ref={directoryRef}
              type="file"
              multiple
              className="hidden"
              onChange={(event) =>
                void installDirectoryFiles(event.target.files)
              }
              {...({ webkitdirectory: '', directory: '' } as Record<
                string,
                string
              >)}
            />
            <button
              type="button"
              onClick={() => void chooseDirectory()}
              className="flex min-h-24 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 text-sm text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
            >
              <FolderOpen size={16} />
              选择技能目录
            </button>
          </div>
        )}
        {method === 'file' && (
          <div className="space-y-3">
            <p className="text-xs leading-5 text-zinc-500">
              导入 Markdown (.md) 或 ZIP 技能文件，优先读取 frontmatter 中的 name。
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".md,.zip,text/markdown,application/zip"
              className="hidden"
              onChange={(event) =>
                void installFile(event.target.files?.[0])
              }
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-24 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 text-sm text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 dark:border-white/15 dark:text-zinc-300 dark:hover:bg-white/5"
            >
              <FileArchive size={16} />
              选择技能文件 (.md / .zip)
            </button>
          </div>
        )}
        {method === 'wizard' && (
          <div className="space-y-3">
            <SkillField label="技能名">
              <input
                value={name}
                onChange={(event) =>
                  setName(event.target.value.toLowerCase())
                }
                placeholder="my-skill"
                className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
              />
            </SkillField>
            <SkillField label="描述">
              <input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="一句话描述"
                className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
              />
            </SkillField>
            <SkillField label="使用场景 (when_to_use)">
              <input
                value={whenToUse}
                onChange={(event) => setWhenToUse(event.target.value)}
                placeholder="用户在什么时候应该触发此技能"
                className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
              />
            </SkillField>
            <SkillField label="正文 (Markdown)">
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="# 工作流程"
                className="h-32 w-full resize-y rounded-lg border border-zinc-200 p-3 font-mono text-xs dark:border-white/10 dark:bg-zinc-800"
              />
            </SkillField>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 dark:border-white/10">
                <span className="text-xs">允许 / 调用</span>
                <Switch
                  checked={slash}
                  onChange={setSlash}
                  label="允许通过斜杠调用"
                />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 dark:border-white/10">
                <span className="text-xs">允许自动调用</span>
                <Switch
                  checked={implicit}
                  onChange={setImplicit}
                  label="允许 Agent 自动调用"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void createSkill()}
              className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
            >
              创建技能
            </button>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-500"
          >
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}

function SkillEditDialog({
  skill,
  onClose,
}: {
  skill: Skill | null;
  onClose: () => void;
}) {
  const updateSkill = useSkillsStore((state) => state.updateSkill);
  const [draft, setDraft] = useState<Skill | null>(skill);

  useEffect(() => setDraft(skill), [skill]);
  if (!skill || !draft) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title={`编辑技能 · ${skill.name}`}
      width="max-w-2xl"
    >
      <div className="space-y-3 p-5">
        <SkillField label="技能名">
          <input
            value={draft.name}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value.toLowerCase() })
            }
            className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
          />
        </SkillField>
        <SkillField label="描述">
          <input
            value={draft.description}
            onChange={(event) =>
              setDraft({ ...draft, description: event.target.value })
            }
            className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
          />
        </SkillField>
        <SkillField label="使用场景">
          <input
            value={draft.whenToUse}
            onChange={(event) =>
              setDraft({ ...draft, whenToUse: event.target.value })
            }
            className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
          />
        </SkillField>
        <SkillField label="分类">
          <input
            value={draft.category}
            onChange={(event) =>
              setDraft({ ...draft, category: event.target.value })
            }
            className="h-9 w-full rounded-lg border border-zinc-200 px-3 text-sm dark:border-white/10 dark:bg-zinc-800"
          />
        </SkillField>
        <SkillField label="正文">
          <textarea
            value={draft.content}
            onChange={(event) =>
              setDraft({ ...draft, content: event.target.value })
            }
            className="h-48 w-full resize-y rounded-lg border border-zinc-200 p-3 font-mono text-xs dark:border-white/10 dark:bg-zinc-800"
          />
        </SkillField>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 dark:border-white/10">
            <span className="text-xs">允许 / 调用</span>
            <Switch
              checked={draft.slash}
              onChange={(slash) => setDraft({ ...draft, slash })}
              label="允许通过斜杠调用"
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 dark:border-white/10">
            <span className="text-xs">允许自动调用</span>
            <Switch
              checked={draft.implicit}
              onChange={(implicit) => setDraft({ ...draft, implicit })}
              label="允许 Agent 自动调用"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg px-3 text-sm text-zinc-500 hover:bg-black/5 dark:hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              updateSkill(skill.id, draft);
              onClose();
            }}
            className="h-9 rounded-lg bg-zinc-900 px-3 text-sm font-medium text-white dark:bg-white dark:text-zinc-900"
          >
            保存
          </button>
        </div>
      </div>
    </Modal>
  );
}

function SkillField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-zinc-500">{label}</span>
      {children}
    </label>
  );
}
