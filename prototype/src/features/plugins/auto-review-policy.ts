export type AutoReviewDecision = {
  allow: boolean;
  reason: string;
};

export function parseAutoReviewDecision(content: string): AutoReviewDecision {
  const normalized = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(normalized) as {
      allow?: unknown;
      reason?: unknown;
    };
    if (typeof parsed.allow !== 'boolean') {
      return { allow: false, reason: '审查模型返回了无效的 allow 字段。' };
    }
    return {
      allow: parsed.allow,
      reason:
        typeof parsed.reason === 'string' && parsed.reason.trim()
          ? parsed.reason.trim()
          : parsed.allow
            ? '允许执行。'
            : '审查模型拒绝了该工具调用。',
    };
  } catch {
    return { allow: false, reason: '审查模型返回了无效 JSON。' };
  }
}
