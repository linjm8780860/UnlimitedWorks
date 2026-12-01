import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(process.env.AUDIT_OUTPUT_DIR ?? '.audit/home');
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.995');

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
  await page.waitForTimeout(600);
}

async function openReplica(page) {
  await page.addInitScript(() => {
    localStorage.setItem('uw-next-splash-shown', '1');
  });
  await page.goto(replicaUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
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
    const buttonByTitle = (title) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.title === title,
      );
    const buttonByText = (text) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => normalize(button.textContent) === text,
      );
    const access = Array.from(document.querySelectorAll('button')).find(
      (button) =>
        button.getAttribute('aria-label')?.startsWith('访问模式'),
    );
    const visible = (element) =>
      element instanceof Element &&
      getComputedStyle(element).visibility !== 'hidden' &&
      getComputedStyle(element).display !== 'none';
    return {
      heading: rectangle(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => normalize(heading.textContent) === '今天要做点什么？',
        ),
      ),
      heroAssetSource: document
        .querySelector('h1 img')
        ?.getAttribute('src'),
      heroAssetNaturalWidth:
        document.querySelector('h1 img')?.naturalWidth ?? null,
      workspace: rectangle(buttonByTitle('选择工作区')),
      mode: rectangle(buttonByText('标准模式')),
      editor: rectangle(document.querySelector('[data-rich-editor="1"]')),
      access: rectangle(access),
      reasoning: rectangle(buttonByTitle('思考强度')),
      model: rectangle(buttonByTitle('选择模型')),
      send: rectangle(
        document.querySelector(
          'button[aria-label="发送"]',
        ),
      ),
      recentSection: rectangle(
        document.querySelector('section[aria-label="最近项目"]'),
      ),
      newProject: rectangle(buttonByText('新建项目')),
      openProject: rectangle(buttonByText('打开项目文件夹')),
      allProjects: rectangle(buttonByText('所有项目')),
      emptyCopy: rectangle(
        Array.from(document.querySelectorAll('p')).find((paragraph) =>
          normalize(paragraph.textContent).startsWith('还没有项目'),
        ),
      ),
      globalChatIslandCount: Array.from(
        document.querySelectorAll(
          '[aria-label="展开 UW Agent ChatPanel"]',
        ),
      ).filter(visible).length,
      globalZoomIslandCount: Array.from(
        document.querySelectorAll('button'),
      ).filter(
        (button) =>
          button.title === '重置缩放' && visible(button),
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
  const referenceImage = path.join(outputDir, 'reference-home.png');
  const replicaImage = path.join(outputDir, 'replica-home.png');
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
      `Home SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
