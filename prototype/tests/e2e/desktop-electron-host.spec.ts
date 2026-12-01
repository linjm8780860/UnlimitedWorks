import {
  _electron as electron,
  expect,
  test,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function availablePort() {
  const server = createServer();
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Could not allocate a desktop app port');
  }
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

test('launches the Electron window with the verified desktop host bridge', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uw-electron-host-'));
  const canvasStore = join(directory, 'canvas.json');
  const projectFile = join(directory, 'Project.json');
  const electronApp = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      UW_NEXT_URL: 'http://localhost:4173',
      UW_NEXT_AUTO_START: 'false',
      UW_HOST_CANVAS_STORE: canvasStore,
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    },
  });
  try {
    const page = await electronApp.firstWindow();
    await page.locator('[data-app-hydrated="true"]').waitFor({
      state: 'attached',
      timeout: 30_000,
    });

    expect(
      await page.evaluate(() => {
        const desktopWindow = window as Window & {
          __UNLIMITED_WORKS_HOST_CAPABILITIES__?: Record<string, unknown>;
          electronAPI?: {
            invoke?: (
              command: string,
              args?: Record<string, unknown>,
            ) => Promise<unknown>;
            windowControl?: (action: string) => Promise<void>;
            appInfo?: () => Promise<{ version?: string }>;
          };
        };
        return {
          capabilities:
            desktopWindow.__UNLIMITED_WORKS_HOST_CAPABILITIES__,
          hasInvoke: typeof desktopWindow.electronAPI?.invoke === 'function',
          hasWindowControl:
            typeof desktopWindow.electronAPI?.windowControl === 'function',
          hasAppInfo:
            typeof desktopWindow.electronAPI?.appInfo === 'function',
        };
      }),
    ).toMatchObject({
      capabilities: {
        nativeFileSystem: true,
        nativeDialogs: true,
        windowControls: true,
        nativeChatJobs: true,
        nativeProviderCatalog: true,
        nativeMemoryTelemetry: true,
        nativeCanvasDocuments: true,
        nativeCanvasTools: true,
        nativePluginRuntime: true,
      },
      hasInvoke: true,
      hasWindowControl: true,
      hasAppInfo: true,
    });
    await expect(
      page.getByRole('button', { name: '最小化窗口', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '最大化窗口', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '关闭窗口', exact: true }),
    ).toBeVisible();

    const info = await page.evaluate(async () => {
      const desktopWindow = window as unknown as Window & {
        electronAPI: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      };
      return desktopWindow.electronAPI.invoke('app:get-info');
    });
    expect(info).toMatchObject({
      version: '0.1.0',
      platform: expect.any(String),
      arch: expect.any(String),
    });
    const memory = await page.evaluate(async () => {
      const desktopWindow = window as unknown as Window & {
        electronAPI: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      };
      return desktopWindow.electronAPI.invoke(
        'get_webview_memory_snapshot',
      );
    });
    expect(memory).toMatchObject({
      supported: true,
      sampledAt: expect.any(Number),
      webviewProcessBytes: expect.any(Number),
      totalSystemBytes: expect.any(Number),
      availableSystemBytes: expect.any(Number),
    });
    const memoryRecord = memory as {
      webviewProcessBytes: number;
      totalSystemBytes: number;
      availableSystemBytes: number;
    };
    expect(memoryRecord.webviewProcessBytes).toBeGreaterThan(0);
    expect(memoryRecord.totalSystemBytes).toBeGreaterThan(
      memoryRecord.availableSystemBytes,
    );

    const content = '{"name":"Electron Host"}';
    await page.evaluate(
      async ({ path, value }) => {
        const desktopWindow = window as unknown as Window & {
          electronAPI: {
            invoke: (
              command: string,
              args?: Record<string, unknown>,
            ) => Promise<unknown>;
          };
        };
        await desktopWindow.electronAPI.invoke(
          'filesystem:write-text-atomic',
          { path, content: value },
        );
      },
      { path: projectFile, value: content },
    );
    const written = await page.evaluate(async (path) => {
      const desktopWindow = window as unknown as Window & {
        electronAPI: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      };
      return desktopWindow.electronAPI.invoke(
        'filesystem:read-text',
        { path },
      );
    }, projectFile);
    expect(written).toMatchObject({
      exists: true,
      content,
    });
  } finally {
    await electronApp.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('starts the packaged Next runtime when no external server is running', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uw-electron-next-'));
  const port = await availablePort();
  const electronApp = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      UW_NEXT_URL: `http://127.0.0.1:${port}`,
      UW_NEXT_AUTO_START: 'true',
      UW_HOST_CANVAS_STORE: join(directory, 'canvas.json'),
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    },
  });
  try {
    const page = await electronApp.firstWindow();
    await page.locator('[data-app-hydrated="true"]').waitFor({
      state: 'attached',
      timeout: 45_000,
    });
    expect(new URL(page.url()).port).toBe(String(port));
  } finally {
    await electronApp.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('runs provider-backed Chat jobs and tool rounds inside Electron', async () => {
  const providerRequests: Array<Record<string, unknown>> = [];
  const provider = createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          data: [
            {
              id: 'electron-catalog-model',
              name: 'Electron Catalog Model',
              owned_by: 'electron-host',
            },
          ],
        }),
      );
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.from(chunk));
    }
    const body = JSON.parse(
      Buffer.concat(chunks).toString('utf8') || '{}',
    ) as Record<string, unknown>;
    providerRequests.push(body);
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const hasToolResult = messages.some(
      (message) =>
        message &&
        typeof message === 'object' &&
        (message as { role?: string }).role === 'tool',
    );
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify(
        hasToolResult
          ? {
              id: 'chatcmpl-electron-final',
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: 'host-chat-tool-ok',
                  },
                  finish_reason: 'stop',
                },
              ],
              usage: {
                prompt_tokens: 22,
                completion_tokens: 7,
                total_tokens: 29,
              },
            }
          : {
              id: 'chatcmpl-electron-tool',
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: '',
                    tool_calls: [
                      {
                        id: 'host-call-1',
                        type: 'function',
                        function: {
                          name: 'create_text_node',
                          arguments: JSON.stringify({
                            title: 'Host Chat Node',
                            content: 'Created by the Electron Chat job.',
                          }),
                        },
                      },
                    ],
                  },
                  finish_reason: 'tool_calls',
                },
              ],
              usage: {
                prompt_tokens: 18,
                completion_tokens: 4,
                total_tokens: 22,
              },
            },
      ),
    );
  });
  await new Promise<void>((resolve) =>
    provider.listen(0, '127.0.0.1', resolve),
  );
  const address = provider.address();
  if (!address || typeof address === 'string') {
    throw new Error('Electron Chat provider failed to start');
  }

  const directory = mkdtempSync(join(tmpdir(), 'uw-electron-chat-'));
  const electronApp = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      UW_NEXT_URL: 'http://localhost:4173',
      UW_NEXT_AUTO_START: 'false',
      UW_HOST_CANVAS_STORE: join(directory, 'canvas.json'),
      ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
    },
  });
  try {
    const page = await electronApp.firstWindow();
    await page.locator('[data-app-hydrated="true"]').waitFor({
      state: 'attached',
      timeout: 30_000,
    });
    const invoke = (
      command: string,
      args: Record<string, unknown> = {},
    ) =>
      page.evaluate(
        async ({ command: commandName, args: commandArgs }) => {
          const desktopWindow = window as unknown as Window & {
            electronAPI: {
              invoke: (
                command: string,
                args?: Record<string, unknown>,
              ) => Promise<unknown>;
            };
          };
          return desktopWindow.electronAPI.invoke(
            commandName,
            commandArgs,
          );
        },
        { command, args },
      );

    expect(
      await invoke('models:list-catalog', {
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'electron-provider-key',
        providerHint: 'openai',
      }),
    ).toMatchObject({
      supported: true,
      provider: 'openai',
      models: [
        {
          id: 'electron-catalog-model',
          name: 'Electron Catalog Model',
          ownedBy: 'electron-host',
        },
      ],
    });
    expect(await invoke('chat:probe-jobs')).toMatchObject({
      available: true,
      supportsTools: true,
      version: 'electron-chat-jobs-1',
    });
    const started = await invoke('chat:start-job', {
      request: {
        runId: 'electron-chat-run',
        conversationId: 'electron-chat-conversation',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'electron-provider-key',
        model: 'electron-chat-model',
        apiFormat: 'chat-completions',
        messages: [
          { role: 'system', content: 'Use the host tool runtime.' },
          { role: 'user', content: 'Create the host node.' },
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: 'create_text_node',
              description: 'Create a Canvas text node.',
              parameters: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['title', 'content'],
              },
            },
          },
        ],
      },
    });
    const jobId = (started as { jobId?: string }).jobId;
    expect(jobId).toEqual(expect.stringMatching(/^electron-chat-/));

    let pending: Record<string, unknown> | null = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const state = (await invoke('chat:get-job', {
        jobId,
      })) as Record<string, unknown>;
      if (Array.isArray(state.pendingToolCalls)) {
        pending = state;
        break;
      }
      if (state.status === 'failed') {
        throw new Error(String(state.error ?? 'Electron Chat job failed'));
      }
      await page.waitForTimeout(100);
    }
    expect(pending).toMatchObject({
      status: 'running',
      pendingToolCalls: [
        {
          id: 'host-call-1',
          function: {
            name: 'create_text_node',
          },
        },
      ],
    });

    expect(
      await invoke('chat:submit-job-tool-results', {
        jobId,
        results: [
          {
            toolCallId: 'host-call-1',
            content: '{"ok":true,"nodeId":"host-chat-node"}',
            isError: false,
          },
        ],
      }),
    ).toMatchObject({
      jobId,
      status: 'running',
    });

    let completed: Record<string, unknown> | null = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const state = (await invoke('chat:get-job', {
        jobId,
      })) as Record<string, unknown>;
      if (state.status === 'completed') {
        completed = state;
        break;
      }
      if (state.status === 'failed') {
        throw new Error(String(state.error ?? 'Electron Chat job failed'));
      }
      await page.waitForTimeout(100);
    }
    expect(completed).toMatchObject({
      jobId,
      status: 'completed',
      content: 'host-chat-tool-ok',
      usage: {
        promptTokens: 22,
        completionTokens: 7,
        totalTokens: 29,
      },
    });
    expect(providerRequests).toHaveLength(2);
    expect(providerRequests[1]).toMatchObject({
      model: 'electron-chat-model',
      messages: expect.arrayContaining([
        expect.objectContaining({
          role: 'assistant',
          tool_calls: expect.any(Array),
        }),
        expect.objectContaining({
          role: 'tool',
          tool_call_id: 'host-call-1',
        }),
      ]),
    });
  } finally {
    await electronApp.close();
    await new Promise<void>((resolve, reject) =>
      provider.close((error) => (error ? reject(error) : resolve())),
    );
    rmSync(directory, { recursive: true, force: true });
  }
});
