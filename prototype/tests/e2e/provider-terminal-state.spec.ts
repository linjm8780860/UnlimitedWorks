import { expect, test, type Page } from '@playwright/test';
import http from 'node:http';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('uw-provider-terminal-e2e') === '1') return;
    localStorage.clear();
    localStorage.setItem('uw-next-splash-shown', '1');
    sessionStorage.setItem('uw-provider-terminal-e2e', '1');
  });
});

test('preserves a provider expired terminal state during manual recovery', async ({
  page,
}) => {
  const requests: string[] = [];
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'GET' &&
      request.url ===
        '/api/v3/contents/generations/tasks/terminal-expired-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'terminal-expired-task',
            status: 'expired',
            error: { message: 'Provider task expired' },
          },
        }),
      );
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((providerUrl) => {
      const now = Date.now();
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              bytedance: {
                baseUrl: providerUrl,
                apiKey: 'terminal-state-key',
              },
            },
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-generation-tasks',
        JSON.stringify({
          state: {
            tasks: [
              {
                id: 'terminal-expired-record',
                nodeId: 'terminal-state-node',
                nodeType: '3d-gen',
                kind: '3d',
                title: 'Expired Provider Task',
                model: 'Seed3D',
                prompt: 'expire this task',
                status: 'running',
                provider: 'bytedance',
                providerTaskId: 'terminal-expired-task',
                apiBaseUrl: providerUrl,
                createdAt: now - 60_000,
                updatedAt: now - 60_000,
              },
            ],
          },
          version: 1,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas');
    const surface = page.locator('[data-canvas-surface]');
    await expect(surface).toBeVisible({ timeout: 30_000 });
    const bounds = await surface.boundingBox();
    if (!bounds) throw new Error('Canvas surface disappeared');
    await page.mouse.dblclick(bounds.x + 620, bounds.y + 320);
    await page.getByRole('button', { name: '3D生成', exact: true }).click();
    const node = page.locator('[data-canvas-node-id]').last();
    await node.hover();
    await node.getByRole('button', { name: '查询任务列表' }).click();
    await expect(page.getByText('interrupted', { exact: true })).toBeVisible();
    await page
      .getByRole('button', {
        name: '恢复任务 terminal-expired-task',
      })
      .click();
    await expect(page.getByText('expired', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText('Provider task expired').first()).toBeVisible();
    expect(requests).toEqual([
      'GET /api/v3/contents/generations/tasks/terminal-expired-task',
    ]);

    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-generation-tasks');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: {
          tasks?: Array<{
            id?: string;
            status?: string;
            error?: string;
          }>;
        };
      };
      return parsed.state?.tasks?.find(
        (task) => task.id === 'terminal-expired-record',
      );
    });
    expect(persisted).toMatchObject({
      status: 'expired',
      error: 'Provider task expired',
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
