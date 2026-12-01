import type {
  CanvasNode,
  CanvasNodeType,
  PromptOptimizationTarget,
} from '@/lib/types';
import { requestChatCompletion } from '@/lib/api';
import { resolveChatRuntimeConfig } from '@/features/chat/chat-service';
import { usePromptsStore } from '@/features/settings/prompts-store';
import { defaultPromptOptimizationTemplates } from '@/features/settings/prompt-optimization-templates';
import { useSettingsStore } from '@/features/settings/settings-store';

export function promptOptimizationTargetForNode(
  type: CanvasNodeType,
): PromptOptimizationTarget | null {
  if (type === 'image-gen') return 'image';
  if (type === 'video-gen') return 'video';
  if (type === 'audio-gen') return 'audio';
  if (type === 'text') return 'text';
  return null;
}

export function resolvePromptOptimizationInstruction(
  target: PromptOptimizationTarget,
  extraInstruction = '',
) {
  const settings = useSettingsStore.getState();
  const config = settings.promptOptimizationConfigs[target];
  const fallback = defaultPromptOptimizationTemplates[target];
  const agent =
    config.mode === 'agent'
      ? usePromptsStore
          .getState()
          .agents.find((candidate) => candidate.id === config.agentId)
      : undefined;
  const base =
    config.mode === 'agent' && agent?.systemPrompt.trim()
      ? agent.systemPrompt.trim()
      : config.mode === 'custom' && config.customPrompt.trim()
        ? config.customPrompt.trim()
        : fallback;
  return extraInstruction.trim()
    ? `${base}\n\n额外要求：${extraInstruction.trim()}`
    : base;
}

export async function optimizeCanvasPrompt({
  node,
  extraInstruction,
  signal,
}: {
  node: CanvasNode;
  extraInstruction?: string;
  signal?: AbortSignal;
}) {
  const target = promptOptimizationTargetForNode(node.type);
  if (!target) throw new Error('当前节点不支持提示词优化');
  const prompt = node.prompt.trim();
  if (!prompt) throw new Error('请先输入待优化的提示词');
  const settings = useSettingsStore.getState();
  const runtime = resolveChatRuntimeConfig(settings.promptOptimizationModelId);
  return requestChatCompletion(
    {
      baseUrl: runtime.baseUrl,
      apiKey: runtime.apiKey,
      model: runtime.modelName,
      messages: [
        {
          role: 'system',
          content: resolvePromptOptimizationInstruction(
            target,
            extraInstruction,
          ),
        },
        { role: 'user', content: prompt },
      ],
    },
    { signal },
  );
}
