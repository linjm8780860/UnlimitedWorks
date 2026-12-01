import { expect, test, type Page } from '@playwright/test';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('uw-global-plugin-tool-e2e') === '1') return;
    localStorage.clear();
    localStorage.setItem('uw-next-splash-shown', '1');
    sessionStorage.setItem('uw-global-plugin-tool-e2e', '1');
  });
});

test('exposes granted plugin tools and asks before global tool execution', async ({
  page,
}) => {
  const requestBodies: Array<{
    tools?: Array<{ function?: { name?: string } }>;
    messages?: Array<{ role?: string; content?: unknown }>;
  }> = [];
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postDataJSON() as {
      tools?: Array<{ function?: { name?: string } }>;
      messages?: Array<{ role?: string; content?: unknown }>;
    };
    requestBodies.push(body);
    if (requestBodies.length === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: '',
          toolCalls: [
            {
              id: 'global-plugin-tool-call',
              type: 'function',
              function: {
                name: 'plugin_global-echo-test_echo',
                arguments: JSON.stringify({ text: 'global plugin' }),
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
      body: JSON.stringify({ content: 'global-plugin-tool-ok' }),
    });
  });
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'global-plugin-key',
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
          toolApprovalMode: 'ask',
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: 'global-plugin-project',
          projects: [
            {
              id: 'global-plugin-project',
              name: 'Global Plugin Project',
              path: '~/UnlimitedWorks/Global Plugin Project',
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-plugins-domain',
      JSON.stringify({
        state: {
          plugins: [
            {
              id: 'global-echo-test',
              name: 'Global Echo',
              version: '1.0.0',
              description: 'Echoes text for global Chat.',
              tags: ['Test'],
              enabled: true,
              source: `export function describe() {
  return {
    tools: [{
      name: 'echo',
      description: 'Echo text',
      handler: 'run',
      inputSchema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text']
      }
    }]
  };
}
export function run(input: { text: string }) {
  return input.text + '-echo';
}`,
              tools: [
                {
                  name: 'echo',
                  description: 'Echo text',
                  handler: 'run',
                  inputSchema: {
                    type: 'object',
                    properties: { text: { type: 'string' } },
                    required: ['text'],
                  },
                },
              ],
              capabilities: [],
              settings: [],
              components: [],
              installedAt: now,
            },
          ],
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
  await page
    .locator('[data-global-panel="right"] input[type="file"]')
    .setInputFiles({
    name: 'global-attachment.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(
    page.getByText('global-attachment.png', { exact: true }),
  ).toBeVisible({ timeout: 10_000 });
  await page.getByPlaceholder('随心输入').fill('使用全局 Echo 工具');
  await page
    .getByRole('button', { name: '发送', exact: true })
    .first()
    .click();
  const approval = page.getByRole('dialog', { name: '工具调用审批' });
  await expect(approval.getByText('plugin_global-echo-test_echo')).toBeVisible();
  await approval
    .getByRole('button', { name: '允许执行', exact: true })
    .click();
  await expect(
    page.getByText('global-plugin-tool-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  expect(
    requestBodies[0]?.tools?.some(
      (tool) => tool.function?.name === 'plugin_global-echo-test_echo',
    ),
  ).toBe(true);
  const toolMessage = requestBodies[1]?.messages?.find(
    (message) => message.role === 'tool',
  );
  expect(JSON.stringify(toolMessage?.content)).toContain(
    'global plugin-echo',
  );
  expect(JSON.stringify(requestBodies[0]?.messages)).toContain(
    'data:image/png;base64',
  );

  await page.getByRole('button', { name: '历史对话', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '新建对话', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '新建对话', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = JSON.parse(
          localStorage.getItem('uw-next-chat-domain') ?? '{}',
        ).state;
        return {
          count: state?.conversations?.length,
          activeExists: Boolean(state?.activeConversationId),
        };
      }),
    )
    .toEqual({ count: 2, activeExists: true });
  page.once('dialog', (dialog) => dialog.accept('Renamed Global Chat'));
  await page.getByRole('button', { name: '重命名对话', exact: true }).click();
  await expect(
    page.getByText('Renamed Global Chat', { exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '创建当前对话分支', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('uw-next-chat-domain') ?? '{}')
            .state?.conversations?.length,
      ),
    )
    .toBe(3);
  await page
    .getByRole('button', { name: '关闭历史对话', exact: true })
    .click();
});
