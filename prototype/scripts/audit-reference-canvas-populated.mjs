import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/canvas-populated',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.98');
const minimumNodeSsim = Number(
  process.env.AUDIT_MIN_NODE_SSIM ?? '0.995',
);
const minimumDockSsim = Number(
  process.env.AUDIT_MIN_DOCK_SSIM ?? '0.985',
);
const minimumEditorSsim = Number(
  process.env.AUDIT_MIN_EDITOR_SSIM ?? '0.999',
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

async function createTextNode(page) {
  await page.mouse.dblclick(818, 362);
  await page.getByText('文本生成', { exact: true }).last().click();
  await page.waitForTimeout(600);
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
    const bySize = (width, height) =>
      Array.from(document.querySelectorAll('body *')).find((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          Math.round(bounds.width) === width &&
          Math.round(bounds.height) === height
        );
      });
    const node =
      document.querySelector('[data-canvas-node-id]') ??
      bySize(420, 280);
    const dock =
      document.querySelector('[data-canvas-node-prompt-dock]') ??
      bySize(360, 162);
    const editor =
      document.querySelector(
        '[data-rich-editor="1"][data-editor-variant="node"]',
      ) ??
      Array.from(document.querySelectorAll('[contenteditable="true"]')).find(
        (element) => {
          const bounds = element.getBoundingClientRect();
          return (
            Math.round(bounds.width) === 334 &&
            Math.round(bounds.height) === 90
          );
        },
      );
    return {
      node: rectangle(node),
      dock: rectangle(dock),
      editor: rectangle(editor),
      nodeText: node?.textContent?.replace(/\s+/g, ' ').trim(),
      editorPlaceholder: editor
        ? getComputedStyle(editor, '::before').content
        : null,
    };
  });
}

function ssim(referenceImage, replicaImage, filter = 'ssim') {
  const args = [
    '-hide_banner',
    '-i',
    referenceImage,
    '-i',
    replicaImage,
  ];
  if (filter !== 'ssim') {
    args.push('-lavfi', filter);
  } else {
    args.push('-lavfi', 'ssim');
  }
  args.push('-f', 'null', '-');
  const result = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(result.stderr || 'FFmpeg SSIM comparison failed.');
  }
  const match = /All:([0-9.]+)/.exec(
    `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  );
  if (!match) throw new Error('FFmpeg did not return an SSIM score.');
  return Number(match[1]);
}

function cropSsim(referenceImage, replicaImage, rectangle) {
  const { x, y, width, height } = rectangle;
  return ssim(
    referenceImage,
    replicaImage,
    `[0:v]crop=${width}:${height}:${x}:${y}[a];[1:v]crop=${width}:${height}:${x}:${y}[b];[a][b]ssim`,
  );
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
    createTextNode(referencePage),
    createTextNode(replicaPage),
  ]);
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-canvas-populated.png',
  );
  const replicaImage = path.join(
    outputDir,
    'replica-canvas-populated.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: referenceImage }),
    replicaPage.screenshot({ path: replicaImage }),
  ]);
  const score = ssim(referenceImage, replicaImage);
  const nodeScore = cropSsim(
    referenceImage,
    replicaImage,
    reference.node,
  );
  const dockScore = cropSsim(
    referenceImage,
    replicaImage,
    reference.dock,
  );
  const editorScore = cropSsim(
    referenceImage,
    replicaImage,
    reference.editor,
  );
  const result = {
    referenceUrl,
    replicaUrl,
    viewport: { width: 1440, height: 900 },
    score,
    nodeScore,
    dockScore,
    editorScore,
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
      `Populated Canvas SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
  if (nodeScore < minimumNodeSsim) {
    throw new Error(
      `Node SSIM ${nodeScore.toFixed(6)} is below ${minimumNodeSsim.toFixed(6)}.`,
    );
  }
  if (dockScore < minimumDockSsim) {
    throw new Error(
      `Dock SSIM ${dockScore.toFixed(6)} is below ${minimumDockSsim.toFixed(6)}.`,
    );
  }
  if (editorScore < minimumEditorSsim) {
    throw new Error(
      `Editor SSIM ${editorScore.toFixed(6)} is below ${minimumEditorSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
