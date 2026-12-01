'use client';

import { LoaderCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { parseAgentPresetDraft } from '@/features/chat/agent-preset-creator';
import { requestChatTurn } from '@/lib/api';
import { usePromptsStore } from '@/features/settings/prompts-store';
import { useShellStore } from '@/features/app-shell/shell-store';

export function AgentPresetCreatorDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const addAgent = usePromptsStore((state) => state.addAgent);
  const pushToast = useShellStore((state) => state.pushToast);

  const create = async () => {
    if (!description.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const runtime = resolveChatRuntimeConfig('');
      if (!runtime.baseUrl.trim() || !runtime.apiKey.trim()) {
        throw new Error('请先在设置 → API 配置中填写可用的 Chat API。');
      }
      const turn = await requestChatTurn({
        baseUrl: runtime.baseUrl,
        apiKey: runtime.apiKey,
        model: runtime.modelName,
        messages: [
          {
            role: 'system',
            content:
              '你是 Agent 预设设计师。根据用户目标创建一个可复用的 Agent 预设。只返回严格 JSON，格式为 {"name":"简短中文名称","systemPrompt":"完整、可执行的 System Prompt"}。不要返回 Markdown、解释或额外字段。',
          },
          {
            role: 'user',
            content: description.trim(),
          },
        ],
      });
      const draft = parseAgentPresetDraft(turn.content);
      const agent = addAgent({
        ...draft,
        color: '#8b5cf6',
      });
      pushToast(`已创建 Agent 预设「${agent.name}」。`, 'success');
      setDescription('');
      onClose();
    } catch (creationError) {
      setError(
        creationError instanceof Error
          ? creationError.message
          : String(creationError),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title="让 Agent 创建预设模式"
      width="max-w-lg"
    >
      <div className="space-y-4 p-5">
        <label className="block">
          <span className="mb-1.5 block text-xs text-zinc-500">
            描述你希望这个 Agent 如何工作
          </span>
          <textarea
            value={description}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
            className="h-36 w-full resize-none rounded-xl border border-zinc-200 bg-transparent p-3 text-sm leading-6 outline-none dark:border-white/10"
            placeholder="例如：创建一个代码审查 Agent，优先发现潜在错误、回归风险和测试缺口，并给出文件与行号。"
          />
        </label>
        {error && (
          <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="SettingsAction"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy || !description.trim()}
            onClick={() => void create()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white disabled:opacity-40 dark:bg-white dark:text-zinc-900"
          >
            {busy ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            {busy ? '正在创建…' : '创建预设'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
