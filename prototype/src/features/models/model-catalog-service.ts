'use client';

import type { ModelConfig } from '@/lib/catalog';
import { useModelCatalogStore } from '@/features/models/model-catalog-store';
import type { ApiChannelConfig, ApiChannelId } from '@/lib/types';
import {
  detectDesktopBridge,
  listDesktopProviderCatalog,
} from '@/platform/desktop-bridge';

type CatalogResponse = {
  endpoint?: string;
  models?: Array<{
    id: string;
    name: string;
    ownedBy?: string;
  }>;
  provider?: string;
  error?: string;
};

export async function synchronizeModelCatalog({
  channelId,
  channel,
  channelAlias,
}: {
  channelId: ApiChannelId;
  channel: ApiChannelConfig;
  channelAlias: string;
}) {
  let endpoint = channel.baseUrl;
  let provider = 'openai';
  let catalogModels: NonNullable<CatalogResponse['models']> = [];
  let desktopAuthoritative = false;
  if (detectDesktopBridge().capabilities.nativeProviderCatalog) {
    try {
      const nativeCatalog = await listDesktopProviderCatalog({
        baseUrl: channel.baseUrl,
        apiKey: channel.apiKey,
        providerHint: 'auto',
      });
      if (nativeCatalog.supported) {
        desktopAuthoritative = true;
        endpoint = nativeCatalog.endpoint ?? channel.baseUrl;
        provider = nativeCatalog.provider ?? 'desktop';
        catalogModels = nativeCatalog.models;
      }
    } catch {
      desktopAuthoritative = false;
    }
  }
  if (!desktopAuthoritative) {
    const response = await fetch('/api/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        baseUrl: channel.baseUrl,
        apiKey: channel.apiKey,
        providerHint: 'auto',
      }),
      cache: 'no-store',
    });
    const payload = (await response.json()) as CatalogResponse;
    if (!response.ok) {
      throw new Error(
        payload.error || `Model catalog failed with ${response.status}`,
      );
    }
    endpoint = payload.endpoint ?? channel.baseUrl;
    provider = payload.provider ?? 'openai';
    catalogModels = payload.models ?? [];
  }
  const models: ModelConfig[] = catalogModels.map((model) => ({
    id: `uw-catalog:${channelId}:${encodeURIComponent(model.id)}`,
    provider: channelAlias,
    displayName: model.name || model.id,
    modelName: model.id,
    type: 'Chat',
    channelAlias,
    channelId,
    source: 'catalog',
    catalogBaseUrl: endpoint,
    useGlobalBaseUrl: false,
    chatApiFormat:
      provider === 'anthropic'
        ? 'anthropic-messages'
        : provider === 'gemini'
          ? 'gemini'
          : 'chat-completions',
  }));
  useModelCatalogStore.getState().replaceChannelModels(channelId, models);
  return {
    endpoint,
    provider,
    count: models.length,
    ownedBy: Array.from(
      new Set(
        catalogModels
          .map((model) => model.ownedBy)
          .filter((value): value is string => Boolean(value)),
      ),
    ),
  };
}
