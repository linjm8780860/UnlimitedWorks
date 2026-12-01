import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/canvas-groups',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.975');
const minimumGroupSsim = Number(
  process.env.AUDIT_MIN_GROUP_SSIM ?? '0.96',
);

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

async function createGroup(page) {
  for (const [x, y] of [
    [418, 282],
    [868, 532],
  ]) {
    await page.mouse.dblclick(x, y);
    await page.getByText('文本生成', { exact: true }).last().click();
    await page.waitForTimeout(250);
  }
  await page.mouse.click(628, 422);
  await page.keyboard.down('Shift');
  await page.mouse.click(1078, 672);
  await page.keyboard.up('Shift');
  await page.getByRole('button', { name: '打组', exact: true }).click();
  await page.waitForTimeout(600);
}

async function measure(page) {
  return page.evaluate(() => {
    const normalize = (value) =>
      (value ?? '').replace(/\s+/g, ' ').trim();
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
    const nodes = Array.from(document.querySelectorAll('body *'))
      .filter((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          Math.round(bounds.width) === 420 &&
          Math.round(bounds.height) === 280
        );
      })
      .reduce((result, element) => {
        const bounds = rectangle(element);
        result.set(`${bounds.x},${bounds.y}`, bounds);
        return result;
      }, new Map())
      .values();
    const group =
      document.querySelector('[data-group-id]') ??
      Array.from(document.querySelectorAll('body *')).find((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          Math.round(bounds.width) === 950 &&
          Math.round(bounds.height) === 650
        );
      });
    const title = Array.from(
      document.querySelectorAll('span, button'),
    ).find(
      (element) => normalize(element.textContent) === '节点组',
    );
    const run = Array.from(document.querySelectorAll('button')).find(
      (button) => button.title === '整组运行',
    );
    const ungroup = Array.from(document.querySelectorAll('button')).find(
      (button) => button.title === '解组',
    );
    return {
      nodes: Array.from(nodes),
      group: rectangle(group),
      groupBackground: group
        ? getComputedStyle(group).backgroundColor
        : null,
      groupOutline: group ? getComputedStyle(group).outline : null,
      title: rectangle(title),
      run: rectangle(run),
      runDisabled: run instanceof HTMLButtonElement
        ? run.disabled
        : null,
      runBackground: run ? getComputedStyle(run).backgroundColor : null,
      ungroup: rectangle(ungroup),
    };
  });
}

function ssim(referenceImage, replicaImage, filter = 'ssim') {
  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-i',
      referenceImage,
      '-i',
      replicaImage,
      '-lavfi',
      filter,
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
  await Promise.all([createGroup(referencePage), createGroup(replicaPage)]);
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-canvas-groups.png',
  );
  const replicaImage = path.join(
    outputDir,
    'replica-canvas-groups.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: referenceImage }),
    replicaPage.screenshot({ path: replicaImage }),
  ]);
  const score = ssim(referenceImage, replicaImage);
  const groupScore = ssim(
    referenceImage,
    replicaImage,
    '[0:v]crop=950:650:378:177[a];[1:v]crop=950:650:378:177[b];[a][b]ssim',
  );
  const result = {
    referenceUrl,
    replicaUrl,
    viewport: { width: 1440, height: 900 },
    score,
    groupScore,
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
      `Canvas group SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
  if (groupScore < minimumGroupSsim) {
    throw new Error(
      `Group crop SSIM ${groupScore.toFixed(6)} is below ${minimumGroupSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
