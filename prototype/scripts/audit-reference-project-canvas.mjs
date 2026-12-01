import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';

const referenceUrl = process.env.REFERENCE_URL ?? 'http://localhost:55021';
const replicaUrl = process.env.REPLICA_URL ?? 'http://127.0.0.1:4173';
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/project-canvas',
);
const minimumSsim = Number(process.env.AUDIT_MIN_SSIM ?? '0.98');
const minimumSidebarSsim = Number(
  process.env.AUDIT_MIN_SIDEBAR_SSIM ?? '0.99',
);
const minimumPopulatedSsim = Number(
  process.env.AUDIT_MIN_POPULATED_SSIM ?? '0.98',
);
const minimumNodeSsim = Number(
  process.env.AUDIT_MIN_NODE_SSIM ?? '0.995',
);
const project = {
  id: 'parity-project',
  name: 'Parity Project',
  path: '/tmp/Parity Project',
  createdAt: 1_794_707_000_000,
  updatedAt: 1_794_707_000_000,
};
const apiKey = 'sk-parity-project-key';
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
  await page.route('http://127.0.0.1:9466/**', async (route) => {
    const request = route.request();
    const url = request.url();
    let body = {
      success: true,
      ok: true,
      files: [],
      ops: [],
      ffmpeg_available: true,
      ffprobe_available: true,
    };
    if (url.endsWith('/config')) {
      body = { save_path: '/tmp/UW Config', allow_overwrite: false };
    } else if (url.includes('/pick-folder')) {
      body = { success: true, path: project.path };
    } else if (url.includes('/list-files')) {
      body = { success: true, files: [] };
    } else if (url.includes('/fb/load')) {
      body = { success: false, error: 'not found' };
    }
    await route.fulfill({
      status: request.method() === 'HEAD' ? 404 : 200,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET,POST,HEAD,OPTIONS,DELETE',
        'access-control-allow-headers': '*',
      },
      body: JSON.stringify(body),
    });
  });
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
          apiConfigs: [
            {
              id: 'gpt-5.5',
              provider: 'GPT 5.5',
              displayName: 'GPT 5.5',
              modelName: 'gpt-5.5',
              type: 'Chat',
              contextWindowTokens: 1_000_000,
              chatModelCapability: 'multimodal',
              modelNameByBaseUrl: {
                'soullens.fun': 'gpt-5.5',
                'runninghub.ai': 'openai/gpt-5.5',
                'runninghub.cn': 'openai/gpt-5.5',
                'kwjm.com': 'gpt-5.5',
              },
              key,
              url,
              useGlobalBaseUrl: false,
              chatApiFormat: 'chat-completions',
            },
          ],
          apiPingResults: {
            'gpt-5.5': { ok: true, status: 200 },
          },
          uwPro: {
            key: '',
            active: true,
            checked: true,
            level: 'Pro',
            statusMsg: '已激活',
          },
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
  await page.getByRole('button', { name: '画布', exact: true }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: '工程管理' }).click();
  await page.getByRole('button', { name: '加载工程', exact: true }).click();
  await page
    .getByRole('button', { name: '折叠会话', exact: true })
    .waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForFunction(
    () => !document.body.innerText.includes('工程加载成功'),
    undefined,
    { timeout: 8_000 },
  );
}

async function openReplica(page) {
  await page.addInitScript(({ seed, key, url }) => {
    localStorage.setItem('uw-next-splash-shown', '1');
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          selectedProjectId: seed.id,
          projects: [seed],
        },
        version: 3,
      }),
    );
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
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'PARITY-RESEARCH',
          activatedAt: Date.now(),
          localDeviceId: 'parity-audit-device',
        },
        version: 1,
      }),
    );
  }, { seed: project, key: apiKey, url: baseUrl });
  await page.goto(
    `${replicaUrl}/canvas?project=${encodeURIComponent(project.id)}`,
    {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    },
  );
  await page
    .locator('[data-canvas-surface]')
    .waitFor({ state: 'visible', timeout: 30_000 });
  await page
    .getByRole('button', { name: '折叠会话', exact: true })
    .waitFor({ state: 'visible', timeout: 30_000 });
  await page.waitForTimeout(800);
}

async function measure(page) {
  return page.evaluate((projectPath) => {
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
    const projectName = buttonByTitle(projectPath);
    const projectRow = projectName?.parentElement;
    const collapse = buttonByTitle('折叠会话');
    const fresh = buttonByTitle('新会话');
    const more = buttonByTitle('更多');
    const empty = Array.from(document.querySelectorAll('div')).find(
      (element) =>
        normalize(element.textContent) === '暂无会话' &&
        element.getBoundingClientRect().width < 140,
    );
    const tab = Array.from(document.querySelectorAll('button')).find(
      (button) =>
        normalize(button.textContent) === 'Parity Project' &&
        button.getBoundingClientRect().y < 100,
    );
    const style = (element) => {
      if (!(element instanceof Element)) return null;
      const computed = getComputedStyle(element);
      return {
        color: computed.color,
        backgroundColor: computed.backgroundColor,
        padding: computed.padding,
        borderRadius: computed.borderRadius,
        fontSize: computed.fontSize,
        lineHeight: computed.lineHeight,
      };
    };
    const surface =
      document.querySelector('[data-canvas-surface]') ??
      Array.from(document.querySelectorAll('body *')).find((element) => {
        const bounds = element.getBoundingClientRect();
        return (
          Math.round(bounds.x) === 168 &&
          Math.round(bounds.y) === 32 &&
          Math.round(bounds.width) === 1272 &&
          Math.round(bounds.height) === 868
        );
      });
    return {
      sidebar: rectangle(document.querySelector('#workspace-sidebar')),
      projectRow: rectangle(projectRow),
      projectName: rectangle(projectName),
      collapse: rectangle(collapse),
      fresh: rectangle(fresh),
      more: rectangle(more),
      emptySessions: rectangle(empty),
      tab: rectangle(tab),
      surface: rectangle(surface),
      projectRowStyle: style(projectRow),
      projectNameStyle: style(projectName),
      tabStyle: style(tab),
    };
  }, project.path);
}

async function createTextNode(page) {
  await page.mouse.dblclick(818, 362);
  await page.getByText('文本生成', { exact: true }).last().click();
  await page.waitForTimeout(600);
  await page.mouse.click(1028, 502);
  await page.waitForTimeout(300);
}

async function measurePopulated(page) {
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
    const run =
      node instanceof Element
        ? Array.from(node.querySelectorAll('button')).find(
            (button) => button.textContent?.trim() === 'Run',
          )
        : null;
    return {
      node: rectangle(node),
      run: rectangle(run),
      runDisabled: run instanceof HTMLButtonElement ? run.disabled : null,
      runTitle:
        run instanceof HTMLButtonElement ? run.title : null,
      runText:
        run instanceof HTMLButtonElement ? run.textContent?.trim() : null,
      nodeRing: node
        ? getComputedStyle(node.firstElementChild ?? node).boxShadow
        : null,
    };
  });
}

async function fillNodePrompt(page, prompt) {
  await page.evaluate(() => {
    const editor = Array.from(
      document.querySelectorAll('[contenteditable="true"]'),
    ).find((element) => {
      const bounds = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return (
        bounds.width > 280 &&
        bounds.width < 380 &&
        bounds.height > 60 &&
        bounds.height < 150 &&
        style.display !== 'none' &&
        style.visibility !== 'hidden'
      );
    });
    if (!editor) {
      throw new Error(
        `Visible node prompt editor was not found: ${JSON.stringify(
          Array.from(
            document.querySelectorAll(
              '[contenteditable="true"]',
            ),
          ).map((element) => {
            const bounds = element.getBoundingClientRect();
            return {
              x: bounds.x,
              y: bounds.y,
              width: bounds.width,
              height: bounds.height,
              display: getComputedStyle(element).display,
              visibility: getComputedStyle(element).visibility,
            };
          }),
        )}`,
      );
    }
    editor.dataset.auditPromptEditor = '1';
  });
  await page.locator('[data-audit-prompt-editor="1"]').fill(prompt);
  await page.waitForTimeout(400);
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
  const [reference, replica] = await Promise.all([
    measure(referencePage),
    measure(replicaPage),
  ]);
  const referenceImage = path.join(
    outputDir,
    'reference-project-canvas.png',
  );
  const replicaImage = path.join(
    outputDir,
    'replica-project-canvas.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: referenceImage }),
    replicaPage.screenshot({ path: replicaImage }),
  ]);
  const score = ssim(referenceImage, replicaImage);
  const sidebarScore = ssim(
    referenceImage,
    replicaImage,
    '[0:v]crop=168:900:0:0[a];[1:v]crop=168:900:0:0[b];[a][b]ssim',
  );
  const result = {
    referenceUrl,
    replicaUrl,
    viewport: { width: 1440, height: 900 },
    score,
    sidebarScore,
    reference,
    replica,
    screenshots: { referenceImage, replicaImage },
  };
  await Promise.all([
    createTextNode(referencePage),
    createTextNode(replicaPage),
  ]);
  const [populatedReference, populatedReplica] = await Promise.all([
    measurePopulated(referencePage),
    measurePopulated(replicaPage),
  ]);
  const populatedReferenceImage = path.join(
    outputDir,
    'reference-project-canvas-populated.png',
  );
  const populatedReplicaImage = path.join(
    outputDir,
    'replica-project-canvas-populated.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: populatedReferenceImage }),
    replicaPage.screenshot({ path: populatedReplicaImage }),
  ]);
  const populatedScore = ssim(
    populatedReferenceImage,
    populatedReplicaImage,
  );
  const node = populatedReference.node;
  const nodeScore = node
    ? ssim(
        populatedReferenceImage,
        populatedReplicaImage,
        `[0:v]crop=${node.width}:${node.height}:${node.x}:${node.y}[a];[1:v]crop=${node.width}:${node.height}:${node.x}:${node.y}[b];[a][b]ssim`,
      )
    : 0;
  result.populatedScore = populatedScore;
  result.nodeScore = nodeScore;
  result.populatedReference = populatedReference;
  result.populatedReplica = populatedReplica;
  result.populatedScreenshots = {
    referenceImage: populatedReferenceImage,
    replicaImage: populatedReplicaImage,
  };
  assert.equal(populatedReference.runDisabled, true);
  assert.equal(populatedReplica.runDisabled, true);
  assert.equal(populatedReference.runTitle, '');
  assert.equal(populatedReplica.runTitle, '');
  await Promise.all([
    fillNodePrompt(referencePage, 'Parity connected project prompt'),
    fillNodePrompt(replicaPage, 'Parity connected project prompt'),
  ]);
  const [readyReference, readyReplica] = await Promise.all([
    measurePopulated(referencePage),
    measurePopulated(replicaPage),
  ]);
  const readyReferenceImage = path.join(
    outputDir,
    'reference-project-canvas-ready.png',
  );
  const readyReplicaImage = path.join(
    outputDir,
    'replica-project-canvas-ready.png',
  );
  await Promise.all([
    referencePage.screenshot({ path: readyReferenceImage }),
    replicaPage.screenshot({ path: readyReplicaImage }),
  ]);
  const readyScore = ssim(readyReferenceImage, readyReplicaImage);
  const readyNode = readyReference.node;
  const readyNodeScore = readyNode
    ? ssim(
        readyReferenceImage,
        readyReplicaImage,
        `[0:v]crop=${readyNode.width}:${readyNode.height}:${readyNode.x}:${readyNode.y}[a];[1:v]crop=${readyNode.width}:${readyNode.height}:${readyNode.x}:${readyNode.y}[b];[a][b]ssim`,
      )
    : 0;
  result.readyScore = readyScore;
  result.readyNodeScore = readyNodeScore;
  result.readyReference = readyReference;
  result.readyReplica = readyReplica;
  result.readyScreenshots = {
    referenceImage: readyReferenceImage,
    replicaImage: readyReplicaImage,
  };
  await writeFile(
    path.join(outputDir, 'summary.json'),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  console.log(JSON.stringify(result, null, 2));
  assert.deepEqual(replica.sidebar, reference.sidebar);
  assert.deepEqual(replica.projectRow, reference.projectRow);
  assert.deepEqual(replica.projectName, reference.projectName);
  assert.deepEqual(replica.collapse, reference.collapse);
  assert.deepEqual(replica.fresh, reference.fresh);
  assert.deepEqual(replica.more, reference.more);
  assert.deepEqual(replica.emptySessions, reference.emptySessions);
  assert.deepEqual(replica.tab, reference.tab);
  assert.deepEqual(replica.surface, reference.surface);
  assert.deepEqual(replica.projectRowStyle, reference.projectRowStyle);
  assert.deepEqual(replica.projectNameStyle, reference.projectNameStyle);
  assert.deepEqual(replica.tabStyle, reference.tabStyle);
  assert.deepEqual(populatedReplica.node, populatedReference.node);
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(
      Math.abs(populatedReplica.run[key] - populatedReference.run[key]) < 0.1,
      `Run ${key} differs by more than 0.1px.`,
    );
  }
  assert.equal(populatedReplica.runText, 'Run');
  assert.equal(populatedReference.runText, 'Run');
  assert.equal(readyReference.runDisabled, false);
  assert.equal(readyReplica.runDisabled, false);
  assert.equal(readyReference.runTitle, '');
  assert.equal(readyReplica.runTitle, '');
  if (score < minimumSsim) {
    throw new Error(
      `Project Canvas SSIM ${score.toFixed(6)} is below ${minimumSsim.toFixed(6)}.`,
    );
  }
  if (sidebarScore < minimumSidebarSsim) {
    throw new Error(
      `Project sidebar SSIM ${sidebarScore.toFixed(6)} is below ${minimumSidebarSsim.toFixed(6)}.`,
    );
  }
  if (populatedScore < minimumPopulatedSsim) {
    throw new Error(
      `Project-populated Canvas SSIM ${populatedScore.toFixed(6)} is below ${minimumPopulatedSsim.toFixed(6)}.`,
    );
  }
  if (nodeScore < minimumNodeSsim) {
    throw new Error(
      `Project-populated node SSIM ${nodeScore.toFixed(6)} is below ${minimumNodeSsim.toFixed(6)}.`,
    );
  }
  if (readyScore < minimumPopulatedSsim) {
    throw new Error(
      `Run-ready project Canvas SSIM ${readyScore.toFixed(6)} is below ${minimumPopulatedSsim.toFixed(6)}.`,
    );
  }
  if (readyNodeScore < minimumNodeSsim) {
    throw new Error(
      `Run-ready project node SSIM ${readyNodeScore.toFixed(6)} is below ${minimumNodeSsim.toFixed(6)}.`,
    );
  }
} finally {
  await browser.close();
}
