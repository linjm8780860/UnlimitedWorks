import { NextResponse } from 'next/server';
import {
  normalizeRunningHubBaseUrl,
  postRunningHubJson,
  runningHubRecord,
  uploadRunningHubMedia,
} from '@/lib/runninghub-media.server';

type Body = {
  baseUrl?: string;
  apiKey?: string;
  sourceUrl?: string;
  mode?: 'vocals' | 'background';
};

function resultAudio(payload: Record<string, unknown>) {
  const data = runningHubRecord(payload.data);
  const results = Array.isArray(data.results)
    ? data.results
    : Array.isArray(payload.results)
      ? payload.results
      : [];
  const first = runningHubRecord(results[0]);
  return {
    audioUrl: String(first.url ?? '').trim(),
    fileformat:
      String(first.outputType ?? '')
        .trim()
        .replace(/^\./, '')
        .toLowerCase() || 'mp3',
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const apiKey = body.apiKey?.trim() ?? '';
    const sourceUrl = body.sourceUrl?.trim() ?? '';
    const mode = body.mode === 'background' ? 'background' : 'vocals';
    if (!body.baseUrl || !apiKey || !sourceUrl) {
      return NextResponse.json(
        { error: 'baseUrl, apiKey and sourceUrl are required' },
        { status: 400 },
      );
    }
    const root = normalizeRunningHubBaseUrl(body.baseUrl);
    const uploadedUrl = await uploadRunningHubMedia({
      root,
      apiKey,
      sourceUrl,
      fileName: 'separation-input',
    });
    const separationEndpoint =
      mode === 'vocals' ? 'extract-vocal' : 'extract-background';
    const created = await postRunningHubJson({
      url: `${root}/openapi/v2/rhart-audio/${separationEndpoint}`,
      apiKey,
      body: { videoUrl: uploadedUrl },
    });
    const createdData = runningHubRecord(created.data);
    const taskId = String(
      createdData.taskId ?? created.taskId ?? '',
    ).trim();
    if (!taskId) throw new Error('RunningHUB did not return taskId');
    for (let attempt = 0; attempt < 300; attempt += 1) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
      const status = await postRunningHubJson({
        url: `${root}/openapi/v2/query`,
        apiKey,
        body: { taskId },
      });
      const data = runningHubRecord(status.data);
      const phase = String(data.status ?? status.status ?? '').toUpperCase();
      if (phase === 'FAILED') {
        throw new Error(
          String(
            data.errorMessage ??
              status.errorMessage ??
              'RunningHUB audio separation failed',
          ),
        );
      }
      if (phase === 'SUCCESS') {
        const result = resultAudio(status);
        if (!result.audioUrl) {
          throw new Error('RunningHUB completed without audio output');
        }
        return NextResponse.json({
          taskId,
          audioUrl: result.audioUrl,
          fileformat: result.fileformat,
          apiBaseUrl: root,
        });
      }
    }
    throw new Error('RunningHUB audio separation timed out');
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 502 },
    );
  }
}
