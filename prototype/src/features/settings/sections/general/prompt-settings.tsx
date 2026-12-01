'use client';

import {
  BookOpen,
  Bot,
  CheckCircle2,
  Download,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { useShellStore } from '@/features/app-shell/shell-store';
import { Segmented } from '@/features/settings/components/settings-controls';
import { usePromptsStore } from '@/features/settings/prompts-store';
import { useChatStore } from '@/features/chat/chat-store';
import { agentModeCopy } from '@/features/chat/chat-constants';
import { AgentPresetGuideDialog } from '@/features/chat/agent-preset-guide-dialog';
import { AgentPresetCreatorDialog } from './agent-preset-creator-dialog';
import type {
  AgentMode,
  PromptAgentPreset,
  PromptCommand,
} from '@/lib/types';

type PromptType = PromptCommand['type'];

const promptTypes: PromptType[] = ['Image', 'Text', 'Audio', 'Video'];

export function PromptSettings() {
  const prompts = usePromptsStore((state) => state.prompts);
  const addPrompt = usePromptsStore((state) => state.addPrompt);
  const updatePrompt = usePromptsStore((state) => state.updatePrompt);
  const removePrompt = usePromptsStore((state) => state.removePrompt);
  const replacePrompts = usePromptsStore((state) => state.replacePrompts);
  const restoreDefaults = usePromptsStore((state) => state.restoreDefaults);
  const agents = usePromptsStore((state) => state.agents);
  const addAgent = usePromptsStore((state) => state.addAgent);
  const updateAgent = usePromptsStore((state) => state.updateAgent);
  const removeAgent = usePromptsStore((state) => state.removeAgent);
  const agentMode = useChatStore((state) => state.agentMode);
  const setAgentMode = useChatStore((state) => state.setAgentMode);
  const defaultAgentPresetId = useChatStore(
    (state) => state.defaultAgentPresetId,
  );
  const setDefaultAgentPresetId = useChatStore(
    (state) => state.setDefaultAgentPresetId,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const [promptType, setPromptType] = useState<PromptType>('Image');
  const [importMode, setImportMode] = useState('Append');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<PromptCommand | null>(null);
  const [command, setCommand] = useState('');
  const [description, setDescription] = useState('');
  const [agentEditorOpen, setAgentEditorOpen] = useState(false);
  const [editingAgent, setEditingAgent] =
    useState<PromptAgentPreset | null>(null);
  const [agentName, setAgentName] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentCreatorOpen, setAgentCreatorOpen] = useState(false);
  const [guidePreset, setGuidePreset] = useState<{
    mode: AgentMode;
    customAgent?: PromptAgentPreset;
  } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const filtered = prompts.filter((prompt) => prompt.type === promptType);

  const openEditor = (prompt?: PromptCommand) => {
    setEditing(prompt ?? null);
    setCommand(prompt?.command ?? '/');
    setDescription(prompt?.description ?? '');
    setEditorOpen(true);
  };

  const savePrompt = () => {
    const normalized = command.trim();
    if (!normalized.startsWith('/')) {
      pushToast('Prompt 命令必须以 / 开头。', 'error', '无法保存');
      return;
    }
    if (editing) {
      updatePrompt(editing.id, {
        command: normalized,
        description: description.trim(),
        type: editing.type,
      });
    } else {
      addPrompt({
        command: normalized,
        description: description.trim(),
        type: promptType,
      });
    }
    setEditorOpen(false);
    pushToast('Prompt 已保存。', 'success');
  };

  const exportPrompts = () => {
    const blob = new Blob([JSON.stringify(prompts, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = window.document.createElement('a');
    anchor.href = url;
    anchor.download = 'uw_prompts.json';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const openAgentEditor = (agent?: PromptAgentPreset) => {
    setEditingAgent(agent ?? null);
    setAgentName(agent?.name ?? '');
    setAgentPrompt(agent?.systemPrompt ?? '');
    setAgentEditorOpen(true);
  };

  const saveAgent = () => {
    const name = agentName.trim();
    const systemPrompt = agentPrompt.trim();
    if (!name || !systemPrompt) {
      pushToast('Agent 名称和系统提示词不能为空。', 'error', '无法保存');
      return;
    }
    if (editingAgent) {
      updateAgent(editingAgent.id, { name, systemPrompt });
    } else {
      addAgent({
        name,
        systemPrompt,
        color: '#8b5cf6',
      });
    }
    setAgentEditorOpen(false);
    pushToast('Agent 预设已保存。', 'success');
  };

  return (
    <>
      <div className="flex gap-1 rounded-xl bg-black/[.04] p-1 dark:bg-white/[.05]">
        {promptTypes.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setPromptType(item)}
            className={`h-8 flex-1 rounded-lg text-xs ${
              promptType === item
                ? 'bg-white font-medium text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                : 'text-zinc-500'
            }`}
          >
            {item}
          </button>
        ))}
      </div>
      <div>
        <h3 className="text-sm font-semibold">{promptType} Slash Commands</h3>
        <p className="mt-1 text-xs text-zinc-500">
          节点内编辑会和这里双向全局同步，排序也会全局生效。
        </p>
      </div>
      <button type="button" className="SettingsAction" onClick={() => openEditor()}>
        <Plus size={14} />
        新建 Prompt
      </button>
      <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 dark:divide-white/10 dark:border-white/10">
        {filtered.map((prompt) => (
          <div key={prompt.id} className="flex items-center gap-3 px-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-mono text-xs text-zinc-800 dark:text-zinc-200">
                {prompt.command}
              </span>
              <span className="mt-1 block truncate text-[10px] text-zinc-500">
                {prompt.description || '未填写说明'}
              </span>
            </span>
            <button
              type="button"
              className="text-[10px] text-violet-500"
              onClick={() => openEditor(prompt)}
            >
              编辑
            </button>
            <button
              type="button"
              title="删除 Prompt"
              onClick={() => removePrompt(prompt.id)}
              className="grid size-6 place-items-center rounded-md text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
            >
              <Trash2 size={11} />
            </button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="px-3 py-10 text-center text-xs text-zinc-500">
            当前类型还没有 Prompt
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="SettingsAction"
          onClick={() => {
            restoreDefaults();
            pushToast('已恢复默认 Prompt。', 'success');
          }}
        >
          恢复应用默认
        </button>
        <button
          type="button"
          className="SettingsAction"
          onClick={() => pushToast('Prompt 已保存到全局配置。', 'success')}
        >
          保存并全局同步
        </button>
      </div>
      <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
        <div className="text-xs font-medium">导入 / 导出</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="SettingsAction" onClick={exportPrompts}>
            <Download size={13} />
            导出 uw_prompts.json
          </button>
          <button
            type="button"
            className="SettingsAction"
            onClick={() => importRef.current?.click()}
          >
            <Upload size={13} />
            导入 JSON
          </button>
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              try {
                const parsed = JSON.parse(await file.text()) as PromptCommand[];
                const imported = parsed.filter(
                  (prompt) =>
                    prompt &&
                    typeof prompt.command === 'string' &&
                    promptTypes.includes(prompt.type),
                );
                if (imported.length === 0) throw new Error('没有有效 Prompt');
                replacePrompts(
                  importMode === 'Overwrite'
                    ? imported
                    : [
                        ...prompts.filter(
                          (prompt) =>
                            !imported.some((item) => item.command === prompt.command),
                        ),
                        ...imported,
                      ],
                );
                pushToast(`已导入 ${imported.length} 个 Prompt。`, 'success');
              } catch (error) {
                pushToast(
                  error instanceof Error ? error.message : String(error),
                  'error',
                  '导入失败',
                );
              }
            }}
          />
        </div>
        <div className="mt-3 flex gap-1">
          <Segmented
            value={importMode}
            options={[
              ['Append', 'Append'],
              ['Overwrite', 'Overwrite'],
            ]}
            onChange={setImportMode}
          />
        </div>
        <p className="mt-2 text-[10px] leading-4 text-zinc-500">
          Append 会保留现有顺序并追加新项，Overwrite 会以导入文件为准完全替换当前全局库。
        </p>
      </div>

      <section className="max-w-[720px]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold">Agent 预设</h3>
            <p className="mt-1 text-[13px] leading-5 text-zinc-500">
              选择 Agent 的工具和工作方式。日常任务使用标准模式，扩展能力时使用创造模式。
            </p>
          </div>
          <button
            type="button"
            className="SettingsAction shrink-0"
            onClick={() => openAgentEditor()}
          >
            <Plus size={13} />
            新建 Agent
          </button>
        </div>

        <div className="mt-5">
          <h4 className="text-xs font-semibold uppercase tracking-[.06em] text-zinc-400">
            内置
          </h4>
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            {(Object.keys(agentModeCopy) as AgentMode[]).map((mode) => {
              const selected =
                !defaultAgentPresetId && agentMode === mode;
              return (
                <article
                  key={mode}
                  className={`flex min-w-0 flex-col rounded-xl border-[.5px] ${
                    selected
                      ? 'border-sky-500/45 bg-sky-500/[.04]'
                      : 'border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[.03]'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`设为新任务默认 ${agentModeCopy[mode].label}`}
                    onClick={() => {
                      setAgentMode(mode);
                      setDefaultAgentPresetId(null);
                      pushToast(
                        `已将「${agentModeCopy[mode].label}」设为新任务默认。`,
                        'success',
                      );
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-3 p-4 text-left"
                  >
                    <span className="flex w-full items-center gap-2">
                      <Bot size={17} className="shrink-0 text-zinc-500" />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                        {agentModeCopy[mode].label}
                      </span>
                      {selected && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-600 dark:text-sky-300">
                          <CheckCircle2 size={10} />
                          新任务默认
                        </span>
                      )}
                    </span>
                    <span className="line-clamp-4 text-[13px] leading-5 text-zinc-500">
                      {agentModeCopy[mode].description}
                    </span>
                  </button>
                  <div className="flex items-center justify-end border-t-[.5px] border-zinc-200 px-2 py-1.5 dark:border-white/10">
                    <button
                      type="button"
                      aria-label={`查看配置 ${agentModeCopy[mode].label}`}
                      onClick={() =>
                        setGuidePreset({ mode })
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
                    >
                      <BookOpen size={12} />
                      查看配置
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold uppercase tracking-[.06em] text-zinc-400">
              自定义
            </h4>
            <span className="text-[10px] text-zinc-400">
              {agents.length}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            {agents.map((agent) => {
              const selected = defaultAgentPresetId === agent.id;
              return (
                <article
                  key={agent.id}
                  className={`flex min-w-0 flex-col rounded-xl border-[.5px] ${
                    selected
                      ? 'border-violet-500/45 bg-violet-500/[.04]'
                      : 'border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-white/[.03]'
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`设为新任务默认 ${agent.name}`}
                    onClick={() => {
                      setDefaultAgentPresetId(agent.id);
                      pushToast(
                        `已将「${agent.name}」设为新任务默认。`,
                        'success',
                      );
                    }}
                    className="flex min-w-0 flex-1 flex-col gap-3 p-4 text-left"
                  >
                    <span className="flex w-full items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: agent.color ?? '#8b5cf6' }}
                      />
                      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                        {agent.name}
                      </span>
                      {selected && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-600 dark:text-violet-300">
                          <CheckCircle2 size={10} />
                          新任务默认
                        </span>
                      )}
                    </span>
                    <span className="line-clamp-4 text-[13px] leading-5 text-zinc-500">
                      {agent.systemPrompt || '暂无描述。'}
                    </span>
                  </button>
                  <div className="flex items-center justify-end gap-1 border-t-[.5px] border-zinc-200 px-2 py-1.5 dark:border-white/10">
                    <button
                      type="button"
                      aria-label={`编辑 Agent ${agent.name}`}
                      onClick={() => openAgentEditor(agent)}
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      aria-label={`查看配置 ${agent.name}`}
                      onClick={() =>
                        setGuidePreset({
                          mode: agentMode,
                          customAgent: agent,
                        })
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
                    >
                      <BookOpen size={12} />
                      查看配置
                    </button>
                    <button
                      type="button"
                      aria-label={`删除 Agent ${agent.name}`}
                      onClick={() => {
                        if (defaultAgentPresetId === agent.id) {
                          setDefaultAgentPresetId(null);
                        }
                        removeAgent(agent.id);
                      }}
                      className="grid size-7 place-items-center rounded-md text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </article>
              );
            })}
            {agents.length === 0 && (
              <button
                type="button"
                onClick={() => openAgentEditor()}
                className="col-span-2 flex h-[96px] items-center justify-center rounded-xl border border-dashed border-zinc-300 text-[12px] text-zinc-500 hover:border-zinc-400 hover:bg-black/[.02] dark:border-white/15 dark:hover:border-white/25 dark:hover:bg-white/[.03]"
              >
                <Plus size={13} />
                新建自定义 Agent
              </button>
            )}
          </div>
          <button
            type="button"
            aria-label="让 Agent 帮我创建预设模式"
            onClick={() => setAgentCreatorOpen(true)}
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 text-sm text-zinc-600 hover:border-zinc-400 hover:bg-black/[.02] dark:border-white/15 dark:text-zinc-300 dark:hover:border-white/25 dark:hover:bg-white/[.03]"
          >
            <Sparkles size={14} />
            让 Agent 帮我创建预设模式
          </button>
        </div>
      </section>

      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? '编辑 Prompt' : '新建 Prompt'}
        width="max-w-lg"
      >
        <div className="space-y-4 p-5">
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">命令</span>
            <input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              className="h-10 w-full rounded-lg border border-zinc-200 bg-transparent px-3 font-mono text-sm dark:border-white/10"
              placeholder="/新提示词"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">说明</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="h-28 w-full resize-none rounded-lg border border-zinc-200 bg-transparent p-3 text-sm dark:border-white/10"
              placeholder="描述这个 Prompt 的用途"
            />
          </label>
          <div className="flex items-center justify-between">
            <Segmented
              value={editing?.type ?? promptType}
              options={promptTypes.map((type) => [type, type])}
              onChange={(value) => {
                if (editing) {
                  updatePrompt(editing.id, { type: value as PromptType });
                } else {
                  setPromptType(value as PromptType);
                }
              }}
            />
            <button type="button" className="SettingsAction" onClick={savePrompt}>
              <Sparkles size={13} />
              保存
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={agentEditorOpen}
        onClose={() => setAgentEditorOpen(false)}
        title={editingAgent ? '编辑 Agent' : '新建 Agent'}
        width="max-w-lg"
      >
        <div className="space-y-4 p-5">
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">名称</span>
            <input
              value={agentName}
              onChange={(event) => setAgentName(event.target.value)}
              className="h-10 w-full rounded-lg border border-zinc-200 bg-transparent px-3 text-sm dark:border-white/10"
              placeholder="例如：电影分镜导演"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs text-zinc-500">
              系统提示词
            </span>
            <textarea
              value={agentPrompt}
              onChange={(event) => setAgentPrompt(event.target.value)}
              className="h-40 w-full resize-y rounded-lg border border-zinc-200 bg-transparent p-3 text-sm dark:border-white/10"
              placeholder="定义 Agent 的角色、输出格式和约束"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="SettingsAction"
              onClick={() => setAgentEditorOpen(false)}
            >
              取消
            </button>
            <button
              type="button"
              className="h-8 rounded-lg bg-zinc-900 px-3 text-xs text-white dark:bg-white dark:text-zinc-900"
              onClick={saveAgent}
            >
              保存
            </button>
          </div>
        </div>
      </Modal>
      <AgentPresetGuideDialog
        open={guidePreset !== null}
        onClose={() => setGuidePreset(null)}
        mode={guidePreset?.mode ?? agentMode}
        customAgent={guidePreset?.customAgent}
      />
      <AgentPresetCreatorDialog
        open={agentCreatorOpen}
        onClose={() => setAgentCreatorOpen(false)}
      />
    </>
  );
}
