import type {
  ApiChannelConfig,
  ApiKeyColor,
  ApiKeyEntry,
} from '@/lib/types';

export const apiKeyColors: ApiKeyColor[] = [
  'violet',
  'blue',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'orange',
  'zinc',
];

function createKeyId(channelId: string, index: number) {
  return `${channelId}-key-${index + 1}`;
}

export function normalizeApiChannelConfig(
  channelId: string,
  channel: ApiChannelConfig | undefined,
  fallback?: Partial<ApiChannelConfig>,
) {
  const source = {
    baseUrl: channel?.baseUrl ?? fallback?.baseUrl ?? '',
    apiKey: channel?.apiKey ?? fallback?.apiKey ?? '',
    keys: channel?.keys ?? fallback?.keys,
    activeKeyId: channel?.activeKeyId ?? fallback?.activeKeyId,
  };
  const keys =
    source.keys && source.keys.length > 0
      ? source.keys.map((entry, index) => ({
          ...entry,
          id: entry.id || createKeyId(channelId, index),
          label: entry.label.trim() || `Key ${index + 1}`,
          key: entry.key ?? '',
          color: entry.color ?? apiKeyColors[index % apiKeyColors.length],
        }))
      : [
          {
            id: createKeyId(channelId, 0),
            label: 'Key 1',
            key: source.apiKey,
            color: apiKeyColors[0],
          },
        ];
  const activeKey =
    keys.find((entry) => entry.id === source.activeKeyId) ?? keys[0];
  return {
    ...channel,
    baseUrl: source.baseUrl,
    keys,
    activeKeyId: activeKey.id,
    apiKey: activeKey.key,
  } satisfies ApiChannelConfig;
}

export function activeApiKeyEntry(channel: ApiChannelConfig) {
  const normalized = normalizeApiChannelConfig('channel', channel);
  return (
    normalized.keys?.find((entry) => entry.id === normalized.activeKeyId) ??
    normalized.keys?.[0]
  );
}

export function updateApiKeyEntry(
  channel: ApiChannelConfig,
  entryId: string,
  patch: Partial<Omit<ApiKeyEntry, 'id'>>,
) {
  const normalized = normalizeApiChannelConfig('channel', channel);
  const keys = (normalized.keys ?? []).map((entry) =>
    entry.id === entryId ? { ...entry, ...patch } : entry,
  );
  const activeKey =
    keys.find((entry) => entry.id === normalized.activeKeyId) ?? keys[0];
  return {
    ...normalized,
    keys,
    apiKey: activeKey?.key ?? '',
  } satisfies ApiChannelConfig;
}

export function addApiKeyEntry(channel: ApiChannelConfig) {
  const normalized = normalizeApiChannelConfig('channel', channel);
  const keys = normalized.keys ?? [];
  const entry: ApiKeyEntry = {
    id:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `api-key-${Date.now()}-${keys.length}`,
    label: `Key ${keys.length + 1}`,
    key: '',
    color: apiKeyColors[keys.length % apiKeyColors.length],
  };
  return {
    ...normalized,
    keys: [...keys, entry],
    activeKeyId: entry.id,
    apiKey: '',
  } satisfies ApiChannelConfig;
}

export function activateApiKeyEntry(
  channel: ApiChannelConfig,
  entryId: string,
) {
  const normalized = normalizeApiChannelConfig('channel', channel);
  const activeKey =
    normalized.keys?.find((entry) => entry.id === entryId) ??
    normalized.keys?.[0];
  return {
    ...normalized,
    activeKeyId: activeKey?.id,
    apiKey: activeKey?.key ?? '',
  } satisfies ApiChannelConfig;
}

export function removeApiKeyEntry(
  channel: ApiChannelConfig,
  entryId: string,
) {
  const normalized = normalizeApiChannelConfig('channel', channel);
  const keys = (normalized.keys ?? []).filter((entry) => entry.id !== entryId);
  if (keys.length === 0) return normalized;
  const activeKey =
    normalized.activeKeyId === entryId
      ? keys[0]
      : keys.find((entry) => entry.id === normalized.activeKeyId) ?? keys[0];
  return {
    ...normalized,
    keys,
    activeKeyId: activeKey.id,
    apiKey: activeKey.key,
  } satisfies ApiChannelConfig;
}
