import type {
  TripoGenerationMode,
  TripoGenerationSettings,
  TripoPostProcessOperation,
} from '@/lib/tripo-generation';

export type TripoGenerationResult = {
  taskId: string;
  fileUrl: string;
  fileformat: string;
  apiBaseUrl: string;
};

export async function runTripoGeneration(input: {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  prompt: string;
  images: string[];
  mode?: TripoGenerationMode;
  settings?: Partial<TripoGenerationSettings>;
  signal?: AbortSignal;
}) {
  const response = await fetch('/api/tripo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: input.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    taskId?: string;
    fileUrl?: string;
    fileformat?: string;
    apiBaseUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.fileUrl) {
    throw new Error(
      payload.error || `Tripo request failed with ${response.status}`,
    );
  }
  return {
    taskId: payload.taskId ?? '',
    fileUrl: payload.fileUrl,
    fileformat: payload.fileformat || 'glb',
    apiBaseUrl: payload.apiBaseUrl || input.baseUrl,
  } satisfies TripoGenerationResult;
}

export async function runTripoPostProcess(input: {
  baseUrl: string;
  apiKey: string;
  modelName: string;
  sourceTaskId: string;
  segmentTaskId?: string;
  operation: TripoPostProcessOperation;
  refImage?: string;
  settings?: Partial<TripoGenerationSettings>;
  signal?: AbortSignal;
}) {
  const response = await fetch('/api/tripo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...input,
      action: 'post-process',
    }),
    signal: input.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    taskId?: string;
    fileUrl?: string;
    fileformat?: string;
    apiBaseUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.fileUrl) {
    throw new Error(
      payload.error || `Tripo post-process failed with ${response.status}`,
    );
  }
  return {
    taskId: payload.taskId ?? '',
    fileUrl: payload.fileUrl,
    fileformat: payload.fileformat || 'glb',
    apiBaseUrl: payload.apiBaseUrl || input.baseUrl,
  } satisfies TripoGenerationResult;
}
