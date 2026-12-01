export type KlingMultiPromptSegment = {
  prompt: string;
  duration: number;
};

export type KlingElementReference = {
  element_id: string;
};

export const KLING_MULTI_PROMPT_LIMIT = 6;
export const KLING_ELEMENT_LIMIT = 3;

export function klingSupportsMultiShot(model: string) {
  const normalized = String(model || '').toLowerCase();
  return (
    /kling[-_.\s]*(?:v?3(?:\b|[-_.\s])|omni\b)/i.test(normalized) ||
    /kling[-_.\s]*(?:o3|video[-_.\s]*o3)\b/i.test(normalized) ||
    /可灵\s*(?:3(?:\.0)?|o3)/i.test(normalized)
  );
}

export function normalizeKlingMultiPrompt(
  value: unknown,
): KlingMultiPromptSegment[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, KLING_MULTI_PROMPT_LIMIT)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const prompt = String(record.prompt ?? '').trim();
      if (!prompt) return null;
      const rawDuration = Number(record.duration);
      const duration = Number.isFinite(rawDuration)
        ? Math.max(1, Math.min(15, Math.trunc(rawDuration)))
        : 1;
      return { prompt, duration };
    })
    .filter((item): item is KlingMultiPromptSegment => item !== null);
}

export function normalizeKlingElementList(
  value: unknown,
): KlingElementReference[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, KLING_ELEMENT_LIMIT)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const elementId = String(record.element_id ?? '').trim();
      return elementId ? { element_id: elementId } : null;
    })
    .filter((item): item is KlingElementReference => item !== null);
}

export function validateKlingPromptPlan(input: {
  model: string;
  provider: 'apimart' | 'runninghub';
  duration: number;
  multiShotEnabled?: boolean;
  shotType?: 'customize' | 'intelligence';
  multiPrompt?: unknown;
}) {
  if (
    input.multiShotEnabled !== true ||
    !klingSupportsMultiShot(input.model)
  ) {
    return null;
  }
  const segments = normalizeKlingMultiPrompt(input.multiPrompt);
  const totalDuration = segments.reduce(
    (total, segment) => total + segment.duration,
    0,
  );
  if (
    input.provider === 'apimart' &&
    input.shotType !== 'intelligence' &&
    segments.length > 0 &&
    totalDuration !== input.duration
  ) {
    return `Kling custom multi-prompt durations must total ${input.duration} seconds (currently ${totalDuration})`;
  }
  if (input.provider === 'runninghub' && totalDuration > input.duration) {
    return `Kling multi-prompt durations cannot exceed ${input.duration} seconds (currently ${totalDuration})`;
  }
  return null;
}
