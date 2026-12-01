import { expect, test, type Page } from '@playwright/test';
import { canvasNodeUsesFullBleedBody } from '../../src/features/canvas/domain/canvas-document';

async function gotoForSpa(page: Page, url: string) {
  await page.addInitScript(() =>
    localStorage.setItem('uw-next-splash-shown', '1'),
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
}

test('matches reference text-node border, hover chrome, and action icons', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByRole('button', { name: '文本生成', exact: true }).click();

  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  await expect
    .poll(() =>
      node.evaluate((element) => {
        const dock = element.querySelector<HTMLElement>(
          '[data-canvas-action-dock]',
        );
        const inputPort = element.querySelector<HTMLElement>(
          '[data-node-port-type="input"]',
        );
        return {
          dockOpacity: dock ? getComputedStyle(dock).opacity : null,
          inputPortOpacity: inputPort
            ? getComputedStyle(inputPort).opacity
            : null,
          inputPortPointerEvents: inputPort
            ? getComputedStyle(inputPort).pointerEvents
            : null,
        };
      }),
    )
    .toEqual({
      dockOpacity: '0',
      inputPortOpacity: '0',
      inputPortPointerEvents: 'auto',
    });
  const minimap = page.locator('canvas[aria-label="画布迷你地图"]');
  await expect(minimap).toBeVisible();
  await expect
    .poll(() =>
      minimap.evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        const context = canvas.getContext('2d');
        if (!context) return null;
        const data = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        ).data;
        let rightEdge = -1;
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = canvas.width - 1; x >= 0; x -= 1) {
            const index = (y * canvas.width + x) * 4;
            if (
              Math.abs(data[index] - 145) <= 3 &&
              Math.abs(data[index + 1] - 145) <= 3 &&
              Math.abs(data[index + 2] - 146) <= 3
            ) {
              rightEdge = Math.max(rightEdge, x);
              break;
            }
          }
        }
        return rightEdge;
      }),
    )
    .toBeGreaterThanOrEqual(165);
  const nodeBounds = await node.boundingBox();
  if (!nodeBounds) throw new Error('Text node disappeared');
  await page.mouse.move(
    nodeBounds.x + nodeBounds.width / 2,
    nodeBounds.y + nodeBounds.height / 2,
  );
  await page.waitForTimeout(250);
  await expect
    .poll(() =>
      node.evaluate((element) => {
        const dock = element.querySelector<HTMLElement>(
          '[data-canvas-action-dock]',
        );
        const inputPort = element.querySelector<HTMLElement>(
          '[data-node-port-type="input"]',
        );
        return {
          dockOpacity: dock ? getComputedStyle(dock).opacity : null,
          inputPortOpacity: inputPort
            ? getComputedStyle(inputPort).opacity
            : null,
          inputPortPointerEvents: inputPort
            ? getComputedStyle(inputPort).pointerEvents
            : null,
        };
      }),
    )
    .toEqual({
      dockOpacity: '1',
      inputPortOpacity: '1',
      inputPortPointerEvents: 'auto',
    });

  const chrome = await node.evaluate((element) => {
    const body = element.querySelector<HTMLElement>(
      '[data-canvas-node-body]',
    );
    const dock = element.querySelector<HTMLElement>(
      '[data-canvas-action-dock]',
    );
    const split = element.querySelector<HTMLButtonElement>(
      'button[title="分镜拆分"]',
    );
    const fixed = element.querySelector<HTMLButtonElement>(
      'button[title="固定文本"]',
    );
    const kling = element.querySelector<HTMLButtonElement>(
      'button[title="启用 kling-elements"]',
    );
    const inputPort = element.querySelector<HTMLElement>(
      '[data-node-port-type="input"]',
    );
    const run = Array.from(element.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Run',
    );
    return {
      bodyBorder: body
        ? getComputedStyle(body).borderTopColor
        : null,
      dockOpacity: dock ? getComputedStyle(dock).opacity : null,
      inputPortOpacity: inputPort
        ? getComputedStyle(inputPort).opacity
        : null,
      runContentOrder: run
        ? Array.from(run.children).map((child) => child.tagName)
        : null,
      splitDisabled: split?.disabled,
      splitIcon: split?.querySelector('img')?.getAttribute('src'),
      fixedIcon: fixed
        ?.querySelector('svg')
        ?.getAttribute('class'),
      klingIcon: kling?.querySelector('img')?.getAttribute('src'),
    };
  });
  expect(chrome).toMatchObject({
    bodyBorder: 'rgba(255, 255, 255, 0.1)',
    dockOpacity: '1',
    inputPortOpacity: '1',
    runContentOrder: ['SPAN', 'svg'],
    splitDisabled: true,
    splitIcon: '/icons/custom/T_文本拆分.png',
    fixedIcon: expect.stringContaining('lucide-lock-keyhole-open'),
    klingIcon: '/icons/providers/kling.svg',
  });

  await page.mouse.move(250, 220);
  await expect
    .poll(() =>
      node.evaluate((element) => {
        const dock = element.querySelector<HTMLElement>(
          '[data-canvas-action-dock]',
        );
        const inputPort = element.querySelector<HTMLElement>(
          '[data-node-port-type="input"]',
        );
        return {
          dockOpacity: dock ? getComputedStyle(dock).opacity : null,
          inputPortOpacity: inputPort
            ? getComputedStyle(inputPort).opacity
            : null,
          inputPortPointerEvents: inputPort
            ? getComputedStyle(inputPort).pointerEvents
            : null,
        };
      }),
    )
    .toEqual({
      dockOpacity: '0',
      inputPortOpacity: '0',
      inputPortPointerEvents: 'auto',
    });

  await surface.click({ position: { x: 200, y: 180 } });
  await expect
    .poll(() =>
      page
        .locator('[data-canvas-node-body]')
        .last()
        .evaluate((element) => getComputedStyle(element).borderTopColor),
    )
    .toBe('rgba(255, 255, 255, 0.1)');
});

test('keeps canvas copy unselectable while preserving editor selection', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 620, y: 300 } });
  await page.getByRole('button', { name: '文本生成', exact: true }).click();

  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const selectionStyles = await node.evaluate((element) => {
    const surfaceElement = element.closest<HTMLElement>(
      '[data-canvas-surface]',
    );
    const title = element.querySelector<HTMLElement>(
      '[data-canvas-node-drag-handle] span',
    );
    const preview = element.querySelector<HTMLElement>(
      '[data-canvas-node-content-preview]',
    );
    const editor = element.querySelector<HTMLElement>(
      '[contenteditable="true"][data-rich-editor="1"]',
    );
    return {
      surface: surfaceElement
        ? getComputedStyle(surfaceElement).userSelect
        : null,
      title: title ? getComputedStyle(title).userSelect : null,
      preview: preview ? getComputedStyle(preview).userSelect : null,
      editor: editor ? getComputedStyle(editor).userSelect : null,
    };
  });
  expect(selectionStyles).toEqual({
    surface: 'none',
    title: 'none',
    preview: 'none',
    editor: 'text',
  });
});

test('connects nodes by dragging from the output port to the input port', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 260, y: 220 } });
  await page.getByRole('button', { name: '文本生成', exact: true }).click();
  await surface.dblclick({ position: { x: 820, y: 520 } });
  await page.getByRole('button', { name: '文本生成', exact: true }).click();

  const nodes = page.locator('[data-canvas-node-id]');
  const output = nodes.nth(0).locator('[data-node-port-type="output"]');
  const input = nodes.nth(1).locator('[data-node-port-type="input"]');
  const outputBounds = await output.boundingBox();
  const inputBounds = await input.boundingBox();
  if (!outputBounds || !inputBounds) {
    throw new Error('Connection port geometry disappeared');
  }

  await page.mouse.move(
    outputBounds.x + outputBounds.width / 2,
    outputBounds.y + outputBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    inputBounds.x + inputBounds.width / 2 + 12,
    inputBounds.y + inputBounds.height / 2 + 8,
    { steps: 8 },
  );
  await expect(
    page.locator('[data-canvas-connection-draft]'),
  ).toBeVisible();
  await page.mouse.up();

  await expect
    .poll(() =>
      page.locator('[data-canvas-connections] path').count(),
    )
    .toBe(1);
  await expect(output).toHaveAttribute('data-node-port-active', '0');
});

test('uses the reference full-bleed body and selection colors for media nodes', async ({
  page,
}) => {
  expect(
    [
      'image-input',
      'video-input',
      'audio-input',
      'image-gen',
      'video-gen',
      'audio-gen',
      '3d-gen',
    ].every((type) =>
      canvasNodeUsesFullBleedBody(
        type as Parameters<typeof canvasNodeUsesFullBleedBody>[0],
      ),
    ),
  ).toBe(true);
  expect(canvasNodeUsesFullBleedBody('text')).toBe(false);
  expect(canvasNodeUsesFullBleedBody('stage')).toBe(false);

  await gotoForSpa(page, '/canvas');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 370, y: 220 } });
  await page.getByRole('button', { name: '图片输入', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  await node.hover();
  await page.waitForTimeout(250);

  const chrome = await node.evaluate((element) => {
    const body = element.querySelector<HTMLElement>(
      '[data-canvas-node-body]',
    );
    const glow = element.querySelector<HTMLElement>(
      '[data-canvas-node-selection-glow]',
    );
    return {
      borderWidth: body ? getComputedStyle(body).borderTopWidth : null,
      boxShadow: body ? getComputedStyle(body).boxShadow : null,
      glowBackground: glow
        ? getComputedStyle(glow).backgroundColor
        : null,
    };
  });
  expect(chrome.borderWidth).toBe('0px');
  expect(chrome.boxShadow).toContain('rgb(59, 130, 246)');
  expect(chrome.glowBackground).toBe('rgba(59, 130, 246, 0.26)');
});

