import type {
  ChatToolCall,
  ChatToolDefinition,
} from '@/lib/api';

export const WEB_FETCH_TOOL_NAME = 'web_fetch';

export const WEB_FETCH_TOOL_DEFINITION: ChatToolDefinition = {
  type: 'function',
  function: {
    name: WEB_FETCH_TOOL_NAME,
    description:
      'Read a public http/https URL directly. Returns bounded text plus complete/truncated and continuation metadata.',
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'Full public http/https URL.',
        },
        start_char: {
          type: 'integer',
          minimum: 0,
          description: 'Starting character offset.',
        },
        max_chars: {
          type: 'integer',
          minimum: 1,
          maximum: 4_000_000,
          description: 'Maximum characters to return.',
        },
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
};

function promptContainsUrl(prompt: string) {
  return /https?:\/\/[^\s<>"']+/i.test(prompt);
}

export function toolsWithGlobalReadTools(
  tools: ChatToolDefinition[] | undefined,
  prompt: string,
) {
  if ((!tools || tools.length === 0) && !promptContainsUrl(prompt)) {
    return tools;
  }
  if (tools?.some((tool) => tool.function.name === WEB_FETCH_TOOL_NAME)) {
    return tools;
  }
  return [...(tools ?? []), WEB_FETCH_TOOL_DEFINITION];
}

function parseArguments(value: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value || '{}');
  } catch {
    throw new Error('web_fetch arguments must be valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('web_fetch arguments must be an object');
  }
  return parsed as Record<string, unknown>;
}

export async function executeGlobalReadTool(call: ChatToolCall) {
  if (call.function.name !== WEB_FETCH_TOOL_NAME) {
    return { handled: false as const };
  }
  const args = parseArguments(call.function.arguments);
  const response = await fetch('/api/plugins/web-fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: args.url,
      start_char: args.start_char,
      max_chars: args.max_chars,
    }),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error || `web_fetch failed with ${response.status}`,
    );
  }
  return { handled: true as const, result: payload };
}
