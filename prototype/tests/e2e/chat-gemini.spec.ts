import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { resolveChatApiFormat } from '../../src/lib/api';

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('translates chat context into native Gemini generateContent', async ({
  page,
}) => {
  let requestedUrl = '';
  let requestBody: Record<string, unknown> | null = null;
  let authorizationHeader: string | undefined;
  const server = http.createServer((request, response) => {
    requestedUrl = request.url ?? '';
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
          responseId: 'gemini_response_1',
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { text: 'gemini-native-ok' },
                  {
                    functionCall: {
                      name: 'create_text_node',
                      args: { content: 'created by gemini' },
                    },
                  },
                ],
              },
              finishReason: 'STOP',
            },
          ],
          usageMetadata: {
            promptTokenCount: 25,
            candidatesTokenCount: 7,
            totalTokenCount: 32,
            cachedContentTokenCount: 5,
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
      throw new Error('Gemini mock server failed');
    }
    await gotoForSpa(page, '/');
    const response = await page.request.post('/api/chat', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'gemini-key',
        model: 'gemini-3.1-pro-preview',
        apiFormat: 'gemini',
        messages: [
          { role: 'system', content: 'Follow Gemini system rules.' },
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
                id: 'call_previous',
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
            tool_call_id: 'call_previous',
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
      content: 'gemini-native-ok',
      toolCalls: [
        {
          id: 'gemini_response_1-call-2',
          type: 'function',
          function: {
            name: 'create_text_node',
            arguments: '{"content":"created by gemini"}',
          },
        },
      ],
      usage: {
        promptTokens: 25,
        completionTokens: 7,
        totalTokens: 32,
        cachedTokens: 5,
      },
      responseId: 'gemini_response_1',
    });
    expect(requestedUrl).toBe(
      '/v1beta/models/gemini-3.1-pro-preview:generateContent?key=gemini-key',
    );
    expect(authorizationHeader).toBeUndefined();
    expect(requestBody).toMatchObject({
      systemInstruction: {
        parts: [{ text: 'Follow Gemini system rules.' }],
      },
      generationConfig: {
        temperature: 0.7,
      },
      tools: [
        {
          functionDeclarations: [
            {
              name: 'create_text_node',
              description: 'Create a canvas node.',
            },
          ],
        },
      ],
    });
    const capturedRequestBody =
      requestBody as Record<string, unknown> | null;
    expect(capturedRequestBody?.contents).toEqual(
      expect.arrayContaining([
        {
          role: 'user',
          parts: [
            { text: 'Analyze this image.' },
            {
              inlineData: {
                mimeType: 'image/png',
                data: 'AA==',
              },
            },
          ],
        },
        {
          role: 'model',
          parts: [
            {
              functionCall: {
                name: 'create_text_node',
                args: { content: 'previous' },
              },
            },
          ],
        },
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: 'create_text_node',
                response: { ok: true },
              },
            },
          ],
        },
      ]),
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('selects native Gemini for the official Google endpoint', () => {
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://generativelanguage.googleapis.com',
      modelName: 'gemini-3.1-pro-preview',
    }),
  ).toBe('gemini');
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://proxy.example.test/v1',
      modelName: 'gemini-3.1-pro-preview',
    }),
  ).toBe('chat-completions');
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://proxy.example.test/v1',
      modelName: 'gemini-3.1-pro-preview',
      geminiFormat: 'native',
    }),
  ).toBe('gemini');
  expect(
    resolveChatApiFormat({
      baseUrl: 'https://api.example.test/v1',
      modelName: 'deepseek-flash',
      configuredFormat: 'responses',
    }),
  ).toBe('responses');
});

test('uses native Gemini in the shared Chat sender for Google models', async ({
  page,
}) => {
  let requestBody: Record<string, unknown> | null = null;
  await page.route('**/api/chat', async (route) => {
    requestBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: 'gemini-ui-ok',
        toolCalls: [],
        usage: {
          promptTokens: 9,
          completionTokens: 3,
          totalTokens: 12,
          cachedTokens: 0,
        },
        responseId: 'gemini_ui_1',
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://generativelanguage.googleapis.com',
              apiKey: 'gemini-ui-key',
            },
          },
          globalBaseUrl: 'https://generativelanguage.googleapis.com',
          globalApiKey: 'gemini-ui-key',
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          selectedModel: 'Gemini 3.1 Pro',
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
          selectedWorkspaceId: 'gemini-project',
          projects: [
            {
              id: 'gemini-project',
              name: 'Gemini Project',
              path: '~/UnlimitedWorks/Gemini Project',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('验证 Gemini 原生协议');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('gemini-ui-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(requestBody).toMatchObject({
    apiFormat: 'gemini',
    model: 'gemini-3.1-pro-preview',
    baseUrl: 'https://generativelanguage.googleapis.com',
  });
});

test('continues a native Gemini tool round with function responses', async ({
  page,
}) => {
  const requestBodies: Array<Record<string, unknown>> = [];
  const server = http.createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      const body = JSON.parse(raw) as Record<string, unknown>;
      requestBodies.push(body);
      const responseIndex = requestBodies.length;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify(
          responseIndex === 1
            ? {
                responseId: 'gemini_tool_round_1',
                candidates: [
                  {
                    content: {
                      role: 'model',
                      parts: [
                        {
                          functionCall: {
                            name: 'create_text_node',
                            args: {
                              title: 'Gemini Tool Node',
                              content:
                                'Created during a Gemini tool round.',
                            },
                          },
                        },
                      ],
                    },
                    finishReason: 'STOP',
                  },
                ],
                usageMetadata: {
                  promptTokenCount: 18,
                  candidatesTokenCount: 4,
                  totalTokenCount: 22,
                },
              }
            : {
                responseId: 'gemini_tool_round_2',
                candidates: [
                  {
                    content: {
                      role: 'model',
                      parts: [{ text: 'gemini-tool-round-ok' }],
                    },
                    finishReason: 'STOP',
                  },
                ],
                usageMetadata: {
                  promptTokenCount: 30,
                  candidatesTokenCount: 6,
                  totalTokenCount: 36,
                },
              },
        ),
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Gemini tool-round server failed');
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
                apiKey: 'gemini-tool-key',
              },
            },
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-model-catalog-domain',
        JSON.stringify({
          state: {
            discoveredModels: [],
            customModels: [
              {
                id: 'uw-test-gemini-native',
                provider: 'Gemini Native Test',
                displayName: 'Gemini Native Test',
                modelName: 'gemini-3.1-pro-preview',
                type: 'Chat',
                channelId: 'standard',
                source: 'catalog',
                geminiChatApiFormat: 'native',
              },
            ],
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            accessMode: 'full',
            toolApprovalMode: 'auto',
            selectedModel: 'uw-test-gemini-native',
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: 'gemini-tool-project',
            projects: [
              {
                id: 'gemini-tool-project',
                name: 'Gemini Tool Project',
                path: '~/UnlimitedWorks/Gemini Tool Project',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              },
            ],
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas');
    await page
      .getByRole('button', { name: 'AI 对话', exact: true })
      .click();
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('Run a Gemini tool round');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('gemini-tool-round-ok', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText('Gemini Tool Node', { exact: true }),
    ).toBeVisible();
    expect(requestBodies).toHaveLength(2);
    expect(requestBodies[0]).toMatchObject({
      tools: [
        {
          functionDeclarations: expect.arrayContaining([
            expect.objectContaining({
              name: 'create_text_node',
            }),
          ]),
        },
      ],
    });
    expect(requestBodies[1].contents).toEqual(
      expect.arrayContaining([
        {
          role: 'model',
          parts: [
            {
              functionCall: {
                name: 'create_text_node',
                args: expect.objectContaining({
                  title: 'Gemini Tool Node',
                }),
              },
            },
          ],
        },
        {
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: 'create_text_node',
                response: expect.objectContaining({
                  ok: true,
                }),
              },
            },
          ],
        },
      ]),
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
