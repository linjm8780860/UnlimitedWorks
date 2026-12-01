import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import {
  buildVideoEnhanceRequest,
  extractVideoEnhanceResult,
} from '@/lib/video-enhance-provider';

test('builds the reference RunningHUB, MediaKit, and KWJM contracts', () => {
  const runningHub = buildVideoEnhanceRequest({
    baseUrl: 'https://www.runninghub.ai',
    sourceUrl: 'https://files.example/source.mp4',
    version: 'generative',
    resolution: '1080p',
    modelName: 'volc-enhance/video',
  });
  expect(runningHub).toMatchObject({
    provider: 'runninghub',
    endpoint:
      'https://www.runninghub.ai/openapi/v2/volc-enhance-generative/video',
    requiresUpload: true,
    body: {
      videoUrl: 'https://files.example/source.mp4',
      resolution: '1080p',
    },
  });

  const mediaKit = buildVideoEnhanceRequest({
    baseUrl: 'https://mediakit.cn-beijing.volces.com/api/v1',
    sourceUrl: 'https://files.example/source.mp4',
    version: 'fast',
    resolution: '2k',
    modelName: 'enhance-video',
  });
  expect(mediaKit).toMatchObject({
    provider: 'volcengine-mediakit',
    endpoint:
      'https://mediakit.cn-beijing.volces.com/api/v1/tools/enhance-video-fast',
    requiresUpload: false,
    body: {
      video_url: 'https://files.example/source.mp4',
      resolution: '2k',
    },
  });

  const kwjm = buildVideoEnhanceRequest({
    baseUrl: 'https://kwjm.com',
    sourceUrl: 'https://files.example/source.mp4',
    version: 'generative',
    resolution: '1080p',
    modelName: 'doubao-video-enhance',
  });
  expect(kwjm).toMatchObject({
    provider: 'kwjm',
    endpoint: 'https://kwjm.com/v3/tools/enhance-video-generative',
    requiresUpload: false,
    body: {
      model: 'doubao-video-enhance',
      video_url: 'https://files.example/source.mp4',
      resolution: '1080p',
    },
  });
  const rhUpscale = buildVideoEnhanceRequest({
    baseUrl: 'https://api.yukirito.com',
    sourceUrl: 'https://files.example/source.mp4',
    version: 'generative',
    resolution: '1080p',
    modelName: 'rhart-video/rh-upscale/enhance-frame',
  });
  expect(rhUpscale).toMatchObject({
    provider: 'rh-upscale',
    endpoint: 'https://api.yukirito.com/v1/videos',
    pollRoot: 'https://api.yukirito.com',
    requiresUpload: false,
    transport: 'multipart-video',
  });
  expect(
    extractVideoEnhanceResult({
      data: {
        status: 'succeeded',
        result: { video_url: 'https://files.example/output.mp4' },
      },
    }),
  ).toMatchObject({
    status: 'succeeded',
    outputUrl: 'https://files.example/output.mp4',
    fileformat: 'mp4',
  });
});

test('uploads and polls a RunningHUB video enhancement task', async ({
  page,
}) => {
  const calls: Array<{
    path: string;
    body?: Record<string, unknown>;
    uploadBytes?: number;
  }> = [];
  let queryCount = 0;
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const rawBody = Buffer.concat(chunks);
    const address = server.address();
    if (!address || typeof address === 'string') {
      response.writeHead(500);
      response.end();
      return;
    }
    const origin = `http://127.0.0.1:${address.port}`;
    response.setHeader('content-type', 'application/json');
    if (request.url === '/openapi/v2/media/upload/binary') {
      calls.push({
        path: request.url,
        uploadBytes: rawBody.byteLength,
      });
      response.end(
        JSON.stringify({
          data: { download_url: `${origin}/uploaded-input.mp4` },
        }),
      );
      return;
    }
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      body = {};
    }
    if (request.url === '/openapi/v2/volc-enhance-generative/video') {
      calls.push({ path: request.url, body });
      response.end(
        JSON.stringify({ data: { taskId: 'video-enhance-task-1' } }),
      );
      return;
    }
    if (request.url === '/openapi/v2/query') {
      queryCount += 1;
      calls.push({ path: request.url, body });
      response.end(
        JSON.stringify({
          data:
            queryCount < 2
              ? { status: 'RUNNING' }
              : {
                  status: 'SUCCESS',
                  results: [
                    {
                      url: `${origin}/enhanced-output.mp4`,
                      outputType: 'mp4',
                    },
                  ],
                },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock RunningHUB server failed to start');
    }
    const origin = `http://127.0.0.1:${address.port}`;
    const result = await page.request.post('/api/video-enhance', {
      data: {
        baseUrl: origin,
        apiKey: 'runninghub-test-key',
        sourceUrl: `data:video/mp4;base64,${Buffer.from(
          'mock-video-bytes',
        ).toString('base64')}`,
        version: 'generative',
        resolution: '1080p',
        provider: 'runninghub',
      },
    });
    const payload = await result.json();
    expect(result.status(), JSON.stringify(payload)).toBe(200);
    expect(payload).toMatchObject({
      taskId: 'video-enhance-task-1',
      outputUrl: `${origin}/enhanced-output.mp4`,
      fileformat: 'mp4',
      apiBaseUrl: origin,
      version: 'generative',
      resolution: '1080p',
    });
    expect(calls.map((call) => call.path)).toEqual([
      '/openapi/v2/media/upload/binary',
      '/openapi/v2/volc-enhance-generative/video',
      '/openapi/v2/query',
      '/openapi/v2/query',
    ]);
    expect(calls[0]?.uploadBytes).toBeGreaterThan(0);
    expect(calls[1]?.body).toEqual({
      videoUrl: `${origin}/uploaded-input.mp4`,
      resolution: '1080p',
    });
    expect(calls[3]?.body).toEqual({ taskId: 'video-enhance-task-1' });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      }),
    );
  }
});

test('rejects unsupported RunningHUB enhancement hosts', async ({ page }) => {
  const result = await page.request.post('/api/video-enhance', {
    data: {
      baseUrl: 'https://example.com',
      apiKey: 'key',
      sourceUrl: 'https://example.com/source.mp4',
      version: 'generative',
      resolution: '1080p',
    },
  });
  expect(result.status()).toBe(502);
  expect(await result.json()).toMatchObject({
    error: expect.stringContaining('视频画质增强仅支持'),
  });
});

test('polls a direct KWJM enhancement task', async ({ page }) => {
  const requests: Array<{
    method?: string;
    url?: string;
    body?: Record<string, unknown>;
    authorization?: string;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const address = server.address();
    if (!address || typeof address === 'string') {
      response.writeHead(500);
      response.end();
      return;
    }
    const origin = `http://127.0.0.1:${address.port}`;
    let body: Record<string, unknown> = {};
    if (request.method === 'POST') {
      try {
        body = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        ) as Record<string, unknown>;
      } catch {
        body = {};
      }
    }
    requests.push({
      method: request.method,
      url: request.url,
      body,
      authorization: request.headers.authorization,
    });
    response.setHeader('content-type', 'application/json');
    if (
      request.method === 'POST' &&
      request.url === '/v3/tools/enhance-video-generative'
    ) {
      response.end(JSON.stringify({ data: { task_id: 'kwjm-task-1' } }));
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/api/v1/tasks/kwjm-task-1'
    ) {
      response.end(
        JSON.stringify({
          data: {
            status: 'succeeded',
            result: { video_url: `${origin}/enhanced.mp4` },
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock KWJM server failed to start');
    }
    const origin = `http://127.0.0.1:${address.port}`;
    const sourceUrl = `data:video/mp4;base64,${Buffer.from(
      'kwjm-local-video',
    ).toString('base64')}`;
    const result = await page.request.post('/api/video-enhance', {
      data: {
        baseUrl: origin,
        apiKey: 'kwjm-test-key',
        sourceUrl,
        modelName: 'doubao-video-enhance',
        version: 'generative',
        resolution: '1080p',
        provider: 'kwjm',
      },
    });
    const payload = await result.json();
    expect(result.status(), JSON.stringify(payload)).toBe(200);
    expect(payload).toMatchObject({
      taskId: 'kwjm-task-1',
      outputUrl: `${origin}/enhanced.mp4`,
      provider: 'kwjm',
    });
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: '/v3/tools/enhance-video-generative',
      body: {
        model: 'doubao-video-enhance',
        video_url: sourceUrl,
        resolution: '1080p',
      },
      authorization: 'Bearer kwjm-test-key',
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      }),
    );
  }
});

test('uploads and polls an enterprise RH Upscale multipart task', async ({
  page,
}) => {
  const requests: Array<{
    method?: string;
    url?: string;
    rawBody?: string;
    authorization?: string;
  }> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const address = server.address();
    if (!address || typeof address === 'string') {
      response.writeHead(500);
      response.end();
      return;
    }
    const origin = `http://127.0.0.1:${address.port}`;
    requests.push({
      method: request.method,
      url: request.url,
      rawBody: Buffer.concat(chunks).toString('latin1'),
      authorization: request.headers.authorization,
    });
    response.setHeader('content-type', 'application/json');
    if (request.method === 'POST' && request.url === '/v1/videos') {
      response.end(JSON.stringify({ id: 'rh-upscale-task-1' }));
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/v1/videos/rh-upscale-task-1'
    ) {
      response.end(
        JSON.stringify({
          status: 'completed',
          data: {
            outputs: [{ url: `${origin}/rh-enhanced.mp4` }],
          },
        }),
      );
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock RH Upscale server failed to start');
    }
    const origin = `http://127.0.0.1:${address.port}`;
    const result = await page.request.post('/api/video-enhance', {
      data: {
        baseUrl: origin,
        apiKey: 'rh-upscale-test-key',
        sourceUrl: `data:video/mp4;base64,${Buffer.from(
          'rh-upscale-video',
        ).toString('base64')}`,
        modelName: 'rhart-video/rh-upscale/enhance-frame',
        provider: 'rh-upscale',
        durationSec: 12.3,
        rhUpscaleModel: 'high',
        outputFps: '2x',
        version: 'generative',
        resolution: '1080p',
      },
    });
    const payload = await result.json();
    expect(result.status(), JSON.stringify(payload)).toBe(200);
    expect(payload).toMatchObject({
      taskId: 'rh-upscale-task-1',
      outputUrl: `${origin}/rh-enhanced.mp4`,
      provider: 'rh-upscale',
    });
    expect(requests[0]).toMatchObject({
      method: 'POST',
      url: '/v1/videos',
      authorization: 'Bearer rh-upscale-test-key',
    });
    expect(requests[0]?.rawBody).toContain(
      'rhart-video/rh-upscale/enhance-frame',
    );
    expect(requests[0]?.rawBody).toContain('name="seconds"');
    expect(requests[0]?.rawBody).toContain('13');
    expect(requests[0]?.rawBody).toContain('upscale_model');
    expect(requests[0]?.rawBody).toContain('high');
    expect(requests[0]?.rawBody).toContain('outputFps');
    expect(requests[1]).toMatchObject({
      method: 'GET',
      url: '/v1/videos/rh-upscale-task-1',
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      }),
    );
  }
});

test('runs the canvas HD action against a connected video asset', async ({
  page,
}) => {
  const fixture = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/depth-sequence.webm',
  );
  const fixtureDataUrl = `data:video/webm;base64,${fixture.toString('base64')}`;
  let enhancementRequest: Record<string, unknown> | null = null;
  await page.addInitScript(() => {
    localStorage.setItem('uw-next-splash-shown', '1');
    localStorage.setItem(
      'uw-next-workflow-app-domain',
      JSON.stringify({
        state: {
          runningHubWorkflowConfig: {
            activeSite: 'ai',
            sites: {
              cn: { apiKeys: [] },
              ai: {
                apiKeys: [
                  {
                    id: 'runninghub-e2e-key',
                    key: 'runninghub-e2e-secret',
                    label: 'E2E',
                    color: 'violet',
                  },
                ],
                activeKeyId: 'runninghub-e2e-key',
              },
            },
          },
        },
        version: 2,
      }),
    );
  });
  await page.route('**/api/video-enhance', async (route) => {
    enhancementRequest = route.request().postDataJSON() as Record<
      string,
      unknown
    >;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        taskId: 'canvas-video-enhance-task',
        outputUrl: 'https://assets.example/enhanced-video.webm',
        fileformat: 'webm',
        apiBaseUrl: 'https://www.runninghub.ai',
        version: 'generative',
        resolution: '1080p',
      }),
    });
  });
  await page.route('**/api/generation/task', async (route) => {
    const body = route.request().postDataJSON() as { action?: string };
    if (body.action === 'download') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ dataUrl: fixtureDataUrl }),
      });
      return;
    }
    await route.continue();
  });
  await page.goto('/canvas', { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible();
  const surfaceBounds = await surface.boundingBox();
  if (!surfaceBounds) throw new Error('Canvas surface disappeared');

  await page.mouse.dblclick(surfaceBounds.x + 260, surfaceBounds.y + 180);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const inputNode = page.locator('[data-canvas-node-id]').last();
  await inputNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/depth-sequence.webm',
  );
  await expect(inputNode.locator('video')).toBeVisible({ timeout: 15_000 });
  const inputNodeId = await inputNode.getAttribute('data-canvas-node-id');
  if (!inputNodeId) throw new Error('Video input node ID is missing');

  await page.mouse.dblclick(surfaceBounds.x + 700, surfaceBounds.y + 360);
  await page.getByRole('button', { name: '视频生成', exact: true }).click();
  const outputNode = page.locator('[data-canvas-node-id]').last();
  const outputNodeId = await outputNode.getAttribute('data-canvas-node-id');
  if (!outputNodeId) throw new Error('Video generation node ID is missing');
  await page
    .locator(`[data-canvas-node-id="${inputNodeId}"]`)
    .locator('[data-node-port-type="output"]')
    .click({ force: true });
  await outputNode
    .locator('[data-node-port-type="input"]')
    .click({ force: true });

  await outputNode.hover();
  const actionDock = outputNode.locator('[data-canvas-action-dock]');
  await expect(actionDock).toHaveCSS('opacity', '1');
  await actionDock.getByRole('button', { name: '视频画质增强' }).click();
  await expect(
    outputNode.getByText(/视频生成-enhanced-\d+\.webm/),
  ).toBeVisible({ timeout: 20_000 });
  await expect(outputNode.locator('video')).toBeVisible({ timeout: 15_000 });
  expect(enhancementRequest).toMatchObject({
    baseUrl: 'https://www.runninghub.ai',
    apiKey: 'runninghub-e2e-secret',
    version: 'generative',
    resolution: '1080p',
  });
  const capturedEnhancement = enhancementRequest as Record<
    string,
    unknown
  > | null;
  expect(String(capturedEnhancement?.sourceUrl)).toMatch(/^data:video\/webm/);
});
