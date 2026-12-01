import { expect, test, type Page } from '@playwright/test';
import { parseWebToolTrajectory } from '@/features/chat/chat-web-tool-trajectory';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('uw-chat-web-trajectory-e2e') === '1') return;
    localStorage.clear();
    localStorage.setItem('uw-next-splash-shown', '1');
    sessionStorage.setItem('uw-chat-web-trajectory-e2e', '1');
  });
});

test('normalizes search and fetch trajectory details', () => {
  expect(
    parseWebToolTrajectory({
      kind: 'tool',
      type: 'tool-completed',
      title: '工具完成 web_search',
      detail: JSON.stringify({
        documents: [
          {
            title: 'Result',
            url: 'https://example.com/result',
            snippets: ['First snippet', 'Second'],
            hostname: 'example.com',
          },
        ],
        truncated: false,
      }),
    }),
  ).toEqual({
    kind: 'search',
    truncated: false,
    sources: [
      {
        title: 'Result',
        url: 'https://example.com/result',
        snippet: 'First snippet Second',
        hostname: 'example.com',
      },
    ],
  });
  expect(
    parseWebToolTrajectory({
      kind: 'tool',
      type: 'tool-completed',
      title: '工具完成 web_fetch',
      detail: JSON.stringify({
        finalUrl: 'https://example.com/article',
        statusCode: 200,
        truncated: true,
        totalChars: 5000,
        nextStartChar: 1000,
      }),
    }),
  ).toEqual({
    kind: 'fetch',
    url: 'https://example.com/article',
    statusCode: 200,
    truncated: true,
    totalChars: 5000,
    nextStartChar: 1000,
  });
});

test('renders specialized web tool cards in the trajectory view', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'web-trajectory-conversation',
              title: 'Web Trajectory',
              messages: [],
              trajectory: [
                {
                  id: 'web-search-event',
                  kind: 'tool',
                  type: 'tool-completed',
                  title: '工具完成 web_search',
                  detail: JSON.stringify({
                    documents: [
                      {
                        title: 'Unlimited Works Reference',
                        url: 'https://example.com/reference',
                        snippets: ['A source from the web search tool.'],
                        hostname: 'example.com',
                      },
                    ],
                    truncated: false,
                  }),
                  status: 'success',
                  createdAt: now - 2_000,
                },
                {
                  id: 'web-fetch-event',
                  kind: 'tool',
                  type: 'tool-completed',
                  title: '工具完成 web_fetch',
                  detail: JSON.stringify({
                    finalUrl: 'https://example.com/article',
                    statusCode: 200,
                    truncated: true,
                    totalChars: 5000,
                    nextStartChar: 1000,
                  }),
                  status: 'success',
                  createdAt: now - 1_000,
                },
              ],
              createdAt: now - 5_000,
              updatedAt: now,
            },
          ],
          activeConversationId: 'web-trajectory-conversation',
          selectedModel: 'DeepSeek Flash',
          accessMode: 'view',
          toolApprovalMode: 'ask',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas');
  await page
    .getByRole('button', { name: 'AI 对话', exact: true })
    .click();
  await page.getByRole('tab', { name: '轨迹', exact: true }).click();
  const searchCard = page.locator('[data-chat-web-tool="search"]');
  await expect(searchCard.getByText('Unlimited Works Reference')).toBeVisible();
  await expect(searchCard.getByText('example.com', { exact: true })).toBeVisible();
  await expect(
    searchCard.getByRole('link', { name: /Unlimited Works Reference/ }),
  ).toHaveAttribute('href', 'https://example.com/reference');

  const fetchCard = page.locator('[data-chat-web-tool="fetch"]');
  await expect(fetchCard.getByText('HTTP 200', { exact: true })).toBeVisible();
  await expect(fetchCard.getByText('已截断', { exact: true })).toBeVisible();
  await expect(
    fetchCard.getByText('下次从 1,000 开始', { exact: true }),
  ).toBeVisible();
});
