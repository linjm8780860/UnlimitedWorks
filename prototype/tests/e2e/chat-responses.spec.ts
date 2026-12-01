import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import {
  buildResponsesRequest,
  parseResponsesPayload,
} from '../../src/lib/chat-responses';

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('builds a stored non-streaming Responses background request', () => {
  const request = buildResponsesRequest({
    model: 'gpt-background',
    messages: [{ role: 'user', content: 'Run in background.' }],
    stream: true,
    background: true,
    responsesStore: 'on',
  });
  expect(request).toMatchObject({
    model: 'gpt-background',
    stream: false,
    store: true,
    background: true,
  });
  expect(
    parseResponsesPayload({
      id: 'resp_queued',
      status: 'queued',
      output: [],
    }),
  ).toMatchObject({
    responseId: 'resp_queued',
    backgroundStatus: 'queued',
  });
});

test('submits and retrieves a provider-native background Responses task', async ({
  page,
}) => {
  let submittedBody: Record<string, unknown> = {};
  const upstreamPaths: string[] = [];
  let retrievalCount = 0;
  const server = http.createServer((request, response) => {
    upstreamPaths.push(request.url ?? '');
    if (request.method === 'POST') {
      let raw = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => {
        raw += chunk;
      });
      request.on('end', () => {
        submittedBody = JSON.parse(raw) as Record<string, unknown>;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            id: 'resp_background_1',
            status: 'queued',
            output: [],
          }),
        );
      });
      return;
    }
    retrievalCount += 1;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify(
        retrievalCount < 2
          ? {
              id: 'resp_background_1',
              status: 'in_progress',
              output: [],
            }
          : {
              id: 'resp_background_1',
              status: 'completed',
              output: [
                {
                  type: 'message',
                  role: 'assistant',
                  content: [
                    {
                      type: 'output_text',
                      text: 'background-response-ok',
                    },
                  ],
                },
              ],
              usage: {
                input_tokens: 12,
                output_tokens: 4,
                total_tokens: 16,
              },
            },
      ),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Background Responses mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}/v1`;
    const submitted = await page.request.post('/api/chat', {
      data: {
        baseUrl,
        apiKey: 'background-key',
        model: 'gpt-background',
        apiFormat: 'responses',
        responsesStore: 'on',
        background: true,
        messages: [{ role: 'user', content: 'Run in background.' }],
      },
    });
    expect(await submitted.json()).toMatchObject({
      background: true,
      backgroundStatus: 'queued',
      responseId: 'resp_background_1',
    });
    expect(submittedBody).toMatchObject({
      stream: false,
      store: true,
      background: true,
    });
    const inProgress = await page.request.post('/api/chat', {
      data: {
        action: 'retrieve-background',
        baseUrl,
        apiKey: 'background-key',
        apiFormat: 'responses',
        responseId: 'resp_background_1',
      },
    });
    expect(await inProgress.json()).toMatchObject({
      background: true,
      backgroundStatus: 'in_progress',
      responseId: 'resp_background_1',
    });
    const completed = await page.request.post('/api/chat', {
      data: {
        action: 'retrieve-background',
        baseUrl,
        apiKey: 'background-key',
        apiFormat: 'responses',
        responseId: 'resp_background_1',
      },
    });
    expect(await completed.json()).toMatchObject({
      background: true,
      backgroundStatus: 'completed',
      content: 'background-response-ok',
      responseId: 'resp_background_1',
    });
    expect(upstreamPaths).toEqual([
      '/v1/responses',
      '/v1/responses/resp_background_1',
      '/v1/responses/resp_background_1',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('cancels a provider-native background Responses task through the API proxy', async ({
  page,
}) => {
  let upstreamMethod = '';
  let upstreamPath = '';
  let upstreamAuthorization = '';
  const server = http.createServer((request, response) => {
    upstreamMethod = request.method ?? '';
    upstreamPath = request.url ?? '';
    upstreamAuthorization = request.headers.authorization ?? '';
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(
      JSON.stringify({
        id: 'resp_background_cancel',
        status: 'cancelled',
        output: [],
      }),
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Background Responses cancel mock server failed');
    }
    const cancelled = await page.request.post('/api/chat', {
      data: {
        action: 'cancel-background',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'background-cancel-key',
        apiFormat: 'responses',
        responseId: 'resp_background_cancel',
      },
    });
    expect(cancelled.ok()).toBe(true);
    expect(await cancelled.json()).toEqual({
      background: true,
      backgroundStatus: 'cancelled',
      responseId: 'resp_background_cancel',
    });
    expect(upstreamMethod).toBe('POST');
    expect(upstreamPath).toBe(
      '/v1/responses/resp_background_cancel/cancel',
    );
    expect(upstreamAuthorization).toBe('Bearer background-cancel-key');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('translates chat context into the Responses API protocol', async ({
  page,
}) => {
  let requestedPath = '';
  const requestBodies: Array<Record<string, unknown>> = [];
  const server = http.createServer((request, response) => {
    requestedPath = request.url ?? '';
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
        JSON.stringify({
          id: `resp_protocol_${responseIndex}`,
          status: 'completed',
          output: [
            {
              type: 'message',
              role: 'assistant',
              content: [
                {
                  type: 'output_text',
                  text: 'responses-protocol-ok',
                },
              ],
            },
            {
              type: 'function_call',
              id: 'fc_protocol_1',
              call_id: 'call_protocol_1',
              name: 'create_text_node',
              arguments: '{"content":"created by responses"}',
            },
          ],
          usage: {
            input_tokens: 31,
            output_tokens: 9,
            total_tokens: 40,
            input_tokens_details: { cached_tokens: 7 },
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
      throw new Error('Responses mock server failed');
    }
    await gotoForSpa(page, '/');
    const response = await page.request.post('/api/chat', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'responses-key',
        model: 'gpt-6-astra',
        apiFormat: 'responses',
        messages: [
          { role: 'system', content: 'Follow the canvas rules.' },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Create a node.' },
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
      content: 'responses-protocol-ok',
      toolCalls: [
        {
          id: 'call_protocol_1',
          type: 'function',
          function: {
            name: 'create_text_node',
            arguments: '{"content":"created by responses"}',
          },
        },
      ],
      usage: {
        promptTokens: 31,
        completionTokens: 9,
        totalTokens: 40,
        cachedTokens: 7,
      },
      responseId: 'resp_protocol_1',
    });
    expect(requestedPath).toBe('/v1/responses');
    const firstRequestBody = requestBodies[0];
    expect(firstRequestBody).toMatchObject({
      model: 'gpt-6-astra',
      stream: false,
      store: false,
      instructions: 'Follow the canvas rules.',
      tool_choice: 'auto',
      tools: [
        {
          type: 'function',
          name: 'create_text_node',
          description: 'Create a canvas node.',
          strict: false,
        },
      ],
    });
    expect(firstRequestBody.input).toEqual(
      expect.arrayContaining([
        {
          role: 'user',
          content: [
            { type: 'input_text', text: 'Create a node.' },
            {
              type: 'input_image',
              image_url: 'data:image/png;base64,AA==',
            },
          ],
        },
        {
          type: 'function_call',
          call_id: 'call_previous',
          name: 'create_text_node',
          arguments: '{"content":"previous"}',
        },
        {
          type: 'function_call_output',
          call_id: 'call_previous',
          output: '{"ok":true}',
        },
      ]),
    );

    const continuation = await page.request.post('/api/chat', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'responses-key',
        model: 'gpt-6-astra',
        apiFormat: 'responses',
        responsesStore: 'auto',
        previousResponseId: 'resp_protocol_1',
        messages: [
          { role: 'system', content: 'Follow the canvas rules.' },
          {
            role: 'user',
            content: 'Continue with the previous response.',
          },
        ],
      },
    });
    expect(continuation.ok()).toBe(true);
    expect(await continuation.json()).toMatchObject({
      content: 'responses-protocol-ok',
      responseId: 'resp_protocol_2',
    });
    expect(requestBodies[1]).toMatchObject({
      model: 'gpt-6-astra',
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: 'Continue with the previous response.',
            },
          ],
        },
      ],
      stream: false,
      store: true,
      previous_response_id: 'resp_protocol_1',
    });
    expect(requestBodies[1]).not.toHaveProperty('instructions');

    const stateless = await page.request.post('/api/chat', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'responses-key',
        model: 'gpt-6-astra',
        apiFormat: 'responses',
        responsesStore: 'off',
        previousResponseId: 'resp_protocol_2',
        messages: [
          { role: 'system', content: 'Keep Responses stateless.' },
          { role: 'user', content: 'Start a stateless request.' },
        ],
      },
    });
    expect(stateless.ok()).toBe(true);
    expect(await stateless.json()).toMatchObject({
      content: 'responses-protocol-ok',
      responseId: 'resp_protocol_3',
    });
    expect(requestBodies[2]).toMatchObject({
      store: false,
      instructions: 'Keep Responses stateless.',
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: 'Start a stateless request.',
            },
          ],
        },
      ],
    });
    expect(requestBodies[2]).not.toHaveProperty(
      'previous_response_id',
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('uses the selected model protocol in the shared Chat sender', async ({
  page,
}) => {
  const requestBodies: Array<Record<string, unknown>> = [];
  await page.route('**/api/chat', async (route) => {
    requestBodies.push(
      route.request().postDataJSON() as Record<string, unknown>,
    );
    const responseIndex = requestBodies.length;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: `responses-ui-${responseIndex}`,
        toolCalls: [],
        usage: {
          promptTokens: 10,
          completionTokens: 3,
          totalTokens: 13,
          cachedTokens: 0,
        },
        responseId: `resp_ui_${responseIndex}`,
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
              baseUrl: 'https://responses.example.test/v1',
              apiKey: 'responses-ui-key',
            },
          },
        },
        version: 2,
      }),
    );
    if (!localStorage.getItem('uw-next-chat-domain')) {
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            selectedModel: 'DeepSeek Flash',
          },
          version: 2,
        }),
      );
    }
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: 'responses-project',
          projects: [
            {
              id: 'responses-project',
              name: 'Responses Project',
              path: '~/UnlimitedWorks/Responses Project',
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
    .fill('验证 Responses 协议');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('responses-ui-1', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(requestBodies[0]).toMatchObject({
    model: 'deepseek-flash',
    apiFormat: 'responses',
    responsesStore: 'auto',
  });
  expect(requestBodies[0]).not.toHaveProperty('previousResponseId');

  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('继续验证 Responses 续接');
  await expect(page.getByLabel('发送')).toBeEnabled();
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('responses-ui-2', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(requestBodies[1]).toMatchObject({
    model: 'deepseek-flash',
    apiFormat: 'responses',
    previousResponseId: 'resp_ui_1',
    responsesStore: 'auto',
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const conversations =
          JSON.parse(raw ?? '{}').state?.conversations ?? [];
        return conversations[0];
      }),
    )
    .toMatchObject({
      lastResponseId: 'resp_ui_2',
    });
});

test('polls a provider-native background response from the shared Chat sender', async ({
  page,
}) => {
  const requestBodies: Array<Record<string, unknown>> = [];
  let retrievalCount = 0;
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    requestBodies.push(body);
    if (body.action === 'retrieve-background') {
      retrievalCount += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          retrievalCount < 2
            ? {
                background: true,
                backgroundStatus: 'in_progress',
                responseId: 'resp_background_ui',
              }
            : {
                background: true,
                backgroundStatus: 'completed',
                content: 'background-ui-ok',
                toolCalls: [],
                responseId: 'resp_background_ui',
                usage: {
                  promptTokens: 14,
                  completionTokens: 4,
                  totalTokens: 18,
                  cachedTokens: 2,
                },
              },
        ),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        background: true,
        backgroundStatus: 'queued',
        content: '',
        toolCalls: [],
        responseId: 'resp_background_ui',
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
              baseUrl: 'https://responses.example.test/v1',
              apiKey: 'background-ui-key',
            },
          },
          globalBaseUrl: 'https://responses.example.test/v1',
          globalApiKey: 'background-ui-key',
          modelOverrides: {
            'deepseek-flash': {
              url: 'https://responses.example.test/v1',
              key: 'background-ui-key',
              chatApiFormat: 'responses',
              responsesBackground: true,
            },
          },
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: { selectedModel: 'DeepSeek Flash' },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: 'background-ui-project',
          projects: [
            {
              id: 'background-ui-project',
              name: 'Background UI Project',
              path: '~/UnlimitedWorks/Background UI Project',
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
    .fill('Run a provider background response');
  await page.getByLabel('发送').click();
  await expect
    .poll(() => requestBodies.length, { timeout: 10_000 })
    .toBeGreaterThan(0);
  await expect(
    page.getByText('background-ui-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(requestBodies[0]).toMatchObject({
    apiFormat: 'responses',
    background: true,
    stream: false,
  });
  expect(requestBodies[1]).toMatchObject({
    action: 'retrieve-background',
    responseId: 'resp_background_ui',
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs)[0] as Record<string, unknown>;
      }),
    )
    .toMatchObject({
      status: 'completed',
      providerBackground: true,
      providerResponseId: 'resp_background_ui',
      providerResponseStatus: 'completed',
    });
});

test('cancels an active provider-native background response from Chat', async ({
  page,
}) => {
  const requestBodies: Array<Record<string, unknown>> = [];
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    requestBodies.push(body);
    if (body.action === 'retrieve-background') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          background: true,
          backgroundStatus: 'in_progress',
          responseId: 'resp_background_cancel_ui',
        }),
      });
      return;
    }
    if (body.action === 'cancel-background') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          background: true,
          backgroundStatus: 'cancelled',
          responseId: 'resp_background_cancel_ui',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        background: true,
        backgroundStatus: 'queued',
        content: '',
        toolCalls: [],
        responseId: 'resp_background_cancel_ui',
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          modelOverrides: {
            'deepseek-flash': {
              url: 'https://responses.example.test/v1',
              key: 'background-cancel-ui-key',
              chatApiFormat: 'responses',
              responsesBackground: true,
            },
          },
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: { selectedModel: 'DeepSeek Flash' },
        version: 2,
      }),
    );
    const now = Date.now();
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedProjectId: 'background-cancel-project',
          selectedWorkspaceId: 'background-cancel-project',
          projects: [
            {
              id: 'background-cancel-project',
              name: 'Background Cancel Project',
              path: '~/UnlimitedWorks/Background Cancel Project',
              createdAt: now,
              updatedAt: now,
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
    .fill('Cancel a provider background response');
  await page.getByLabel('发送').click();
  await expect
    .poll(
      () =>
        requestBodies.some(
          (body) => body.action === 'retrieve-background',
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
  await page.getByLabel('停止生成').click();
  await expect
    .poll(
      () =>
        requestBodies.find(
          (body) => body.action === 'cancel-background',
        ),
      { timeout: 10_000 },
    )
    .toMatchObject({
      action: 'cancel-background',
      responseId: 'resp_background_cancel_ui',
    });
  await expect(
    page.getByText('已停止生成。', { exact: true }).first(),
  ).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs)[0] as Record<string, unknown>;
      }),
    )
    .toMatchObject({
      status: 'cancelled',
      providerBackground: true,
      providerResponseId: 'resp_background_cancel_ui',
    });
});

test('recovers a provider-native background response after reload', async ({
  page,
}) => {
  let retrievalBody: Record<string, unknown> = {};
  await page.route('**/api/chat', async (route) => {
    retrievalBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        background: true,
        backgroundStatus: 'completed',
        content: 'background-recovered-after-reload',
        toolCalls: [],
        responseId: 'resp_background_reload',
        usage: {
          promptTokens: 20,
          completionTokens: 5,
          totalTokens: 25,
          cachedTokens: 0,
        },
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          modelOverrides: {
            'deepseek-flash': {
              url: 'https://responses.example.test/v1',
              key: 'background-reload-key',
              chatApiFormat: 'responses',
              responsesBackground: true,
            },
          },
        },
        version: 2,
      }),
    );
    const now = Date.now();
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          selectedModel: 'DeepSeek Flash',
          activeConversationId: 'conversation-background-reload',
          conversations: [
            {
              id: 'conversation-background-reload',
              title: 'Background reload',
              messages: [
                {
                  id: 'message-background-user',
                  role: 'user',
                  content: 'Run in background and recover me.',
                  createdAt: now,
                },
              ],
              createdAt: now,
              updatedAt: now,
            },
          ],
          runs: {
            'run-background-reload': {
              id: 'run-background-reload',
              conversationId: 'conversation-background-reload',
              status: 'running',
              modelName: 'deepseek-flash',
              startedAt: now,
              providerBackground: true,
              providerResponseId: 'resp_background_reload',
              providerResponseStatus: 'in_progress',
            },
          },
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        return JSON.parse(raw ?? '{}').state?.runs?.[
          'run-background-reload'
        ];
      }),
    )
    .toMatchObject({
      status: 'completed',
      providerBackground: true,
      providerResponseId: 'resp_background_reload',
    });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const conversations =
          JSON.parse(raw ?? '{}').state?.conversations ?? [];
        return conversations[0]?.messages?.at(-1)?.content;
      }),
    )
    .toBe('background-recovered-after-reload');
  expect(retrievalBody).toMatchObject({
    action: 'retrieve-background',
    responseId: 'resp_background_reload',
  });
});

test('continues a Responses tool round with the previous response id', async ({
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
                id: 'resp_round_1',
                status: 'completed',
                output: [
                  {
                    type: 'function_call',
                    id: 'fc_round_1',
                    call_id: 'call_round_1',
                    name: 'create_text_node',
                    arguments: JSON.stringify({
                      title: 'Responses Tool Node',
                      content: 'Created during a Responses tool round.',
                    }),
                  },
                ],
                usage: {
                  input_tokens: 20,
                  output_tokens: 4,
                  total_tokens: 24,
                },
              }
            : {
                id: 'resp_round_2',
                status: 'completed',
                output: [
                  {
                    type: 'message',
                    role: 'assistant',
                    content: [
                      {
                        type: 'output_text',
                        text: 'responses-tool-round-ok',
                      },
                    ],
                  },
                ],
                usage: {
                  input_tokens: 28,
                  output_tokens: 6,
                  total_tokens: 34,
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
      throw new Error('Responses tool-round server failed');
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
                apiKey: 'responses-tool-key',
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
            accessMode: 'full',
            toolApprovalMode: 'auto',
            selectedModel: 'DeepSeek Flash',
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: 'responses-tool-project',
            projects: [
              {
                id: 'responses-tool-project',
                name: 'Responses Tool Project',
                path: '~/UnlimitedWorks/Responses Tool Project',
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
      .fill('Run a Responses tool round');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('responses-tool-round-ok', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText('Responses Tool Node', { exact: true }),
    ).toBeVisible();
    expect(requestBodies).toHaveLength(2);
    expect(requestBodies[0]).toMatchObject({
      model: 'deepseek-flash',
      store: false,
    });
    expect(requestBodies[0]).not.toHaveProperty(
      'previous_response_id',
    );
    expect(requestBodies[1]).toMatchObject({
      model: 'deepseek-flash',
      store: true,
      previous_response_id: 'resp_round_1',
      input: [
        {
          type: 'function_call_output',
          call_id: 'call_round_1',
          output: expect.stringContaining('Responses Tool Node'),
        },
      ],
    });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const raw = localStorage.getItem('uw-next-chat-domain');
          const conversations =
            JSON.parse(raw ?? '{}').state?.conversations ?? [];
          return conversations[0];
        }),
      )
      .toMatchObject({
        lastResponseId: 'resp_round_2',
      });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
