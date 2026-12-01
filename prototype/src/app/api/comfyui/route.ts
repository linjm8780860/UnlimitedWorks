import { NextResponse } from 'next/server';
import type {
  WorkflowApp,
  WorkflowAppParameter,
} from '@/lib/types';

type ComfyUiBody = {
  action?: string;
  baseUrl?: string;
  workflowName?: string;
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function normalizeBaseUrl(value: string) {
  const baseUrl = value.trim().replace(/\/+$/, '');
  if (!baseUrl) throw new Error('请填写 ComfyUI 服务器地址');
  const parsed = new URL(baseUrl);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('ComfyUI 地址必须使用 HTTP(S)');
  }
  return parsed.toString().replace(/\/+$/, '');
}

async function fetchJson(
  url: string,
  timeoutMs = 10_000,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(
        text || `ComfyUI request failed with ${response.status}`,
      );
    }
    return text ? JSON.parse(text) : {};
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('ComfyUI 请求超时');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function parameterType(
  field: string,
  spec: unknown,
  nodeType: string,
) {
  const fieldName = field.toLowerCase();
  const node = nodeType.toLowerCase();
  if (fieldName.includes('image') || node.includes('loadimage')) return 'image';
  if (fieldName.includes('video') || node.includes('loadvideo')) return 'video';
  if (fieldName.includes('audio') || node.includes('loadaudio')) return 'audio';
  if (!Array.isArray(spec)) return 'string';
  const kind = String(spec[0] ?? '').toUpperCase();
  if (kind === 'INT') return 'int';
  if (kind === 'FLOAT') return 'float';
  if (kind === 'BOOLEAN') return 'boolean';
  if (kind === 'COMBO') return 'select';
  if (kind === 'STRING') {
    return fieldName.includes('text') || fieldName.includes('prompt')
      ? 'text'
      : 'string';
  }
  return 'string';
}

function parameterOptions(spec: unknown) {
  if (!Array.isArray(spec) || String(spec[0]).toUpperCase() !== 'COMBO') {
    return undefined;
  }
  const values = Array.isArray(spec[1])
    ? spec[1]
    : Array.isArray(asRecord(spec[1]).options)
      ? asRecord(spec[1]).options
      : [];
  if (!Array.isArray(values)) return undefined;
  return values
    .map((value) => {
      if (typeof value === 'string') {
        return { value, label: value };
      }
      const record = asRecord(value);
      const optionValue = String(
        record.value ?? record.id ?? record.key ?? '',
      ).trim();
      return optionValue
        ? {
            value: optionValue,
            label: String(record.label ?? record.name ?? optionValue),
          }
        : null;
    })
    .filter(
      (option): option is { value: string; label: string } =>
        option !== null,
    );
}

function inferOutputType(nodes: UnknownRecord[]) {
  const types = nodes
    .filter((node) => Number(node.mode ?? 0) !== 4)
    .map((node) => String(node.type ?? '').toLowerCase());
  if (
    types.some(
      (type) =>
        type.includes('savevideo') ||
        type.includes('videocombine') ||
        type.includes('vhs_videocombine'),
    )
  ) {
    return 'video';
  }
  if (
    types.some(
      (type) =>
        type.includes('saveaudio') ||
        type.includes('audio') && type.includes('save'),
    )
  ) {
    return 'audio';
  }
  return 'image';
}

function normalizeWorkflowApp(
  workflowName: string,
  workflow: UnknownRecord,
  objectInfo: UnknownRecord,
): WorkflowApp {
  const nodes = Array.isArray(workflow.nodes)
    ? workflow.nodes.map(asRecord)
    : [];
  const params: WorkflowAppParameter[] = [];
  for (const node of nodes) {
    if (Number(node.mode ?? 0) === 4) continue;
    const nodeType = String(node.type ?? '');
    if (!nodeType || nodeType === 'Note' || nodeType === 'Reroute') continue;
    const nodeInfo = asRecord(objectInfo[nodeType]);
    const input = asRecord(nodeInfo.input);
    const required = asRecord(input.required);
    const optional = asRecord(input.optional);
    const specs = { ...required, ...optional };
    const fields = Object.keys(specs);
    if (fields.length === 0) continue;
    const widgets = Array.isArray(node.widgets_values)
      ? node.widgets_values
      : [];
    let widgetIndex = 0;
    for (const field of fields) {
      const spec = specs[field];
      const type = parameterType(field, spec, nodeType);
      const isWidget =
        type !== 'image' &&
        type !== 'video' &&
        type !== 'audio' &&
        Array.isArray(spec) &&
        spec.length >= 1;
      const defaultValue = isWidget
        ? widgets[widgetIndex++]
        : undefined;
      const options = parameterOptions(spec);
      const requirement = Array.isArray(spec)
        ? asRecord(spec[1])
        : {};
      params.push({
        id: `${String(node.id ?? params.length)}.${field}`,
        label: field,
        type,
        required: requirement.required !== false,
        defaultValue,
        min:
          typeof requirement.min === 'number'
            ? requirement.min
            : undefined,
        max:
          typeof requirement.max === 'number'
            ? requirement.max
            : undefined,
        step:
          typeof requirement.step === 'number'
            ? requirement.step
            : undefined,
        options,
        maxImages: type === 'image' ? 1 : undefined,
        visible: true,
        uiPlacement: 'settings',
      });
    }
  }
  const outputType = inferOutputType(nodes);
  const name =
    String(
      asRecord(asRecord(workflow.extra).ds).name ??
        workflowName.replace(/\.json$/i, ''),
    ).trim() || workflowName.replace(/\.json$/i, '');
  return {
    id: `comfyui-${workflowName.replace(/\.json$/i, '').replace(/[^\w-]+/g, '-')}`,
    name,
    description: `ComfyUI 工作流 · ${workflowName}`,
    provider: 'ComfyUI',
    outputType,
    category: 'utility',
    params,
    requiresPrompt: params.some(
      (parameter) =>
        ['text', 'string'].includes(parameter.type) &&
        /prompt|text|描述|提示/i.test(
          `${parameter.id} ${parameter.label}`,
        ),
    ),
    requiresInputImage: params.some(
      (parameter) => parameter.type === 'image',
    ),
    maxInputImages: params.filter(
      (parameter) => parameter.type === 'image',
    ).length,
    imageUploadStrategy: 'local',
    platformData: {
      workflowName,
      rawSchema: { workflow, objectInfo },
    },
  };
}

export async function POST(request: Request) {
  let body: ComfyUiBody;
  try {
    body = (await request.json()) as ComfyUiBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  let baseUrl: string;
  try {
    baseUrl = normalizeBaseUrl(body.baseUrl ?? '');
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Invalid base URL' },
      { status: 400 },
    );
  }
  try {
    if (body.action === 'status') {
      try {
        const payload = asRecord(await fetchJson(`${baseUrl}/system_stats`));
        const system = asRecord(payload.system);
        const devices = Array.isArray(payload.devices)
          ? payload.devices.map(asRecord)
          : [];
        const device = devices[0] ?? {};
        return NextResponse.json({
          status: {
            online: true,
            version: String(system.comfyui_version ?? '') || undefined,
            device:
              String(device.name ?? '')
                .replace(/^cuda:\d+\s*/, '')
                .replace(/\s*:.*$/, '') || undefined,
            vram:
              typeof device.vram_total === 'number'
                ? device.vram_total
                : undefined,
          },
        });
      } catch (error) {
        return NextResponse.json({
          status: {
            online: false,
            error: error instanceof Error ? error.message : 'offline',
          },
        });
      }
    }
    if (body.action === 'list-workflows') {
      const payload = await fetchJson(
        `${baseUrl}/userdata?dir=workflows`,
        12_000,
      );
      return NextResponse.json({
        workflows: Array.isArray(payload)
          ? payload
              .filter(
                (item): item is string =>
                  typeof item === 'string' &&
                  item.toLowerCase().endsWith('.json'),
              )
              .sort((left, right) => left.localeCompare(right))
          : [],
      });
    }
    if (body.action === 'sync-workflow') {
      const workflowName = body.workflowName?.trim() ?? '';
      if (!workflowName) throw new Error('缺少 ComfyUI 工作流名称');
      const [workflowPayload, objectInfoPayload] = await Promise.all([
        fetchJson(
          `${baseUrl}/userdata/${encodeURIComponent(`workflows/${workflowName}`)}`,
          20_000,
        ),
        fetchJson(`${baseUrl}/object_info`, 30_000),
      ]);
      return NextResponse.json({
        app: normalizeWorkflowApp(
          workflowName,
          asRecord(workflowPayload),
          asRecord(objectInfoPayload),
        ),
      });
    }
    return NextResponse.json(
      { error: `Unsupported ComfyUI action: ${body.action ?? ''}` },
      { status: 400 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'ComfyUI request failed',
      },
      { status: 502 },
    );
  }
}
