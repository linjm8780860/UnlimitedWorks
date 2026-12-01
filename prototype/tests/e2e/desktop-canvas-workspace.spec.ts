import { expect, test, type Page } from '@playwright/test';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('restores and saves Canvas documents through the durable desktop host', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const STORE_KEY = 'uw-e2e-host-canvas-workspace';
    if (!localStorage.getItem(STORE_KEY)) {
      const now = Date.now();
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          revision: 'host-revision-1',
          updatedAt: now,
          workspace: {
            activeDocumentId: 'host-durable-canvas',
            documents: [
              {
                id: 'host-durable-canvas',
                name: 'Durable Host Canvas',
                nodes: [
                  {
                    id: 'host-restored-node',
                    type: 'text',
                    title: 'Host Restored Node',
                    x: 420,
                    y: 280,
                    width: 420,
                    height: 280,
                    prompt: '',
                    content: 'Restored from the desktop host.',
                    model: 'GPT 5.5',
                    status: 'idle',
                    fixedText: false,
                    createdAt: now - 1_000,
                  },
                ],
                edges: [],
                groups: [],
                comments: [],
                viewport: { x: 0, y: 0, zoom: 1 },
                updatedAt: now - 1_000,
              },
            ],
          },
        }),
      );
    }
    localStorage.setItem('uw-next-splash-shown', '1');
    (
      window as typeof window & {
        __UNLIMITED_WORKS_HOST_CAPABILITIES__?: {
          nativeCanvasDocuments?: boolean;
        };
        __hostCanvasCalls?: string[];
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__UNLIMITED_WORKS_HOST_CAPABILITIES__ = {
      nativeCanvasDocuments: true,
    };
    const calls: string[] = [];
    (
      window as typeof window & { __hostCanvasCalls?: string[] }
    ).__hostCanvasCalls = calls;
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
        calls.push(command);
        if (command === 'canvas:load-workspace') {
          const stored = JSON.parse(
            localStorage.getItem(STORE_KEY) ?? 'null',
          ) as {
            revision?: string;
            updatedAt?: number;
            workspace?: unknown;
          } | null;
          return stored
            ? {
                exists: true,
                revision: stored.revision,
                updatedAt: stored.updatedAt,
                workspace: stored.workspace,
              }
            : { exists: false };
        }
        if (command === 'canvas:save-workspace') {
          const stored = JSON.parse(
            localStorage.getItem(STORE_KEY) ?? 'null',
          ) as { revision?: string } | null;
          const expected = args?.expectedRevision;
          if (
            typeof expected === 'string' &&
            stored?.revision !== expected
          ) {
            return {
              ok: false,
              error: 'Canvas workspace revision conflict',
            };
          }
          const revision = `host-revision-${Date.now()}`;
          const updatedAt = Date.now();
          localStorage.setItem(
            STORE_KEY,
            JSON.stringify({
              revision,
              updatedAt,
              workspace: args?.workspace,
            }),
          );
          return { ok: true, revision, updatedAt };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/canvas');
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            (
              window as typeof window & {
                __hostCanvasCalls?: string[];
              }
            ).__hostCanvasCalls ?? [],
        ),
      { timeout: 20_000 },
    )
    .toContain('canvas:load-workspace');
  await expect(
    page.locator('[data-canvas-node-id="host-restored-node"]'),
  ).toBeVisible({ timeout: 30_000 });

  const surface = page.locator('[data-canvas-surface]');
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByRole('button', { name: '文本生成', exact: true }).click();
  const createdNode = page.locator('[data-canvas-node-id]').last();
  await expect(createdNode).toBeVisible();
  const createdNodeId = await createdNode.getAttribute('data-canvas-node-id');
  expect(createdNodeId).toBeTruthy();

  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const stored = JSON.parse(
            localStorage.getItem('uw-e2e-host-canvas-workspace') ??
              'null',
          ) as {
            workspace?: {
              documents?: Array<{ nodes?: Array<{ id?: string }> }>;
            };
          } | null;
          return stored?.workspace?.documents?.[0]?.nodes?.length ?? 0;
        }),
      { timeout: 20_000 },
    )
    .toBe(2);

  expect(
    await page.evaluate(
      () =>
        (
          window as typeof window & {
            __hostCanvasCalls?: string[];
          }
        ).__hostCanvasCalls ?? [],
    ),
  ).toEqual(
    expect.arrayContaining([
      'canvas:load-workspace',
      'canvas:save-workspace',
    ]),
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await expect(
    page.locator(`[data-canvas-node-id="${createdNodeId}"]`),
  ).toBeVisible({ timeout: 30_000 });
});
