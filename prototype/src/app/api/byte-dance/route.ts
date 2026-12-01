import { execFile } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import type {
  VolcengineAssetConfig,
  VolcengineAssetGroup,
  VolcengineCredentialConfig,
} from '@/lib/types';

const execFileAsync = promisify(execFile);

type ByteDanceBody = {
  action?: string;
  credential?: VolcengineCredentialConfig;
  config?: VolcengineAssetConfig;
  name?: string;
};

type ArkRequest = {
  endpoint: string;
  action: string;
  version: string;
  region: string;
  service: string;
  body: Record<string, unknown>;
  credential: VolcengineCredentialConfig;
};

function sha256Hex(value: string | Buffer) {
  return createHash('sha256').update(value).digest('hex');
}

function hmac(key: string | Buffer, value: string) {
  return createHmac('sha256', key).update(value).digest();
}

function volcengineDate(date: Date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, '');
}

function credentialSecret(credential: VolcengineCredentialConfig) {
  return credential.authMode === 'api-key'
    ? credential.apiKeySecret.trim()
    : credential.secretAccessKey.trim();
}

function credentialId(credential: VolcengineCredentialConfig) {
  return credential.authMode === 'api-key'
    ? credential.apiKeyId.trim()
    : credential.accessKeyId.trim();
}

function signedVolcengineRequest(request: ArkRequest): {
  url: string;
  body: string;
  headers: Record<string, string>;
} {
  const endpoint = request.endpoint.replace(/\/+$/, '');
  const query = `Action=${encodeURIComponent(request.action)}&Version=${encodeURIComponent(request.version)}`;
  const body = JSON.stringify(request.body);
  if (request.credential.authMode === 'api-key') {
    return {
      url: `${endpoint}/?${query}`,
      body,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${request.credential.apiKeySecret.trim()}`,
      },
    };
  }

  const date = volcengineDate(new Date());
  const shortDate = date.slice(0, 8);
  const host = new URL(endpoint).host;
  const payloadHash = sha256Hex(body);
  const canonicalHeaders = [
    'content-type:application/json',
    `host:${host}`,
    `x-content-sha256:${payloadHash}`,
    `x-date:${date}`,
    '',
  ].join('\n');
  const signedHeaders =
    'content-type;host;x-content-sha256;x-date';
  const canonicalRequest = [
    'POST',
    '/',
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = `${shortDate}/${request.region}/${request.service}/request`;
  const stringToSign = [
    'HMAC-SHA256',
    date,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');
  let signingKey = hmac(
    request.credential.secretAccessKey.trim(),
    shortDate,
  );
  signingKey = hmac(signingKey, request.region);
  signingKey = hmac(signingKey, request.service);
  signingKey = hmac(signingKey, 'request');
  const signature = createHmac('sha256', signingKey)
    .update(stringToSign)
    .digest('hex');
  return {
    url: `${endpoint}/?${query}`,
    body,
    headers: {
      'Content-Type': 'application/json',
      Host: host,
      'X-Date': date,
      'X-Content-Sha256': payloadHash,
      Authorization:
        `HMAC-SHA256 Credential=${request.credential.accessKeyId.trim()}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  };
}

function errorFromResponse(payload: unknown, fallback: string) {
  const root =
    payload && typeof payload === 'object'
      ? (payload as Record<string, unknown>)
      : {};
  const metadata =
    root.ResponseMetadata &&
    typeof root.ResponseMetadata === 'object'
      ? (root.ResponseMetadata as Record<string, unknown>)
      : {};
  const error =
    metadata.Error && typeof metadata.Error === 'object'
      ? (metadata.Error as Record<string, unknown>)
      : {};
  const code = String(error.Code ?? root.Code ?? '').trim();
  const message = String(
    error.Message ?? root.Message ?? fallback,
  ).trim();
  return code ? `${code}: ${message}` : message;
}

async function invokeVolcengine(request: ArkRequest) {
  if (!credentialSecret(request.credential)) {
    throw new Error(
      request.credential.authMode === 'api-key'
        ? '请填写 API Key Secret'
        : '请完整填写 Access Key ID 与 Secret Access Key',
    );
  }
  if (
    request.credential.authMode === 'access-key' &&
    !credentialId(request.credential)
  ) {
    throw new Error('请配置火山引擎 Access Key ID');
  }
  const signed = signedVolcengineRequest(request);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(signed.url, {
      method: 'POST',
      headers: signed.headers,
      body: signed.body,
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: unknown = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`火山引擎返回无效 JSON (HTTP ${response.status})`);
    }
    if (!response.ok) {
      throw new Error(errorFromResponse(payload, `HTTP ${response.status}`));
    }
    const root = payload as Record<string, unknown>;
    const metadata =
      root.ResponseMetadata &&
      typeof root.ResponseMetadata === 'object'
        ? (root.ResponseMetadata as Record<string, unknown>)
        : {};
    if (metadata.Error || root.Error || root.error) {
      throw new Error(errorFromResponse(payload, '火山引擎请求失败'));
    }
    return {
      payload: root,
      status: response.status,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('火山引擎请求超时');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeAssetGroup(value: unknown): VolcengineAssetGroup {
  const item =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  return {
    id: String(item.Id ?? item.id ?? ''),
    name: String(item.Name ?? item.name ?? item.Title ?? item.title ?? ''),
    title: String(item.Title ?? item.title ?? '') || undefined,
    description:
      String(item.Description ?? item.description ?? '') || undefined,
    groupType: String(item.GroupType ?? item.groupType ?? '') || undefined,
    projectName:
      String(item.ProjectName ?? item.projectName ?? '') || undefined,
    createTime: String(item.CreateTime ?? item.createTime ?? '') || undefined,
    updateTime: String(item.UpdateTime ?? item.updateTime ?? '') || undefined,
  };
}

async function listAssetGroups(
  config: VolcengineAssetConfig,
  credential: VolcengineCredentialConfig,
) {
  if (!config.projectName.trim()) throw new Error('请配置火山引擎 ProjectName');
  const groups = await Promise.all(
    ['LivenessFace', 'AIGC'].map(async (groupType) => {
      const { payload } = await invokeVolcengine({
        endpoint: 'https://ark.cn-beijing.volcengineapi.com',
        action: 'ListAssetGroups',
        version: '2024-01-01',
        region: 'cn-beijing',
        service: 'ark',
        body: {
          Filter: { GroupType: groupType },
          PageNumber: 1,
          PageSize: 100,
          ProjectName: config.projectName.trim(),
        },
        credential,
      });
      const result =
        payload.Result &&
        typeof payload.Result === 'object'
          ? (payload.Result as Record<string, unknown>)
          : payload.result &&
              typeof payload.result === 'object'
            ? (payload.result as Record<string, unknown>)
            : payload;
      return {
        items: Array.isArray(result.Items)
          ? result.Items.map(normalizeAssetGroup)
          : [],
        totalCount: Number(result.TotalCount ?? 0),
      };
    }),
  );
  const deduplicated = Array.from(
    new Map(groups.flatMap((group) => group.items).map((item) => [item.id, item])).values(),
  );
  return {
    items: deduplicated,
    totalCount: groups.reduce((total, group) => total + group.totalCount, 0),
  };
}

async function createAssetGroup(
  config: VolcengineAssetConfig,
  credential: VolcengineCredentialConfig,
  name: string,
) {
  if (!config.projectName.trim()) throw new Error('请配置火山引擎 ProjectName');
  const trimmed = name.trim();
  if (!trimmed) throw new Error('资产组名称不能为空');
  const { payload } = await invokeVolcengine({
    endpoint: 'https://ark.cn-beijing.volcengineapi.com',
    action: 'CreateAssetGroup',
    version: '2024-01-01',
    region: 'cn-beijing',
    service: 'ark',
    body: {
      Name: trimmed,
      GroupType: 'AIGC',
      ProjectName: config.projectName.trim(),
    },
    credential,
  });
  const result =
    payload.Result && typeof payload.Result === 'object'
      ? (payload.Result as Record<string, unknown>)
      : payload.result && typeof payload.result === 'object'
        ? (payload.result as Record<string, unknown>)
        : payload;
  return normalizeAssetGroup({ ...result, Name: trimmed });
}

async function detectJimengCli() {
  try {
    const { stdout: pathOutput } = await execFileAsync('which', ['jimeng'], {
      timeout: 3_000,
    });
    const path = pathOutput.trim();
    if (!path) return { available: false };
    try {
      const { stdout: versionOutput } = await execFileAsync(
        path,
        ['--version'],
        { timeout: 3_000 },
      );
      return {
        available: true,
        path,
        version: versionOutput.trim().replace(/^v/i, ''),
      };
    } catch {
      return { available: true, path };
    }
  } catch {
    return { available: false };
  }
}

export async function POST(request: Request) {
  let body: ByteDanceBody;
  try {
    body = (await request.json()) as ByteDanceBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  try {
    if (body.action === 'detect-jimeng') {
      return NextResponse.json({ jimeng: await detectJimengCli() });
    }
    if (!body.credential) {
      return NextResponse.json(
        { error: 'Volcengine credential is required' },
        { status: 400 },
      );
    }
    if (body.action === 'test-credentials') {
      if (!credentialSecret(body.credential)) {
        return NextResponse.json(
          {
            ok: false,
            message:
              body.credential.authMode === 'api-key'
                ? '请填写 API Key Secret'
                : '请完整填写 Access Key ID 与 Secret Access Key',
          },
        );
      }
      const response = await invokeVolcengine({
        endpoint: 'https://visual.volcengineapi.com',
        action: 'CVProcess',
        version: '2022-08-31',
        region: 'cn-north-1',
        service: 'cv',
        body: { req_key: 'lens_lqir' },
        credential: body.credential,
      });
      return NextResponse.json({
        ok: true,
        status: response.status,
        message: '连接成功，凭证鉴权有效',
      });
    }
    if (body.action === 'list-asset-groups') {
      if (!body.config) throw new Error('Volcengine asset config is required');
      return NextResponse.json(
        await listAssetGroups(body.config, body.credential),
      );
    }
    if (body.action === 'create-asset-group') {
      if (!body.config) throw new Error('Volcengine asset config is required');
      return NextResponse.json({
        group: await createAssetGroup(
          body.config,
          body.credential,
          body.name ?? '',
        ),
      });
    }
    return NextResponse.json(
      { error: `Unsupported ByteDance action: ${body.action ?? ''}` },
      { status: 400 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'ByteDance request failed',
      },
      { status: 502 },
    );
  }
}
