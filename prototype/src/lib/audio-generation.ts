export type AudioProviderKind = 'minimax' | 'suno' | 'openai';

export type SunoAudioTask = {
  taskId: string;
  audioUrls: string[];
  status: 'queued' | 'running' | 'succeeded' | 'failed';
  coverUrl?: string;
  title?: string;
  duration?: number;
  error?: string;
};

function abortError() {
  const error = new Error('Audio generation cancelled');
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

async function postAudio(body: Record<string, unknown>, signal?: AbortSignal) {
  const response = await fetch('/api/audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  const payload = (await response.json()) as Record<string, unknown> & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Audio provider failed with ${response.status}`);
  }
  return payload;
}

export async function createSunoAudioTask(input: {
  baseUrl: string;
  apiKey: string;
  prompt: string;
  title?: string;
  style?: string;
  version?: string;
  mode?: 'single' | 'custom';
  instrumental?: boolean;
  signal?: AbortSignal;
}) {
  const payload = await postAudio(
    {
      action: 'suno-create',
      provider: 'suno',
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      prompt: input.prompt,
      title: input.title,
      style: input.style,
      version: input.version,
      mode: input.mode,
      custom: input.mode !== 'single',
      instrumental: input.instrumental,
    },
    input.signal,
  );
  const taskId = String(payload.taskId ?? '');
  if (!taskId) throw new Error('Suno did not return a task ID');
  return taskId;
}

export async function getSunoAudioTask(input: {
  baseUrl: string;
  apiKey: string;
  taskId: string;
  signal?: AbortSignal;
}) {
  const payload = await postAudio(
    {
      action: 'suno-status',
      provider: 'suno',
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      taskId: input.taskId,
    },
    input.signal,
  );
  return {
    taskId: String(payload.taskId ?? input.taskId),
    status: payload.status as SunoAudioTask['status'],
    audioUrls: Array.isArray(payload.audioUrls)
      ? payload.audioUrls.map(String).filter(Boolean)
      : [],
    coverUrl: typeof payload.coverUrl === 'string' ? payload.coverUrl : undefined,
    title: typeof payload.title === 'string' ? payload.title : undefined,
    duration:
      typeof payload.duration === 'number' ? payload.duration : undefined,
    error: typeof payload.error === 'string' ? payload.error : undefined,
  } satisfies SunoAudioTask;
}

export async function runSunoAudioTask(input: {
  baseUrl: string;
  apiKey: string;
  prompt: string;
  title?: string;
  style?: string;
  version?: string;
  mode?: 'single' | 'custom';
  instrumental?: boolean;
  signal?: AbortSignal;
  onTaskCreated?: (taskId: string) => void;
  onProgress?: (message: string) => void;
}) {
  const taskId = await createSunoAudioTask(input);
  input.onTaskCreated?.(taskId);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    await wait(attempt < 3 ? 1200 : 3000, input.signal);
    const status = await getSunoAudioTask({
      baseUrl: input.baseUrl,
      apiKey: input.apiKey,
      taskId,
      signal: input.signal,
    });
    input.onProgress?.(`Suno 任务 ${taskId.slice(0, 8)} · ${status.status}`);
    if (status.status === 'succeeded' && status.audioUrls[0]) return status;
    if (status.status === 'failed') {
      throw new Error(status.error || 'Suno task failed');
    }
  }
  throw new Error('Suno task polling timed out');
}
