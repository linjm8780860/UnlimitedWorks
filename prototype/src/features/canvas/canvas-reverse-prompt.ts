import type { AppSettings, AssetItem, CanvasNode } from '@/lib/types';
import { resolveReversePromptInstruction } from '@/features/settings/prompt-optimization-templates';
import { requestImageAnalysis } from './canvas-image-operations';

export type CanvasReversePromptResult = NonNullable<
  CanvasNode['reversePrompt']
>;

function extractJson(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  if (fenced) return fenced;
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  return start >= 0 && end > start ? text.slice(start, end + 1) : '';
}

export function parseCanvasReversePrompt(
  raw: string,
  modelId: string,
): CanvasReversePromptResult {
  const fallback = raw.trim();
  try {
    const parsed = JSON.parse(extractJson(raw)) as Record<string, unknown>;
    const zhValue =
      parsed.zh ?? parsed.prompt ?? parsed.zhPrompt ?? parsed.promptZh;
    const enValue =
      parsed.en ?? parsed.promptEn ?? parsed.enPrompt;
    const jsonValue =
      parsed.json ?? parsed.promptJson ?? parsed.structured;
    const zh =
      typeof zhValue === 'string' && zhValue.trim()
        ? zhValue.trim()
        : fallback;
    const en =
      typeof enValue === 'string' && enValue.trim()
        ? enValue.trim()
        : undefined;
    const json =
      typeof jsonValue === 'string' && jsonValue.trim()
        ? jsonValue.trim()
        : jsonValue && typeof jsonValue === 'object'
          ? JSON.stringify(jsonValue, null, 2)
          : undefined;
    return {
      zh,
      ...(en ? { en } : {}),
      ...(json ? { json } : {}),
      modelId,
      updatedAt: Date.now(),
    };
  } catch {
    return {
      zh: fallback,
      modelId,
      updatedAt: Date.now(),
    };
  }
}

export async function requestCanvasReversePrompt(input: {
  asset: AssetItem;
  modelId: string;
  settings: Pick<
    AppSettings,
    | 'reversePromptMode'
    | 'reversePromptCustomPrompt'
    | 'promptLighting'
    | 'reversePromptAgentId'
  >;
  agentPrompt?: string;
}) {
  const instruction = resolveReversePromptInstruction({
    mode: input.settings.reversePromptMode,
    customPrompt: input.settings.reversePromptCustomPrompt,
    promptLighting: input.settings.promptLighting,
    agentPrompt: input.agentPrompt,
  });
  const raw = await requestImageAnalysis(
    input.asset.dataUrl,
    `${instruction}

请同时输出中英文提示词和结构化 JSON。只输出一个严格 JSON 对象：
{"zh":"可直接使用的中文提示词","en":"English prompt","json":{"subject":"","style":"","lighting":"","camera":"","palette":""}}
不要使用 Markdown 代码块，不要添加解释。`,
    input.modelId,
  );
  return parseCanvasReversePrompt(raw, input.modelId);
}
