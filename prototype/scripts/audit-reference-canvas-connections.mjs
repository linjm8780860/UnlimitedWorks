import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/canvas-connections',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.985');

async function configureReferenceRoutes(page) {
  await page.route('**/config/slashCommands.default.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: '{}',
    }),
  );
  await page.route('http://127.0.0.1:9466/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,HEAD,OPTIONS',
        'access-control-allow-headers': '*',
      },
      body: JSON.stringify({
        success: true,
        ok: true,
        files: [],
        ops: [],
      }),
    }),
  );
}

async function openReference(page) {
  await configureReferenceRoutes(page);
  await page.addInitScript(() => {
    const originalSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = (callback, delay, ...args) =>
      originalSetTimeout(
        callback,
        delay === 15_000 ? 80 : delay,
        ...args,
      );
    localStorage.setItem(
      'uw_eula_accepted',
      JSON.stringify({ version: '1.1' }),
    );
    localStorage.setItem(
      'uw-app-store',
      JSON.stringify({ state: { theme: 'dark' }, version: 0 }),
    );
  });
  await page.goto(referenceUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page.waitForTimeout(2_300);
  await page.evaluate(() => {
    const splash = document.querySelector('#splash-screen');
    if (splash instanceof HTMLElement) splash.style.display = 'none';
  });
  await page.getByRole('button', { name: '画布', exact: true }).click();
  await page.waitForTimeout(800);
}

async function openReplica(page) {
  await page.addInitScript(() => {
    localStorage.setItem('uw-next-splash-shown', '1');
  });
  await page.goto(`${replicaUrl}/canvas`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page
    .locator('[data-canvas-surface]')
    .waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForTimeout(800);
}

async function createNodes(page) {
  await page.mouse.dblclick(298, 172);
  await page.getByText('图片输入', { exact: true }).last().click();
  await page.waitForTimeout(300);
  await page.mouse.dblclick(928, 532);
  await page.getByText('文本生成', { exact: true }).last().click();
  await page.waitForTimeout(400);
}

async function connectReference(page) {
  const ports = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-node-port-type]')).map(
      (element) => {
        const bounds = element.getBoundingClientRect();
        return {
          type: element.getAttribute('data-node-port-type'),
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        };
      },
    ),
  );
  const output = ports
    .filter((port) => port.type === 'output')
    .sort((left, right) => left.y - right.y)[0];
  const input = ports
    .filter((port) => port.type === 'input')
    .sort((left, right) => right.y - left.y)[0];
  await page.mouse.move(
    output.x + output.width / 2,
    output.y + output.height / 2,
  );
  await page.waitForTimeout(200);
  await page.mouse.down();
  await page.mouse.move(
    input.x + input.width / 2,
    input.y + input.height / 2,
    { steps: 20 },
  );
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(700);
}

async function connectReplica(page) {
  await page.locator('[data-node-port-type="output"]').first().click();
  await page.locator('[data-node-port-type="input"]').last().click();
  await page.waitForTimeout(700);
}

async function measure(page) {
  return page.evaluate(() => {
    const rectangle = (element) => {
      if (!(element instanceof Element)) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: Number(bounds.x.toFixed(3)),
        y: Number(bounds.y.toFixed(3)),
        width: Number(bounds.width.toFixed(3)),
        height: Number(bounds.height.toFixed(3)),
      };
    };
    const edge = Array.from(document.querySelectorAll('path')).find(
      (element) => {
        try {
          return element.getBBox().width > 100;
        } catch {
          return false;
        }
      },
    );
    return {
      edge: rectangle(edge),
      edgePath: edge?.getAttribute('d') ?? null,
      edgeStroke: edge ? getComputedStyle(edge).stroke : null,
      edgeStrokeWidth: edge
        ? getComputedStyle(edge).strokeWidth
        : null,
      imageNode: rectangle(
        Array.from(document.querySelectorAll('body *')).find((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            Math.round(bounds.x) === 298 &&
            Math.round(bounds.y) === 172 &&
            Math.round(bounds.width) === 420 &&
            Math.round(bounds.height) === 280
          );
        }),
      ),
      textNode: rectangle(
        Array.from(document.querySelectorAll('body *')).find((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            Math.round(bounds.x) === 928 &&
            Math.round(bounds.y) === 532 &&
            Math.round(bounds.width) === 420 &&
            Math.round(bounds.height) === 280
          );
        }),
      ),
    };
  });
}

function ssim(referenceImage, replicaImage) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-i',
      referenceImage,
      '-i',
      replicaImage,
      '-lavfi',
      'ssim',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || 'FFmpeg SSIM comparison failed.');
  }
  const match = /All:([0-9.]+)/.exec(
    `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  );
  if (!match) throw new Error('FFmpeg did not return an SSIM score.');
  return Number(match[1]);
}

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const referencePage = await context.newPage();
  const replicaPage = await context.newPage();
  await Promise.all([openReference(referencePage), openReplica(replicaPage)]);
  await Promise.all([
    createNodes(referencePage),
    createNodes(replicaPage),
  ]);
  await Promise.all([
    connectReference(referencePage),
    connectReplica(replicaPage),
  ]);
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-canvas-connections.png',
  );
  const replicaImage = path.join(
    outputDir,
    'replica-canvas-connections.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: referenceImage }),
    replicaPage.screenshot({ path: replicaImage }),
  ]);
  const score = ssim(referenceImage, replicaImage);
  const result = {
    referenceUrl,
    replicaUrl,
    viewport: { width: 1440, height: 900 },
    score,
    reference,
    replica,
    screenshots: { referenceImage, replicaImage },
  };
  await writeFile(
    path.join(outputDir, 'summary.json'),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  console.log(JSON.stringify(result, null, 2));
  if (score < minimumSsim) {
    throw new Error(
      `Canvas connection SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
