import { NextResponse } from 'next/server';
import type {
  RunningHubSite,
  WorkflowApp,
  WorkflowAppParameter,
} from '@/lib/types';

type SyncBody = {
  appUrl?: string;
  apiKey?: string;
  site?: RunningHubSite;
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function asString(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    const string = asString(value);
    if (string) return string;
  }
  return '';
}

function asNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function extractRunningHubAppId(value: string) {
  const appUrl = value.trim();
  if (!appUrl) return '';
  try {
    const url = new URL(appUrl);
    const queryId = firstString(
      url.searchParams.get('appId'),
      url.searchParams.get('appid'),
      url.searchParams.get('id'),
      url.searchParams.get('workflowId'),
      url.searchParams.get('workflow_id'),
    );
    if (queryId) return queryId;
    return (
      url.pathname
        .split('/')
        .filter(Boolean)
        .reverse()
        .find((segment) => /^[\w-]{3,}$/.test(segment)) ?? ''
    );
  } catch {
    return appUrl.match(/([\w-]{3,})$/)?.[1] ?? '';
  }
}

function runningHubBaseUrl(site: RunningHubSite | undefined, appUrl: string) {
  if (site === 'ai') return 'https://www.runninghub.ai';
  if (site === 'cn') return 'https://www.runninghub.cn';
  return /runninghub\.ai/i.test(appUrl)
    ? 'https://www.runninghub.ai'
    : 'https://www.runninghub.cn';
}

function schemaNodeList(payload: unknown) {
  const root = asRecord(payload);
  const data = asRecord(root.data);
  const nested = asRecord(data.data);
  for (const candidate of [
    data.nodeInfoList,
    nested.nodeInfoList,
    root.nodeInfoList,
    data.list,
  ]) {
    if (Array.isArray(candidate)) return candidate;
  }
  return [];
}

function schemaOptions(value: unknown) {
  const result: Array<{ value: string; label: string }> = [];
  const seen = new Set<string>();
  const visit = (candidate: unknown) => {
    if (Array.isArray(candidate)) {
      if (
        candidate.length >= 2 &&
        candidate.every((item) => typeof item === 'string')
      ) {
        for (const item of candidate) {
          const normalized = item.trim();
          if (normalized && !seen.has(normalized)) {
            seen.add(normalized);
            result.push({ value: normalized, label: normalized });
          }
        }
        return;
      }
      candidate.forEach(visit);
      return;
    }
    const record = asRecord(candidate);
    const optionValue = firstString(record.value, record.id, record.key);
    const optionLabel = firstString(record.label, record.name, optionValue);
    if (optionValue && !seen.has(optionValue)) {
      seen.add(optionValue);
      result.push({ value: optionValue, label: optionLabel || optionValue });
    }
  };
  visit(value);
  return result;
}

function schemaParameterType(raw: UnknownRecord) {
  const marker = firstString(
    raw.fieldType,
    raw.widgetType,
    raw.classType,
  ).toUpperCase();
  if (marker.includes('IMAGE')) return 'image';
  if (marker.includes('VIDEO')) return 'video';
  if (marker.includes('AUDIO')) return 'audio';
  if (marker.includes('INT')) return 'int';
  if (marker.includes('FLOAT') || marker.includes('NUMBER')) return 'float';
  if (marker.includes('BOOL') || marker.includes('SWITCH')) {
    return 'boolean';
  }
  if (
    marker.includes('SELECT') ||
    marker.includes('COMBO') ||
    marker.includes('ENUM')
  ) {
    return 'select';
  }
  if (marker.includes('TEXT')) return 'text';
  return 'string';
}

function normalizeParameter(rawValue: unknown) {
  const raw = asRecord(rawValue);
  const nodeId = firstString(raw.nodeId, raw.node_id, raw.id);
  const fieldName = firstString(
    raw.fieldName,
    raw.field_name,
    raw.key,
    raw.name,
  );
  if (!nodeId || !fieldName) return null;
  const type = schemaParameterType(raw);
  const maxImages = asNumber(raw.maxImages ?? raw.max_images);
  const parameter: WorkflowAppParameter = {
    id: `${nodeId}.${fieldName}`,
    type,
    label:
      firstString(raw.label, raw.displayName, raw.title, fieldName) ||
      fieldName,
    description: firstString(raw.description, raw.desc) || undefined,
    required: raw.required !== false,
    defaultValue: raw.defaultValue ?? raw.default ?? raw.value,
    min: asNumber(raw.min),
    max: asNumber(raw.max),
    step: asNumber(raw.step),
    options: schemaOptions(
      raw.options ?? raw.enumValues ?? raw.values ?? raw.fieldData,
    ),
    acceptMultiple: Boolean(raw.acceptMultiple ?? raw.multiple),
    maxImages:
      maxImages && maxImages > 0
        ? maxImages
        : type === 'image'
          ? 1
          : undefined,
  };
  return parameter;
}

function inferOutputType(parameters: WorkflowAppParameter[]) {
  if (parameters.some((parameter) => parameter.type === 'video')) {
    return 'video';
  }
  if (parameters.some((parameter) => parameter.type === 'audio')) {
    return 'audio';
  }
  return 'image';
}

async function requestSchema(
  baseUrl: string,
  appId: string,
  apiKey: string,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const demoResponse = await fetch(
      `${baseUrl}/api/webapp/apiCallDemo?apiKey=${encodeURIComponent(apiKey)}&webappId=${encodeURIComponent(appId)}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      },
    );
    if (demoResponse.ok) {
      const payload = await demoResponse.json();
      if (schemaNodeList(payload).length > 0) return payload;
    }
  } catch {
    // Fall through to the documented task input endpoint.
  } finally {
    clearTimeout(timeout);
  }

  const payloads = [
    { apiKey, appId },
    { apiKey, webappId: appId },
    { apiKey, appId, taskType: 'app' },
    { apiKey, webappId: appId, taskType: 'app' },
  ];
  let lastError: unknown;
  for (const payload of payloads) {
    const retryController = new AbortController();
    const retryTimeout = setTimeout(() => retryController.abort(), 12_000);
    try {
      const response = await fetch(`${baseUrl}/task/openapi/input`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        cache: 'no-store',
        signal: retryController.signal,
      });
      const text = await response.text();
      if (!response.ok) {
        lastError = new Error(
          text || `RunningHUB request failed with ${response.status}`,
        );
        continue;
      }
      const parsed = JSON.parse(text) as unknown;
      if (schemaNodeList(parsed).length > 0) return parsed;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(retryTimeout);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to retrieve RunningHUB application schema');
}

export async function POST(request: Request) {
  let body: SyncBody;
  try {
    body = (await request.json()) as SyncBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const appUrl = body.appUrl?.trim() ?? '';
  const apiKey = body.apiKey?.trim() ?? '';
  const appId = extractRunningHubAppId(appUrl);
  if (!appId) {
    return NextResponse.json(
      { error: '无法从 URL 提取 RunningHUB appId' },
      { status: 400 },
    );
  }
  if (!apiKey) {
    return NextResponse.json(
      { error: 'RunningHUB API Key 为空' },
      { status: 400 },
    );
  }
  const baseUrl = runningHubBaseUrl(body.site, appUrl);
  try {
    const schema = await requestSchema(baseUrl, appId, apiKey);
    const raw = asRecord(schema);
    const data = asRecord(raw.data);
    const parameters = schemaNodeList(schema)
      .map(normalizeParameter)
      .filter((parameter): parameter is WorkflowAppParameter =>
        Boolean(parameter),
      );
    const outputType = inferOutputType(parameters);
    const app: WorkflowApp = {
      id: `runninghub-${appId}`,
      name:
        firstString(
          data.name,
          data.appName,
          data.webappName,
          raw.name,
          appId,
        ) || appId,
      description:
        firstString(data.description, data.desc, raw.description) || undefined,
      provider: 'RunningHUB',
      outputType,
      category: outputType === 'video' ? 'upscale-enhance' : 'utility',
      params: parameters,
      requiresPrompt: parameters.some(
        (parameter) =>
          ['text', 'string'].includes(parameter.type) &&
          /prompt|text|描述|提示/i.test(
            `${parameter.id} ${parameter.label}`,
          ),
      ),
      requiresInputImage: parameters.some(
        (parameter) => parameter.type === 'image',
      ),
      maxInputImages: parameters.reduce(
        (maximum, parameter) =>
          parameter.type === 'image'
            ? Math.max(maximum, parameter.maxImages ?? 1)
            : maximum,
        0,
      ),
      imageUploadStrategy: 'runninghub',
      platformData: {
        appId,
        appUrl: `${baseUrl}/openapi/v2/run/ai-app/${encodeURIComponent(appId)}`,
        rawSchema: schema,
      },
    };
    return NextResponse.json({ app });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Unable to synchronize RunningHUB application',
      },
      { status: 502 },
    );
  }
}
