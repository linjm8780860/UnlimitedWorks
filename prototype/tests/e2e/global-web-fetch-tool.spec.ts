import { expect, test, type Page } from '@playwright/test';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('uw-global-web-fetch-e2e') === '1') return;
    localStorage.clear();
    localStorage.setItem('uw-next-splash-shown', '1');
    sessionStorage.setItem('uw-global-web-fetch-e2e', '1');
  });
});

test('exposes web_fetch as a read-only tool when a chat prompt contains a URL', async ({
  page,
}) => {
  const chatBodies: Array<{
    tools?: Array<{ function?: { name?: string } }>;
    messages?: Array<{ role?: string; content?: unknown }>;
  }> = [];
  let fetchBody: Record<string, unknown> = {};
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON() as {
      tools?: Array<{ function?: { name?: string } }>;
      messages?: Array<{ role?: string; content?: unknown }>;
    };
    chatBodies.push(body);
    if (chatBodies.length === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: '',
          toolCalls: [
            {
              id: 'global-web-fetch-call',
              type: 'function',
              function: {
                name: 'web_fetch',
                arguments: JSON.stringify({
                  url: 'https://example.com/article',
                  max_chars: 2000,
                }),
              },
            },
          ],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ content: 'web-fetch-global-ok' }),
    });
  });
  await page.route('**/api/plugins/web-fetch', async (route) => {
    fetchBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        url: 'https://example.com/article',
        finalUrl: 'https://example.com/article',
        statusCode: 200,
        contentType: 'text/html',
        text: 'Fetched global article',
        startChar: 0,
        endChar: 21,
        totalChars: 21,
        truncated: false,
        complete: true,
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
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'global-web-fetch-key',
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
          conversations: [],
          activeConversationId: null,
          runs: {},
          selectedModel: 'GPT 5.5',
          accessMode: 'full',
          toolApprovalMode: 'auto',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas');
  await page
    .getByRole('button', { name: 'AI 对话', exact: true })
    .click();
  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('读取 https://example.com/article 并总结');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('web-fetch-global-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  expect(
    chatBodies[0]?.tools?.some(
      (tool) => tool.function?.name === 'web_fetch',
    ),
  ).toBe(true);
  expect(fetchBody).toEqual({
    url: 'https://example.com/article',
    max_chars: 2000,
  });
  const toolMessage = chatBodies[1]?.messages?.find(
    (message) => message.role === 'tool',
  );
  expect(JSON.stringify(toolMessage?.content)).toContain(
    'Fetched global article',
  );
});
