import { normalizeModelsEndpoint } from '@/lib/api';

export type ProviderCatalogKind =
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'ollama';

export type ProviderCatalogHint = ProviderCatalogKind | 'auto';

export type NormalizedProviderModel = {
  id: string;
  name: string;
  ownedBy?: string;
};

export type ProviderCatalogTarget = {
  provider: ProviderCatalogKind;
  endpoint: string;
  headers: Record<string, string>;
};

function providerFromHost(baseUrl: string): ProviderCatalogKind {
  try {
    const url = new URL(baseUrl);
    const host = url.hostname.toLowerCase();
    if (host === 'generativelanguage.googleapis.com') return 'gemini';
    if (host === 'api.anthropic.com') return 'anthropic';
    if (
      (host === '127.0.0.1' || host === 'localhost') &&
      url.port === '11434'
    ) {
      return 'ollama';
    }
  } catch {
    return 'openai';
  }
  return 'openai';
}

export function resolveProviderCatalogTarget(input: {
  baseUrl: string;
  apiKey?: string;
  providerHint?: ProviderCatalogHint;
}): ProviderCatalogTarget {
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, '');
  const provider =
    input.providerHint && input.providerHint !== 'auto'
      ? input.providerHint
      : providerFromHost(baseUrl);
  const apiKey = input.apiKey?.trim() ?? '';
  if (provider === 'gemini') {
    const root = baseUrl
      .replace(/\/v1beta\/openai$/i, '')
      .replace(/\/v1beta$/i, '')
      .replace(/\/v1$/i, '');
    const endpoint = `${root}/v1beta/models`;
    const url = new URL(endpoint);
    if (apiKey) url.searchParams.set('key', apiKey);
    return {
      provider,
      endpoint: url.toString(),
      headers: {},
    };
  }
  if (provider === 'anthropic') {
    const endpoint = /\/v1\/models$/i.test(baseUrl)
      ? baseUrl
      : /\/v1$/i.test(baseUrl)
        ? `${baseUrl}/models`
        : `${baseUrl}/v1/models`;
    return {
      provider,
      endpoint,
      headers: {
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
        'anthropic-version': '2023-06-01',
      },
    };
  }
  if (provider === 'ollama') {
    return {
      provider,
      endpoint: /\/api\/tags$/i.test(baseUrl)
        ? baseUrl
        : `${baseUrl}/api/tags`,
      headers: apiKey
        ? { Authorization: `Bearer ${apiKey}` }
        : {},
    };
  }
  return {
    provider,
    endpoint: normalizeModelsEndpoint(baseUrl),
    headers: apiKey
      ? { Authorization: `Bearer ${apiKey}` }
      : {},
  };
}

function stringValue(value: unknown) {
  return typeof value === 'string' && value.trim()
    ? value.trim()
    : '';
}

export function normalizeProviderModelCatalog(
  payload: unknown,
  provider: ProviderCatalogKind,
): NormalizedProviderModel[] {
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const source = [
    record.data,
    record.models,
    record.result,
    Array.isArray(payload) ? payload : undefined,
  ].find(Array.isArray) as unknown[] | undefined;
  if (!source) return [];
  const seen = new Set<string>();
  const models: NormalizedProviderModel[] = [];
  for (const entry of source) {
    const model =
      typeof entry === 'string'
        ? { name: entry, id: entry }
        : entry && typeof entry === 'object'
          ? (entry as Record<string, unknown>)
          : {};
    const rawId =
      stringValue(model.id) ||
      stringValue(model.name) ||
      stringValue(model.model);
    const id =
      provider === 'gemini'
        ? rawId.replace(/^models\//i, '')
        : rawId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name =
      stringValue(model.displayName) ||
      stringValue(model.display_name) ||
      stringValue(model.name) ||
      id;
    const ownedBy =
      stringValue(model.owned_by) ||
      stringValue(model.ownedBy) ||
      stringValue(model.provider) ||
      undefined;
    models.push({
      id,
      name: provider === 'gemini' ? name.replace(/^models\//i, '') : name,
      ...(ownedBy ? { ownedBy } : {}),
    });
    if (models.length >= 500) break;
  }
  return models;
}
