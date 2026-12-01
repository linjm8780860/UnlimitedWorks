import type {
  GenerationProviderId,
  GenerationProviderKind,
} from '@/lib/generation-provider';
import {
  generationProviderPollingPolicy,
  resolveGenerationProvider,
} from '@/lib/generation-provider';

export type ByteDanceTaskKind = GenerationProviderKind;

export type GenerationTaskRequest = {
  kind: ByteDanceTaskKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  images?: string[];
  videos?: string[];
  audios?: string[];
  duration?: number;
  ratio?: string;
  resolution?: string;
  parameters?: Record<string, unknown>;
  provider?: GenerationProviderId;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  onTaskCreated?: (
    taskId: string,
    baseUrl: string,
    provider?: GenerationProviderId,
  ) => void;
};

export type ByteDanceTaskRequest = GenerationTaskRequest;

export type ProviderTaskStatus = {
  taskId: string;
  provider?: GenerationProviderId;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'expired';
  fileUrl?: string;
  fileFormat?: string;
  error?: string;
  raw?: unknown;
};

type ProviderApiPayload = {
  taskId?: string;
  provider?: GenerationProviderId;
  status?: ProviderTaskStatus['status'];
  fileUrl?: string;
  fileFormat?: string;
  error?: string;
  dataUrl?: string;
  cancelled?: boolean;
};

class ProviderRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ProviderRequestError';
    this.status = status;
  }
}

export type ProviderTaskTerminalStatus = 'failed' | 'cancelled' | 'expired';

export class ProviderTaskTerminalError extends Error {
  status: ProviderTaskTerminalStatus;
  taskId: string;

  constructor(
    status: ProviderTaskTerminalStatus,
    taskId: string,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderTaskTerminalError';
    this.status = status;
    this.taskId = taskId;
  }
}

function abortError() {
  const error = new Error('Generation cancelled');
  error.name = 'AbortError';
  return error;
}

function wait(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    const abort = () => {
      window.clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function postProviderAction(body: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/generation/task', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const payload = (await response.json()) as ProviderApiPayload;
  if (!response.ok) {
    throw new ProviderRequestError(
      payload.error || `Generation provider failed with ${response.status}`,
      response.status,
    );
  }
  return payload;
}

export async function createGenerationTask(input: GenerationTaskRequest) {
  const payload = await postProviderAction(
    {
      action: 'create',
      kind: input.kind,
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      model: input.model,
      prompt: input.prompt,
      images: input.images ?? [],
      videos: input.videos ?? [],
      audios: input.audios ?? [],
      duration: input.duration,
      ratio: input.ratio,
      resolution: input.resolution,
      parameters: input.parameters,
      provider: input.provider,
    },
    input.signal,
  );
  if (!payload.taskId) throw new Error('Provider did not return a task ID');
  input.onTaskCreated?.(payload.taskId, input.baseUrl, payload.provider);
  return payload.taskId;
}

export const createByteDanceTask = createGenerationTask;

export async function getGenerationTaskStatus(input: {
  provider?: GenerationProviderId;
  kind?: GenerationProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  taskId: string;
  signal?: AbortSignal;
}) {
  return postProviderAction(
    {
      action: 'status',
      provider: input.provider,
      kind: input.kind ?? 'video',
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      model: input.model,
      taskId: input.taskId,
    },
    input.signal,
  ) as Promise<ProviderTaskStatus>;
}

function isRetryableProviderStatusError(error: unknown) {
  if (error instanceof ProviderRequestError) {
    return error.status === 429 || error.status >= 500;
  }
  return (
    error instanceof TypeError ||
    (error instanceof Error &&
      /fetch|network|socket|timeout|failed with 5\d\d/i.test(error.message))
  );
}

export async function getByteDanceTaskStatus(
  baseUrl: string,
  apiKey: string,
  taskId: string,
  signal?: AbortSignal,
  model = 'doubao-seedance-2-0-260128',
) {
  return getGenerationTaskStatus({
    provider: 'bytedance',
    kind: 'video',
    baseUrl,
    apiKey,
    model,
    taskId,
    signal,
  });
}

export async function runGenerationTask(input: GenerationTaskRequest) {
  const taskId = await createGenerationTask(input);
  input.onProgress?.('任务已提交，等待提供商处理');
  const provider = resolveGenerationProvider(input);
  const policy = generationProviderPollingPolicy(provider);
  let consecutiveStatusFailures = 0;
  try {
    for (let attempt = 0; attempt < policy.maxAttempts; attempt += 1) {
      await wait(policy.intervalMs, input.signal);
      let status: ProviderTaskStatus;
      try {
        status = await getGenerationTaskStatus({
          provider,
          kind: input.kind,
          baseUrl: input.baseUrl,
          apiKey: input.apiKey,
          model: input.model,
          taskId,
          signal: input.signal,
        });
        consecutiveStatusFailures = 0;
      } catch (error) {
        if (input.signal?.aborted || !isRetryableProviderStatusError(error)) {
          throw error;
        }
        consecutiveStatusFailures += 1;
        if (
          consecutiveStatusFailures < policy.transientFailureLimit
        ) {
          input.onProgress?.(
            `任务查询暂时失败，保留原任务继续查询 · 连续失败 ${consecutiveStatusFailures}/${policy.transientFailureLimit}`,
          );
          continue;
        }
        throw error;
      }
      input.onProgress?.(`任务 ${taskId.slice(0, 8)} · ${status.status}`);
      if (status.status === 'succeeded') {
        if (!status.fileUrl) {
          throw new Error('Task succeeded without an output URL');
        }
        return {
          ...status,
          provider: status.provider ?? input.provider,
          baseUrl: input.baseUrl,
        };
      }
      if (
        status.status === 'failed' ||
        status.status === 'cancelled' ||
        status.status === 'expired'
      ) {
        throw new ProviderTaskTerminalError(
          status.status,
          taskId,
          status.error || `Task ${status.status}`,
        );
      }
    }
    throw new ProviderTaskTerminalError(
      'expired',
      taskId,
      `Task polling timed out; continue querying the original task ${taskId}`,
    );
  } catch (error) {
    if (input.signal?.aborted) {
      await cancelGenerationTask({
        provider: input.provider,
        kind: input.kind,
        baseUrl: input.baseUrl,
        apiKey: input.apiKey,
        model: input.model,
        taskId,
      }).catch(() => undefined);
    }
    throw error;
  }
}

export async function cancelGenerationTask(input: {
  provider?: GenerationProviderId;
  kind?: GenerationProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  taskId: string;
}) {
  return postProviderAction({
    action: 'cancel',
    provider: input.provider,
    kind: input.kind ?? 'video',
    baseUrl: input.baseUrl,
    apiKey: input.apiKey,
    model: input.model,
    taskId: input.taskId,
  }) as Promise<ProviderApiPayload & { cancelled: boolean }>;
}

export async function runByteDanceTask(input: GenerationTaskRequest) {
  return runGenerationTask({ ...input, provider: input.provider ?? 'bytedance' });
}

export async function downloadProviderAsset(
  fileUrl: string,
  signal?: AbortSignal,
) {
  const payload = await postProviderAction(
    {
      action: 'download',
      fileUrl,
    },
    signal,
  );
  if (!payload.dataUrl) throw new Error('Provider asset download returned no data');
  return payload.dataUrl;
}
