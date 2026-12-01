export type WebTrajectorySource = {
  title: string;
  url: string;
  snippet?: string;
  hostname?: string;
  publishedAt?: string;
};

export type WebTrajectoryResult =
  | {
      kind: 'search';
      sources: WebTrajectorySource[];
      truncated: boolean;
    }
  | {
      kind: 'fetch';
      url: string;
      statusCode?: number;
      truncated: boolean;
      totalChars?: number;
      nextStartChar?: number;
    };

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function httpUrl(value: unknown) {
  const text = textValue(value);
  if (!text) return '';
  try {
    const url = new URL(text);
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
  } catch {
    return '';
  }
}

function hostnameFor(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return undefined;
  }
}

function searchSources(result: Record<string, unknown>) {
  const candidates = [
    result.documents,
    result.results,
    result.sources,
  ].find(Array.isArray) as unknown[] | undefined;
  if (!candidates) return [];
  return candidates.flatMap((candidate): WebTrajectorySource[] => {
    const item = recordValue(candidate);
    const url = httpUrl(item.url);
    if (!url) return [];
    const title =
      textValue(item.title) ||
      textValue(item.name) ||
      hostnameFor(url) ||
      url;
    const snippet =
      textValue(item.snippet) ||
      (Array.isArray(item.snippets)
        ? item.snippets.map(textValue).filter(Boolean).join(' ')
        : '');
    return [
      {
        title,
        url,
        ...(snippet ? { snippet } : {}),
        hostname:
          textValue(item.hostname) || hostnameFor(url) || undefined,
        ...(textValue(item.publishTime) || textValue(item.publishedAt)
          ? {
              publishedAt:
                textValue(item.publishTime) ||
                textValue(item.publishedAt),
            }
          : {}),
      },
    ];
  });
}

export function parseWebToolTrajectory(event: {
  kind: string;
  type: string;
  title: string;
  detail?: string;
}): WebTrajectoryResult | null {
  if (event.kind !== 'tool' || event.type !== 'tool-completed') return null;
  const toolName = event.title.match(
    /(?:工具完成|tool-completed)\s+([a-zA-Z0-9_-]+)/,
  )?.[1];
  if (toolName !== 'web_search' && toolName !== 'web_fetch') return null;
  let result: Record<string, unknown>;
  try {
    result = recordValue(JSON.parse(event.detail ?? '{}'));
  } catch {
    return null;
  }
  const truncated = result.truncated === true;
  if (toolName === 'web_search') {
    const sources = searchSources(result);
    if (sources.length === 0) return null;
    return { kind: 'search', sources, truncated };
  }
  const url =
    httpUrl(result.finalUrl) ||
    httpUrl(result.url);
  if (!url) return null;
  return {
    kind: 'fetch',
    url,
    ...(typeof result.statusCode === 'number' &&
    Number.isFinite(result.statusCode)
      ? { statusCode: Math.round(result.statusCode) }
      : {}),
    truncated,
    ...(typeof result.totalChars === 'number' &&
    Number.isFinite(result.totalChars)
      ? { totalChars: Math.round(result.totalChars) }
      : {}),
    ...(typeof result.nextStartChar === 'number' &&
    Number.isFinite(result.nextStartChar)
      ? { nextStartChar: Math.round(result.nextStartChar) }
      : {}),
  };
}
