import type { ModelConfig } from '@/lib/catalog';
import type {
  ModelMediaUploadMode,
  ModelOverride,
} from '@/lib/types';

export type MediaUploadKind = 'image' | 'video' | 'audio';

export type CloudinaryCredentials = {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
};

export type CloudinaryUploadResult = {
  url: string;
  publicId: string;
  resourceType: 'image' | 'video';
  bytes: number;
};

export function hasCloudinaryCredentials(
  config: Partial<CloudinaryCredentials> | undefined,
) {
  return Boolean(
    config?.cloudName?.trim() &&
      config.apiKey?.trim() &&
      config.apiSecret?.trim(),
  );
}

export function configuredModelMediaUploadMode(
  model: ModelConfig | undefined,
  override: ModelOverride | undefined,
) {
  const configured =
    override?.mediaUploadMode ??
    model?.mediaUploadMode ??
    model?.gptImageUploadMode ??
    model?.seedreamImageUploadMode ??
    model?.seedanceImageUploadMode ??
    model?.prismMediaUploadMode ??
    model?.deepseekMediaUploadMode ??
    model?.volcengineChatMediaUploadMode ??
    model?.topazImageUploadMode ??
    model?.topazVideoUploadMode ??
    model?.volcengineImageEnhanceUploadMode ??
    model?.comflyMediaUploadMode ??
    model?.omniMediaUploadMode ??
    model?.audioSeparationMediaUploadMode ??
    'auto';
  return configured === 'base64' || configured === 'cloudinary'
    ? configured
    : 'auto';
}

export function providerRequiresPublicMediaUrl(baseUrl: string) {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase();
    return (
      hostname === 'apimart.ai' ||
      hostname.endsWith('.apimart.ai') ||
      hostname.includes('aistarslab') ||
      hostname === 'platform.sgt.site'
    );
  } catch {
    return false;
  }
}

export function providerUsesRunningHubMedia(baseUrl: string) {
  try {
    const hostname = new URL(baseUrl).hostname.toLowerCase();
    return (
      hostname === 'runninghub.ai' ||
      hostname.endsWith('.runninghub.ai') ||
      hostname === 'runninghub.cn' ||
      hostname.endsWith('.runninghub.cn')
    );
  } catch {
    return false;
  }
}

export async function uploadCloudinaryMedia(
  input: {
    sourceUrl: string;
    kind: MediaUploadKind;
    config: CloudinaryCredentials;
    fileName?: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/media/cloudinary', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    upload?: CloudinaryUploadResult;
  };
  if (!response.ok || !payload.upload) {
    throw new Error(
      payload.error ||
        `Cloudinary upload failed with ${response.status}`,
    );
  }
  return payload.upload;
}

export async function uploadRunningHubMedia(
  input: {
    sourceUrl: string;
    kind: MediaUploadKind;
    baseUrl: string;
    apiKey: string;
    fileName?: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/media/runninghub', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    upload?: { url?: string };
  };
  if (!response.ok || !payload.upload?.url) {
    throw new Error(
      payload.error ||
        `RunningHUB media upload failed with ${response.status}`,
    );
  }
  return payload.upload.url;
}

export async function prepareProviderMediaSources(
  input: {
    sources: string[];
    kind: MediaUploadKind;
    mode: ModelMediaUploadMode;
    providerBaseUrl: string;
    cloudinaryConfig: Partial<CloudinaryCredentials>;
    runningHubApiKey?: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const prepared: string[] = [];
  const cloudinaryAvailable = hasCloudinaryCredentials(
    input.cloudinaryConfig,
  );
  const requiresPublicUrl = providerRequiresPublicMediaUrl(
    input.providerBaseUrl,
  );
  const usesRunningHub = providerUsesRunningHubMedia(
    input.providerBaseUrl,
  );
  for (const source of input.sources) {
    const value = source.trim();
    if (!value) continue;
    if (/^https?:\/\//i.test(value)) {
      prepared.push(value);
      continue;
    }
    const shouldUploadCloudinary =
      input.mode === 'cloudinary' ||
      (input.mode === 'auto' && requiresPublicUrl);
    if (shouldUploadCloudinary) {
      if (!cloudinaryAvailable) {
        throw new Error(
          'This provider requires a public media URL. Configure Cloudinary in API settings or use a public URL.',
        );
      }
      const upload = await uploadCloudinaryMedia(
        {
          sourceUrl: value,
          kind: input.kind,
          config: input.cloudinaryConfig as CloudinaryCredentials,
        },
        options,
      );
      prepared.push(upload.url);
      continue;
    }
    if (usesRunningHub) {
      const apiKey = input.runningHubApiKey?.trim() ?? '';
      if (!apiKey) {
        throw new Error(
          'RunningHUB media references require a configured RunningHUB API Key.',
        );
      }
      prepared.push(
        await uploadRunningHubMedia(
          {
            sourceUrl: value,
            kind: input.kind,
            baseUrl: input.providerBaseUrl,
            apiKey,
          },
          options,
        ),
      );
      continue;
    }
    if (requiresPublicUrl) {
      throw new Error(
        'This provider cannot receive local Base64 media. Configure Cloudinary in API settings.',
      );
    }
    prepared.push(value);
  }
  return prepared;
}
