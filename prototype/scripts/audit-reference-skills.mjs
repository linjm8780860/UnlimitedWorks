import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/skills',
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
        skills: [],
        ffmpeg_available: false,
        ffprobe_available: false,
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
  await page.getByRole('button', { name: '技能', exact: true }).click();
  await page
    .getByRole('button', {
      name: '查看技能 3d-animation-short-generator',
    })
    .waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(300);
}

async function openReplica(page) {
  await page.addInitScript(() => {
    localStorage.setItem('uw-next-splash-shown', '1');
  });
  await page.goto(`${replicaUrl}/skills`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page
    .getByRole('button', {
      name: '查看技能 3d-animation-short-generator',
    })
    .waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(300);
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
    const buttonByText = (text) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => normalize(button.textContent) === text,
      );
    const heading = Array.from(document.querySelectorAll('h1')).find(
      (element) => normalize(element.textContent) === '技能',
    );
    const header = Array.from(document.querySelectorAll('header')).find(
      (element) =>
        element.textContent?.includes('通过任务专用技能扩展 UW'),
    );
    const installed = Array.from(document.querySelectorAll('h2')).find(
      (element) => normalize(element.textContent).startsWith('已安装'),
    );
    const searchInput = document.querySelector(
      'input[aria-label="搜索技能"]',
    );
    const source = document.querySelector(
      'select[aria-label="技能来源"]',
    );
    const status = document.querySelector(
      'select[aria-label="技能启用状态"]',
    );
    const firstCard = document.querySelector(
      '[aria-label="查看技能 3d-animation-short-generator"]',
    );
    const grid = firstCard?.parentElement;
    const categories = Array.from(
      document.querySelectorAll('button'),
    )
      .filter((button) => {
        const bounds = button.getBoundingClientRect();
        return (
          bounds.x >= 200 &&
          bounds.x < 1200 &&
          bounds.y >= 190 &&
          bounds.y < 230 &&
          bounds.width > 0
        );
      })
      .map((button) => ({
        label: normalize(button.textContent),
        rectangle: rectangle(button),
      }));

    return {
      heading: rectangle(heading),
      header: rectangle(header),
      refresh: rectangle(buttonByText('刷新')),
      install: rectangle(buttonByText('安装技能')),
      installed: rectangle(installed),
      restore: rectangle(buttonByText('恢复内置技能')),
      categories,
      searchInput: rectangle(searchInput),
      searchColor: searchInput
        ? getComputedStyle(searchInput).color
        : null,
      source: rectangle(source),
      status: rectangle(status),
      firstCard: rectangle(firstCard),
      grid: rectangle(grid),
      gridColumns: grid
        ? getComputedStyle(grid).gridTemplateColumns.split(' ').length
        : 0,
      cardCount: document.querySelectorAll(
        '[aria-label^="查看技能 "]',
      ).length,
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
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(outputDir, 'reference-skills.png');
  const replicaImage = path.join(outputDir, 'replica-skills.png');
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
      `Skills SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
