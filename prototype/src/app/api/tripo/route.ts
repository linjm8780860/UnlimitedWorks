import { NextResponse } from 'next/server';
import {
  buildTripoGenerationRequest,
  buildTripoPostProcessRequest,
  isTripoSplatModel,
  normalizeTripoSettings,
  resolveTripoGenerationMode,
  tripoPostProcessInputTaskId,
  type TripoGenerationMode,
  type TripoGenerationSettings,
  type TripoPostProcessOperation,
} from '@/lib/tripo-generation';

export const runtime = 'nodejs';
export const maxDuration = 1800;

type Body = {
  action?: 'generate' | 'post-process';
  baseUrl?: string;
  apiKey?: string;
  modelName?: string;
  prompt?: string;
  images?: string[];
  mode?: TripoGenerationMode;
  settings?: Partial<TripoGenerationSettings>;
  sourceTaskId?: string;
  segmentTaskId?: string;
  operation?: TripoPostProcessOperation;
  refImage?: string;
};

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function tripoRoot(value: string) {
  const root = value.trim().replace(/\/+$/, '');
  if (!root) return 'https://openapi.tripo3d.ai/v3';
  return /\/v3$/i.test(root) ? root : `${root}/v3`;
}

async function parseJson(response: Response, operation: string) {
  const text = await response.text();
  let payload: UnknownRecord;
  try {
    payload = JSON.parse(text) as UnknownRecord;
  } catch {
    throw new Error(`${operation} returned invalid JSON`);
  }
  if (!response.ok || Number(payload.code ?? 0) !== 0) {
    const data = record(payload.data);
    throw new Error(
      String(
        data.error_message ??
          payload.error_message ??
          payload.message ??
          payload.error ??
          text,
      ),
    );
  }
  return payload;
}

function dataUrlBuffer(source: string) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(source);
  if (!match) return null;
  const mimeType = match[1] || 'application/octet-stream';
  const content = match[3] || '';
  return {
    mimeType,
    bytes: match[2]
      ? Buffer.from(content, 'base64')
      : Buffer.from(decodeURIComponent(content)),
  };
}

async function uploadImage(
  root: string,
  apiKey: string,
  source: string,
  index: number,
) {
  const decoded = dataUrlBuffer(source);
  const form = new FormData();
  if (decoded) {
    const extension = decoded.mimeType.includes('png')
      ? 'png'
      : decoded.mimeType.includes('webp')
        ? 'webp'
        : 'jpg';
    form.append(
      'file',
      new Blob([Uint8Array.from(decoded.bytes)], {
        type: decoded.mimeType,
      }),
      `tripo-${index + 1}.${extension}`,
    );
  } else {
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(
        `Unable to read Tripo input image (${response.status})`,
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    form.append(
      'file',
      new Blob([Uint8Array.from(bytes)], {
        type: response.headers.get('content-type') || 'image/png',
      }),
      `tripo-${index + 1}.png`,
    );
  }
  const response = await fetch(`${root}/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    cache: 'no-store',
  });
  const payload = await parseJson(response, 'Tripo file upload');
  const fileToken = String(record(payload.data).file_token ?? '').trim();
  if (!fileToken) throw new Error('Tripo upload did not return file_token');
  return fileToken;
}

async function createTask(
  root: string,
  apiKey: string,
  endpoint: string,
  body: Record<string, unknown>,
) {
  const response = await fetch(`${root}${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = await parseJson(response, 'Tripo task creation');
  const taskId = String(record(payload.data).task_id ?? '').trim();
  if (!taskId) throw new Error('Tripo did not return task_id');
  return taskId;
}

async function pollTask(root: string, apiKey: string, taskId: string) {
  for (let attempt = 0; attempt < 450; attempt += 1) {
    if (attempt > 0) {
      await new Promise((resolve) => setTimeout(resolve, 4_000));
    }
    const response = await fetch(
      `${root}/tasks/${encodeURIComponent(taskId)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: 'no-store',
      },
    );
    const statusPayload = await parseJson(response, 'Tripo task status');
    const task = record(statusPayload.data);
    const status = String(task.status ?? '').toLowerCase();
    if (status === 'failed' || status === 'cancelled') {
      throw new Error(String(task.error_message ?? `Tripo task ${status}`));
    }
    if (status === 'success') return record(task.output);
  }
  throw new Error('Tripo task polling timed out');
}

function fileResult(root: string, taskId: string, output: UnknownRecord) {
  const fileUrl = String(output.model_url ?? '').trim();
  if (!fileUrl) throw new Error('Tripo completed without model_url');
  const extension =
    /\.([a-z0-9]+)(?:[?#]|$)/i.exec(fileUrl)?.[1]?.toLowerCase() ?? 'glb';
  return {
    taskId,
    fileUrl,
    fileformat: extension,
    apiBaseUrl: root,
  };
}

async function generate(body: Body, root: string, apiKey: string) {
  const modelName = body.modelName?.trim() ?? '';
  if (!modelName) throw new Error('modelName is required');
  const images = (body.images ?? []).filter(
    (source) => typeof source === 'string' && source.trim(),
  );
  const settings = normalizeTripoSettings(body.settings);
  const isSplat = isTripoSplatModel(modelName);
  const mode = resolveTripoGenerationMode({
    requestedMode: body.mode ?? settings.mode,
    imageCount: images.length,
    isSplat,
  });
  const uploadCount =
    mode === 'image' || mode === 'splat'
      ? Math.min(1, images.length)
      : mode === 'multiview'
        ? Math.min(4, images.length)
        : 0;
  const fileTokens: string[] = [];
  for (let index = 0; index < uploadCount; index += 1) {
    fileTokens.push(await uploadImage(root, apiKey, images[index], index));
  }
  const request = buildTripoGenerationRequest({
    mode,
    modelName,
    prompt: body.prompt ?? '',
    fileTokens,
    settings,
  });
  const taskId = await createTask(root, apiKey, request.endpoint, request.body);
  const output = await pollTask(root, apiKey, taskId);
  return fileResult(root, taskId, output);
}

async function postProcess(body: Body, root: string, apiKey: string) {
  const sourceTaskId = body.sourceTaskId?.trim() ?? '';
  if (!sourceTaskId) throw new Error('sourceTaskId is required');
  const operation = body.operation;
  if (
    operation !== 'texture' &&
    operation !== 'segment' &&
    operation !== 'complete' &&
    operation !== 'decimate' &&
    operation !== 'convert'
  ) {
    throw new Error('A valid Tripo post-process operation is required');
  }
  const settings = normalizeTripoSettings(body.settings);
  let refImageToken: string | undefined;
  if (operation === 'segment') {
    const refImage = body.refImage?.trim() || body.images?.find(Boolean);
    if (refImage) {
      refImageToken = await uploadImage(root, apiKey, refImage, 0);
    }
  }
  const inputTaskId = tripoPostProcessInputTaskId({
    operation,
    sourceTaskId,
    segmentTaskId: body.segmentTaskId,
    partNames: settings.partNames,
  });
  if (!inputTaskId) {
    throw new Error(
      operation === 'complete'
        ? '请先执行网格分割，再进行网格补全'
        : '请先完成一次 Tripo 模型生成',
    );
  }
  const request = buildTripoPostProcessRequest({
    operation,
    inputTaskId,
    refImageToken,
    settings,
  });
  const taskId = await createTask(root, apiKey, request.endpoint, request.body);
  const output = await pollTask(root, apiKey, taskId);
  return fileResult(root, taskId, output);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const baseUrl = body.baseUrl?.trim() ?? '';
    const apiKey = body.apiKey?.trim() ?? '';
    if (!baseUrl || !apiKey) {
      return NextResponse.json(
        { error: 'baseUrl and apiKey are required' },
        { status: 400 },
      );
    }
    const root = tripoRoot(baseUrl);
    const result =
      body.action === 'post-process'
        ? await postProcess(body, root, apiKey)
        : await generate(body, root, apiKey);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
