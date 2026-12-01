import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/canvas-comments',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.98');
const minimumCommentSsim = Number(
  process.env.AUDIT_MIN_COMMENT_SSIM ?? '0.97',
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

async function createComment(page) {
  await page.mouse.dblclick(818, 362);
  await page.getByText('文本生成', { exact: true }).last().click();
  await page.waitForTimeout(600);
  await page.mouse.click(1028, 502);
  await page.keyboard.press('c');
  await page.waitForTimeout(700);
  await page.mouse.click(780, 290);
  await page.mouse.move(260, 210);
  await page.waitForTimeout(400);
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
    const node =
      document.querySelector('[data-canvas-node-id]') ??
      Array.from(document.querySelectorAll('body *')).find((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          Math.round(bounds.x) === 818 &&
          Math.round(bounds.y) === 362 &&
          Math.round(bounds.width) === 420 &&
          Math.round(bounds.height) === 280
        );
      });
    const comment = document.querySelector('[data-comment-box-id]');
    const titlebar = document.querySelector('[data-cbox-titlebar-id]');
    const surface = comment?.firstElementChild;
    const toolbarRoot = document.querySelector('[data-cbox-toolbar]');
    const toolbar =
      Array.from(toolbarRoot?.querySelectorAll('*') ?? []).find((element) =>
        String(element.className).includes('bg-black/60'),
      ) ?? toolbarRoot;
    const label =
      titlebar?.querySelector('span') ??
      Array.from(document.querySelectorAll('span')).find(
        (element) => normalize(element.textContent) === '注释',
      );
    const style = (element) => {
      if (!(element instanceof Element)) return null;
      const computed = getComputedStyle(element);
      return {
        background: computed.backgroundColor,
        outline: computed.outline,
        borderRadius: computed.borderRadius,
        padding: computed.padding,
        alignItems: computed.alignItems,
        color: computed.color,
        fontSize: computed.fontSize,
        lineHeight: computed.lineHeight,
      };
    };
    return {
      node: rectangle(node),
      comment: rectangle(comment),
      titlebar: rectangle(titlebar),
      toolbar: rectangle(toolbar),
      label: rectangle(label),
      surfaceStyle: style(surface),
      titlebarStyle: style(titlebar),
      toolbarStyle: style(toolbar),
      labelStyle: style(label),
      labelText: normalize(label?.textContent),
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
  await Promise.all([createComment(referencePage), createComment(replicaPage)]);
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-canvas-comments.png',
  );
  const replicaImage = path.join(
    outputDir,
    'replica-canvas-comments.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: referenceImage }),
    replicaPage.screenshot({ path: replicaImage }),
  ]);
  const score = ssim(referenceImage, replicaImage);
  const comment = reference.comment;
  const commentScore = comment
    ? ssim(
        referenceImage,
        replicaImage,
        `[0:v]crop=${comment.width}:${comment.height}:${comment.x}:${comment.y}[a];[1:v]crop=${comment.width}:${comment.height}:${comment.x}:${comment.y}[b];[a][b]ssim`,
      )
    : 0;
  const result = {
    referenceUrl,
    replicaUrl,
    viewport: { width: 1440, height: 900 },
    score,
    commentScore,
    reference,
    replica,
    screenshots: { referenceImage, replicaImage },
  };
  await writeFile(
    path.join(outputDir, 'summary.json'),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  console.log(JSON.stringify(result, null, 2));
  assert.deepEqual(replica.node, reference.node);
  assert.deepEqual(replica.comment, reference.comment);
  assert.deepEqual(replica.titlebar, reference.titlebar);
  assert.deepEqual(replica.toolbar, reference.toolbar);
  assert.deepEqual(replica.label, reference.label);
  assert.deepEqual(replica.surfaceStyle, reference.surfaceStyle);
  assert.deepEqual(replica.titlebarStyle, reference.titlebarStyle);
  assert.deepEqual(replica.toolbarStyle, reference.toolbarStyle);
  assert.deepEqual(replica.labelStyle, reference.labelStyle);
  assert.equal(replica.labelText, reference.labelText);
  if (score < minimumSsim) {
    throw new Error(
      `Comment canvas SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
  if (commentScore < minimumCommentSsim) {
    throw new Error(
      `Comment crop SSIM ${commentScore.toFixed(6)} is below ${minimumCommentSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
