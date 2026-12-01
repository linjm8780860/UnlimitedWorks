import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import {
  normalizeAnthropicEndpoint,
  resolveChatApiFormat,
} from '../../src/lib/api';

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('translates chat context into native Anthropic Messages', async ({
  page,
}) => {
  let requestedUrl = '';
  let requestBody: Record<string, unknown> | null = null;
  let apiKeyHeader = '';
  let versionHeader = '';
  let authorizationHeader: string | undefined;
  const server = http.createServer((request, response) => {
    requestedUrl = request.url ?? '';
    apiKeyHeader =
      typeof request.headers['x-api-key'] === 'string'
        ? request.headers['x-api-key']
        : '';
    versionHeader =
      typeof request.headers['anthropic-version'] === 'string'
        ? request.headers['anthropic-version']
        : '';
    authorizationHeader = request.headers.authorization;
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      requestBody = JSON.parse(raw) as Record<string, unknown>;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          id: 'msg_anthropic_1',
          type: 'message',
          role: 'assistant',
          content: [
            { type: 'text', text: 'anthropic-native-ok' },
            {
              type: 'tool_use',
              id: 'toolu_anthropic_1',
              name: 'create_text_node',
              input: { content: 'created by anthropic' },
            },
          ],
          usage: {
            input_tokens: 26,
            output_tokens: 8,
            cache_read_input_tokens: 4,
          },
        }),
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Anthropic mock server failed');
    }
    await gotoForSpa(page, '/');
    const response = await page.request.post('/api/chat', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'anthropic-key',
        model: 'claude-sonnet-4-6',
        apiFormat: 'anthropic-messages',
        maxOutputTokens: 2048,
        messages: [
          {
            role: 'system',
            content: 'Follow Anthropic system rules.',
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Analyze this image.' },
              {
                type: 'image_url',
                image_url: {
                  url: 'data:image/png;base64,AA==',
                },
              },
            ],
          },
          {
            role: 'assistant',
            content: '',
            tool_calls: [
              {
                id: 'toolu_previous',
                type: 'function',
                function: {
                  name: 'create_text_node',
                  arguments: '{"content":"previous"}',
                },
              },
            ],
          },
          {
            role: 'tool',
            tool_call_id: 'toolu_previous',
            content: '{"ok":true}',
          },
        ],
        tools: [
          {
            type: 'function',
            function: {
              name: 'create_text_node',
              description: 'Create a canvas node.',
              parameters: {
                type: 'object',
                properties: {
                  content: { type: 'string' },
                },
                required: ['content'],
              },
            },
          },
        ],
      },
    });
    expect(response.ok()).toBe(true);
    expect(await response.json()).toEqual({
      content: 'anthropic-native-ok',
      toolCalls: [
        {
          id: 'toolu_anthropic_1',
          type: 'function',
          function: {
            name: 'create_text_node',
            arguments: '{"content":"created by anthropic"}',
          },
        },
      ],
      usage: {
        promptTokens: 26,
        completionTokens: 8,
        totalTokens: 34,
        cachedTokens: 4,
      },
      responseId: 'msg_anthropic_1',
    });
    expect(requestedUrl).toBe('/v1/messages');
    expect(apiKeyHeader).toBe('anthropic-key');
    expect(versionHeader).toBe('2023-06-01');
    expect(authorizationHeader).toBeUndefined();
    expect(requestBody).toMatchObject({
      model: 'claude-sonnet-4-6',
      max_tokens: 2048,
      system: 'Follow Anthropic system rules.',
      temperature: 0.7,
      tools: [
        {
          name: 'create_text_node',
          description: 'Create a canvas node.',
          input_schema: {
            type: 'object',
            properties: {
              content: { type: 'string' },
            },
            required: ['content'],
          },
        },
      ],
      tool_choice: { type: 'auto' },
    });
    expect(
      (requestBody as Record<string, unknown> | null)?.messages,
    ).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Analyze this image.' },
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/png',
              data: 'AA==',
            },
          },
        ],
      },
      {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_previous',
            name: 'create_text_node',
            input: { content: 'previous' },
          },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 'toolu_previous',
            content: '{"ok":true}',
          },
        ],
      },
    ]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('selects Anthropic Messages from host, path, and explicit overrides', () => {
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://api.anthropic.com',
      modelName: 'claude-sonnet-4-6',
    }),
  ).toBe('anthropic-messages');
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://api.deepseek.com/anthropic',
      modelName: 'deepseek-chat',
    }),
  ).toBe('anthropic-messages');
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://api.anthropic.com',
      modelName: 'claude-sonnet-4-6',
      configuredFormat: 'chat-completions',
    }),
  ).toBe('chat-completions');
  expect(
    normalizeAnthropicEndpoint('https://api.anthropic.com'),
  ).toBe('https://api.anthropic.com/v1/messages');
  expect(
    normalizeAnthropicEndpoint('https://gateway.example/anthropic/v1'),
  ).toBe('https://gateway.example/anthropic/v1/messages');
  expect(
    normalizeAnthropicEndpoint(
      'https://gateway.example/anthropic/v1/messages',
    ),
  ).toBe('https://gateway.example/anthropic/v1/messages');
});

test('routes a selected model through Anthropic Messages in production UI', async ({
  page,
}) => {
  let requestBody: Record<string, unknown> | null = null;
  const server = http.createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      requestBody = JSON.parse(raw) as Record<string, unknown>;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          id: 'msg_anthropic_ui_1',
          type: 'message',
          role: 'assistant',
          content: [{ type: 'text', text: 'anthropic-ui-ok' }],
          usage: {
            input_tokens: 12,
            output_tokens: 3,
          },
        }),
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Anthropic UI mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((apiBaseUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: apiBaseUrl,
                apiKey: 'anthropic-ui-key',
              },
            },
            globalBaseUrl: apiBaseUrl,
            globalApiKey: 'anthropic-ui-key',
            modelOverrides: {
              'gpt-5.5': {
                url: apiBaseUrl,
                key: 'anthropic-ui-key',
                modelName: 'claude-sonnet-4-6',
                chatApiFormat: 'anthropic-messages',
              },
            },
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            selectedModel: 'GPT 5.5',
            toolApprovalMode: 'auto',
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: 'anthropic-project',
            projects: [
              {
                id: 'anthropic-project',
                name: 'Anthropic Project',
                path: '~/UnlimitedWorks/Anthropic Project',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              },
            ],
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/');
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('验证 Anthropic 原生协议');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('anthropic-ui-ok', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    expect(requestBody).toMatchObject({
      model: 'claude-sonnet-4-6',
      stream: true,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: expect.stringContaining('验证 Anthropic 原生协议'),
            },
          ],
        },
      ],
    });
    expect(requestBody).not.toHaveProperty('prompt_tokens');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('persists Anthropic Messages as a per-model protocol override', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  const modelRow = dialog.locator('[data-api-model-row="gpt-5.5"]');
  await modelRow.getByRole('button', { name: '编辑', exact: true }).click();
  await dialog
    .getByLabel('接口协议')
    .selectOption('anthropic-messages');
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-settings-domain');
        const overrides = JSON.parse(raw ?? '{}').state?.modelOverrides ?? {};
        return Object.values(overrides).some(
          (override) =>
            (override as { chatApiFormat?: string }).chatApiFormat ===
            'anthropic-messages',
        );
      }),
    )
    .toBe(true);
});
