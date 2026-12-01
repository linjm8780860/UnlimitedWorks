import { expect, test, type Page } from '@playwright/test';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test('executes a pending Canvas tool through the desktop host when Canvas is closed', async ({
  page,
}) => {
  let providerRequests = 0;
  await page.route('**/api/chat', async (route) => {
    providerRequests += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'browser route should not be used' }),
    });
  });
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __desktopCanvasToolCalls?: string[];
      __desktopCanvasToolRequests?: Array<Record<string, unknown>>;
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const calls: string[] = [];
    const toolRequests: Array<Record<string, unknown>> = [];
    let resultsSubmitted = false;
    desktopWindow.__desktopCanvasToolCalls = calls;
    desktopWindow.__desktopCanvasToolRequests = toolRequests;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        if (command === 'chat:probe-jobs') {
          return {
            available: true,
            supportsTools: true,
            version: 'dsh-canvas-tools-1',
          };
        }
        if (command === 'chat:get-job') {
          if (resultsSubmitted) {
            return {
              jobId: 'host-canvas-tool-job',
              status: 'completed',
              content: 'host-native-canvas-ok',
            };
          }
          return {
            jobId: 'host-canvas-tool-job',
            status: 'running',
            pendingToolCalls: [
              {
                id: 'host-native-tool-call',
                type: 'function',
                function: {
                  name: 'create_text_node',
                  arguments: JSON.stringify({
                    title: 'Host Native Node',
                    content: 'Created without an open Canvas tab.',
                    x: 320,
                    y: 220,
                  }),
                },
              },
            ],
          };
        }
        if (command === 'canvas:execute-tool') {
          toolRequests.push(args ?? {});
          return {
            ok: true,
            result: {
              ok: true,
              nodeId: 'host-native-node',
            },
            executionId: 'canvas-tool-execution-1',
            durationMs: 18,
          };
        }
        if (command === 'chat:submit-job-tool-results') {
          const results = args?.results;
          if (!Array.isArray(results) || results.length !== 1) {
            throw new Error('Missing native Canvas tool result');
          }
          resultsSubmitted = true;
          return {
            jobId: 'host-canvas-tool-job',
            status: 'running',
          };
        }
        if (command === 'chat:list-events') {
          return { events: [] };
        }
        if (command === 'chat:append-events') {
          return { ok: true };
        }
        return undefined;
      },
    };
    const now = Date.now();
    localStorage.setItem('uw-next-splash-shown', '1');
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'host-canvas-tool-conversation',
              title: 'Host Canvas Tool',
              projectId: 'host-canvas-project',
              messages: [],
              trajectory: [],
              createdAt: now - 2_000,
              updatedAt: now - 2_000,
            },
          ],
          activeConversationId: 'host-canvas-tool-conversation',
          runs: {
            'host-canvas-tool-run': {
              id: 'host-canvas-tool-run',
              conversationId: 'host-canvas-tool-conversation',
              status: 'running',
              modelName: 'DeepSeek Flash',
              startedAt: now - 1_000,
              nativeJobId: 'host-canvas-tool-job',
              nativeJobProvider: 'desktop',
            },
          },
          selectedModel: 'DeepSeek Flash',
          accessMode: 'full',
          toolApprovalMode: 'auto',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const raw = localStorage.getItem('uw-next-chat-domain');
          const state = JSON.parse(raw ?? '{}').state ?? {};
          return {
            runStatus: state.runs?.['host-canvas-tool-run']?.status,
            message: state.conversations?.[0]?.messages?.at(-1)?.content,
          };
        }),
      { timeout: 30_000 },
    )
    .toEqual({
      runStatus: 'completed',
      message: 'host-native-canvas-ok',
    });

  const desktopState = await page.evaluate(() => ({
    calls:
      (window as typeof window & {
        __desktopCanvasToolCalls?: string[];
      }).__desktopCanvasToolCalls ?? [],
    requests:
      (window as typeof window & {
        __desktopCanvasToolRequests?: Array<Record<string, unknown>>;
      }).__desktopCanvasToolRequests ?? [],
  }));
  expect(desktopState.calls).toEqual(
    expect.arrayContaining([
      'chat:get-job',
      'canvas:execute-tool',
      'chat:submit-job-tool-results',
    ]),
  );
  expect(desktopState.requests).toHaveLength(1);
  expect(desktopState.requests[0]).toMatchObject({
    conversationId: 'host-canvas-tool-conversation',
    projectId: 'host-canvas-project',
    call: {
      id: 'host-native-tool-call',
      type: 'function',
      function: {
        name: 'create_text_node',
      },
    },
  });
  expect(providerRequests).toBe(0);
});
