import { expect, test, type Page } from '@playwright/test';
import { assetDownloadFileName } from '../../src/features/assets/asset-download';
import type { AssetItem } from '../../src/lib/types';

async function gotoForSpa(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

function asset(patch: Partial<AssetItem>): AssetItem {
  return {
    id: 'asset-download-test',
    name: 'sample',
    kind: 'image',
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,AA==',
    size: 1,
    createdAt: 1,
    ...patch,
  };
}

test('normalizes safe asset download filenames from name and MIME', () => {
  expect(
    assetDownloadFileName(
      asset({
        name: 'concept:front/back.png',
        dataUrl: 'data:image/png;base64,AA==',
      }),
    ),
  ).toBe('concept_front_back.png');
  expect(
    assetDownloadFileName(
      asset({
        name: 'shot',
        kind: 'video',
        dataUrl: 'data:video/webm;base64,AA==',
      }),
    ),
  ).toBe('shot.webm');
  expect(
    assetDownloadFileName(
      asset({
        name: 'voice',
        kind: 'audio',
        dataUrl: 'data:audio/wav;base64,AA==',
      }),
    ),
  ).toBe('voice.wav');
  expect(
    assetDownloadFileName(
      asset({
        name: 'scene',
        kind: '3d',
        dataUrl: 'data:model/gltf-binary;base64,AA==',
      }),
    ),
  ).toBe('scene.glb');
});

test('downloads an uploaded canvas asset from the reference asset card action', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=asset-download-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 180, y: 180 } });
  await page.getByText('图片输入', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(node.locator('img[alt="overlay-image.png"]')).toBeVisible({
    timeout: 15_000,
  });

  await page.locator('button[title="资产"]').first().click();
  const downloadButton = page.getByRole('button', {
    name: '下载资产 overlay-image.png',
  });
  await expect(downloadButton).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await downloadButton.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('overlay-image.png');
  await page
    .getByRole('button', { name: '聚焦资产节点 overlay-image.png' })
    .click();
  await expect(node).toHaveAttribute('data-canvas-node-selected', '1');
});

test('saves an asset through the desktop host file contract', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=asset-desktop-download-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 180, y: 180 } });
  await page.getByText('图片输入', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(node.locator('img[alt="overlay-image.png"]')).toBeVisible({
    timeout: 15_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await page.evaluate(() => {
    const target = window as Window & {
      __downloadCalls?: Array<{
        command: string;
        args?: Record<string, unknown>;
      }>;
      electronAPI?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    target.__downloadCalls = [];
    target.electronAPI = {
      invoke: async (command, args) => {
        target.__downloadCalls?.push({ command, args });
        if (command === 'dialog:select-path') {
          return { canceled: false, path: '/tmp/exported-asset' };
        }
        if (command === 'filesystem:write-base64') return { ok: true };
        throw new Error(`Unexpected desktop command: ${command}`);
      },
    };
  });
  await page
    .getByRole('button', { name: '下载资产 overlay-image.png' })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as Window & {
              __downloadCalls?: Array<{
                command: string;
                args?: Record<string, unknown>;
              }>;
            }
          ).__downloadCalls ?? [],
      ),
    )
    .toContainEqual({
      command: 'filesystem:write-base64',
      args: {
        path: '/tmp/exported-asset.png',
        mimeType: 'image/png',
        base64: expect.any(String),
      },
    });
});
