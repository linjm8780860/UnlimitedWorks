export type RunningHubAudioSeparationResult = {
  taskId: string;
  audioUrl: string;
  fileformat: string;
  apiBaseUrl: string;
};

export async function separateAudioWithRunningHub(input: {
  baseUrl: string;
  apiKey: string;
  sourceUrl: string;
  mode: 'vocals' | 'background';
  signal?: AbortSignal;
}) {
  const response = await fetch('/api/runninghub/audio-separation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: input.signal,
  });
  const payload = (await response.json().catch(() => ({}))) as {
    taskId?: string;
    audioUrl?: string;
    fileformat?: string;
    apiBaseUrl?: string;
    error?: string;
  };
  if (!response.ok || !payload.audioUrl) {
    throw new Error(
      payload.error ||
        `RunningHUB audio separation failed with ${response.status}`,
    );
  }
  return {
    taskId: payload.taskId ?? '',
    audioUrl: payload.audioUrl,
    fileformat: payload.fileformat || 'mp3',
    apiBaseUrl: payload.apiBaseUrl || input.baseUrl,
  } satisfies RunningHubAudioSeparationResult;
}
