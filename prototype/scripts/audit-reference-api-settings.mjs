import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/api-settings',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.99');
const apiKey = 'sk-parity-reference-key';
const baseUrl = 'https://api.parity.example/v1';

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
        ffmpeg_available: false,
        ffprobe_available: false,
      }),
    }),
  );
}

async function openReference(page) {
  await configureReferenceRoutes(page);
  await page.addInitScript(({ key, url }) => {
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
      JSON.stringify({
        state: {
          theme: 'dark',
          globalApiKey: key,
          globalBaseUrl: url,
        },
        version: 0,
      }),
    );
  }, { key: apiKey, url: baseUrl });
  await page.goto(referenceUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page.waitForTimeout(2_300);
  await page.evaluate(() => {
    const splash = document.querySelector('#splash-screen');
    if (splash instanceof HTMLElement) splash.style.display = 'none';
  });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  await page.getByRole('button', { name: 'API 配置', exact: true }).click();
  await page.waitForTimeout(500);
}

async function openReplica(page) {
  await page.addInitScript(({ key, url }) => {
    localStorage.setItem('uw-next-splash-shown', '1');
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          globalApiKey: key,
          globalBaseUrl: url,
          apiChannels: {
            standard: {
              baseUrl: url,
              apiKey: key,
              keys: [
                {
                  id: 'standard-key-1',
                  label: 'Key 1',
                  key,
                  color: 'violet',
                },
              ],
              activeKeyId: 'standard-key-1',
            },
          },
        },
        version: 3,
      }),
    );
  }, { key: apiKey, url: baseUrl });
  await page.goto(replicaUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  await page.getByRole('button', { name: 'API 配置', exact: true }).click();
  await page.waitForTimeout(500);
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
    const keyInput = Array.from(document.querySelectorAll('input')).find(
      (input) => input.placeholder === '输入 API 密钥...',
    );
    const group =
      document.querySelector('[data-api-model-group="OpenAI"]') ??
      Array.from(document.querySelectorAll('div')).find(
        (element) =>
          element.className.includes('uppercase') &&
          element.className.includes('tracking-wider') &&
          element.textContent?.includes('OpenAI'),
      );
    const groupIcon = group?.querySelector('img');
    const modelList =
      document.querySelector('[data-api-model-list="1"]') ??
      group?.parentElement?.closest('.overflow-y-auto');
    const listResizer =
      document.querySelector('[data-api-model-list-resizer="1"]') ??
      modelList?.nextElementSibling;
    let firstRow =
      document.querySelector('[data-api-model-row="gpt-image-2"]') ??
      Array.from(document.querySelectorAll('span')).find(
        (element) =>
          element.textContent?.trim() === 'GPT Image 2' &&
          element.className.includes('text-sm'),
      );
    while (
      firstRow &&
      !(
        firstRow.getBoundingClientRect().height > 55 &&
        firstRow.getBoundingClientRect().height < 62
      )
    ) {
      firstRow = firstRow.parentElement;
    }
    return {
      keyInput: rectangle(keyInput),
      keyInputStyle: keyInput
        ? {
            color: getComputedStyle(keyInput).color,
            padding: getComputedStyle(keyInput).padding,
            background: getComputedStyle(keyInput).backgroundColor,
          }
        : null,
      openAiGroup: rectangle(group),
      openAiGroupStyle: group
        ? {
            color: getComputedStyle(group).color,
            margin: getComputedStyle(group).margin,
          }
        : null,
      openAiGroupIcon: groupIcon
        ? {
            ...rectangle(groupIcon),
            transform: getComputedStyle(groupIcon).transform,
          }
        : null,
      modelList: rectangle(modelList),
      listResizer: rectangle(listResizer),
      firstRow: rectangle(firstRow),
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
  const referenceImage = path.join(outputDir, 'reference-api-settings.png');
  const replicaImage = path.join(outputDir, 'replica-api-settings.png');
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
      `API settings SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
