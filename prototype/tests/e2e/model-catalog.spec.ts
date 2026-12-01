import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { normalizeProviderModelCatalog } from '../../src/lib/model-catalog-protocol';

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('normalizes OpenAI, Gemini, Anthropic, and Ollama model catalogs', () => {
  expect(
    normalizeProviderModelCatalog(
      {
        data: [
          {
            id: 'remote-analyst',
            name: 'Remote Analyst',
            owned_by: 'provider',
          },
        ],
      },
      'openai',
    ),
  ).toEqual([
    {
      id: 'remote-analyst',
      name: 'Remote Analyst',
      ownedBy: 'provider',
    },
  ]);
  expect(
    normalizeProviderModelCatalog(
      {
        models: [
          {
            name: 'models/gemini-3.1-pro-preview',
            displayName: 'Gemini 3.1 Pro',
          },
        ],
      },
      'gemini',
    ),
  ).toEqual([
    {
      id: 'gemini-3.1-pro-preview',
      name: 'Gemini 3.1 Pro',
    },
  ]);
  expect(
    normalizeProviderModelCatalog(
      {
        data: [
          {
            id: 'claude-opus-4-6',
            display_name: 'Claude Opus 4.6',
            type: 'model',
          },
        ],
      },
      'anthropic',
    ),
  ).toEqual([
    {
      id: 'claude-opus-4-6',
      name: 'Claude Opus 4.6',
    },
  ]);
  expect(
    normalizeProviderModelCatalog(
      {
        models: [
          {
            name: 'qwen3:latest',
            model: 'qwen3:latest',
          },
        ],
      },
      'ollama',
    ),
  ).toEqual([
    {
      id: 'qwen3:latest',
      name: 'qwen3:latest',
    },
  ]);
});

test('uses provider-specific endpoints, auth headers, and schemas', async ({
  page,
}) => {
  const requests: Array<{
    path: string;
    authorization?: string;
    xApiKey?: string;
    anthropicVersion?: string;
  }> = [];
  const server = http.createServer((request, response) => {
    requests.push({
      path: request.url ?? '',
      authorization: request.headers.authorization,
      xApiKey:
        typeof request.headers['x-api-key'] === 'string'
          ? request.headers['x-api-key']
          : undefined,
      anthropicVersion:
        typeof request.headers['anthropic-version'] === 'string'
          ? request.headers['anthropic-version']
          : undefined,
    });
    response.writeHead(200, { 'Content-Type': 'application/json' });
    if (request.url?.startsWith('/v1beta/models')) {
      response.end(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-3.1-pro-preview',
              displayName: 'Gemini 3.1 Pro',
            },
          ],
        }),
      );
      return;
    }
    if (request.url?.startsWith('/v1/models')) {
      response.end(
        JSON.stringify({
          data: [
            {
              id: 'claude-opus-4-6',
              display_name: 'Claude Opus 4.6',
            },
          ],
        }),
      );
      return;
    }
    response.end(
      JSON.stringify({
        models: [
          {
            name: 'qwen3:latest',
            model: 'qwen3:latest',
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Model catalog server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await gotoForSpa(page, '/');

    const gemini = await page.request.post('/api/models', {
      data: {
        baseUrl,
        apiKey: 'gemini-catalog-key',
        providerHint: 'gemini',
      },
    });
    expect(gemini.ok()).toBe(true);
    expect(await gemini.json()).toMatchObject({
      provider: 'gemini',
      models: [
        {
          id: 'gemini-3.1-pro-preview',
          name: 'Gemini 3.1 Pro',
        },
      ],
    });

    const anthropic = await page.request.post('/api/models', {
      data: {
        baseUrl,
        apiKey: 'anthropic-catalog-key',
        providerHint: 'anthropic',
      },
    });
    expect(anthropic.ok()).toBe(true);
    expect(await anthropic.json()).toMatchObject({
      provider: 'anthropic',
      models: [
        {
          id: 'claude-opus-4-6',
          name: 'Claude Opus 4.6',
        },
      ],
    });

    const ollama = await page.request.post('/api/models', {
      data: {
        baseUrl,
        providerHint: 'ollama',
      },
    });
    expect(ollama.ok()).toBe(true);
    expect(await ollama.json()).toMatchObject({
      provider: 'ollama',
      models: [
        {
          id: 'qwen3:latest',
          name: 'qwen3:latest',
        },
      ],
    });

    expect(requests[0]?.path).toBe(
      '/v1beta/models?key=gemini-catalog-key',
    );
    expect(requests[1]).toMatchObject({
      path: '/v1/models',
      xApiKey: 'anthropic-catalog-key',
      anthropicVersion: '2023-06-01',
    });
    expect(requests[2]?.path).toBe('/api/tags');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('prefers a native desktop provider catalog', async ({ page }) => {
  let serverCatalogRequests = 0;
  await page.route('**/api/models', async (route) => {
    serverCatalogRequests += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'desktop catalog should be used' }),
    });
  });
  await page.addInitScript(() => {
    const calls: Array<{
      command: string;
      args?: Record<string, unknown>;
    }> = [];
    (
      window as typeof window & {
        __desktopCatalogCalls?: typeof calls;
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__desktopCatalogCalls = calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push({ command, args });
        if (command === 'models:list-catalog') {
          return {
            supported: true,
            endpoint: 'https://native.example.test/v1',
            provider: 'openai',
            models: [
              {
                id: 'native-catalog-model',
                name: 'Native Catalog Model',
                ownedBy: 'desktop-host',
              },
            ],
          };
        }
        if (command === 'plugin:app|version') return 'native-catalog-host';
        return undefined;
      },
    };
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://native.example.test/v1',
              apiKey: 'native-catalog-key',
            },
          },
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置' }).click();
  await dialog
    .getByRole('button', { name: '编辑', exact: true })
    .first()
    .click();
  await dialog
    .getByRole('button', { name: '同步模型目录' })
    .click();
  await expect(
    dialog.getByText('Native Catalog Model', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(serverCatalogRequests).toBe(0);
  const calls = await page.evaluate(
    () =>
      (window as typeof window & {
        __desktopCatalogCalls?: Array<{
          command: string;
          args?: Record<string, unknown>;
        }>;
      }).__desktopCatalogCalls ?? [],
  );
  expect(calls).toContainEqual({
    command: 'models:list-catalog',
    args: {
      baseUrl: 'https://native.example.test/v1',
      apiKey: 'native-catalog-key',
      providerHint: 'auto',
    },
  });
  expect(
    await page.evaluate(() =>
      localStorage.getItem('uw-next-model-catalog-domain'),
    ),
  ).toContain('native-catalog-model');
});
