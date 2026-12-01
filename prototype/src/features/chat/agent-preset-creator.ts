import type { PromptAgentPreset } from '@/lib/types';

export type AgentPresetDraft = Pick<
  PromptAgentPreset,
  'name' | 'systemPrompt'
>;

function parseJsonCandidate(value: string) {
  const trimmed = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<
        string,
        unknown
      >;
    } catch {
      return null;
    }
  }
}

export function parseAgentPresetDraft(content: string): AgentPresetDraft {
  const parsed = parseJsonCandidate(content);
  const name =
    typeof parsed?.name === 'string' ? parsed.name.trim().slice(0, 80) : '';
  const systemPrompt =
    typeof parsed?.systemPrompt === 'string'
      ? parsed.systemPrompt.trim().slice(0, 20_000)
      : '';
  if (!name || !systemPrompt) {
    throw new Error('Agent 返回的预设 JSON 缺少有效的 name 或 systemPrompt。');
  }
  return { name, systemPrompt };
}
