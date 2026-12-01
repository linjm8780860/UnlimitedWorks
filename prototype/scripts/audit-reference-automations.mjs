import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/automations',
);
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
  await page.getByRole('button', { name: '自动化任务', exact: true }).click();
  await page.waitForTimeout(600);
}

async function openReplica(page) {
  await page.addInitScript(() => {
    localStorage.setItem('uw-next-splash-shown', '1');
  });
  await page.goto(`${replicaUrl}/automations`, {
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
    const buttonByText = (text) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => normalize(button.textContent) === text,
      );
    const headings = Array.from(document.querySelectorAll('h2'));
    const formHeading = headings.find(
      (heading) => normalize(heading.textContent) === '新建计划',
    );
    return {
      heading: rectangle(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => normalize(heading.textContent) === '自动化任务',
        ),
      ),
      description: rectangle(
        Array.from(document.querySelectorAll('p')).find(
          (paragraph) =>
            normalize(paragraph.textContent) ===
            '按设定的时间或周期，在会话中自动执行任务。',
        ),
      ),
      polling: rectangle(
        document.querySelector('input[type="checkbox"]')?.parentElement,
      ),
      formSection: rectangle(formHeading?.closest('section')),
      newPlan: rectangle(formHeading),
      scheduled: rectangle(
        headings.find((heading) =>
          normalize(heading.textContent).startsWith('已排期'),
        ),
      ),
      title: rectangle(
        document.querySelector('input[placeholder="例如：每日发布清单"]'),
      ),
      type: rectangle(document.querySelector('select')),
      time: rectangle(
        Array.from(document.querySelectorAll('input')).find(
          (input) => input.value === '09:00',
        ),
      ),
      content: rectangle(document.querySelector('textarea')),
      add: rectangle(buttonByText('添加计划')),
      check: rectangle(buttonByText('立即检查一次')),
      empty: rectangle(
        Array.from(document.querySelectorAll('p')).find((paragraph) =>
          normalize(paragraph.textContent).startsWith('还没有计划'),
        ),
      ),
      footer: rectangle(
        Array.from(document.querySelectorAll('p')).find((paragraph) =>
          normalize(paragraph.textContent).startsWith('默认上限'),
        ),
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
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-automations.png',
  );
  const replicaImage = path.join(outputDir, 'replica-automations.png');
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
      `Automations SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
