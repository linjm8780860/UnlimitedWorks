import { expect, test } from '@playwright/test';
import {
  cancelDesktopChatJob,
  detectDesktopBridge,
  exportDesktopTimeline,
  getDesktopChatJob,
  probeDesktopChatJobs,
  probeDesktopMediaTools,
  readDesktopBinaryFile,
  sampleDesktopMemory,
  startDesktopChatJob,
  submitDesktopChatJobToolResults,
} from '../../src/platform/desktop-bridge';
import {
  requestCanvasVideoTimelineExport,
} from '../../src/features/canvas/canvas-video-media';

test('probes and hands off timeline export through the desktop media contract', async () => {
  const calls: Array<{
    command: string;
    args?: Record<string, unknown>;
  }> = [];
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      __TAURI_INTERNALS__: {
      invoke: async (
        command: string,
        args?: Record<string, unknown>,
      ) => {
        calls.push({ command, args });
        if (command === 'media:probe-tools') {
          return {
            ffmpeg: {
              available: true,
              path: '/opt/homebrew/bin/ffmpeg',
              version: 'ffmpeg version 8.0',
            },
            ffprobe: {
              available: true,
              path: '/opt/homebrew/bin/ffprobe',
              version: 'ffprobe version 8.0',
            },
            checkedAt: 123,
          };
        }
        if (command === 'media:export-timeline') {
          return {
            dataUrl: 'data:video/mp4;base64,AAAA',
            bytes: 3,
            durationSec: 2,
          };
        }
        if (command === 'filesystem:read-base64') {
          return {
            exists: true,
            base64: 'AAAA',
            mimeType: 'video/mp4',
            size: 3,
          };
        }
        if (command === 'get_webview_memory_snapshot') {
          return {
            supported: true,
            webviewProcessBytes: 1_610_612_736,
            totalSystemBytes: 17_179_869_184,
            availableSystemBytes: 8_589_934_592,
            sampledAt: 456,
          };
        }
        if (command === 'chat:probe-jobs') {
          return {
            available: true,
            supportsTools: true,
            version: 'dsh-1',
          };
        }
        if (command === 'chat:start-job') {
          return {
            jobId: 'desktop-chat-job',
            status: 'running',
          };
        }
        if (command === 'chat:get-job') {
          return {
            jobId: 'desktop-chat-job',
            status: 'completed',
            content: 'desktop-chat-result',
            usage: {
              promptTokens: 12,
              completionTokens: 4,
              totalTokens: 16,
            },
          };
        }
        if (command === 'chat:cancel-job') {
          return {
            jobId: 'desktop-chat-job',
            status: 'cancelled',
          };
        }
        if (command === 'chat:submit-job-tool-results') {
          return {
            jobId: 'desktop-chat-job',
            status: 'running',
          };
        }
        return undefined;
      },
      },
    },
  });

  try {
    expect(detectDesktopBridge().capabilities.nativeMediaProcessing).toBe(true);
    expect(
      detectDesktopBridge().capabilities.nativeMemoryTelemetry,
    ).toBe(true);
    const tools = await probeDesktopMediaTools();
    expect(tools).toMatchObject({
      ffmpeg: {
        available: true,
        path: '/opt/homebrew/bin/ffmpeg',
      },
      ffprobe: {
        available: true,
      },
      checkedAt: 123,
    });

    const request = {
      durationSec: 2,
      clips: [
        {
          id: 'clip-1',
          dataUrl: 'data:video/webm;base64,AAAA',
        },
      ],
      export: {
        format: 'mp4' as const,
        width: 160,
        height: 90,
        fps: 30,
        frameInterpolation: false,
        crf: 20,
        bitrateKbps: 3_000,
        muted: true,
        fit: 'contain' as const,
      },
      suggestedName: 'timeline.mp4',
    };
    const result = await exportDesktopTimeline(request);
    expect(result).toEqual({
      dataUrl: 'data:video/mp4;base64,AAAA',
      bytes: 3,
      durationSec: 2,
    });
    expect(calls).toContainEqual({
      command: 'media:export-timeline',
      args: { request },
    });

    const progress: number[] = [];
    const routedDataUrl = await requestCanvasVideoTimelineExport(
      request,
      (value) => progress.push(value),
    );
    expect(routedDataUrl).toBe('data:video/mp4;base64,AAAA');
    expect(progress).toEqual([0.12]);

    const file = await readDesktopBinaryFile('/tmp/timeline.mp4');
    expect(file).toMatchObject({
      exists: true,
      dataUrl: 'data:video/mp4;base64,AAAA',
      size: 3,
    });
    expect(await sampleDesktopMemory()).toEqual({
      supported: true,
      sampledAt: 456,
      webviewProcessBytes: 1_610_612_736,
      totalSystemBytes: 17_179_869_184,
      availableSystemBytes: 8_589_934_592,
    });
    expect(calls).toContainEqual({
      command: 'get_webview_memory_snapshot',
      args: undefined,
    });

    expect(await probeDesktopChatJobs()).toEqual({
      available: true,
      supportsTools: true,
      version: 'dsh-1',
    });
    const chatJob = await startDesktopChatJob({
      runId: 'run-1',
      conversationId: 'conversation-1',
      baseUrl: 'https://api.example.test/v1',
      apiKey: 'secret',
      model: 'chat-model',
      messages: [{ role: 'user', content: 'hello' }],
    });
    expect(chatJob).toEqual({
      jobId: 'desktop-chat-job',
      status: 'running',
    });
    expect(await getDesktopChatJob('desktop-chat-job')).toMatchObject({
      jobId: 'desktop-chat-job',
      status: 'completed',
      content: 'desktop-chat-result',
      usage: {
        promptTokens: 12,
        completionTokens: 4,
        totalTokens: 16,
      },
    });
    expect(
      await submitDesktopChatJobToolResults('desktop-chat-job', [
        {
          toolCallId: 'tool-call-1',
          content: '{"ok":true}',
          isError: false,
        },
      ]),
    ).toEqual({
      jobId: 'desktop-chat-job',
      status: 'running',
    });
    expect(calls).toContainEqual({
      command: 'chat:submit-job-tool-results',
      args: {
        jobId: 'desktop-chat-job',
        results: [
          {
            toolCallId: 'tool-call-1',
            content: '{"ok":true}',
            isError: false,
          },
        ],
      },
    });
    expect(await cancelDesktopChatJob('desktop-chat-job')).toEqual({
      jobId: 'desktop-chat-job',
      status: 'cancelled',
    });
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});
