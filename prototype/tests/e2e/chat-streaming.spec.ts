import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { parseChatStream } from '../../src/lib/chat-stream-parser';

function streamFrom(chunks: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('parses Chat Completions stream text, tools, usage, and response id', async () => {
  const deltas: string[] = [];
  const result = await parseChatStream(
    'chat-completions',
    streamFrom([
      'data: {"id":"chat_stream_1","choices":[{"delta":{"content":"stream "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"ok","tool_calls":[{"index":0,"id":"call_1","function":{"name":"create_text_node","arguments":"{\\"content\\":"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"node\\"}"}}]}}]}\n',
      '\ndata: {"choices":[],"usage":{"prompt_tokens":11,"completion_tokens":4,"total_tokens":15}}\n\n',
      'data: [DONE]\n\n',
    ]),
    (delta) => deltas.push(delta),
  );
  expect(deltas).toEqual(['stream ', 'ok']);
  expect(result).toEqual({
    content: 'stream ok',
    toolCalls: [
      {
        id: 'call_1',
        type: 'function',
        function: {
          name: 'create_text_node',
          arguments: '{"content":"node"}',
        },
      },
    ],
    usage: {
      promptTokens: 11,
      completionTokens: 4,
      totalTokens: 15,
      cachedTokens: 0,
    },
    responseId: 'chat_stream_1',
  });
});

test('parses Responses stream text, function calls, and completed usage', async () => {
  const deltas: string[] = [];
  const result = await parseChatStream(
    'responses',
    streamFrom([
      'data: {"type":"response.output_item.added","item":{"id":"fc_1","type":"function_call","call_id":"call_1","name":"create_text_node","arguments":""}}\n\n',
      'data: {"type":"response.function_call_arguments.delta","item_id":"fc_1","delta":"{\\"content\\":\\"node\\"}"}\n\n',
      'data: {"type":"response.output_text.delta","delta":"responses"}\n\n',
      'data: {"type":"response.output_text.delta","delta":" stream"}\n\n',
      'data: {"type":"response.completed","response":{"id":"resp_stream_1","output":[{"type":"message","content":[{"type":"output_text","text":"responses stream"}]},{"type":"function_call","call_id":"call_1","name":"create_text_node","arguments":"{\\"content\\":\\"node\\"}"}],"usage":{"input_tokens":20,"output_tokens":5,"total_tokens":25}}}\n\n',
    ]),
    (delta) => deltas.push(delta),
  );
  expect(deltas).toEqual(['responses', ' stream']);
  expect(result).toEqual({
    content: 'responses stream',
    toolCalls: [
      {
        id: 'call_1',
        type: 'function',
        function: {
          name: 'create_text_node',
          arguments: '{"content":"node"}',
        },
      },
    ],
    usage: {
      promptTokens: 20,
      completionTokens: 5,
      totalTokens: 25,
      cachedTokens: 0,
    },
    responseId: 'resp_stream_1',
  });
});

test('parses Gemini stream text, function calls, and usage', async () => {
  const deltas: string[] = [];
  const result = await parseChatStream(
    'gemini',
    streamFrom([
      'data: {"responseId":"gemini_stream_1","candidates":[{"content":{"parts":[{"text":"gemini"}]}}]}\n\n',
      'data: {"candidates":[{"content":{"parts":[{"text":" stream"},{"functionCall":{"name":"create_text_node","args":{"content":"node"}}}]}}]}\n\n',
      'data: {"usageMetadata":{"promptTokenCount":14,"candidatesTokenCount":3,"totalTokenCount":17}}\n\n',
    ]),
    (delta) => deltas.push(delta),
  );
  expect(deltas).toEqual(['gemini', ' stream']);
  expect(result).toMatchObject({
    content: 'gemini stream',
    toolCalls: [
      {
        id: 'gemini_stream_1-call-1',
        type: 'function',
        function: {
          name: 'create_text_node',
          arguments: '{"content":"node"}',
        },
      },
    ],
    usage: {
      promptTokens: 14,
      completionTokens: 3,
      totalTokens: 17,
    },
    responseId: 'gemini_stream_1',
  });
});

test('parses Anthropic Messages stream text, tool use, and usage', async () => {
  const deltas: string[] = [];
  const result = await parseChatStream(
    'anthropic-messages',
    streamFrom([
      'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_stream_1","type":"message","role":"assistant","content":[],"usage":{"input_tokens":16,"output_tokens":0,"cache_read_input_tokens":3}}}\n\n',
      'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"anthropic"}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" stream"}}\n\n',
      'event: content_block_start\ndata: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_stream_1","name":"create_text_node","input":{}}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\\"content\\":\\"node\\"}"}}\n\n',
      'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":4}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ]),
    (delta) => deltas.push(delta),
  );
  expect(deltas).toEqual(['anthropic', ' stream']);
  expect(result).toEqual({
    content: 'anthropic stream',
    toolCalls: [
      {
        id: 'toolu_stream_1',
        type: 'function',
        function: {
          name: 'create_text_node',
          arguments: '{"content":"node"}',
        },
      },
    ],
    usage: {
      promptTokens: 16,
      completionTokens: 4,
      totalTokens: 20,
      cachedTokens: 3,
    },
    responseId: 'msg_stream_1',
  });
});

test('renders Chat Completions text incrementally before the stream closes', async ({
  page,
}) => {
  let requestBody: Record<string, unknown> | null = null;
  let streamClosed = false;
  const server = http.createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      requestBody = JSON.parse(raw) as Record<string, unknown>;
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      });
      response.write(
        'data: {"id":"chat_ui_stream","choices":[{"delta":{"content":"stream-start "}}]}\n\n',
      );
      setTimeout(() => {
        if (response.destroyed || response.writableEnded) return;
        response.write(
          'data: {"choices":[{"delta":{"content":"stream-end"}}],"usage":{"prompt_tokens":8,"completion_tokens":2,"total_tokens":10}}\n\n',
        );
        streamClosed = true;
        response.end('data: [DONE]\n\n');
      }, 4_000);
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Streaming mock server failed');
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
                apiKey: 'stream-key',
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
            selectedWorkspaceId: 'stream-project',
            projects: [
              {
                id: 'stream-project',
                name: 'Stream Project',
                path: '~/UnlimitedWorks/Stream Project',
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
      .fill('Verify streaming output');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText(/stream-start/),
    ).toBeVisible({ timeout: 8_000 });
    expect(streamClosed).toBe(false);
    await expect(
      page.getByText('stream-start stream-end', { exact: true }),
    ).toBeVisible({ timeout: 10_000 });
    expect(requestBody).toMatchObject({
      model: 'gpt-5.5',
      stream: true,
    });
    const completedRun = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
      return Object.values(runs).find(
        (run) => (run as { status?: string }).status === 'completed',
      );
    });
    expect(completedRun).toMatchObject({
      status: 'completed',
      providerResponseId: 'chat_ui_stream',
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('proxies Responses and Gemini streaming endpoints without buffering protocol', async ({
  page,
}) => {
  const requests: Array<{
    path: string;
    body: Record<string, unknown>;
  }> = [];
  const server = http.createServer((request, response) => {
    let raw = '';
    request.setEncoding('utf8');
    request.on('data', (chunk) => {
      raw += chunk;
    });
    request.on('end', () => {
      requests.push({
        path: request.url ?? '',
        body: JSON.parse(raw) as Record<string, unknown>,
      });
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      });
      response.end('data: {"type":"response.output_text.delta","delta":"ok"}\n\n');
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Streaming protocol proxy server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await gotoForSpa(page, '/');

    const responses = await page.request.post('/api/chat', {
      data: {
        baseUrl,
        apiKey: 'responses-stream-key',
        model: 'gpt-6-astra',
        apiFormat: 'responses',
        stream: true,
        messages: [{ role: 'user', content: 'stream responses' }],
      },
    });
    expect(responses.ok()).toBe(true);
    expect(responses.headers()['content-type']).toContain(
      'text/event-stream',
    );
    expect(await responses.text()).toContain(
      'response.output_text.delta',
    );
    expect(requests[0]).toMatchObject({
      path: '/v1/responses',
      body: {
        model: 'gpt-6-astra',
        stream: true,
        store: false,
      },
    });

    const gemini = await page.request.post('/api/chat', {
      data: {
        baseUrl,
        apiKey: 'gemini-stream-key',
        model: 'gemini-3.1-pro-preview',
        apiFormat: 'gemini',
        stream: true,
        messages: [{ role: 'user', content: 'stream gemini' }],
      },
    });
    expect(gemini.ok()).toBe(true);
    expect(gemini.headers()['content-type']).toContain(
      'text/event-stream',
    );
    expect(await gemini.text()).toContain(
      'response.output_text.delta',
    );
    expect(requests[1]?.path).toBe(
      '/v1beta/models/gemini-3.1-pro-preview:streamGenerateContent?alt=sse&key=gemini-stream-key',
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
