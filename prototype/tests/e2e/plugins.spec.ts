import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';
import { parseWebSearchResults } from '../../src/lib/web-search';
import { parseAutoReviewDecision } from '../../src/features/plugins/auto-review-policy';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem('uw-plugin-e2e-initialized') === '1') {
      return;
    }
    localStorage.clear();
    localStorage.setItem('uw-next-splash-shown', '1');
    window.sessionStorage.setItem('uw-plugin-e2e-initialized', '1');
  });
});

test('inherits the dark document theme through the modal portal', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '制作插件' });
  await expect(dialog).toBeVisible();

  const styles = await dialog.evaluate((element) => {
    const tabList = element.querySelector<HTMLElement>(
      '[role="tablist"][aria-label="插件编辑文件"]',
    );
    const activeTab = tabList?.querySelector<HTMLElement>(
      '[role="tab"][aria-selected="true"]',
    );
    const editor = element.querySelector<HTMLElement>(
      'textarea[aria-label="插件 TypeScript 源码"]',
    );
    const overlay = element.parentElement;
    if (!tabList || !activeTab || !editor || !overlay) return null;
    const dialogStyle = getComputedStyle(element);
    const tabListStyle = getComputedStyle(tabList);
    const activeTabStyle = getComputedStyle(activeTab);
    const editorStyle = getComputedStyle(editor);
    return {
      overlay: {
        dark: overlay.classList.contains('dark'),
        theme: overlay.getAttribute('data-theme'),
      },
      dialog: {
        color: dialogStyle.color,
        backgroundColor: dialogStyle.backgroundColor,
        borderTopColor: dialogStyle.borderTopColor,
      },
      tabList: {
        gap: tabListStyle.gap,
        borderBottomColor: tabListStyle.borderBottomColor,
      },
      activeTab: {
        color: activeTabStyle.color,
        borderBottomColor: activeTabStyle.borderBottomColor,
        paddingBottom: activeTabStyle.paddingBottom,
      },
      editor: {
        color: editorStyle.color,
        borderTopColor: editorStyle.borderTopColor,
      },
    };
  });

  expect(styles).toEqual({
    overlay: { dark: true, theme: 'dark' },
    dialog: {
      color: 'rgb(244, 244, 245)',
      backgroundColor: 'rgb(24, 24, 27)',
      borderTopColor: 'rgba(255, 255, 255, 0.1)',
    },
    tabList: {
      gap: '16px',
      borderBottomColor: 'rgb(228, 228, 231)',
    },
    activeTab: {
      color: 'rgb(244, 244, 245)',
      borderBottomColor: 'rgb(244, 244, 245)',
      paddingBottom: '8px',
    },
    editor: {
      color: 'rgb(228, 228, 231)',
      borderTopColor: 'rgba(255, 255, 255, 0.1)',
    },
  });
});

test('validates plugin source and executes a temporary preview', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'plugin-preview-conversation',
              title: 'Plugin Preview',
              messages: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
          activeConversationId: 'plugin-preview-conversation',
          selectedModel: 'GPT 5.5',
          toolApprovalMode: 'auto',
          runs: {},
        },
        version: 2,
      }),
    );
  });
  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '制作插件' });
  await dialog.getByRole('button', { name: '校验', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('编译通过', {
    timeout: 20_000,
  });
  await expect(dialog.getByRole('status')).toContainText('text_helper_zj1tg9');
  await expect(dialog.getByRole('status')).toContainText('sha256:');

  await dialog.getByRole('button', { name: '预览', exact: true }).click();
  await expect(
    dialog.getByText(/预览已启动，仅在当前对话临时生效/),
  ).toBeVisible({ timeout: 20_000 });
  await dialog.getByLabel('预览输入 JSON').fill(
    JSON.stringify({ text: 'preview-ok' }),
  );
  await dialog
    .getByRole('button', { name: '运行预览工具', exact: true })
    .click();
  await expect(dialog.getByText('PREVIEW-OK', { exact: true })).toBeVisible();

  await dialog.getByRole('button', { name: '停止预览', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: '预览', exact: true }),
  ).toBeVisible();
});

test('reports real compile, handler, and manifest validation errors', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '制作插件' });

  await dialog.getByLabel('插件 TypeScript 源码').fill(`export function describe() {
  return {
    tools: [{
      name: "broken_tool",
      description: "missing handler",
      handler: "missing"
    }]
  };
}`);
  await dialog.getByRole('button', { name: '校验', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('handler not found', {
    timeout: 20_000,
  });
  await expect(
    dialog.getByRole('button', { name: '校验', exact: true }),
  ).toBeEnabled();

  await dialog.getByLabel('插件 TypeScript 源码').fill(
    'export function describe( {',
  );
  await dialog.getByRole('button', { name: '校验', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('host.ts:1:', {
    timeout: 20_000,
  });
  await expect(
    dialog.getByRole('button', { name: '校验', exact: true }),
  ).toBeEnabled();

  await dialog.getByRole('tab', { name: '插件声明', exact: true }).click();
  await dialog.getByLabel('插件 JSON 声明').fill('{');
  await dialog.getByRole('button', { name: '校验', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    '插件声明必须是有效 JSON',
  );
});

test('requires an active conversation before preview starts', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '制作插件' });
  await dialog.getByRole('button', { name: '预览', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText(
    '请先创建或选择一个对话，再预览插件。',
  );
});

test('opens plugin detail and completes enable, disable, and uninstall lifecycle', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 视频处理', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await expect(detail.getByText('video-processing', { exact: true })).toBeVisible();
  await expect(detail.getByRole('heading', { name: /视频处理/ })).toBeVisible();
  await expect(
    detail.getByRole('heading', { name: /插件组成部分/ }),
  ).toBeVisible();
  await expect(
    detail.getByRole('heading', { name: /插件用法/ }),
  ).toBeVisible();
  await expect(detail.getByText(/Host offline/)).toBeVisible();

  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  const operation = detail.getByRole('region', { name: '插件安装操作' });
  await expect(operation.getByText('已完成', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    detail.getByText('运行中', { exact: true }).first(),
  ).toBeVisible();
  await expect(
    detail.getByRole('button', { name: '卸载', exact: true }),
  ).toBeDisabled();

  await detail
    .getByRole('button', { name: '停用插件', exact: true })
    .click();
  await expect(
    detail.getByText('已停用', { exact: true }).first(),
  ).toBeVisible();
  await detail.getByRole('button', { name: '卸载', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: '确认卸载插件' });
  await expect(confirm.getByRole('alertdialog')).toBeVisible();
  await confirm
    .getByRole('button', { name: '确认卸载', exact: true })
    .click();
  await expect(page.getByRole('main', { name: '插件' })).toBeVisible();
  await page.getByRole('tab', { name: /已安装插件/ }).click();
  await expect(
    page.getByText('暂无已安装插件', { exact: true }),
  ).toBeVisible();
});

test('cancels an in-flight plugin installation operation', async ({ page }) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '插件市场', exact: true }).click();
  const videoPlugin = page.locator('article').filter({ hasText: '视频处理' });
  await videoPlugin
    .getByRole('button', { name: '重新安装', exact: true })
    .click();
  const operations = page.getByRole('region', { name: '插件安装操作' });
  await operations.getByRole('button', { name: '取消', exact: true }).click();
  await expect(
    operations.getByText('已取消', { exact: true }),
  ).toBeVisible();
  await page.waitForTimeout(600);
  await page.getByRole('tab', { name: /已安装插件/ }).click();
  await expect(
    page.getByText('暂无已安装插件', { exact: true }),
  ).toBeVisible();
});

test('reconciles plugin operations interrupted by a page close', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-plugin-operations-domain',
      JSON.stringify({
        state: {
          operations: [
            {
              id: 'stale-plugin-operation',
              pluginId: 'video-processing',
              state: 'applying',
              startedAt: Date.now() - 10_000,
              updatedAt: Date.now() - 9_000,
            },
          ],
        },
        version: 1,
      }),
    );
  });
  await gotoForSpa(page, '/plugins');
  const operations = page.getByRole('region', { name: '插件安装操作' });
  await expect(operations.getByText('失败', { exact: true })).toBeVisible();
  await expect(
    operations.getByText('操作在页面关闭时中断，请重新安装。', {
      exact: true,
    }),
  ).toBeVisible();
});

test('probes built-in native dependencies and renders ready checks', async ({
  page,
}) => {
  const response = await page.request.get('/api/plugins/dependencies');
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    results: Array<{
      pluginId: string;
      state: string;
      checks: Array<{ id: string; command?: string }>;
    }>;
  };
  const video = payload.results.find(
    (result) => result.pluginId === 'video-processing',
  );
  expect(video).toBeTruthy();
  expect(['ready', 'missing']).toContain(video?.state);
  expect(video?.checks.map((check) => check.id)).toEqual([
    'ffmpeg',
    'ffprobe',
  ]);
  const installPlan = await page.request.get(
    '/api/plugins/dependencies/install?pluginId=video-processing',
  );
  expect(installPlan.ok()).toBe(true);
  const installPayload = (await installPlan.json()) as {
    status: { state: string };
    plan: {
      packageManager?: string;
      displayCommand?: string;
      autoInstall: boolean;
      reason: string;
    };
  };
  expect(installPayload.status.state).toBe(video?.state);
  expect(installPayload.plan.reason).toContain('FFmpeg');
  if (video?.state === 'ready') {
    const autoInstall = await page.request.post(
      '/api/plugins/dependencies/install',
      { data: { pluginId: 'video-processing', autoInstall: true } },
    );
    expect(autoInstall.ok()).toBe(true);
    expect((await autoInstall.json()).state).toBe('ready');
  }

  await page.route('**/api/plugins/dependencies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        results: [
          {
            pluginId: 'video-processing',
            state: 'ready',
            checkedAt: Date.now(),
            checks: [
              {
                id: 'ffmpeg',
                label: 'FFmpeg',
                required: true,
                available: true,
                path: '/opt/homebrew/bin/ffmpeg',
                version: 'ffmpeg version 8.0',
              },
              {
                id: 'ffprobe',
                label: 'FFprobe',
                required: true,
                available: true,
                path: '/opt/homebrew/bin/ffprobe',
                version: 'ffprobe version 8.0',
              },
            ],
          },
        ],
      }),
    });
  });
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await expect(
    page.getByText('运行时依赖就绪', { exact: true }).first(),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '查看插件 视频处理', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  const dependencies = detail.getByLabel('插件原生依赖');
  await expect(dependencies.getByText(/\/opt\/homebrew\/bin\/ffmpeg/)).toBeVisible();
  await expect(dependencies.getByText(/ffmpeg version 8.0/)).toBeVisible();
  await expect(
    dependencies.getByRole('button', { name: '重新检查', exact: true }),
  ).toBeVisible();
  await dependencies
    .getByRole('button', { name: '安装/修复依赖', exact: true })
    .click();
  const installer = page.getByRole('dialog', {
    name: '安装插件原生依赖',
  });
  await expect(installer.getByText('依赖已就绪，无需安装。')).toBeVisible();
  await installer.getByRole('button', { name: '关闭', exact: true }).click();
});

test('renders missing native dependency state explicitly', async ({ page }) => {
  await page.route('**/api/plugins/dependencies', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        results: [
          {
            pluginId: 'video-processing',
            state: 'missing',
            checkedAt: Date.now(),
            checks: [
              {
                id: 'ffmpeg',
                label: 'FFmpeg',
                required: true,
                available: false,
                error: 'PATH 中未找到 ffmpeg',
              },
              {
                id: 'ffprobe',
                label: 'FFprobe',
                required: true,
                available: false,
                error: 'PATH 中未找到 ffprobe',
              },
            ],
          },
        ],
      }),
    });
  });
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await expect(
    page.getByText('缺少 FFmpeg / FFprobe', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '查看插件 视频处理', exact: true })
    .click();
  const dependencies = page
    .getByRole('main', { name: '插件详情' })
    .getByLabel('插件原生依赖');
  await expect(
    dependencies.getByText('PATH 中未找到 ffmpeg', { exact: true }),
  ).toBeVisible();
  await expect(dependencies.getByText(/缺少必需命令/)).toBeVisible();
});

test('runs native plugin dependency checks and installation through the desktop host', async ({
  page,
}) => {
  let apiDependencyRequests = 0;
  await page.route('**/api/plugins/dependencies**', async (route) => {
    apiDependencyRequests += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'web fallback should not run' }),
    });
  });
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __desktopDependencyCalls?: string[];
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const calls: string[] = [];
    let installed = false;
    desktopWindow.__desktopDependencyCalls = calls;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        calls.push(command);
        if (command === 'plugin:probe-dependencies') {
          const checks = [
            {
              id: 'ffmpeg',
              label: 'FFmpeg',
              required: true,
              available: installed,
              ...(installed
                ? {
                    path: '/opt/homebrew/bin/ffmpeg',
                    version: 'ffmpeg version 8.0',
                  }
                : { error: 'PATH 中未找到 ffmpeg' }),
            },
            {
              id: 'ffprobe',
              label: 'FFprobe',
              required: true,
              available: installed,
              ...(installed
                ? {
                    path: '/opt/homebrew/bin/ffprobe',
                    version: 'ffprobe version 8.0',
                  }
                : { error: 'PATH 中未找到 ffprobe' }),
            },
          ];
          return {
            results: [
              {
                pluginId: 'video-processing',
                state: installed ? 'ready' : 'missing',
                checks,
                checkedAt: Date.now(),
              },
            ],
          };
        }
        if (command === 'plugin:plan-dependency-install') {
          return {
            plan: {
              pluginId: 'video-processing',
              platform: 'darwin',
              packageManager: 'Homebrew',
              command: ['/opt/homebrew/bin/brew', 'install', 'ffmpeg'],
              displayCommand: 'brew install ffmpeg',
              autoInstall: true,
              reason: '将在桌面宿主安装 FFmpeg。',
            },
          };
        }
        if (command === 'plugin:run-dependency-install') {
          installed = true;
          return {
            state: 'ready',
            status: {
              pluginId: 'video-processing',
              state: 'ready',
              checkedAt: Date.now(),
              checks: [
                {
                  id: 'ffmpeg',
                  label: 'FFmpeg',
                  required: true,
                  available: true,
                  path: '/opt/homebrew/bin/ffmpeg',
                  version: 'ffmpeg version 8.0',
                },
                {
                  id: 'ffprobe',
                  label: 'FFprobe',
                  required: true,
                  available: true,
                  path: '/opt/homebrew/bin/ffprobe',
                  version: 'ffprobe version 8.0',
                },
              ],
            },
          };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await expect(
    page.getByText('缺少 FFmpeg / FFprobe', { exact: true }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: '查看插件 视频处理', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail
    .getByLabel('插件原生依赖')
    .getByRole('button', { name: '安装/修复依赖', exact: true })
    .click();
  const installer = page.getByRole('dialog', {
    name: '安装插件原生依赖',
  });
  await expect(installer.getByText('brew install ffmpeg')).toBeVisible();
  await installer
    .getByRole('button', { name: '自动安装', exact: true })
    .click();
  await expect(
    installer.getByText('依赖安装完成，已重新检查。', {
      exact: true,
    }),
  ).toBeVisible();
  await installer.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(
    detail.getByText('/opt/homebrew/bin/ffmpeg'),
  ).toBeVisible();
  expect(apiDependencyRequests).toBe(0);
  expect(
    await page.evaluate(
      () =>
        (
          window as typeof window & {
            __desktopDependencyCalls?: string[];
          }
        ).__desktopDependencyCalls ?? [],
    ),
  ).toEqual(
    expect.arrayContaining([
      'plugin:probe-dependencies',
      'plugin:plan-dependency-install',
      'plugin:run-dependency-install',
    ]),
  );
});

test('executes pure source plugins through the native desktop host contract', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type NativePluginExecution = {
      pluginId?: string;
      program?: {
        format?: string;
        code?: string;
        hash?: string;
        sourceBytes?: number;
        compiledBytes?: number;
      };
      toolName?: string;
      input?: unknown;
      capabilities?: string[];
      settings?: Record<string, unknown>;
      timeoutMs?: number;
    };
    type DesktopWindow = typeof window & {
      __nativePluginExecutions?: NativePluginExecution[];
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const executions: NativePluginExecution[] = [];
    desktopWindow.__nativePluginExecutions = executions;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        if (command === 'plugin:execute-tool') {
          const execution = args as NativePluginExecution;
          executions.push(execution);
          const input =
            execution.input && typeof execution.input === 'object'
              ? (execution.input as Record<string, unknown>)
              : {};
          return {
            ok: true,
            result: {
              engine: 'native-host',
              text: input.text,
            },
            executionId: 'native-plugin-execution-1',
            durationMs: 12,
          };
        }
        if (command === 'plugin:probe-dependencies') {
          return { results: [] };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const creator = page.getByRole('dialog', { name: '制作插件' });
  await creator.getByRole('button', { name: '安装插件', exact: true }).click();
  await expect(
    page.getByText('Text Helper', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole('button', { name: '查看插件 Text Helper', exact: true })
    .click();
  await page.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', { name: '运行插件 · Text Helper' });
  await runtime.getByLabel('输入 JSON').fill('{"text":"native-path"}');
  await runtime.getByRole('button', { name: '运行工具', exact: true }).click();
  await expect(runtime.getByText(/"engine": "native-host"/)).toBeVisible({
    timeout: 20_000,
  });

  const executions = await page.evaluate(
    () =>
      (
        window as typeof window & {
          __nativePluginExecutions?: Array<{
            pluginId?: string;
            program?: {
              format?: string;
              code?: string;
              hash?: string;
              sourceBytes?: number;
              compiledBytes?: number;
            };
            toolName?: string;
            input?: unknown;
            capabilities?: string[];
            settings?: Record<string, unknown>;
            timeoutMs?: number;
          }>;
        }
      ).__nativePluginExecutions ?? [],
  );
  expect(executions).toHaveLength(1);
  expect(executions[0]).toMatchObject({
    pluginId: 'text-helper',
    toolName: 'text_helper_zj1tg9',
    input: { text: 'native-path' },
    capabilities: [],
    settings: { uppercase: true },
    timeoutMs: 30_000,
  });
  expect(executions[0]?.program?.format).toBe('uw-plugin-program.v1');
  expect(executions[0]?.program?.hash).toMatch(/^sha256:[a-f0-9]{64}$/);
  expect(executions[0]?.program?.code).toContain(
    'exports.transform',
  );
  expect(executions[0]?.program?.sourceBytes).toBeGreaterThan(0);
  expect(executions[0]?.program?.compiledBytes).toBe(
    new TextEncoder().encode(executions[0]?.program?.code ?? '').byteLength,
  );
});

test('applies plugin settings in the worker and disables component tools', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('button', { name: '制作插件', exact: true }).click();
  const creator = page.getByRole('dialog', { name: '制作插件' });
  await creator.getByRole('button', { name: '安装插件', exact: true }).click();
  await expect(
    page.getByText('Text Helper', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole('button', { name: '查看插件 Text Helper', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await expect(
    detail.getByRole('heading', { name: '插件设置', exact: true }),
  ).toBeVisible();
  const uppercase = detail.getByRole('switch', { name: '转换为大写' });
  await expect(uppercase).toBeChecked();

  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', { name: '运行插件 · Text Helper' });
  await runtime.getByLabel('输入 JSON').fill('{"text":"MiXeD"}');
  await runtime.getByRole('button', { name: '运行工具', exact: true }).click();
  await expect(runtime.getByText('MIXED', { exact: true })).toBeVisible();
  await runtime.getByRole('button', { name: '关闭', exact: true }).click();

  await uppercase.click();
  await expect(uppercase).not.toBeChecked();
  await page.reload();
  await page
    .getByRole('button', { name: '查看插件 Text Helper', exact: true })
    .click();
  const reloadedDetail = page.getByRole('main', { name: '插件详情' });
  await expect(
    reloadedDetail.getByRole('switch', { name: '转换为大写' }),
  ).not.toBeChecked();
  await reloadedDetail
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  const reloadedRuntime = page.getByRole('dialog', {
    name: '运行插件 · Text Helper',
  });
  await reloadedRuntime.getByLabel('输入 JSON').fill('{"text":"MiXeD"}');
  await reloadedRuntime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(reloadedRuntime.getByText('mixed', { exact: true })).toBeVisible();
  await reloadedRuntime.getByRole('button', { name: '关闭', exact: true }).click();

  const component = reloadedDetail.getByRole('switch', {
    name: '启用组件 text_helper_zj1tg9',
  });
  await expect(component).toBeChecked();
  await component.click();
  await expect(component).not.toBeChecked();
  await expect(
    reloadedDetail.getByRole('button', { name: '运行工具', exact: true }),
  ).toBeDisabled();
});

test('runs built-in video processing tools against a real media fixture', async ({
  page,
}) => {
  const videoBytes = await readFile('tests/fixtures/depth-sequence.webm');
  const dataUrl = `data:video/webm;base64,${videoBytes.toString('base64')}`;
  const probe = await page.request.post('/api/plugins/video-processing', {
    data: { action: 'probe', dataUrl },
  });
  expect(probe.ok()).toBe(true);
  const probePayload = (await probe.json()) as {
    metadata: { format?: { duration?: string }; streams?: unknown[] };
    bytes: number;
  };
  expect(probePayload.metadata.format?.duration).toBe('2.000000');
  expect(probePayload.metadata.streams?.length).toBeGreaterThan(0);
  expect(probePayload.bytes).toBe(videoBytes.length);

  const frame = await page.request.post('/api/plugins/video-processing', {
    data: { action: 'frame', dataUrl, timestamp: 0.5 },
  });
  expect(frame.ok()).toBe(true);
  const framePayload = (await frame.json()) as { dataUrl: string };
  expect(framePayload.dataUrl).toMatch(/^data:image\/png;base64,/);

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 视频处理', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  const run = detail.getByRole('button', { name: '运行工具', exact: true });
  await expect(run).toBeEnabled();
  await run.click();
  const runtime = page.getByRole('dialog', {
    name: '运行插件 · 视频处理',
  });
  await runtime.getByLabel('输入 JSON').fill(JSON.stringify({ dataUrl }));
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.getByText(/"codec_name"/)).toBeVisible({
    timeout: 20_000,
  });

  await runtime.getByLabel('工具').selectOption('extract_video_frame');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({ dataUrl, timestamp: 0.5 }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.getByText(/data:image\/png;base64,/)).toBeVisible({
    timeout: 20_000,
  });
});

test('parses HTML search results and honors the result limit', () => {
  const html = `
    <div class="result__body">
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fone&amp;rut=x">
        Example &amp; One
      </a>
      <a class="result__snippet">First <b>snippet</b> &quot;text&quot;</a>
    </div>
    <div class="result__body">
      <a class="result__a" href="https://example.com/two">Example Two</a>
      <a class="result__snippet">Second snippet</a>
    </div>
  `;
  expect(parseWebSearchResults(html, 2)).toEqual([
    {
      title: 'Example & One',
      url: 'https://example.com/one',
      snippet: 'First snippet "text"',
    },
    {
      title: 'Example Two',
      url: 'https://example.com/two',
      snippet: 'Second snippet',
    },
  ]);
  expect(parseWebSearchResults(html, 1)).toHaveLength(1);
  const bingHtml = `
    <ol>
      <li class="b_algo">
        <h2><a href="https://openai.com/research/">OpenAI <strong>Research</strong></a></h2>
        <div class="b_caption"><p class="b_lineclamp2">Research updates from OpenAI.</p></div>
      </li>
      <li class="b_algo">
        <h2><a href="https://example.com/docs">Example Docs</a></h2>
        <div class="b_caption"><p class="b_lineclamp2">Example documentation.</p></div>
      </li>
    </ol>
  `;
  expect(parseWebSearchResults(bingHtml, 1)).toEqual([
    {
      title: 'OpenAI Research',
      url: 'https://openai.com/research/',
      snippet: 'Research updates from OpenAI.',
    },
  ]);
});

test('switches the web-search provider off and hides its runtime tools', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 网页搜索', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    detail.getByRole('heading', { name: '插件设置', exact: true }),
  ).toBeVisible();
  const provider = detail.getByLabel('搜索提供方');
  await expect(provider).toHaveValue('byted');
  await expect(
    detail.getByRole('button', { name: '运行工具', exact: true }),
  ).toBeVisible();
  await provider.selectOption('off');
  await expect(
    detail.getByText('可运行工具', { exact: true }),
  ).toHaveCount(0);
  await expect(
    detail.getByRole('button', { name: '运行工具', exact: true }),
  ).toHaveCount(0);
});

test('transcribes voice input through configured plugin settings', async ({
  page,
}) => {
  let requestCount = 0;
  let lastAuthorization = '';
  let lastContentType = '';
  let lastLanguageSeen = false;
  const server = http.createServer((request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      requestCount += 1;
      lastAuthorization = request.headers.authorization ?? '';
      lastContentType = request.headers['content-type'] ?? '';
      const body = Buffer.concat(chunks).toString('utf8');
      lastLanguageSeen = body.includes('zh');
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ transcript: '语音转写结果' }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Voice mock server failed');
    }
    const endpoint = `http://127.0.0.1:${address.port}/transcribe`;
    const audioDataUrl = `data:audio/webm;base64,${Buffer.from(
      'mock-audio-bytes',
    ).toString('base64')}`;
    const direct = await page.request.post('/api/plugins/voice-input', {
      data: {
        audioDataUrl,
        endpoint,
        apiKey: 'voice-test-key',
        language: 'zh',
      },
    });
    expect(direct.ok()).toBe(true);
    expect((await direct.json()).text).toBe('语音转写结果');
    expect(lastAuthorization).toBe('Bearer voice-test-key');
    expect(lastContentType).toContain('multipart/form-data');
    expect(lastLanguageSeen).toBe(true);

    await gotoForSpa(page, '/plugins');
    await page.getByRole('tab', { name: '内置插件', exact: true }).click();
    await page
      .getByRole('button', { name: '查看插件 语音输入', exact: true })
      .click();
    const detail = page.getByRole('main', { name: '插件详情' });
    await detail.getByRole('button', { name: '重新安装', exact: true }).click();
    await expect(
      detail
        .getByRole('region', { name: '插件安装操作' })
        .getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await detail.getByLabel('转写服务地址').fill(endpoint);
    await detail.getByLabel('API Key').fill('voice-test-key');
    await detail.getByLabel('识别语言').selectOption('zh');
    await detail.getByRole('button', { name: '运行工具', exact: true }).click();
    const runtime = page.getByRole('dialog', {
      name: '运行插件 · 语音输入',
    });
    await runtime.getByLabel('输入 JSON').fill(JSON.stringify({ audioDataUrl }));
    await runtime
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    await expect(runtime.getByText(/语音转写结果/)).toBeVisible();
    expect(requestCount).toBe(2);
    expect(lastAuthorization).toBe('Bearer voice-test-key');
    expect(lastLanguageSeen).toBe(true);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('runs the controlled terminal plugin with a granted capability', async ({
  page,
}) => {
  const direct = await page.request.post('/api/plugins/terminal', {
    data: {
      program: 'pwd',
      args: [],
      timeoutMs: 5_000,
      maxOutputBytes: 4_096,
    },
  });
  expect(direct.ok()).toBe(true);
  const directPayload = (await direct.json()) as {
    stdout: string;
    cwd: string;
    exitCode: number;
  };
  expect(directPayload.stdout.trim()).toBe(directPayload.cwd);
  expect(directPayload.exitCode).toBe(0);

  const rejected = await page.request.post('/api/plugins/terminal', {
    data: { program: 'sh', args: ['-lc', 'rm -rf /'] },
  });
  expect(rejected.status()).toBe(400);
  expect((await rejected.json()).error).toContain('not allowlisted');

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 终端', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await detail.getByLabel('命令超时').fill('5000');
  await detail.getByLabel('最大输出').fill('4096');
  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', {
    name: '运行插件 · 终端',
  });
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({ program: 'pwd', args: [] }),
  );
  await expect(
    runtime.getByRole('button', { name: '运行工具', exact: true }),
  ).toBeDisabled();
  await runtime
    .getByLabel('授予 terminal 能力 终端')
    .click();
  await expect(
    runtime.getByRole('button', { name: '运行工具', exact: true }),
  ).toBeEnabled();
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.getByText(/"stdout"/)).toBeVisible();
  await expect(runtime.getByText(/\/Users\/linjm\/Desktop\/work\/allWork\/UnlimitedWorks\/prototype/)).toBeVisible();
});

test('applies the installed agent-loop tool round policy', async ({ page }) => {
  let requests = 0;
  const server = http.createServer((request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/v1/chat/completions'
    ) {
      response.writeHead(404).end();
      return;
    }
    request.resume();
    request.on('end', () => {
      requests += 1;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '',
                tool_calls: [
                  {
                    id: `loop-${requests}`,
                    type: 'function',
                    function: {
                      name: 'unavailable_loop_tool',
                      arguments: '{}',
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Agent loop mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        if (sessionStorage.getItem('uw-agent-loop-seeded') === '1') return;
        sessionStorage.setItem('uw-agent-loop-seeded', '1');
        const now = Date.now();
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: { baseUrl: apiBaseUrl, apiKey: 'loop-key' },
              },
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-workspace-domain',
          JSON.stringify({
            state: {
              workspaces: [],
              selectedWorkspaceId: 'loop-project',
              projects: [
                {
                  id: 'loop-project',
                  name: 'Loop Project',
                  path: '~/UnlimitedWorks/Loop Project',
                  createdAt: now,
                  updatedAt: now,
                },
              ],
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-chat-domain',
          JSON.stringify({
            state: {
              selectedModel: 'GPT 5.5',
              toolApprovalMode: 'auto',
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-plugins-domain',
          JSON.stringify({
            state: {
              plugins: [
                {
                  id: 'agent-loop',
                  name: 'Agent 循环',
                  version: '0.1.0',
                  description: '控制 Agent 工具循环。',
                  tags: ['Agent'],
                  enabled: true,
                  tools: [],
                  capabilities: [],
                  settings: [
                    {
                      id: 'maxToolRounds',
                      label: '最大工具循环',
                      kind: 'number',
                      defaultValue: 4,
                    },
                    {
                      id: 'maxConsecutiveToolFailures',
                      label: '连续工具失败上限',
                      kind: 'number',
                      defaultValue: 2,
                    },
                  ],
                  installedAt: now,
                },
              ],
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-plugin-settings-domain',
          JSON.stringify({
            state: {
              values: {
                'agent-loop': {
                  maxToolRounds: 1,
                  maxConsecutiveToolFailures: 1,
                },
              },
            },
            version: 1,
          }),
        );
      },
      { apiBaseUrl: baseUrl },
    );
    await gotoForSpa(page, '/');
    const input = page.getByRole('textbox', { name: '消息输入' });
    await input.fill('Run a bounded agent loop');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect
      .poll(() => requests, { timeout: 10_000 })
      .toBeGreaterThan(0);
    await page.waitForTimeout(1_000);
    expect(requests).toBe(1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('runs a one-shot subagent without exposing tools', async ({ page }) => {
  let requestBody: {
    messages?: Array<{ role: string; content: string }>;
    tools?: unknown[];
  } = {};
  const server = http.createServer((request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/v1/chat/completions'
    ) {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      requestBody = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        messages?: Array<{ role: string; content: string }>;
        tools?: unknown[];
      };
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          choices: [{ message: { content: 'subagent-answer' } }],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Subagent mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        if (sessionStorage.getItem('uw-subagent-seeded') === '1') return;
        sessionStorage.setItem('uw-subagent-seeded', '1');
        const now = Date.now();
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: { baseUrl: apiBaseUrl, apiKey: 'subagent-key' },
              },
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-chat-domain',
          JSON.stringify({
            state: {
              conversations: [
                {
                  id: 'subagent-parent',
                  title: 'Subagent Parent',
                  messages: [],
                  createdAt: now,
                  updatedAt: now,
                },
              ],
              activeConversationId: 'subagent-parent',
              selectedModel: 'GPT 5.5',
              toolApprovalMode: 'auto',
              runs: {},
            },
            version: 2,
          }),
        );
      },
      { apiBaseUrl: baseUrl },
    );
    await gotoForSpa(page, '/plugins');
    await page.getByRole('tab', { name: '内置插件', exact: true }).click();
    await page
      .getByRole('button', { name: '查看插件 子智能体', exact: true })
      .click();
    const detail = page.getByRole('main', { name: '插件详情' });
    await detail.getByRole('button', { name: '重新安装', exact: true }).click();
    await expect(
      detail
        .getByRole('region', { name: '插件安装操作' })
        .getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await detail
      .getByLabel('子智能体 System Prompt')
      .fill('你是独立子智能体，只输出明确结论。');
    await detail.getByRole('button', { name: '运行工具', exact: true }).click();
    const runtime = page.getByRole('dialog', {
      name: '运行插件 · 子智能体',
    });
    await runtime.getByLabel('输入 JSON').fill(
      JSON.stringify({
        task: '分析这个子任务',
        context: '仅有这一段上下文',
      }),
    );
    await runtime
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    await expect(runtime.getByText(/subagent-answer/)).toBeVisible();
    const subagentConversation = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      return JSON.parse(raw ?? '{}').state?.conversations?.find(
        (conversation: { origin?: string }) =>
          conversation.origin === 'subagent',
      ) as { id?: string; title?: string } | undefined;
    });
    expect(subagentConversation?.id).toBeTruthy();
    expect(subagentConversation?.title).toContain('分析这个子任务');
    expect(requestBody.tools).toBeUndefined();
    expect(requestBody.messages?.[0]).toEqual({
      role: 'system',
      content: '你是独立子智能体，只输出明确结论。',
    });
    expect(requestBody.messages?.[1].content).toContain('仅有这一段上下文');
    expect(requestBody.messages?.[1].content).toContain('任务：分析这个子任务');
    await runtime.getByRole('button', { name: '关闭', exact: true }).click();

    await gotoForSpa(page, '/canvas');
    await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
    await page
      .getByRole('button', { name: '1 个子智能体', exact: true })
      .click();
    const subagentDialog = page.getByRole('dialog', {
      name: '子智能体',
      exact: true,
    });
    await expect(
      subagentDialog.getByText(subagentConversation?.title ?? '', {
        exact: true,
      }),
    ).toBeVisible();
    await subagentDialog
      .getByRole('button', {
        name: `打开子智能体会话 ${subagentConversation?.title ?? ''}`,
        exact: true,
      })
      .click();
    await expect(
      page.getByText('一次性子智能体记录，不支持继续发送消息。', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText('subagent-answer', { exact: true }),
    ).toBeVisible();
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('parses auto-review decisions and fails closed', () => {
  expect(parseAutoReviewDecision('{"allow":true,"reason":"safe"}')).toEqual({
    allow: true,
    reason: 'safe',
  });
  expect(
    parseAutoReviewDecision('```json\n{"allow":false,"reason":"delete"}\n```'),
  ).toEqual({ allow: false, reason: 'delete' });
  expect(parseAutoReviewDecision('not-json')).toEqual({
    allow: false,
    reason: '审查模型返回了无效 JSON。',
  });
  expect(parseAutoReviewDecision('{"reason":"missing"}')).toEqual({
    allow: false,
    reason: '审查模型返回了无效的 allow 字段。',
  });
});

test('auto-reviews canvas tools before executing them', async ({ page }) => {
  let reviewRequests = 0;
  let mainRequests = 0;
  const server = http.createServer((request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/v1/chat/completions'
    ) {
      response.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        tools?: unknown[];
        messages?: Array<{
          role?: string;
          content?: string;
        }>;
      };
      const systemContent = String(
        body.messages?.find((message) => message.role === 'system')
          ?.content ?? '',
      );
      response.writeHead(200, { 'Content-Type': 'application/json' });
      if (systemContent.includes('工具调用安全审查器')) {
        reviewRequests += 1;
        expect(body.tools).toBeUndefined();
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"allow":true,"reason":"创建文本节点风险可控"}',
                },
              },
            ],
          }),
        );
        return;
      }
      mainRequests += 1;
      const hasToolResult = (body.messages ?? []).some(
        (message) => message.role === 'tool',
      );
      if (!hasToolResult) {
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'auto-review-create',
                      type: 'function',
                      function: {
                        name: 'create_text_node',
                        arguments: JSON.stringify({
                          title: 'Auto Review Node',
                          content: 'created after review',
                        }),
                      },
                    },
                  ],
                },
              },
            ],
          }),
        );
      } else {
        response.end(
          JSON.stringify({
            choices: [
              { message: { content: 'auto-review-created' } },
            ],
          }),
        );
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Auto-review mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        if (sessionStorage.getItem('uw-auto-review-seeded') === '1') return;
        sessionStorage.setItem('uw-auto-review-seeded', '1');
        const now = Date.now();
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: { baseUrl: apiBaseUrl, apiKey: 'review-key' },
              },
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-chat-domain',
          JSON.stringify({
            state: {
              conversations: [],
              activeConversationId: null,
              selectedModel: 'GPT 5.5',
              toolApprovalMode: 'review',
              runs: {},
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-plugins-domain',
          JSON.stringify({
            state: {
              plugins: [
                {
                  id: 'auto-review',
                  name: 'Auto review',
                  version: '0.2.0',
                  description: '模型自动审查工具调用。',
                  tags: ['Permission'],
                  enabled: true,
                  tools: [],
                  capabilities: [],
                  settings: [
                    {
                      id: 'strictReview',
                      label: '严格审查',
                      kind: 'boolean',
                      defaultValue: true,
                    },
                    {
                      id: 'model',
                      label: '审查模型',
                      kind: 'text',
                      defaultValue: '',
                    },
                  ],
                  installedAt: now,
                },
              ],
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-plugin-settings-domain',
          JSON.stringify({
            state: {
              values: {
                'auto-review': { strictReview: true, model: '' },
              },
            },
            version: 1,
          }),
        );
      },
      { apiBaseUrl: baseUrl },
    );
    await gotoForSpa(page, '/canvas');
    await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
    await expect(
      page.getByRole('button', { name: '切换工具审批模式' }),
    ).toContainText('审查');
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('创建一个经过审查的文本节点');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('Auto Review Node', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText('auto-review-created', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    await page.getByRole('tab', { name: '轨迹', exact: true }).click();
    await expect(
      page.getByText('调用工具 create_text_node', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('工具完成 create_text_node', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('运行完成', { exact: true }),
    ).toBeVisible();
    expect(reviewRequests).toBe(1);
    expect(mainRequests).toBe(2);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('shares the agent-team task board between UI and built-in tools', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 智能体团队', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    detail.getByRole('heading', { name: '共享任务看板', exact: true }),
  ).toBeVisible();

  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', {
    name: '运行插件 · 智能体团队',
  });
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      title: 'Shared Team Task',
      description: 'Created through the built-in team tool',
      assignee: 'Lead Agent',
      status: 'in-progress',
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('Shared Team Task');
  await expect(
    detail
      .getByRole('article')
      .getByText('Shared Team Task', { exact: true }),
  ).toBeVisible();
  const status = detail.getByLabel('团队任务状态 Shared Team Task');
  await status.selectOption('done');
  await expect(status).toHaveValue('done');
  await runtime.getByRole('button', { name: '关闭', exact: true }).click();

  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const listRuntime = page.getByRole('dialog', {
    name: '运行插件 · 智能体团队',
  });
  await listRuntime.getByLabel('工具').selectOption('team_list_tasks');
  await listRuntime.getByLabel('输入 JSON').fill(
    JSON.stringify({ status: 'done' }),
  );
  await listRuntime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(listRuntime.locator('pre')).toContainText('Shared Team Task');
  await expect(listRuntime.locator('pre')).toContainText('"status": "done"');
});

test('enforces agent-team dependencies and persists automation links', async ({
  page,
}) => {
  const persistedTasks = () =>
    page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-agent-team-domain');
      if (!raw) return [];
      return JSON.parse(raw).state.tasks as Array<{
        id: string;
        title: string;
        automationId?: string;
      }>;
    });

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 智能体团队', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', {
    name: '运行插件 · 智能体团队',
  });
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      title: 'Dependency Task',
      description: 'Must finish first',
      status: 'todo',
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('Dependency Task');
  const dependencyTask = (await persistedTasks()).find(
    (task) => task.title === 'Dependency Task',
  );
  if (!dependencyTask) throw new Error('Dependency task was not persisted');

  await runtime.getByLabel('工具').selectOption('team_create_task');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      title: 'Dependent Task',
      description: 'Waits for dependency',
      status: 'todo',
      dependencies: [dependencyTask.id],
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('Dependent Task');
  const dependentTask = (await persistedTasks()).find(
    (task) => task.title === 'Dependent Task',
  );
  if (!dependentTask) throw new Error('Dependent task was not persisted');

  await runtime.getByLabel('工具').selectOption('team_update_task');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      taskId: dependencyTask.id,
      dependencies: [dependentTask.id],
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('任务依赖形成了循环');

  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      taskId: dependentTask.id,
      dependencies: [dependentTask.id],
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('任务不能依赖自身');

  await runtime.getByLabel('工具').selectOption('team_create_automation');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      taskId: dependentTask.id,
      expression: '60',
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText(
    '任务自动化 · Dependent Task',
  );
  await runtime.getByRole('button', { name: '关闭', exact: true }).click();

  await expect(
    detail.getByText('Dependency Task', { exact: true }).first(),
  ).toBeVisible();
  const dependentStatus = detail.getByLabel(
    '团队任务状态 Dependent Task',
  );
  await expect(
    dependentStatus.locator('option[value="in-progress"]'),
  ).toBeDisabled();
  await expect(
    dependentStatus.locator('option[value="done"]'),
  ).toBeDisabled();
  await expect(detail.getByText('依赖未完成', { exact: true })).toBeVisible();

  await detail
    .getByLabel('团队任务状态 Dependency Task')
    .selectOption('done');
  await expect(
    dependentStatus.locator('option[value="in-progress"]'),
  ).toBeEnabled();
  await expect(dependentStatus.locator('option[value="done"]')).toBeEnabled();
  await expect(detail.getByText('依赖已就绪', { exact: true })).toBeVisible();
  await dependentStatus.selectOption('done');
  await expect(dependentStatus).toHaveValue('done');
  await detail
    .getByLabel('团队任务状态 Dependency Task')
    .selectOption('todo');
  await expect(detail.getByRole('alert')).toContainText(
    '「Dependent Task」正在进行或已完成，不能回退该依赖任务',
  );
  await expect(
    detail.getByLabel('团队任务状态 Dependency Task'),
  ).toHaveValue('done');

  const automationLink = detail.getByRole('link', {
    name: '查看团队任务自动化 Dependent Task',
    exact: true,
  });
  await expect(automationLink).toContainText('任务自动化 · Dependent Task');
  await expect(automationLink).toContainText('等待触发');
  const linkedTask = (await persistedTasks()).find(
    (task) => task.id === dependentTask.id,
  );
  expect(linkedTask?.automationId).toBeTruthy();

  await detail
    .getByRole('button', { name: '删除团队任务 Dependency Task' })
    .click();
  await expect(detail.getByRole('alert')).toContainText(
    '任务仍被「Dependent Task」依赖',
  );

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 智能体团队', exact: true })
    .click();
  const reloadedDetail = page.getByRole('main', { name: '插件详情' });
  await expect(
    reloadedDetail.getByRole('link', {
      name: '查看团队任务自动化 Dependent Task',
      exact: true,
    }),
  ).toContainText('任务自动化 · Dependent Task');
  await reloadedDetail
    .getByRole('link', {
      name: '查看团队任务自动化 Dependent Task',
      exact: true,
    })
    .click();
  await expect(page).toHaveURL(/\/automations$/);
  await expect(
    page.getByText('任务自动化 · Dependent Task', { exact: true }),
  ).toBeVisible();
});

test('renders the reference agent-team action and executes reference task tools', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'team-root-session',
              title: 'Root Session',
              messages: [],
              createdAt: now,
              updatedAt: now,
            },
          ],
          activeConversationId: 'team-root-session',
          selectedModel: 'GPT 5.5',
          toolApprovalMode: 'auto',
          runs: {},
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-prompts-domain',
      JSON.stringify({
        state: {
          prompts: [],
          agents: [
            {
              id: 'team-research-agent',
              name: 'Research Agent',
              systemPrompt: 'Research the assigned task.',
              createdAt: now,
            },
          ],
        },
        version: 3,
      }),
    );
  });

  await gotoForSpa(page, '/plugins');
  await page.getByRole('tab', { name: '内置插件', exact: true }).click();
  await page
    .getByRole('button', { name: '查看插件 智能体团队', exact: true })
    .click();
  const detail = page.getByRole('main', { name: '插件详情' });
  await detail.getByRole('button', { name: '重新安装', exact: true }).click();
  await expect(
    detail
      .getByRole('region', { name: '插件安装操作' })
      .getByText('已完成', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  await detail.getByRole('button', { name: '运行工具', exact: true }).click();
  const runtime = page.getByRole('dialog', {
    name: '运行插件 · 智能体团队',
  });
  await runtime.getByLabel('工具').selectOption('team_task_create');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      title: 'Reference Team Task',
      description: 'This task verifies the reference Agent Team action.',
      writeScopes: ['canvas'],
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('Reference Team Task');
  const taskId = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-agent-team-domain');
    return JSON.parse(raw ?? '{}').state?.tasks?.find(
      (task: { title?: string }) => task.title === 'Reference Team Task',
    )?.id as string | undefined;
  });
  if (!taskId) throw new Error('Reference team task was not persisted');

  await runtime.getByLabel('工具').selectOption('team_task_claim');
  await runtime.getByLabel('输入 JSON').fill(
    JSON.stringify({
      task_id: taskId,
      owner_id: 'Root Session',
    }),
  );
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('"status": "in-progress"');

  await runtime.getByLabel('工具').selectOption('team_task_complete');
  await runtime.getByLabel('输入 JSON').fill(JSON.stringify({ task_id: taskId }));
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('"status": "done"');

  await runtime.getByLabel('工具').selectOption('team_task_list');
  await runtime.getByLabel('输入 JSON').fill('{}');
  await runtime
    .getByRole('button', { name: '运行工具', exact: true })
    .click();
  await expect(runtime.locator('pre')).toContainText('Reference Team Task');
  await runtime.getByRole('button', { name: '关闭', exact: true }).click();

  await gotoForSpa(page, '/canvas');
  await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
  const teamTrigger = page.getByRole('button', {
    name: '智能体团队',
    exact: true,
  });
  await expect(teamTrigger).toBeVisible();
  await teamTrigger.click();
  const teamDialog = page.getByRole('dialog', {
    name: '智能体团队',
    exact: true,
  });
  await expect(teamDialog.getByRole('heading', { name: /成员/ })).toBeVisible();
  await expect(teamDialog.getByText('Root Session', { exact: true })).toBeVisible();
  await expect(teamDialog.getByText('Research Agent', { exact: true })).toBeVisible();
  await expect(
    teamDialog.getByRole('button', {
      name: '打开成员会话 Root Session',
      exact: true,
    }),
  ).toBeDisabled();
  await expect(
    teamDialog.getByRole('heading', { name: /共享任务/ }),
  ).toBeVisible();
  await expect(
    teamDialog.getByText('Reference Team Task', { exact: true }),
  ).toBeVisible();
  await expect(teamDialog.getByText('已完成', { exact: true })).toBeVisible();
  await expect(
    teamDialog.getByText(/写入范围: canvas/),
  ).toBeVisible();
  const box = await teamDialog.evaluate((element) => {
    const rect = element.parentElement?.getBoundingClientRect();
    return rect ? { width: rect.width } : null;
  });
  expect(box?.width).toBeGreaterThanOrEqual(495);
  expect(box?.width).toBeLessThanOrEqual(505);

  await teamDialog
    .getByRole('button', {
      name: '打开成员会话 Research Agent',
      exact: true,
    })
    .click();
  await expect(
    page.getByText('团队 · Research Agent', { exact: true }).first(),
  ).toBeVisible();
});
