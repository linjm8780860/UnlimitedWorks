import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/projects',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.999');

const projectSeeds = Array.from({ length: 6 }, (_, index) => ({
  id: `grid-project-${index + 1}`,
  name: `Grid Project ${index + 1}`,
  path: `/tmp/Grid Project ${index + 1}`,
  createdAt: Date.now() - index * 60_000,
  updatedAt: Date.now() - index * 30_000,
}));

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
        hwid: 'parity-audit',
        device_name: 'Parity Audit',
        files: [],
        ops: [],
        ffmpeg_available: false,
        ffprobe_available: false,
      }),
    }),
  );
}

async function openReferenceProjects(browser) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await configureReferenceRoutes(page);
  await page.addInitScript((projects) => {
    const originalSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((
      callback,
      delay,
      ...args
    ) => originalSetTimeout(
      callback,
      delay === 15_000 ? 80 : delay,
      ...args,
    ));
    localStorage.setItem(
      'uw_eula_accepted',
      JSON.stringify({ version: '1.1' }),
    );
    localStorage.setItem(
      'uw-tab-store',
      JSON.stringify({
        state: {
          recentProjects: projects.map((project) => ({
            rootPath: project.path,
            projectName: project.name,
            lastOpenedAt: project.updatedAt,
          })),
        },
        version: 0,
      }),
    );
  }, projectSeeds);
  await page.goto(referenceUrl, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page.waitForTimeout(2_300);
  await page.evaluate(() => {
    const splash = document.querySelector('#splash-screen');
    if (splash instanceof HTMLElement) splash.style.display = 'none';
    window.__splashReady = true;
  });
  await page.getByRole('button', { name: '项目', exact: true }).first().click();
  await page.waitForTimeout(500);
  return page;
}

async function openReplicaProjects(browser) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.addInitScript((projects) => {
    localStorage.setItem('uw-next-splash-shown', '1');
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          projects,
        },
        version: 3,
      }),
    );
  }, projectSeeds);
  await page.goto(`${replicaUrl}/projects`, {
    waitUntil: 'domcontentloaded',
    timeout: 60_000,
  });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.waitForTimeout(500);
  return page;
}

async function measureProjectsPage(page) {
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
    const searchInput = Array.from(document.querySelectorAll('input')).find(
      (input) => input.placeholder === '搜索项目名称或路径',
    );
    const sortSelect = Array.from(document.querySelectorAll('select')).find(
      (select) => select.getAttribute('aria-label') === '项目排序',
    );
    const projectCard = Array.from(
      document.querySelectorAll('article, div'),
    ).find((element) => {
      const bounds = element.getBoundingClientRect();
      return (
        bounds.width > 225 &&
        bounds.width < 232 &&
        bounds.height > 200 &&
        bounds.height < 210 &&
        element.textContent?.includes('Grid Project 1')
      );
    });
    const toolbarNames = ['资产', 'AI 对话', '工程管理', '保存/导出'];
    const globalToolCount = Array.from(
      document.querySelectorAll('button'),
    ).filter((button) => {
      const bounds = button.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return false;
      const style = getComputedStyle(button);
      if (
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0'
      ) {
        return false;
      }
      const name =
        button.getAttribute('title') ??
        button.getAttribute('aria-label') ??
        '';
      return toolbarNames.includes(name);
    }).length;
    return {
      heading: rectangle(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => heading.textContent?.trim() === '项目',
        ),
      ),
      search: rectangle(searchInput?.parentElement),
      sort: rectangle(sortSelect),
      projectCard: rectangle(projectCard),
      globalToolCount,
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
  const [referencePage, replicaPage] = await Promise.all([
    openReferenceProjects(browser),
    openReplicaProjects(browser),
  ]);
  const [reference, replica] = await Promise.all([
    measureProjectsPage(referencePage),
    measureProjectsPage(replicaPage),
  ]);
  const referenceImage = path.join(outputDir, 'reference-projects.png');
  const replicaImage = path.join(outputDir, 'replica-projects.png');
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
      `Projects SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
