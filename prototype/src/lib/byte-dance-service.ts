import type {
  VolcengineAssetConfig,
  VolcengineAssetGroup,
  VolcengineCredentialConfig,
} from '@/lib/types';

type ByteDanceResponse = {
  error?: string;
  ok?: boolean;
  status?: number;
  message?: string;
  items?: VolcengineAssetGroup[];
  totalCount?: number;
  group?: VolcengineAssetGroup;
  jimeng?: {
    available: boolean;
    path?: string;
    version?: string;
  };
};

async function requestByteDanceAction(
  body: Record<string, unknown>,
): Promise<ByteDanceResponse> {
  const response = await fetch('/api/byte-dance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = (await response.json()) as ByteDanceResponse;
  if (!response.ok) {
    throw new Error(payload.error || `ByteDance request failed with ${response.status}`);
  }
  return payload;
}

export async function testVolcengineCredential(
  credential: VolcengineCredentialConfig,
) {
  const response = await requestByteDanceAction({
    action: 'test-credentials',
    credential,
  });
  return {
    ok: response.ok === true,
    status: response.status,
    message: response.message || '',
  };
}

export async function listVolcengineAssetGroups(
  config: VolcengineAssetConfig,
  credential: VolcengineCredentialConfig,
) {
  const response = await requestByteDanceAction({
    action: 'list-asset-groups',
    config,
    credential,
  });
  return {
    items: response.items ?? [],
    totalCount: response.totalCount ?? 0,
  };
}

export async function createVolcengineAssetGroup(
  config: VolcengineAssetConfig,
  credential: VolcengineCredentialConfig,
  name: string,
) {
  const response = await requestByteDanceAction({
    action: 'create-asset-group',
    config,
    credential,
    name,
  });
  if (!response.group) throw new Error('火山引擎未返回资产组信息');
  return response.group;
}

export async function detectJimengCli() {
  const response = await requestByteDanceAction({ action: 'detect-jimeng' });
  return response.jimeng ?? { available: false };
}
