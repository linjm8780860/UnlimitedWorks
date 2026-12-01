import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';

type ScreenshotClip = {
  x: number;
  y: number;
  width: number;
  height: number;
};

async function gotoCanvas(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('uw-next-splash-shown', '1'),
  );
  await page.goto('/canvas', { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await expect(page.locator('[data-canvas-surface]')).toBeVisible();
}

async function createTextNode(
  page: Page,
  surface: { x: number; y: number },
  x: number,
  y: number,
) {
  await page.mouse.dblclick(surface.x + x, surface.y + y);
  await page.getByRole('button', { name: '文本生成', exact: true }).click();
  await expect(page.locator('[data-canvas-node-id]').last()).toBeVisible();
}

async function pixelDifferenceRatio(
  actual: Buffer,
  baseline: Buffer,
): Promise<number> {
  const [actualImage, baselineImage] = await Promise.all([
    sharp(actual).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(baseline).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  if (
    actualImage.info.width !== baselineImage.info.width ||
    actualImage.info.height !== baselineImage.info.height ||
    actualImage.info.channels !== baselineImage.info.channels
  ) {
    return 1;
  }

  let changedPixels = 0;
  const { channels } = actualImage.info;
  for (let offset = 0; offset < actualImage.data.length; offset += channels) {
    let changed = false;
    for (let channel = 0; channel < channels; channel += 1) {
      if (actualImage.data[offset + channel] !== baselineImage.data[offset + channel]) {
        changed = true;
        break;
      }
    }
    if (changed) changedPixels += 1;
  }
  return changedPixels / (actualImage.info.width * actualImage.info.height);
}

async function expectClipStable(
  page: Page,
  clip: ScreenshotClip,
  baseline: Buffer,
  label: string,
  maximumDifference = 0,
) {
  const actual = await page.screenshot({ clip });
  const difference = await pixelDifferenceRatio(actual, baseline);
  expect(
    difference,
    `${label} changed across ${(difference * 100).toFixed(3)}% of pixels`,
  ).toBeLessThanOrEqual(maximumDifference);
}

async function oversizedCanvasWorldLayers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  let layers: Array<{ width: number; height: number }> = [];
  cdp.on('LayerTree.layerTreeDidChange', (event) => {
    layers = event.layers ?? layers;
  });
  await cdp.send('LayerTree.enable');
  await page.waitForTimeout(500);
  await cdp.detach();
  return layers.filter(
    (layer) => layer.width >= 8000 || layer.height >= 8000,
  );
}

test('keeps static shell and unrelated nodes pixel-stable while dragging', async ({
  page,
}) => {
  await gotoCanvas(page);
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await createTextNode(page, surface, 300, 300);
  await createTextNode(page, surface, 850, 620);

  const nodes = page.locator('[data-canvas-node-id]');
  const dragged = nodes.nth(0);
  const stationary = nodes.nth(1);
  await dragged.click({ position: { x: 80, y: 20 } });
  await page.waitForTimeout(200);
  expect(
    await dragged.evaluate((element) =>
      Array.from(element.querySelectorAll<HTMLElement>('*'))
        .map((child) => {
          const style = getComputedStyle(child);
          return {
            backdropFilter: style.backdropFilter,
            filter: style.filter,
          };
        })
        .filter(
          (style) =>
            style.backdropFilter !== 'none' ||
            (style.filter !== 'none' && style.filter.includes('blur')),
        ),
    ),
    'canvas node layers must not use backdrop or blur compositing filters',
  ).toEqual([]);
  const draggedBounds = await dragged.boundingBox();
  const stationaryBounds = await stationary.boundingBox();
  if (!draggedBounds || !stationaryBounds) {
    throw new Error('Canvas node geometry disappeared');
  }
  await page.mouse.move(surface.x + 60, surface.y + 60);
  await page.waitForTimeout(250);

  const stationaryClip = {
    x: Math.floor(stationaryBounds.x - 4),
    y: Math.floor(stationaryBounds.y - 4),
    width: Math.ceil(stationaryBounds.width + 8),
    height: Math.ceil(stationaryBounds.height + 8),
  };
  const sidebarClip = { x: 0, y: 0, width: 168, height: 900 };
  const titlebarClip = {
    x: 168,
    y: 0,
    width: 1272,
    height: 32,
  };
  expect(
    await oversizedCanvasWorldLayers(page),
    'canvas world must not be promoted into an 8000px GPU layer',
  ).toEqual([]);
  const baseline = {
    stationary: await page.screenshot({ clip: stationaryClip }),
    sidebar: await page.screenshot({ clip: sidebarClip }),
    titlebar: await page.screenshot({ clip: titlebarClip }),
  };

  const startX = draggedBounds.x + 80;
  const startY = draggedBounds.y + 20;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  try {
    for (let step = 1; step <= 8; step += 1) {
      await page.mouse.move(
        startX - step * 36,
        startY - step * 20,
      );
      await page.waitForTimeout(16);
      if (step === 4) {
        expect(
          await oversizedCanvasWorldLayers(page),
          'dragging must not promote the canvas world into an oversized GPU layer',
        ).toEqual([]);
      }
      if (step % 2 === 0) {
        await expectClipStable(
          page,
          stationaryClip,
          baseline.stationary,
          'unrelated node',
        );
        await expectClipStable(
          page,
          sidebarClip,
          baseline.sidebar,
          'sidebar',
          0.0001,
        );
        await expectClipStable(
          page,
          titlebarClip,
          baseline.titlebar,
          'titlebar',
          0.0001,
        );
      }
    }
  } finally {
    await page.mouse.up();
  }

  await expect
    .poll(async () => {
      const moved = await dragged.boundingBox();
      return moved ? Math.abs(Math.round(moved.x - draggedBounds.x)) : 0;
    })
    .toBeGreaterThan(200);
});
