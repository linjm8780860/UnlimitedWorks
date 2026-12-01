import { expect, test, type Page } from '@playwright/test';
import http from 'node:http';
import { readFileSync } from 'node:fs';

async function gotoForSpa(
  page: Page,
  url: string,
  options: Parameters<Page['goto']>[1] = {},
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: 30_000,
        ...options,
      });
      await page
        .locator('[data-app-hydrated="true"]')
        .waitFor({ state: 'attached', timeout: 30_000 });
      return response;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(250);
    }
  }
  throw lastError;
}

async function configureRunningHubVideoBase(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: { globalBaseUrl: 'https://www.runninghub.cn' },
        version: 2,
      }),
    );
  });
}

async function seedResearchPro(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'E2E-RESEARCH-PRO',
          activatedAt: Date.now(),
          localDeviceId: 'e2e-research-device',
        },
        version: 1,
      }),
    );
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(async () => {
    if (window.sessionStorage.getItem('uw-e2e-initialized') === '1') return;
    window.localStorage.clear();
    window.localStorage.setItem('uw-next-splash-shown', '1');
    window.sessionStorage.setItem('uw-e2e-initialized', '1');
    for (const database of [
      'unlimited-works-canvas',
      'unlimited-works-assets',
      'unlimited-works-projects',
      'unlimited-works-skills',
      'unlimited-works-chat-tools',
    ]) {
      await new Promise<void>((resolve) => {
        const request = window.indexedDB.deleteDatabase(database);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      });
    }
  });
});

test('matches reference home composer and floating controls', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: undefined,
    });
  });
  await gotoForSpa(page, '/');
  await expect(page.getByRole('textbox', { name: '消息输入' })).toBeVisible();
  const measurements = await page.evaluate(() => {
    const buttonByTitle = (title: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.title === title,
      );
    const exactButton = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const editorElement = document.querySelector(
      '[data-rich-editor="1"]',
    );
    const composerSystem = editorElement?.closest('.uw-composer-system');
    const accessControl = Array.from(document.querySelectorAll('button')).find(
      (button) => button.getAttribute('aria-label')?.startsWith('访问模式'),
    );
    return {
      language: document.documentElement.lang,
      themeClass: document.documentElement.className,
      colorScheme: getComputedStyle(document.documentElement).colorScheme,
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      mainAriaLabel: document.querySelector('main.uw-workspace-page')
        ?.getAttribute('aria-label'),
      heroLogo: (() => {
        const image = document.querySelector<HTMLImageElement>('h1 img');
        return image
          ? {
              src: image.getAttribute('src'),
              naturalWidth: image.naturalWidth,
              rect: rect(image),
            }
          : null;
      })(),
      mainBackground: (() => {
        const main = document.querySelector('main.uw-workspace-page');
        return main ? getComputedStyle(main).backgroundColor : null;
      })(),
      strayNodeActions: Array.from(document.querySelectorAll('button'))
        .filter((button) =>
          ['剪辑', 'Asset ID / 资产管理'].includes(
            button.getAttribute('aria-label') ?? '',
          ),
        )
        .map(rect),
      workspace: rect(buttonByTitle('选择工作区')),
      mode: rect(
        Array.from(document.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === '标准模式',
        ),
      ),
      access: rect(
        Array.from(document.querySelectorAll('button')).find((button) =>
          button.getAttribute('aria-label')?.startsWith('访问模式'),
        ),
      ),
      reasoning: rect(buttonByTitle('思考强度')),
      model: rect(buttonByTitle('选择模型')),
      chatPanel: rect(
        document.querySelector('button[aria-label="展开 UW Agent ChatPanel"]'),
      ),
      documentTab: rect(
        Array.from(document.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === '未命名',
        ),
      ),
      editor: (() => {
        const editor = editorElement as HTMLElement | null;
        if (!editor) return null;
        const style = getComputedStyle(editor);
        return {
          rect: rect(editor),
          tag: editor.tagName,
          contenteditable: editor.getAttribute('contenteditable'),
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
          color: style.color,
        };
      })(),
      composerOuter: (() => {
        const outer = composerSystem?.parentElement;
        return outer
          ? {
              rect: rect(outer),
              background: getComputedStyle(outer).backgroundColor,
            }
          : null;
      })(),
      composerCard: composerSystem
        ? {
            rect: rect(composerSystem),
            background: getComputedStyle(composerSystem).backgroundColor,
          }
        : null,
      accessControl: accessControl
        ? {
            rect: rect(accessControl),
            color: getComputedStyle(accessControl).color,
            borderRadius: getComputedStyle(accessControl).borderRadius,
            fontSize: getComputedStyle(accessControl).fontSize,
            fontWeight: getComputedStyle(accessControl).fontWeight,
          }
        : null,
      recentSectionAriaLabel: document
        .querySelector('section[aria-label="最近项目"]')
        ?.getAttribute('aria-label'),
      allProjects: rect(exactButton('所有项目')),
      emptyProjectColor: (() => {
        const paragraph = Array.from(document.querySelectorAll('p')).find(
          (item) => item.textContent?.trim().startsWith('还没有项目'),
        );
        return paragraph ? getComputedStyle(paragraph).color : null;
      })(),
      suggestion: document
        .querySelector('button[aria-label^="使用创作建议"]')
        ?.getAttribute('aria-label'),
    };
  });

  expect(measurements.language).toBe('en');
  expect(measurements.themeClass).toContain('theme-dark');
  expect(measurements.colorScheme).toBe('normal');
  expect(measurements.bodyBackground).toBe('rgb(9, 9, 11)');
  expect(measurements.mainBackground).toBe('rgb(21, 21, 23)');
  expect(measurements.mainAriaLabel).toBe('首页');
  expect(measurements.heroLogo?.src).toBe('/agent-motion/motion-slow.webp');
  expect(measurements.heroLogo?.rect).toEqual({
    x: 418,
    y: 84,
    width: 36,
    height: 36,
  });
  expect(measurements.strayNodeActions).toEqual([]);
  expect(measurements.workspace).toEqual({
    x: 418,
    y: 148,
    width: 122.78125,
    height: 28,
  });
  expect(measurements.mode).toEqual({
    x: 548.78125,
    y: 148,
    width: 97.859375,
    height: 28,
  });
  expect(measurements.access).toEqual({
    x: 457,
    y: 263,
    width: 100,
    height: 28,
  });
  expect(measurements.reasoning?.x).toBe(918);
  expect(measurements.reasoning?.width).toBeCloseTo(74.75, 1);
  expect(measurements.model).toEqual({
    x: 996.75,
    y: 263,
    width: 148.25,
    height: 28,
  });
  expect(measurements.chatPanel).toBeNull();
  expect(measurements.documentTab).toBeNull();
  expect(measurements.editor).toEqual({
    rect: {
      x: 419,
      y: 189,
      width: 770,
      height: 72,
    },
    tag: 'DIV',
    contenteditable: 'true',
    fontSize: '16px',
    lineHeight: '26px',
    color: 'rgb(255, 255, 255)',
  });
  expect(measurements.composerOuter?.rect).toEqual({
    x: 414,
    y: 184,
    width: 780,
    height: 158,
  });
  expect(measurements.composerOuter?.background).toBe('rgb(22, 22, 22)');
  expect(measurements.composerCard?.rect).toEqual({
    x: 418,
    y: 188,
    width: 772,
    height: 114,
  });
  expect(measurements.composerCard?.background).toBe('rgb(26, 26, 26)');
  expect(measurements.accessControl?.rect).toEqual({
    x: 457,
    y: 263,
    width: 100,
    height: 28,
  });
  expect(measurements.accessControl?.color).toBe('rgb(207, 211, 214)');
  expect(measurements.accessControl?.borderRadius).toBe('8px');
  expect(measurements.accessControl?.fontSize).toBe('13px');
  expect(measurements.accessControl?.fontWeight).toBe('500');
  expect(measurements.recentSectionAriaLabel).toBe('最近项目');
  expect(measurements.allProjects).toEqual({
    x: 1106.3125,
    y: 563,
    width: 87.6875,
    height: 32,
  });
  expect(measurements.emptyProjectColor).toBe('rgb(161, 161, 170)');
  expect(measurements.suggestion).toBe(
    '使用创作建议：梳理这个项目的创作脉络',
  );

  const editor = page.getByRole('textbox', { name: '消息输入' });
  await editor.fill('研究富文本输入');
  await editor.press('End');
  await editor.press('Enter');
  await page.keyboard.type('第二行内容');
  await expect
    .poll(() =>
      editor.evaluate((element) =>
        element instanceof HTMLElement
          ? element.innerText
          : (element.textContent ?? ''),
      ),
    )
    .toBe('研究富文本输入\n第二行内容');
  await expect(
    page.locator('button[aria-label^="使用创作建议"]'),
  ).toHaveCount(0);
  await editor.fill('');
  await expect(
    page.locator('button[aria-label^="使用创作建议"]'),
  ).toHaveCount(1);
  await page
    .getByRole('button', { name: '打开项目文件夹', exact: true })
    .click();
  await expect(
    page.getByText(
      '当前浏览器不支持目录选择，请使用支持 File System Access 的浏览器或桌面宿主。',
      { exact: true },
    ),
  ).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('orders and renders the reference three recent home projects', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          projects: [1, 2, 3, 4].map((index) => ({
            id: `home-project-${index}`,
            name: `Recent Project ${index}`,
            path: `/tmp/Recent Project ${index}`,
            createdAt: now - index * 60_000,
            updatedAt: now - (5 - index) * 60_000,
          })),
        },
        version: 2,
      }),
    );
  });
  await page.addInitScript(() => {
    const target = window as Window & {
      __homeCoverCalls?: string[];
      electronAPI?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    target.__homeCoverCalls = [];
    target.electronAPI = {
      invoke: async (command, args) => {
        if (
          command === 'filesystem:read-base64' &&
          typeof args?.path === 'string'
        ) {
          target.__homeCoverCalls?.push(args.path);
          return {
            exists: true,
            mimeType: 'image/png',
            base64:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKcK0AAAAASUVORK5CYII=',
            size: 68,
            updatedAt: Date.now(),
          };
        }
        return { ok: true };
      },
    };
  });
  await gotoForSpa(page, '/');
  const cards = page.locator(
    'section[aria-label="最近项目"] [data-project-card]',
  );
  await expect(cards).toHaveCount(3);
  await expect
    .poll(() =>
      cards.evaluateAll((elements) =>
        elements.map((element) =>
          element.querySelector('button')?.getAttribute('aria-label'),
        ),
      ),
    )
    .toEqual([
      '选择项目 Recent Project 4',
      '选择项目 Recent Project 3',
      '选择项目 Recent Project 2',
    ]);
  await expect(
    page.locator('[data-project-cover-image]'),
  ).toHaveCount(3);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as Window & { __homeCoverCalls?: string[] }
          ).__homeCoverCalls ?? [],
      ),
    )
    .toEqual(
      expect.arrayContaining([
        '/tmp/Recent Project 2/cover.jpg',
        '/tmp/Recent Project 3/cover.jpg',
        '/tmp/Recent Project 4/cover.jpg',
      ]),
    );
  const newestProject = cards.first();
  await newestProject
    .getByRole('button', { name: '选择项目 Recent Project 4' })
    .click();
  await expect(newestProject).toHaveAttribute('data-project-selected', 'true');
  await expect(
    page.getByText('在「Recent Project 4」中新建会话', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTitle('选择工作区'),
  ).toContainText('Recent Project 4');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-workspace-domain');
        const parsed = JSON.parse(raw ?? '{}') as {
          state?: { selectedProjectId?: string | null };
        };
        return parsed.state?.selectedProjectId;
      }),
    )
    .toBe('home-project-4');
  await newestProject.dblclick();
  await expect
    .poll(() => new URL(page.url()).pathname)
    .toBe('/canvas');
  expect(new URL(page.url()).searchParams.get('project')).toBe(
    'home-project-4',
  );
});

test('hands a Home prompt into the selected project ChatPanel', async ({
  page,
}) => {
  const projectId = 'home-handoff-project';
  await page.addInitScript((id) => {
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          selectedProjectId: null,
          projects: [
            {
              id,
              name: 'Home Handoff Project',
              path: '/tmp/Home Handoff Project',
              createdAt: Date.now() - 60_000,
              updatedAt: Date.now(),
            },
          ],
        },
        version: 3,
      }),
    );
  }, projectId);

  await gotoForSpa(page, '/');
  await page
    .getByRole('button', {
      name: '选择项目 Home Handoff Project',
      exact: true,
    })
    .click();
  const prompt = '从首页把任务送进项目 ChatPanel';
  await page.getByRole('textbox', { name: '消息输入' }).fill(prompt);
  await page.getByLabel('发送').click();

  await expect
    .poll(() => new URL(page.url()).pathname)
    .toBe('/canvas');
  expect(new URL(page.url()).searchParams.get('project')).toBe(projectId);
  await expect(page.getByText(prompt, { exact: true }).last()).toBeVisible();
  await expect(
    page.getByText(/我已经读取当前画布「未命名」和 0 个引用节点/),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem(
          'uw-next-home-chat-handoff-domain',
        );
        return JSON.parse(raw ?? '{}').state?.pending ?? null;
      }),
    )
    .toBeNull();
  await expect
    .poll(() =>
      page.evaluate((id) => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const parsed = JSON.parse(raw ?? '{}') as {
          state?: {
            conversations?: Array<{
              projectId?: string;
              messages?: Array<{ role: string; content: string }>;
            }>;
          };
        };
        return parsed.state?.conversations?.some(
          (conversation) =>
            conversation.projectId === id &&
            conversation.messages?.[0]?.role === 'user',
        );
      }, projectId),
    )
    .toBe(true);
});

test('recovers an interrupted Home ChatPanel handoff as a draft', async ({
  page,
}) => {
  const projectId = 'home-recovery-project';
  const conversationId = 'home-recovery-conversation';
  const prompt = '恢复这条未能发送的首页任务';
  await page.addInitScript(
    ({ projectId: id, conversationId: chatId, prompt: text }) => {
      const now = Date.now();
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: null,
            selectedProjectId: id,
            projects: [
              {
                id,
                name: 'Home Recovery Project',
                path: '/tmp/Home Recovery Project',
                createdAt: now - 60_000,
                updatedAt: now,
              },
            ],
          },
          version: 3,
        }),
      );
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            conversations: [
              {
                id: chatId,
                title: '恢复中的任务',
                projectId: id,
                messages: [],
                trajectory: [],
                createdAt: now,
                updatedAt: now,
              },
            ],
            activeConversationId: chatId,
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-home-chat-handoff-domain',
        JSON.stringify({
          state: {
            pending: {
              id: 'interrupted-home-handoff',
              projectId: id,
              conversationId: chatId,
              prompt: text,
              phase: 'sending',
              createdAt: now,
            },
          },
          version: 1,
        }),
      );
    },
    { projectId, conversationId, prompt },
  );

  await gotoForSpa(
    page,
    `/canvas?project=${encodeURIComponent(projectId)}`,
  );
  const editor = page.getByRole('textbox', { name: '消息输入' });
  await expect(editor).toBeVisible();
  await expect
    .poll(() =>
      editor.evaluate((element) =>
        element instanceof HTMLElement
          ? element.innerText
          : (element.textContent ?? ''),
      ),
    )
    .toBe(prompt);
  await expect(
    page.getByText('首页任务未能继续，输入已恢复到 ChatPanel。', {
      exact: true,
    }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem(
          'uw-next-home-chat-handoff-domain',
        );
        return JSON.parse(raw ?? '{}').state?.pending ?? null;
      }),
    )
    .toBeNull();
});

test('matches reference projects page empty-state geometry', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: undefined,
    });
  });
  await gotoForSpa(page, '/projects');
  await expect(
    page.getByRole('heading', { name: '还没有最近项目' }),
  ).toBeVisible();
  const measurements = await page.evaluate(() => {
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttonByText = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    return {
      heading: rect(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => heading.textContent?.trim() === '项目',
        ),
      ),
      openFolder: rect(buttonByText('打开文件夹')),
      createProject: rect(buttonByText('新建项目')),
      search: rect(
        document.querySelector(
          'input[placeholder="搜索项目名称或路径"]',
        )?.parentElement,
      ),
      searchIcon: rect(
        document.querySelector(
          'input[placeholder="搜索项目名称或路径"]',
        )?.parentElement?.querySelector('svg'),
      ),
      searchPlaceholderColor: getComputedStyle(
        document.querySelector(
          'input[placeholder="搜索项目名称或路径"]',
        )!,
        '::placeholder',
      ).color,
      sort: rect(document.querySelector('select[aria-label="项目排序"]')),
      grid: rect(document.querySelector('button[aria-label="网格视图"]')),
      list: rect(document.querySelector('button[aria-label="列表视图"]')),
      gridIcon: rect(
        document.querySelector('button[aria-label="网格视图"] svg'),
      ),
      listIcon: rect(
        document.querySelector('button[aria-label="列表视图"] svg'),
      ),
      gridShadow: getComputedStyle(
        document.querySelector('button[aria-label="网格视图"]')!,
      ).boxShadow,
      listShadow: getComputedStyle(
        document.querySelector('button[aria-label="列表视图"]')!,
      ).boxShadow,
      projectNavIcon: rect(
        document.querySelector('a[href="/projects"] svg'),
      ),
      sidebarSearchIcon: rect(
        document.querySelector('button[aria-label="搜索会话"] svg'),
      ),
      sidebarAddIcon: rect(
        document.querySelector('button[aria-label="添加工作区"] svg'),
      ),
      sidebarThemeIcon: rect(
        document.querySelector('button[aria-label*="主题"] svg'),
      ),
      sidebarSettingsIcon: rect(
        document.querySelector('button[aria-label="设置"] svg'),
      ),
      emptyHeading: rect(
        Array.from(document.querySelectorAll('h2')).find(
          (heading) => heading.textContent?.trim() === '还没有最近项目',
        ),
      ),
      hasExtraDescription: document.body.innerText.includes(
        '管理本地创作项目',
      ),
    };
  });

  expect(measurements.heading).toEqual({
    x: 200,
    y: 68,
    width: 45.703125,
    height: 32,
  });
  expect(measurements.openFolder).toEqual({
    x: 1180.84375,
    y: 64,
    width: 117.46875,
    height: 40,
  });
  expect(measurements.createProject).toEqual({
    x: 1306.3125,
    y: 64,
    width: 101.6875,
    height: 40,
  });
  expect(measurements.search).toEqual({
    x: 200,
    y: 128,
    width: 320,
    height: 40,
  });
  expect(measurements.searchIcon).toEqual({
    x: 212,
    y: 140,
    width: 16,
    height: 16,
  });
  expect(measurements.searchPlaceholderColor).toBe(
    'rgb(156, 163, 175)',
  );
  expect(measurements.sort).toEqual({
    x: 528,
    y: 128,
    width: 166,
    height: 40,
  });
  expect(measurements.grid).toEqual({
    x: 1324,
    y: 128,
    width: 40,
    height: 40,
  });
  expect(measurements.list).toEqual({
    x: 1368,
    y: 128,
    width: 40,
    height: 40,
  });
  expect(measurements.gridIcon).toEqual({
    x: 1335.5,
    y: 139.5,
    width: 17,
    height: 17,
  });
  expect(measurements.listIcon).toEqual({
    x: 1379.5,
    y: 139.5,
    width: 17,
    height: 17,
  });
  expect(measurements.gridShadow).toContain('0px 0px 0px 1px');
  expect(measurements.listShadow).toBe('none');
  expect(measurements.projectNavIcon).toEqual({
    x: 18,
    y: 93,
    width: 18,
    height: 18,
  });
  expect(measurements.sidebarSearchIcon).toEqual({
    x: 83,
    y: 302,
    width: 14,
    height: 14,
  });
  expect(measurements.sidebarAddIcon).toEqual({
    x: 135,
    y: 302,
    width: 14,
    height: 14,
  });
  expect(
    await page
      .locator('button[aria-label="添加工作区"] svg')
      .getAttribute('class'),
  ).toContain('lucide-folder-plus');
  expect(
    await page
      .locator('a[href="/projects"] svg')
      .getAttribute('stroke-width'),
  ).toBe('1.6');
  expect(
    await page
      .locator('button[aria-label="网格视图"] svg')
      .getAttribute('class'),
  ).toContain('lucide-layout-grid');
  expect(measurements.sidebarThemeIcon).toEqual({
    x: 18,
    y: 821,
    width: 18,
    height: 18,
  });
  expect(measurements.sidebarSettingsIcon).toEqual({
    x: 18,
    y: 861,
    width: 18,
    height: 18,
  });
  expect(measurements.emptyHeading?.x).toBe(750.3125);
  expect(measurements.emptyHeading?.y).toBe(340);
  expect(measurements.emptyHeading?.width).toBe(107.375);
  expect(measurements.hasExtraDescription).toBe(false);
  await expect(page.locator('button[title="资产"]')).toHaveCount(0);
  await expect(page.locator('button[title="AI 对话"]')).toHaveCount(0);
  await expect(page.locator('button[title="工程管理"]')).toHaveCount(0);
  await expect(page.locator('button[title="保存/导出"]')).toHaveCount(0);
  await page.getByRole('button', { name: '打开文件夹' }).click();
  await expect(
    page.getByText(
      '当前浏览器不支持目录选择，请使用支持 File System Access 的浏览器或桌面宿主。',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('dialog', { name: '新建项目' }),
  ).toHaveCount(0);
});

test('matches reference project card lifecycle and cover layout', async ({
  page,
}) => {
  const projectId = 'reference-project-card';
  await page.addInitScript((id) => {
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          projects: [
            {
              id,
              name: 'Reference Project',
              path: '/tmp/Reference Project',
              createdAt: Date.now() - 60_000,
              updatedAt: Date.now() - 30_000,
            },
          ],
        },
        version: 2,
      }),
    );
  }, projectId);
  await page.addInitScript(() => {
    const target = window as Window & {
      __projectCoverCalls?: Array<{
        command: string;
        args?: Record<string, unknown>;
      }>;
      electronAPI?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    target.__projectCoverCalls = [];
    target.electronAPI = {
      invoke: async (command, args) => {
        target.__projectCoverCalls?.push({ command, args });
        if (
          command === 'filesystem:read-base64' &&
          args?.path === '/tmp/Reference Project/cover.jpg'
        ) {
          return {
            exists: true,
            mimeType: 'image/png',
            base64:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKcK0AAAAASUVORK5CYII=',
            size: 68,
            updatedAt: Date.now(),
          };
        }
        return { ok: true };
      },
    };
  });
  await gotoForSpa(page, '/projects');
  const card = page.locator(`[data-project-card="${projectId}"]`);
  await expect(card).toBeVisible();
  await expect(
    card.getByRole('link', { name: '打开项目 Reference Project' }),
  ).toHaveAttribute(
    'href',
    `/canvas?project=${encodeURIComponent(projectId)}`,
  );
  const gridCover = await card
    .locator(`[data-project-cover="${projectId}"]`)
    .boundingBox();
  expect(gridCover?.width).toBeTruthy();
  expect(gridCover?.height).toBeTruthy();
  expect(gridCover!.width / gridCover!.height).toBeCloseTo(1.6, 2);
  await expect(
    card.locator(`[data-project-cover-image="${projectId}"]`),
  ).toHaveAttribute('src', /^data:image\/png;base64,/);
  expect(
    await card
      .locator(`[data-project-cover="${projectId}"] svg`)
      .getAttribute('class'),
  ).toContain('lucide-folder');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as Window & {
              __projectCoverCalls?: Array<{
                command: string;
                args?: Record<string, unknown>;
              }>;
            }
          ).__projectCoverCalls ?? [],
      ),
    )
    .toContainEqual({
      command: 'filesystem:read-base64',
      args: { path: '/tmp/Reference Project/cover.jpg' },
    });
  const search = page.getByPlaceholder('搜索项目名称或路径');
  await search.fill('missing project');
  await expect(card).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: '没有找到匹配的项目' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '清空搜索' }).first().click();
  await expect(search).toHaveValue('');
  await expect(card).toBeVisible();
  await expect(page.getByLabel('项目排序')).toHaveValue('recent-desc');
  await page.getByLabel('项目排序').selectOption('name');
  await expect(page.getByLabel('项目排序')).toHaveValue('name');

  await page.getByRole('button', { name: '列表视图' }).click();
  const listCover = await card
    .locator(`[data-project-cover="${projectId}"]`)
    .boundingBox();
  expect(listCover).toMatchObject({ width: 64, height: 48 });
  await card
    .getByRole('button', {
      name: '从最近项目中移除 Reference Project，不会删除文件',
    })
    .click();
  await expect(card).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-workspace-domain');
        return JSON.parse(raw ?? '{}').state?.projects?.length ?? -1;
      }),
    )
    .toBe(0);
});

test('creates and initializes a desktop project directory', async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as Window & {
      __projectCreateCalls?: Array<{
        command: string;
        args?: Record<string, unknown>;
      }>;
      electronAPI?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    target.__projectCreateCalls = [];
    target.electronAPI = {
      invoke: async (command, args) => {
        target.__projectCreateCalls?.push({ command, args });
        if (command === 'dialog:select-path') {
          return { canceled: false, path: '/tmp/New Project' };
        }
        if (command === 'filesystem:create-directory') return { ok: true };
        if (command === 'filesystem:read-base64') return { exists: false };
        return { ok: true };
      },
    };
  });
  await gotoForSpa(page, '/projects');
  await page.getByRole('button', { name: '新建项目' }).click();
  const dialog = page.getByRole('dialog', { name: '新建项目' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '选择文件夹' }).click();
  await expect(dialog.locator('input').nth(0)).toHaveValue('New Project');
  await expect(dialog.locator('input').nth(1)).toHaveValue(
    '/tmp/New Project',
  );
  await dialog.getByRole('button', { name: '创建项目' }).click();
  await expect(
    page.locator('[data-project-card]').filter({ hasText: 'New Project' }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (
            window as Window & {
              __projectCreateCalls?: Array<{
                command: string;
                args?: Record<string, unknown>;
              }>;
            }
          ).__projectCreateCalls
            ?.filter((call) => call.command === 'filesystem:create-directory')
            .map((call) => call.args?.path) ?? [],
      ),
    )
    .toEqual(
      expect.arrayContaining([
        '/tmp/New Project',
        '/tmp/New Project/Workflow',
        '/tmp/New Project/Workflow/Backups',
        '/tmp/New Project/Content',
        '/tmp/New Project/Config',
      ]),
    );
});

test('loads a project cover through a real browser FSA handle', async ({
  page,
}) => {
  const projectId = 'opfs-cover-project';
  await page.addInitScript(async (id) => {
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          projects: [
            {
              id,
              name: 'OPFS Cover Project',
              path: 'OPFS Cover Project',
              createdAt: Date.now() - 60_000,
              updatedAt: Date.now() - 30_000,
            },
          ],
        },
        version: 2,
      }),
    );
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle('opfs-cover-project', {
      create: true,
    });
    const fileHandle = await directory.getFileHandle('cover.jpg', {
      create: true,
    });
    const writable = await fileHandle.createWritable();
    const base64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKcK0AAAAASUVORK5CYII=';
    const bytes = Uint8Array.from(atob(base64), (value) =>
      value.charCodeAt(0),
    );
    await writable.write(new Blob([bytes], { type: 'image/png' }));
    await writable.close();
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-projects', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('directory-handles')) {
          request.result.createObjectStore('directory-handles', {
            keyPath: 'id',
          });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        'directory-handles',
        'readwrite',
      );
      transaction.objectStore('directory-handles').put({
        id,
        handle: directory,
        updatedAt: Date.now(),
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, projectId);
  await gotoForSpa(page, '/projects');
  await expect(
    page.locator(`[data-project-cover-image="${projectId}"]`),
  ).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
});

test('initializes a browser FSA project through a real OPFS handle', async ({
  page,
}) => {
  const projectName = 'OPFS Created Project';
  await page.addInitScript(async (name) => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(name, { create: true });
    Object.defineProperty(window, 'showDirectoryPicker', {
      configurable: true,
      value: async () => directory,
    });
  }, projectName);
  await gotoForSpa(page, '/projects');
  await page.getByRole('button', { name: '新建项目' }).click();
  const dialog = page.getByRole('dialog', { name: '新建项目' });
  await dialog.getByRole('button', { name: '选择文件夹' }).click();
  await expect(dialog.locator('input').nth(0)).toHaveValue(projectName);
  await expect(dialog.locator('input').nth(1)).toHaveValue(projectName);
  await dialog.getByRole('button', { name: '创建项目' }).click();
  await expect(
    page.locator('[data-project-card]').filter({ hasText: projectName }),
  ).toBeVisible();
  await page.getByRole('button', { name: '新建项目' }).click();
  const duplicateDialog = page.getByRole('dialog', { name: '新建项目' });
  await duplicateDialog.getByRole('button', { name: '选择文件夹' }).click();
  await duplicateDialog.getByRole('button', { name: '创建项目' }).click();
  await expect(
    page.locator('[data-project-card]').filter({ hasText: projectName }),
  ).toHaveCount(1);
  await page.getByRole('button', { name: '打开文件夹' }).click();
  await expect(
    page.locator('[data-project-card]').filter({ hasText: projectName }),
  ).toHaveCount(1);
  const initialized = await page.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory();
    const directory = await root.getDirectoryHandle(name);
    const workflow = await directory.getDirectoryHandle('Workflow');
    const backups = await workflow.getDirectoryHandle('Backups');
    await directory.getDirectoryHandle('Content');
    await directory.getDirectoryHandle('Config');
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-projects', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise<Array<{ handle?: FileSystemDirectoryHandle }>>(
      (resolve, reject) => {
        const request = database
          .transaction('directory-handles', 'readonly')
          .objectStore('directory-handles')
          .getAll();
        request.onsuccess = () =>
          resolve(request.result as Array<{ handle?: FileSystemDirectoryHandle }>);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();
    return {
      workflow: workflow.name,
      backups: backups.name,
      storedHandleNames: records.map((record) => record.handle?.name).filter(Boolean),
    };
  }, projectName);
  expect(initialized).toMatchObject({
    workflow: 'Workflow',
    backups: 'Backups',
  });
  expect(initialized.storedHandleNames).toContain(projectName);
});

test('matches the reference populated project grid density', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          projects: Array.from({ length: 6 }, (_, index) => ({
            id: `grid-project-${index + 1}`,
            name: `Grid Project ${index + 1}`,
            path: `/tmp/Grid Project ${index + 1}`,
            createdAt: now - index * 60_000,
            updatedAt: now - index * 30_000,
          })),
        },
        version: 2,
      }),
    );
  });
  await gotoForSpa(page, '/projects');
  await expect(page.locator('[data-project-card]')).toHaveCount(6);
  const populatedCard = await page
    .locator('[data-project-card]')
    .first()
    .boundingBox();
  expect(populatedCard?.x).toBe(200);
  expect(populatedCard?.y).toBe(192);
  expect(populatedCard?.width).toBeCloseTo(228.8, 2);
  expect(populatedCard?.height).toBeCloseTo(205.75, 2);
  const desktopColumns = await page
    .locator('[data-project-card]')
    .first()
    .locator('..')
    .evaluate(
      (element) =>
        getComputedStyle(element).gridTemplateColumns.split(' ').length,
    );
  expect(desktopColumns).toBe(5);
  await page.setViewportSize({ width: 700, height: 900 });
  await expect
    .poll(() =>
      page
        .locator('[data-project-card]')
        .first()
        .locator('..')
        .evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(' ').length,
        ),
    )
    .toBe(2);
});

test('matches reference skills page top-level geometry', async ({ page }) => {
  await gotoForSpa(page, '/skills');
  await expect(
    page.getByRole('heading', { name: '技能', exact: true }),
  ).toBeVisible();
  const measurements = await page.evaluate(() => {
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttonByText = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    const subtitle = Array.from(document.querySelectorAll('p')).find(
      (paragraph) =>
        paragraph.textContent?.trim() === '通过任务专用技能扩展 UW',
    );
    const searchInput = document.querySelector<HTMLInputElement>(
      'input[aria-label="搜索技能"]',
    );
    const searchIcon = searchInput?.parentElement?.querySelector('svg');
    const displayNameCard = document.querySelector<HTMLElement>(
      '[aria-label="查看技能 Nano Banana 提示词助手"]',
    );
    return {
      heading: rect(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => heading.textContent?.trim() === '技能',
        ),
      ),
      header: rect(
        Array.from(document.querySelectorAll('header')).find(
          (header) =>
            header.textContent?.includes(
              '通过任务专用技能扩展 UW',
            ),
        ),
      ),
      refresh: rect(buttonByText('刷新')),
      install: rect(buttonByText('安装技能')),
      installed: rect(
        Array.from(document.querySelectorAll('h2')).find(
          (heading) =>
            heading.textContent?.trim().startsWith('已安装'),
        ),
      ),
      restore: rect(buttonByText('恢复内置技能')),
      category: rect(buttonByText('全部分类')),
      search: rect(
        searchInput,
      ),
      searchPlaceholder: searchInput?.placeholder ?? null,
      searchIcon: rect(searchIcon),
      subtitleStyle: subtitle
        ? {
            color: getComputedStyle(subtitle).color,
            fontSize: getComputedStyle(subtitle).fontSize,
            lineHeight: getComputedStyle(subtitle).lineHeight,
          }
        : null,
      displayNameCard: rect(displayNameCard),
      displayNameCardText: displayNameCard?.textContent?.trim() ?? null,
      displayNameCardTitle: displayNameCard?.title ?? null,
      source: rect(document.querySelector('select[aria-label="技能来源"]')),
      status: rect(
        document.querySelector('select[aria-label="技能启用状态"]'),
      ),
      firstCard: rect(
        document.querySelector(
          '[aria-label="查看技能 3d-animation-short-generator"]',
        ),
      ),
      grid: (() => {
        const card = document.querySelector(
          '[aria-label="查看技能 3d-animation-short-generator"]',
        );
        return rect(card?.parentElement);
      })(),
      gridColumns: (() => {
        const card = document.querySelector(
          '[aria-label="查看技能 3d-animation-short-generator"]',
        );
        return card?.parentElement
          ? getComputedStyle(card.parentElement)
              .gridTemplateColumns.split(' ').length
          : 0;
      })(),
      cardCount: document.querySelectorAll(
        '[aria-label^="查看技能 "]',
      ).length,
    };
  });

  expect(measurements.heading).toEqual({
    x: 208,
    y: 64,
    width: 166.28125,
    height: 32,
  });
  expect(measurements.header).toEqual({
    x: 208,
    y: 64,
    width: 1192,
    height: 60,
  });
  expect(measurements.refresh).toEqual({
    x: 1206.515625,
    y: 74,
    width: 75.796875,
    height: 40,
  });
  expect(measurements.install).toEqual({
    x: 1290.3125,
    y: 74,
    width: 109.6875,
    height: 40,
  });
  expect(measurements.installed?.y).toBe(160);
  expect(measurements.restore).toEqual({
    x: 1309.484375,
    y: 164,
    width: 90.515625,
    height: 16,
  });
  expect(measurements.category).toEqual({
    x: 208,
    y: 200,
    width: 71.6875,
    height: 28,
  });
  expect(measurements.search).toEqual({
    x: 208,
    y: 244,
    width: 962,
    height: 40,
  });
  expect(measurements.searchPlaceholder).toBe('搜索名称、描述或分类');
  expect(measurements.searchIcon).toEqual({
    x: 220,
    y: 256,
    width: 16,
    height: 16,
  });
  expect(measurements.subtitleStyle).toEqual({
    color: 'rgb(161, 161, 170)',
    fontSize: '14px',
    lineHeight: '20px',
  });
  expect(measurements.displayNameCardText).toContain(
    'Nano Banana 提示词助手',
  );
  expect(measurements.displayNameCardTitle).toContain(
    'Nano Banana 提示词助手',
  );
  expect(measurements.source).toEqual({
    x: 1178,
    y: 244,
    width: 114,
    height: 40,
  });
  expect(measurements.status).toEqual({
    x: 1300,
    y: 244,
    width: 100,
    height: 40,
  });
  expect(measurements.firstCard).toEqual({
    x: 208,
    y: 304,
    width: 389.328125,
    height: 148,
  });
  expect(measurements.grid).toEqual({
    x: 208,
    y: 304,
    width: 1192,
    height: 3988,
  });
  expect(measurements.gridColumns).toBe(3);
  expect(measurements.cardCount).toBe(73);
  await expect(
    page.getByLabel('技能来源').locator('option'),
  ).toHaveText([
    '全部来源',
    '内置',
    '全局自定义',
    '项目自定义',
  ]);
  await expect(
    page.getByLabel('技能启用状态').locator('option'),
  ).toHaveText(['全部状态', '已启用', '已停用']);
});

test('matches reference plugins page empty-state geometry', async ({ page }) => {
  await gotoForSpa(page, '/plugins');
  await expect(
    page.getByRole('heading', { name: '暂无已安装插件', exact: true }),
  ).toBeVisible();
  const measurements = await page.evaluate(() => {
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttonByText = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    const heading = Array.from(document.querySelectorAll('h1')).find(
      (item) => item.textContent?.trim() === '插件',
    );
    const headingText = (() => {
      if (!heading) return null;
      const range = document.createRange();
      range.selectNodeContents(heading);
      const bounds = range.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    })();
    return {
      heading: rect(heading),
      headingText,
      createPlugin: rect(buttonByText('制作插件')),
      tabList: rect(
        document.querySelector('[role="tablist"][aria-label="插件视图"]'),
      ),
      installedTab: rect(buttonByText('已安装插件')),
      builtInTab: rect(buttonByText('内置插件')),
      marketTab: rect(buttonByText('插件市场')),
      emptyHeading: rect(
        Array.from(document.querySelectorAll('h2')).find(
          (heading) => heading.textContent?.trim() === '暂无已安装插件',
        ),
      ),
      emptyCard: rect(
        Array.from(document.querySelectorAll('h2'))
          .find(
            (heading) =>
              heading.textContent?.trim() === '暂无已安装插件',
          )
          ?.parentElement ?? null,
      ),
      capabilityRow: rect(
        Array.from(document.querySelectorAll('span')).find(
          (element) =>
            element.textContent?.trim() === '扩展工具',
        )?.parentElement ?? null,
      ),
      browseMarket: rect(buttonByText('浏览插件市场')),
      createPluginStyle: (() => {
        const button = buttonByText('制作插件');
        if (!button) return null;
        const style = getComputedStyle(button);
        return {
          color: style.color,
          backgroundColor: style.backgroundColor,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
        };
      })(),
      tabStyles: (() => {
        const tabList = document.querySelector(
          '[role="tablist"][aria-label="插件视图"]',
        );
        const tabs = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[role="tablist"][aria-label="插件视图"] [role="tab"]',
          ),
        );
        if (!tabList) return null;
        const listStyle = getComputedStyle(tabList);
        return {
          listBorderBottom: listStyle.borderBottomColor,
          active: tabs[0]
            ? {
                color: getComputedStyle(tabs[0]).color,
                borderBottomColor:
                  getComputedStyle(tabs[0]).borderBottomColor,
              }
            : null,
          inactive: tabs[1]
            ? {
                color: getComputedStyle(tabs[1]).color,
                borderBottomColor:
                  getComputedStyle(tabs[1]).borderBottomColor,
              }
            : null,
        };
      })(),
      hasReferenceMissingBanner: document.body.innerText.includes(
        '在这里配置官方插件',
      ),
    };
  });

  expect(measurements.heading).toEqual({
    x: 208,
    y: 64,
    width: 162.921875,
    height: 32,
  });
  expect(measurements.headingText).toEqual({
    x: 208,
    y: 66,
    width: 45.703125,
    height: 28,
  });
  expect(measurements.createPlugin).toEqual({
    x: 1326.140625,
    y: 78,
    width: 73.859375,
    height: 32,
  });
  expect(measurements.createPluginStyle).toEqual({
    color: 'rgb(255, 255, 255)',
    backgroundColor: 'rgb(24, 24, 27)',
    fontSize: '13px',
    fontWeight: '500',
  });
  expect(measurements.tabList).toEqual({
    x: 208,
    y: 160,
    width: 1192,
    height: 35,
  });
  expect(measurements.tabStyles).toEqual({
    listBorderBottom: 'rgb(228, 228, 231)',
    active: {
      color: 'rgb(244, 244, 245)',
      borderBottomColor: 'rgb(24, 24, 27)',
    },
    inactive: {
      color: 'rgb(113, 113, 122)',
      borderBottomColor: 'rgba(0, 0, 0, 0)',
    },
  });
  expect(measurements.installedTab).toEqual({
    x: 208,
    y: 160,
    width: 75.109375,
    height: 34,
  });
  expect(measurements.builtInTab).toEqual({
    x: 303.109375,
    y: 160,
    width: 63.578125,
    height: 34,
  });
  expect(measurements.marketTab).toEqual({
    x: 386.6875,
    y: 160,
    width: 63.578125,
    height: 34,
  });
  expect(measurements.emptyHeading?.x).toBe(741.546875);
  expect(measurements.emptyHeading?.y).toBe(412);
  expect(measurements.emptyCard).toEqual({
    x: 208,
    y: 231,
    width: 1192,
    height: 458,
  });
  expect(measurements.capabilityRow?.y).toBe(592);
  expect(measurements.capabilityRow?.height).toBe(16);
  expect(measurements.emptyHeading?.width).toBe(124.90625);
  expect(measurements.emptyHeading?.height).toBe(28);
  expect(measurements.browseMarket).toEqual({
    x: 746.3125,
    y: 528,
    width: 115.359375,
    height: 36,
  });
  expect(measurements.hasReferenceMissingBanner).toBe(false);
});

test('matches reference automations page form geometry', async ({ page }) => {
  await gotoForSpa(page, '/automations');
  await expect(
    page.getByRole('heading', { name: '新建计划', exact: true }),
  ).toBeVisible();
  const measurements = await page.evaluate(() => {
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const headings = Array.from(document.querySelectorAll('h2'));
    const buttonByText = (text: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    return {
      heading: rect(
        Array.from(document.querySelectorAll('h1')).find(
          (heading) => heading.textContent?.trim() === '自动化任务',
        ),
      ),
      description: rect(
        Array.from(document.querySelectorAll('p')).find(
          (paragraph) =>
            paragraph.textContent?.trim() ===
            '按设定的时间或周期，在会话中自动执行任务。',
        ),
      ),
      polling: rect(document.querySelector('input[type="checkbox"]')),
      formSection: rect(
        headings
          .find((heading) => heading.textContent?.trim() === '新建计划')
          ?.closest('section'),
      ),
      newPlan: rect(
        headings.find((heading) => heading.textContent?.trim() === '新建计划'),
      ),
      scheduled: rect(
        headings.find((heading) =>
          heading.textContent?.includes('已排期'),
        ),
      ),
      newPlanWeight: headings.find(
        (heading) => heading.textContent?.trim() === '新建计划',
      )
        ? getComputedStyle(
            headings.find(
              (heading) => heading.textContent?.trim() === '新建计划',
            )!,
          ).fontWeight
        : null,
      title: rect(
        document.querySelector('input[placeholder="例如：每日发布清单"]'),
      ),
      type: rect(document.querySelector('select')),
      time: rect(
        Array.from(document.querySelectorAll('input')).find(
          (input) => input.value === '09:00',
        ),
      ),
      content: rect(document.querySelector('textarea')),
      add: rect(buttonByText('添加计划')),
      check: rect(buttonByText('立即检查一次')),
      empty: rect(
        Array.from(document.querySelectorAll('p')).find((paragraph) =>
          paragraph.textContent?.trim().startsWith('还没有计划'),
        ),
      ),
      footer: rect(
        Array.from(document.querySelectorAll('p')).find((paragraph) =>
          paragraph.textContent?.trim().startsWith('默认上限'),
        ),
      ),
      typeValue: document.querySelector<HTMLSelectElement>('select')?.value,
      formBackground: getComputedStyle(
        headings
          .find((heading) => heading.textContent?.trim() === '新建计划')!
          .closest('section')!,
      ).backgroundColor,
      formBorder: getComputedStyle(
        headings
          .find((heading) => heading.textContent?.trim() === '新建计划')!
          .closest('section')!,
      ).borderColor,
    };
  });

  expect(measurements.heading).toMatchObject({ x: 388, y: 60, height: 32 });
  expect(Math.abs((measurements.heading?.width ?? 0) - 291.71875)).toBeLessThan(
    3,
  );
  expect(measurements.description).toMatchObject({
    x: 388,
    y: 96,
    height: 20,
  });
  expect(
    Math.abs((measurements.description?.width ?? 0) - 291.71875),
  ).toBeLessThan(3);
  expect(measurements.polling).toMatchObject({
    y: 63.5,
    width: 13,
    height: 13,
  });
  expect(
    Math.abs((measurements.polling?.x ?? 0) - 1143.421875),
  ).toBeLessThan(1);
  expect(measurements.formSection).toEqual({
    x: 388,
    y: 140,
    width: 832,
    height: 356,
  });
  expect(measurements.formBackground).toBe('rgba(255, 255, 255, 0.03)');
  expect(measurements.formBorder).toBe('rgba(255, 255, 255, 0.06)');
  expect(measurements.newPlan).toEqual({
    x: 409,
    y: 161,
    width: 790,
    height: 20,
  });
  expect(measurements.newPlanWeight).toBe('500');
  expect(measurements.scheduled).toEqual({
    x: 388,
    y: 520,
    width: 832,
    height: 20,
  });
  expect(measurements.title).toEqual({
    x: 409,
    y: 213,
    width: 389,
    height: 34,
  });
  expect(measurements.type).toEqual({ x: 810, y: 213, height: 33, width: 389 });
  expect(measurements.typeValue).toBe('daily');
  expect(measurements.time).toEqual({
    x: 409,
    y: 279,
    width: 389,
    height: 34,
  });
  expect(measurements.content).toEqual({
    x: 409,
    y: 345,
    width: 790,
    height: 80,
  });
  expect(measurements.add).toEqual({
    x: 409,
    y: 442,
    width: 100.578125,
    height: 32,
  });
  expect(measurements.check).toMatchObject({ y: 441, height: 34 });
  expect(Math.abs((measurements.check?.x ?? 0) - 517.578125)).toBeLessThan(1);
  expect(
    Math.abs((measurements.check?.width ?? 0) - 130.359375),
  ).toBeLessThan(1);
  expect(measurements.empty).toEqual({
    x: 388,
    y: 552,
    width: 832,
    height: 20,
  });
  expect(measurements.footer).toEqual({
    x: 388,
    y: 596,
    width: 832,
    height: 16,
  });
  await expect(page.getByLabel('类型').locator('option')).toHaveText([
    'N 秒后一次',
    '固定间隔',
    '每天定时',
    '每周定时',
    'cron 表达式',
  ]);
  await page
    .getByPlaceholder('例如：每日发布清单')
    .fill('参考计划');
  await page
    .getByPlaceholder('例如：检查今天的发布清单并汇总未完成项。')
    .fill('检查今天的发布清单并汇总未完成项。');
  await page.getByRole('button', { name: '添加计划', exact: true }).click();
  await expect(page.getByText('参考计划', { exact: true })).toBeVisible();
  const cardMeasurements = await page.evaluate(() => {
    const rect = (element: Element | undefined | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const item = document.querySelector('section li');
    const title = item?.querySelector('p');
    const deleteButton = Array.from(item?.querySelectorAll('button') ?? []).find(
      (button) => button.getAttribute('aria-label') === '删除 参考计划',
    );
    const footer = Array.from(document.querySelectorAll('p')).find((paragraph) =>
      paragraph.textContent?.trim().startsWith('默认上限'),
    );
    return {
      item: rect(item),
      title: rect(title),
      deleteButton: rect(deleteButton),
      footer: rect(footer),
      itemBackground: item ? getComputedStyle(item).backgroundColor : null,
      itemBorder: item ? getComputedStyle(item).borderColor : null,
    };
  });
  expect(cardMeasurements.item).toEqual({
    x: 388,
    y: 552,
    width: 832,
    height: 84,
  });
  expect(cardMeasurements.title).toMatchObject({ x: 405, y: 565, height: 20 });
  expect(
    Math.abs((cardMeasurements.title?.width ?? 0) - 219.8125),
  ).toBeLessThan(1);
  expect(cardMeasurements.deleteButton).toEqual({
    x: 1176,
    y: 565,
    width: 27,
    height: 27,
  });
  expect(cardMeasurements.footer).toEqual({
    x: 388,
    y: 660,
    width: 832,
    height: 16,
  });
  expect(cardMeasurements.itemBackground).toBe('rgba(255, 255, 255, 0.02)');
  expect(cardMeasurements.itemBorder).toBe('rgba(255, 255, 255, 0.06)');
});

test('matches reference settings panel geometry', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await expect(dialog).toBeVisible();
  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttonByText = (text: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === text,
      );
    const nav = element.querySelector('nav');
    const panelStyle = getComputedStyle(element);
    const backdropStyle = element.parentElement
      ? getComputedStyle(element.parentElement)
      : null;
    return {
      panel: rect(element),
      panelBackground: panelStyle.backgroundColor,
      panelRadius: panelStyle.borderRadius,
      panelShadow: panelStyle.boxShadow,
      panelFont: panelStyle.font,
      backdropBackground: backdropStyle?.backgroundColor,
      backdropFilter: backdropStyle?.backdropFilter,
      backdropMask: rect(
        element.parentElement?.querySelector('[data-settings-mask="1"]'),
      ),
      backdropMaskBackground: (() => {
        const mask =
          element.parentElement?.querySelector('[data-settings-mask="1"]');
        return mask ? getComputedStyle(mask).backgroundColor : null;
      })(),
      nav: rect(nav),
      content: rect(nav?.nextElementSibling),
      general: rect(buttonByText('通用')),
      settingsTitle: rect(
        nav?.querySelector('.VOzbGW_navTitle'),
      ),
      close: rect(element.querySelector('button[title="关闭"]')),
      interfaceTab: rect(buttonByText('界面')),
      canvasTab: rect(buttonByText('画布')),
      shortcutTab: rect(buttonByText('快捷键')),
      promptTab: rect(buttonByText('提示词')),
      generationTab: rect(buttonByText('生成')),
      skillsTab: rect(buttonByText('技能')),
      apiItemBackground: getComputedStyle(
        buttonByText('通用')!,
      ).backgroundColor,
      apiItemRadius: getComputedStyle(
        buttonByText('通用')!,
      ).borderRadius,
      apiItemPadding: getComputedStyle(
        buttonByText('通用')!,
      ).padding,
      apiItemGap: getComputedStyle(buttonByText('通用')!).gap,
      navBorder: nav ? getComputedStyle(nav).borderRight : null,
    };
  });

  expect(measurements.panel).toEqual({
    x: 320,
    y: 50,
    width: 800,
    height: 800,
  });
  expect(measurements.panelBackground).toBe('rgb(44, 44, 46)');
  expect(measurements.panelRadius).toBe('28px');
  expect(measurements.panelFont).toContain('12px / 18px');
  expect(measurements.panelShadow).toContain(
    'rgba(255, 255, 255, 0.2) 0px 0px 0px 0.5px',
  );
  expect(measurements.backdropBackground).toBe('rgb(21, 21, 23)');
  expect(measurements.backdropFilter).toBe('none');
  expect(measurements.backdropMask).toEqual({
    x: 0,
    y: 0,
    width: 1440,
    height: 900,
  });
  expect(measurements.backdropMaskBackground).toBe(
    'rgba(0, 0, 0, 0.5)',
  );
  expect(measurements.nav).toEqual({
    x: 320,
    y: 50,
    width: 188,
    height: 800,
  });
  expect(measurements.content).toEqual({
    x: 508,
    y: 50,
    width: 612,
    height: 800,
  });
  expect(measurements.general).toEqual({
    x: 332,
    y: 114,
    width: 164,
    height: 40,
  });
  expect(measurements.settingsTitle).toEqual({
    x: 332,
    y: 72,
    width: 164,
    height: 24,
  });
  expect(measurements.close).toEqual({
    x: 1078,
    y: 70,
    width: 28,
    height: 28,
  });
  expect(measurements.interfaceTab).toEqual({
    x: 537,
    y: 109,
    width: 48,
    height: 28,
  });
  expect(measurements.canvasTab).toEqual({
    x: 585,
    y: 109,
    width: 48,
    height: 28,
  });
  expect(measurements.shortcutTab).toEqual({
    x: 633,
    y: 109,
    width: 60,
    height: 28,
  });
  expect(measurements.promptTab).toEqual({
    x: 693,
    y: 109,
    width: 60,
    height: 28,
  });
  expect(measurements.generationTab).toEqual({
    x: 753,
    y: 109,
    width: 48,
    height: 28,
  });
  expect(measurements.skillsTab).toEqual({
    x: 801,
    y: 109,
    width: 48,
    height: 28,
  });
  expect(measurements.apiItemBackground).toBe('rgb(67, 69, 74)');
  expect(measurements.apiItemRadius).toBe('12px');
  expect(measurements.apiItemPadding).toBe('9px 16px 9px 12px');
  expect(measurements.apiItemGap).toBe('8px');
  expect(measurements.navBorder).toBe('0px solid rgb(229, 231, 235)');
});

test('matches reference settings interface controls geometry', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await expect(dialog).toBeVisible();
  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttons = Array.from(element.querySelectorAll('button'));
    const buttonByText = (text: string) =>
      buttons.find((button) => button.textContent?.trim() === text);
    const themeButton = buttons.find(
      (button) =>
        button.textContent?.includes('主题') &&
        button.textContent?.includes('暗色'),
    );
    const switches = Array.from(
      element.querySelectorAll<HTMLButtonElement>('button[role="switch"]'),
    ).slice(0, 6);
    return {
      theme: rect(themeButton),
      switches: switches.map(rect),
      coverage: rect(buttonByText('覆盖')),
      slots: rect(buttonByText('Slots')),
      grouped: rect(buttonByText('分组')),
      aggregate: rect(buttonByText('聚合')),
      compact: rect(buttonByText('紧凑')),
      defaultSize: rect(buttonByText('默认')),
      wide: rect(buttonByText('宽敞')),
      exportConfig: rect(buttonByText('导出配置')),
      importConfig: rect(buttonByText('导入配置')),
    };
  });

  expect(measurements.theme).toEqual({
    x: 532,
    y: 224,
    width: 564,
    height: 28,
  });
  expect(measurements.switches).toEqual([
    { x: 1052, y: 320, width: 44, height: 24 },
    { x: 1052, y: 382, width: 44, height: 24 },
    { x: 1052, y: 444, width: 44, height: 24 },
    { x: 1052, y: 734, width: 44, height: 24 },
    { x: 1052, y: 796, width: 44, height: 24 },
    { x: 1052, y: 858, width: 44, height: 24 },
  ]);
  expect(measurements.coverage).toEqual({
    x: 537,
    y: 556,
    width: 48,
    height: 28,
  });
  expect(measurements.slots).toEqual({
    x: 585,
    y: 556,
    width: 52.296875,
    height: 28,
  });
  expect(measurements.grouped).toEqual({
    x: 537,
    y: 670,
    width: 48,
    height: 28,
  });
  expect(measurements.aggregate).toEqual({
    x: 585,
    y: 670,
    width: 48,
    height: 28,
  });
  expect(measurements.compact).toEqual({
    x: 532,
    y: 965,
    width: 182.65625,
    height: 28,
  });
  expect(measurements.defaultSize?.x).toBeCloseTo(722.66, 1);
  expect(measurements.defaultSize?.y).toBe(965);
  expect(measurements.defaultSize?.width).toBeCloseTo(182.67, 1);
  expect(measurements.wide?.x).toBeCloseTo(913.33, 1);
  expect(measurements.wide?.y).toBe(965);
  expect(measurements.exportConfig).toEqual({
    x: 532,
    y: 1132,
    width: 90,
    height: 32,
  });
  expect(measurements.importConfig).toEqual({
    x: 630,
    y: 1132,
    width: 90,
    height: 32,
  });
});

test('matches reference performance settings top geometry', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  await page.getByRole('button', { name: '性能', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await expect(dialog).toBeVisible();
  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttons = Array.from(element.querySelectorAll('button'));
    const buttonByText = (text: string) =>
      buttons.find((button) => button.textContent?.trim() === text);
    const label = Array.from(element.querySelectorAll('div')).find(
      (candidate) =>
        candidate.children.length === 0 &&
        candidate.textContent?.trim() === '性能模式',
    );
    return {
      label: rect(label),
      off: rect(buttonByText('关闭')),
      auto: rect(buttonByText('自动')),
      global: rect(buttonByText('全局')),
      hasSaveInterval: document.body.innerText.includes('保存间隔'),
      hasReferenceTotal: document.body.innerText.includes('参考图总量上限'),
      hasReferenceSingle: document.body.innerText.includes('单张参考图上限'),
    };
  });

  expect(measurements.label).toEqual({
    x: 532,
    y: 120,
    width: 564,
    height: 20,
  });
  expect(measurements.off).toEqual({
    x: 532,
    y: 148,
    width: 182.65625,
    height: 32,
  });
  expect(measurements.auto?.x).toBeCloseTo(722.66, 1);
  expect(measurements.auto?.y).toBe(148);
  expect(measurements.auto?.width).toBeCloseTo(182.67, 1);
  expect(measurements.global?.x).toBeCloseTo(913.33, 1);
  expect(measurements.global?.y).toBe(148);
  expect(measurements.hasSaveInterval).toBe(true);
  expect(measurements.hasReferenceTotal).toBe(true);
  expect(measurements.hasReferenceSingle).toBe(true);
});

test('persists memory telemetry settings and renders native WebView2 memory', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (
      window as typeof window & {
        __desktopCalls?: string[];
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__desktopCalls = calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        calls.push(command);
        if (command === 'get_webview_memory_snapshot') {
          return {
            supported: true,
            webviewProcessBytes: 1_610_612_736,
            totalSystemBytes: 17_179_869_184,
            availableSystemBytes: 8_589_934_592,
            sampledAt: Date.now(),
          };
        }
        if (command === 'plugin:app|version') return '9.9.9-memory';
        return undefined;
      },
    };
    (
      window as typeof window & {
        __TAURI__?: { app?: { getVersion?: () => Promise<string> } };
      }
    ).__TAURI__ = {
      app: {
        getVersion: async () => '9.9.9-memory',
      },
    };
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  await page.getByRole('button', { name: '性能', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('switch', { name: '内存显示' }).click();
  await expect(
    dialog.getByText(/WebView2:\s*1\.50 GB/),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    dialog.getByText(/系统内存:\s*8\.00 GB 可用 \/ 16\.00 GB/),
  ).toBeVisible();
  await dialog
    .getByRole('switch', { name: '自动内存清理' })
    .click();
  await dialog.getByRole('button', { name: '4 GB', exact: true }).click();
  await dialog
    .getByRole('button', { name: '立即清理内存', exact: true })
    .click();
  await expect(
    page.getByText(/内存清理完成 · WebView2 1\.50 GB/),
  ).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();

  await gotoForSpa(page, '/canvas');
  await expect(
    page.getByText('WebView2 1.50 GB', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByText(/Auto 1\.50 GB \/ 4 GB/),
  ).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await expect(
    page.getByText('WebView2 1.50 GB', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  const calls = await page.evaluate(
    () =>
      (window as typeof window & {
        __desktopCalls?: string[];
      }).__desktopCalls ?? [],
  );
  expect(calls).toEqual(
    expect.arrayContaining(['get_webview_memory_snapshot']),
  );
});

test('matches reference API settings geometry and controls', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await expect(dialog.getByText('全局 API 密钥', { exact: true })).toBeVisible();

  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const buttons = Array.from(element.querySelectorAll('button'));
    const buttonByText = (text: string) =>
      buttons.find((button) => button.textContent?.trim() === text);
    const inputByLabel = (label: string) =>
      element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    const presetButton = buttonByText('Comfly');
    const firstModelRow = element.querySelector<HTMLElement>(
      '[data-api-model-row="gpt-image-2"]',
    );
    const dragHandle = firstModelRow?.querySelector<HTMLElement>(
      'button[title="拖拽排序"]',
    );
    const navTitle = element.querySelector<HTMLElement>('.VOzbGW_navTitle');
    return {
      standard: rect(buttonByText('标准 API')),
      runninghub: rect(buttonByText('RH 工作流 API')),
      comfyui: rect(buttonByText('ComfyUI API（需要 Pro）')),
      bytedance: rect(buttonByText('ByteDance API')),
      keyLabelInput: rect(inputByLabel('API Key 标签')),
      keyInput: rect(inputByLabel('API 密钥')),
      baseUrlInput: rect(inputByLabel('Base URL')),
      preset: rect(buttonByText('Comfly')),
      cloudName: rect(inputByLabel('Cloud Name')),
      cloudKey: rect(inputByLabel('API Key')),
      cloudSecret: rect(inputByLabel('API Secret')),
      restore: rect(buttonByText('恢复默认')),
      pingAll: rect(buttonByText('Ping 全部')),
      navTitleStyle: navTitle
        ? {
            color: getComputedStyle(navTitle).color,
            fontSize: getComputedStyle(navTitle).fontSize,
            fontWeight: getComputedStyle(navTitle).fontWeight,
          }
        : null,
      presetDirectIconCount:
        presetButton?.querySelectorAll(':scope > svg').length ?? null,
      presetLabelColor: presetButton?.querySelector('span')
        ? getComputedStyle(presetButton.querySelector('span')!).color
        : null,
      firstModelRow: rect(firstModelRow),
      dragHandleColor: dragHandle
        ? getComputedStyle(dragHandle).color
        : null,
    };
  });

  expect(measurements.standard).toEqual({
    x: 537,
    y: 109,
    width: 70.296875,
    height: 28,
  });
  expect(measurements.runninghub).toEqual({
    x: 607.296875,
    y: 109,
    width: 102.421875,
    height: 28,
  });
  expect(measurements.comfyui).toEqual({
    x: 709.71875,
    y: 109,
    width: 165.828125,
    height: 28,
  });
  expect(measurements.bytedance).toEqual({
    x: 875.546875,
    y: 109,
    width: 107.75,
    height: 28,
  });
  expect(measurements.keyLabelInput).toEqual({
    x: 563,
    y: 199,
    width: 60.234375,
    height: 22,
  });
  expect(measurements.keyInput).toEqual({
    x: 640.234375,
    y: 191,
    width: 451.765625,
    height: 38,
  });
  expect(measurements.baseUrlInput).toEqual({
    x: 571,
    y: 303,
    width: 508,
    height: 20,
  });
  expect(measurements.preset).toEqual({
    x: 536,
    y: 340,
    width: 220,
    height: 34,
  });
  expect(measurements.cloudName).toEqual({
    x: 536,
    y: 444,
    width: 177.328125,
    height: 38,
  });
  expect(measurements.cloudKey).toEqual({
    x: 725.328125,
    y: 444,
    width: 177.328125,
    height: 38,
  });
  expect(measurements.cloudSecret).toEqual({
    x: 914.65625,
    y: 444,
    width: 177.328125,
    height: 38,
  });
  expect(measurements.restore).toEqual({
    x: 911.71875,
    y: 504,
    width: 84,
    height: 24,
  });
  expect(measurements.pingAll).toEqual({
    x: 1007.71875,
    y: 504,
    width: 88.28125,
    height: 24,
  });
  expect(measurements.navTitleStyle).toEqual({
    color: 'rgb(249, 250, 251)',
    fontSize: '16px',
    fontWeight: '500',
  });
  expect(measurements.presetDirectIconCount).toBe(1);
  expect(measurements.presetLabelColor).toBe('rgb(207, 211, 214)');
  expect(measurements.firstModelRow).toMatchObject({
    x: 533,
    width: 562,
    height: 58,
  });
  expect(measurements.dragHandleColor).toBe('rgb(113, 113, 122)');
  const providerGroups = await dialog
    .locator('[data-api-model-group]')
    .evaluateAll((elements) =>
      elements.map((element) =>
        element.getAttribute('data-api-model-group'),
      ),
    );
  expect(providerGroups.slice(0, 8)).toEqual([
    'OpenAI',
    'Google',
    'DeepSeek',
    'Xiaomi MiMo',
    'Claude',
    'MiniMax',
    'Grok',
    '火山引擎',
  ]);
  expect(providerGroups).not.toContain('NANO BANANA 2');
  expect(providerGroups).not.toContain('GEMINI-3.1-FLASH-IMAGE');
  const groupCounts = await dialog
    .locator('[data-api-model-group]')
    .evaluateAll((elements) =>
      Object.fromEntries(
        elements.map((element) => {
          let count = 0;
          let sibling = element.nextElementSibling;
          while (
            sibling &&
            !sibling.matches('[data-api-model-group]')
          ) {
            if (sibling.matches('[data-api-model-row]')) count += 1;
            sibling = sibling.nextElementSibling;
          }
          return [
            element.getAttribute('data-api-model-group') ?? '',
            count,
          ];
        }),
      ),
    );
  expect(groupCounts.Google).toBe(16);
  await expect(
    dialog.locator('[data-api-model-row="google-veo3.1-lite"]'),
  ).toHaveCount(0);
  await expect(
    dialog.locator('[data-api-model-group-icon="OpenAI"]'),
  ).toHaveAttribute('src', '/icons/providers/openai.svg');
  await expect(
    dialog.locator('[data-api-model-provider-label="gpt-image-2"]'),
  ).toHaveText('GPT Image 2');
});

test('persists API key labels and custom Base URL presets', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();

  await dialog.getByLabel('API Key 标签').fill('Primary');
  await dialog.getByLabel('API Key 标签').press('Enter');
  await dialog.getByRole('textbox', { name: 'API 密钥' }).fill('primary-secret');
  await dialog.getByTitle('切换 Key').click();
  await dialog.getByRole('button', { name: '添加 Key', exact: true }).click();
  await dialog.getByLabel('API Key 标签').fill('Backup');
  await dialog.getByLabel('API Key 标签').press('Enter');
  await dialog.getByRole('textbox', { name: 'API 密钥' }).fill('backup-secret');

  await dialog.getByRole('button', { name: 'Comfly', exact: true }).click();
  await dialog
    .getByRole('button', { name: '添加自定义 Base URL', exact: true })
    .click();
  await dialog.getByLabel('自定义 Base URL 名称').fill('Local Mock');
  await dialog.getByLabel('自定义 Base URL 地址').fill('http://127.0.0.1:9999');
  await dialog.getByRole('button', { name: '保存预设', exact: true }).click();
  await expect(dialog.getByLabel('Base URL')).toHaveValue(
    'http://127.0.0.1:9999',
  );

  await dialog.getByTitle('切换 Key').click();
  await dialog.getByRole('button', { name: /Primary/ }).click();
  await expect(
    dialog.getByRole('textbox', { name: 'API 密钥' }),
  ).toHaveValue('primary-secret');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const reloadedDialog = page.getByRole('dialog', { name: '设置' });
  await reloadedDialog
    .getByRole('button', { name: 'API 配置', exact: true })
    .click();
  await expect(reloadedDialog.getByLabel('API Key 标签')).toHaveValue(
    'Primary',
  );
  await expect(
    reloadedDialog.getByRole('textbox', { name: 'API 密钥' }),
  ).toHaveValue('primary-secret');
  await expect(reloadedDialog.getByLabel('Base URL')).toHaveValue(
    'http://127.0.0.1:9999',
  );
  await expect(
    reloadedDialog.getByRole('button', { name: 'Local Mock', exact: true }),
  ).toBeVisible();
});

test('matches reference RunningHUB settings geometry', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'RH 工作流 API', exact: true })
    .click();

  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const text = (value: string) =>
      Array.from(element.querySelectorAll('*')).find(
        (candidate) =>
          candidate.children.length === 0 &&
          candidate.textContent?.trim() === value,
      );
    const button = (value: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (candidate) => candidate.textContent?.trim() === value,
      );
    return {
      title: rect(text('RunningHUB')),
      cn: rect(button('CN 站')),
      international: rect(button('国际站')),
      keyLabel: rect(
        element.querySelector('input[aria-label="RunningHUB Key 标签"]'),
      ),
      key: rect(
        element.querySelector('input[aria-label="RunningHUB API Key"]'),
      ),
      warning: rect(
        text('CN 站尚未配置 Key，相关请求将被拦截'),
      ),
      list: rect(text('应用列表')),
      restore: rect(button('恢复默认')),
      add: rect(button('添加应用')),
      category: rect(text('高清修复')),
      firstApp: rect(text('Flux2精修渲染放大')),
      sync: rect(button('同步')),
    };
  });

  expect(measurements.title).toEqual({
    x: 549,
    y: 175,
    width: 187,
    height: 20,
  });
  expect(measurements.cn).toEqual({
    x: 940,
    y: 183,
    width: 68,
    height: 28,
  });
  expect(measurements.international).toEqual({
    x: 1008,
    y: 183,
    width: 68,
    height: 28,
  });
  expect(measurements.keyLabel).toEqual({
    x: 578,
    y: 246,
    width: 145,
    height: 16,
  });
  expect(measurements.key).toEqual({
    x: 742,
    y: 235,
    width: 337,
    height: 38,
  });
  expect(measurements.warning).toEqual({
    x: 549,
    y: 281,
    width: 530,
    height: 22,
  });
  expect(measurements.list).toEqual({
    x: 532,
    y: 341,
    width: 56,
    height: 20,
  });
  expect(measurements.restore).toEqual({
    x: 942,
    y: 336,
    width: 74,
    height: 30,
  });
  expect(measurements.add).toEqual({
    x: 1024,
    y: 337,
    width: 72,
    height: 28,
  });
  expect(measurements.category).toEqual({
    x: 569,
    y: 393,
    width: 44,
    height: 22,
  });
  expect(measurements.firstApp).toEqual({
    x: 604,
    y: 441,
    width: 119.734375,
    height: 20,
  });
  expect(measurements.sync).toEqual({
    x: 946,
    y: 452,
    width: 40,
    height: 24,
  });
});

test('persists RunningHUB site keys and custom applications', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'RH 工作流 API', exact: true })
    .click();

  await dialog.getByTitle('管理 Key').click();
  await dialog.getByRole('button', { name: '添加 Key', exact: true }).click();
  await dialog.getByLabel('RunningHUB Key 标签').fill('Primary CN');
  await dialog.getByLabel('RunningHUB Key 标签').press('Enter');
  await dialog.getByLabel('RunningHUB API Key').fill('cn-secret');

  await dialog.getByRole('button', { name: '国际站', exact: true }).click();
  await dialog.getByTitle('管理 Key').click();
  await dialog.getByRole('button', { name: '添加 Key', exact: true }).click();
  await dialog.getByLabel('RunningHUB Key 标签').fill('Primary AI');
  await dialog.getByLabel('RunningHUB Key 标签').press('Enter');
  await dialog.getByLabel('RunningHUB API Key').fill('ai-secret');

  await dialog.getByRole('button', { name: '添加应用', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '编辑工作流应用' });
  await editor.getByLabel('应用名称').fill('Custom RH App');
  await editor
    .getByLabel('RunningHUB URL / appId')
    .fill('https://www.runninghub.ai/ai-detail/123456789');
  await editor.getByLabel('说明').fill('Persisted application');
  await editor.getByLabel('分类').selectOption('utility');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    dialog.getByText('Custom RH App', { exact: true }),
  ).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const reloadedDialog = page.getByRole('dialog', { name: '设置' });
  await reloadedDialog
    .getByRole('button', { name: 'API 配置', exact: true })
    .click();
  await reloadedDialog
    .getByRole('button', { name: 'RH 工作流 API', exact: true })
    .click();
  await expect(
    reloadedDialog.getByRole('button', { name: '国际站', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(reloadedDialog.getByLabel('RunningHUB Key 标签')).toHaveValue(
    'Primary AI',
  );
  await expect(reloadedDialog.getByLabel('RunningHUB API Key')).toHaveValue(
    'ai-secret',
  );
  await expect(
    reloadedDialog.getByText('Custom RH App', { exact: true }),
  ).toBeVisible();

  await reloadedDialog
    .getByRole('button', { name: 'CN 站', exact: true })
    .click();
  await expect(reloadedDialog.getByLabel('RunningHUB Key 标签')).toHaveValue(
    'Primary CN',
  );
  await expect(reloadedDialog.getByLabel('RunningHUB API Key')).toHaveValue(
    'cn-secret',
  );
});

test('matches reference configured single-key API settings state', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          theme: 'dark',
          globalApiKey: 'sk-parity-reference-key',
          globalBaseUrl: 'https://api.parity.example/v1',
          apiChannels: {
            standard: {
              baseUrl: 'https://api.parity.example/v1',
              apiKey: 'sk-parity-reference-key',
              keys: [
                {
                  id: 'standard-key-1',
                  label: 'Key 1',
                  key: 'sk-parity-reference-key',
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
  });
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await expect(dialog.getByText('全局 API 密钥', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('API Key 标签')).toHaveCount(0);
  const keyInput = dialog.getByRole('textbox', { name: 'API 密钥' });
  await expect(keyInput).toHaveValue('sk-parity-reference-key');
  expect(await keyInput.boundingBox()).toEqual({
    x: 536,
    y: 190,
    width: 556,
    height: 38,
  });
  expect(
    await keyInput.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        color: style.color,
        padding: style.padding,
        background: style.backgroundColor,
      };
    }),
  ).toEqual({
    color: 'rgb(249, 250, 251)',
    padding: '8px 12px',
    background: 'rgba(255, 255, 255, 0.05)',
  });
  expect(
    await dialog
      .getByRole('button', { name: '标准 API', exact: true })
      .evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          background: style.backgroundColor,
          color: style.color,
          shadow: style.boxShadow,
        };
      }),
  ).toEqual({
    background: 'rgba(255, 255, 255, 0.15)',
    color: 'rgb(249, 250, 251)',
    shadow: 'none',
  });
  await expect(
    dialog.getByRole('button', { name: 'RH 工作流 API', exact: true }),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    dialog.getByText(
      '在下方预设列表中添加自定义预设以启用多 Key 与标签',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(
    dialog.locator('[data-api-model-group-icon="Google"]'),
  ).toHaveAttribute('src', '/icons/providers/google.svg');
  expect(
    await dialog
      .locator('[data-api-model-group="OpenAI"]')
      .boundingBox(),
  ).toEqual({ x: 533, y: 537, width: 562, height: 29 });
  await expect(
    dialog.locator('[data-api-model-group="OpenAI"]'),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    dialog.locator('[data-api-model-group-icon="OpenAI"]'),
  ).toHaveCSS('transform', 'none');
  expect(
    await dialog.locator('[data-api-model-list="1"]').boundingBox(),
  ).toEqual({ x: 532, y: 536, width: 564, height: 836 });
  expect(
    await dialog
      .locator('[data-api-model-list-resizer="1"]')
      .boundingBox(),
  ).toEqual({ x: 532, y: 1372, width: 564, height: 28 });
  expect(
    await dialog
      .locator('[data-api-model-row="gpt-image-2"]')
      .boundingBox(),
  ).toEqual({ x: 533, y: 566, width: 562, height: 58 });
  const firstModelRow = dialog.locator(
    '[data-api-model-row="gpt-image-2"]',
  );
  await expect(firstModelRow.locator('span.text-sm')).toHaveCSS(
    'color',
    'rgb(207, 211, 214)',
  );
  await expect(
    firstModelRow.locator(
      '[data-api-model-provider-label="gpt-image-2"]',
    ),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    firstModelRow.locator('[data-api-model-status="gpt-image-2"]'),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    firstModelRow.getByRole('button', { name: 'Ping GPT Image 2' }),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    firstModelRow.getByRole('button', { name: '复制 GPT Image 2' }),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  await expect(
    firstModelRow.getByRole('button', { name: '编辑', exact: true }),
  ).toHaveCSS('color', 'rgb(207, 211, 214)');
  expect(
    await firstModelRow
      .locator('[data-api-model-status="gpt-image-2"]')
      .boundingBox(),
  ).toMatchObject({ y: 582, height: 26 });
  const listResizer = dialog.locator(
    '[data-api-model-list-resizer="1"]',
  );
  await listResizer.scrollIntoViewIfNeeded();
  const resizerBox = await listResizer.boundingBox();
  if (!resizerBox) throw new Error('API model list resizer is not visible.');
  await page.mouse.move(
    resizerBox.x + resizerBox.width / 2,
    resizerBox.y + resizerBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    resizerBox.x + resizerBox.width / 2,
    resizerBox.y + resizerBox.height / 2 - 120,
    { steps: 8 },
  );
  await page.mouse.up();
  await expect(listResizer.locator('..')).toHaveCSS('height', '780px');
});

test('synchronizes a RunningHUB application schema from settings', async ({
  page,
}) => {
  let requestBody: {
    appUrl?: string;
    apiKey?: string;
    site?: string;
  } = {};
  await page.route('**/api/workflow-apps/sync', async (route) => {
    requestBody = route.request().postDataJSON() as typeof requestBody;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        app: {
          id: 'runninghub-2058224050723450881',
          name: 'Flux2精修渲染放大',
          description: 'Product rendering refinement',
          provider: 'RunningHUB',
          outputType: 'image',
          category: 'upscale-enhance',
          params: [
            {
              id: '1.image',
              label: 'image',
              type: 'image',
              required: true,
            },
            {
              id: '2.text',
              label: 'text',
              type: 'string',
              required: true,
            },
          ],
          requiresPrompt: true,
          requiresInputImage: true,
          maxInputImages: 1,
          imageUploadStrategy: 'runninghub',
          platformData: {
            appId: '2058224050723450881',
            appUrl:
              'https://www.runninghub.cn/openapi/v2/run/ai-app/2058224050723450881',
          },
        },
      }),
    });
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'RH 工作流 API', exact: true })
    .click();
  await dialog.getByTitle('管理 Key').click();
  await dialog.getByRole('button', { name: '添加 Key', exact: true }).click();
  await dialog.getByLabel('RunningHUB API Key').fill('schema-secret');
  await dialog.getByRole('button', { name: '同步', exact: true }).first().click();
  await expect(
    dialog.getByText('Product rendering refinement · 参数 2 个', {
      exact: true,
    }),
  ).toBeVisible();
  expect(requestBody.apiKey).toBe('schema-secret');
  expect(requestBody.site).toBe('cn');
  expect(requestBody.appUrl).toContain(
    '/openapi/v2/run/ai-app/2058224050723450881',
  );
  const persisted = await page.evaluate(() =>
    localStorage.getItem('uw-next-workflow-app-domain'),
  );
  expect(persisted).toContain('"id":"1.image"');
  expect(persisted).toContain('"id":"2.text"');
});

test('matches reference ByteDance API settings geometry', async ({ page }) => {
  await page.route('**/api/byte-dance', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ jimeng: { available: false } }),
    });
  });
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'ByteDance API', exact: true })
    .click();
  await page.waitForTimeout(250);

  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const all = Array.from(element.querySelectorAll('*'));
    const text = (value: string) =>
      all.find(
        (candidate) =>
          candidate.children.length === 0 &&
          candidate.textContent?.trim() === value,
      );
    const button = (value: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (candidate) => candidate.textContent?.trim() === value,
      );
    const section = (value: string) =>
      Array.from(element.querySelectorAll('section')).find((candidate) =>
        candidate.textContent?.includes(value),
      );
    return {
      access: rect(button('Access Key')),
      apiKeyMode: rect(button('API Key')),
      credentialSubtitle: rect(text('ByteDance API 全局凭证')),
      credentialLabel: rect(
        Array.from(element.querySelectorAll('label')).find((candidate) =>
          candidate.textContent?.trim().startsWith('Access Key ID'),
        ),
      ),
      accessInput: rect(
        element.querySelector('input[aria-label="Access Key ID"]'),
      ),
      secretInput: rect(
        element.querySelector('input[aria-label="Secret Access Key"]'),
      ),
      credentialTest: rect(
        element.querySelector(
          'button[title="测试火山引擎 Visual 鉴权"]',
        ),
      ),
      assetTitle: rect(text('火山引擎私域素材库')),
      assetSection: rect(section('火山引擎私域素材库')),
      projectName: rect(
        element.querySelector('input[aria-label="ProjectName"]'),
      ),
      defaultGroup: rect(
        element.querySelector('input[aria-label="默认 Asset Group ID"]'),
      ),
      groupsTitle: rect(text('资产组')),
      newGroup: rect(
        element.querySelector('input[placeholder="新资产组名称"]'),
      ),
      createGroup: rect(
        element.querySelector('button[aria-label="新建资产组"]'),
      ),
      cliTitle: rect(text('即梦 CLI')),
      cliSection: rect(section('即梦 CLI')),
      detect: rect(button('检测')),
      copy: rect(element.querySelector('button[title="复制"]')),
    };
  });

  expect(measurements.access).toEqual({
    x: 936.40625,
    y: 178,
    width: 78.953125,
    height: 28,
  });
  expect(measurements.apiKeyMode).toEqual({
    x: 1015.359375,
    y: 178,
    width: 60.640625,
    height: 28,
  });
  expect(measurements.credentialSubtitle).toEqual({
    x: 549,
    y: 199,
    width: 135,
    height: 22,
  });
  expect(measurements.credentialLabel).toEqual({
    x: 549,
    y: 237,
    width: 259,
    height: 59,
  });
  expect(measurements.accessInput).toEqual({
    x: 549,
    y: 264,
    width: 259,
    height: 32,
  });
  expect(measurements.secretInput).toEqual({
    x: 820,
    y: 264,
    width: 259,
    height: 32,
  });
  expect(measurements.credentialTest).toEqual({
    x: 987,
    y: 308,
    width: 92,
    height: 32,
  });
  expect(measurements.assetTitle).toEqual({
    x: 549,
    y: 390,
    width: 173.671875,
    height: 20,
  });
  expect(measurements.assetSection).toEqual({
    x: 532,
    y: 373,
    width: 564,
    height: 250,
  });
  expect(measurements.projectName).toEqual({
    x: 549,
    y: 479,
    width: 259,
    height: 32,
  });
  expect(measurements.defaultGroup).toEqual({
    x: 820,
    y: 479,
    width: 259,
    height: 32,
  });
  expect(measurements.groupsTitle).toEqual({
    x: 570,
    y: 547,
    width: 36,
    height: 16,
  });
  expect(measurements.newGroup).toEqual({
    x: 549,
    y: 574,
    width: 490,
    height: 32,
  });
  expect(measurements.createGroup).toEqual({
    x: 1047,
    y: 574,
    width: 32,
    height: 32,
  });
  expect(measurements.cliTitle).toEqual({
    x: 549,
    y: 661,
    width: 53.4375,
    height: 20,
  });
  expect(measurements.cliSection).toEqual({
    x: 532,
    y: 639,
    width: 564,
    height: 168,
  });
  expect(measurements.detect).toEqual({
    x: 1029,
    y: 656,
    width: 50,
    height: 30,
  });
  expect(measurements.copy).toEqual({
    x: 1051,
    y: 731,
    width: 20,
    height: 20,
  });
});

test('persists ByteDance credentials and asset settings', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'ByteDance API', exact: true })
    .click();

  await dialog.getByLabel('Access Key ID').fill('access-id');
  await dialog.getByLabel('Secret Access Key').fill('access-secret');
  await dialog.getByLabel('ProjectName').fill('project-one');
  await dialog.getByLabel('默认 Asset Group ID').fill('group-one');
  await dialog.getByRole('button', { name: 'API Key', exact: true }).click();
  await dialog.getByLabel('API Key ID').fill('api-key-id');
  await dialog.getByLabel('API Key Secret').fill('api-key-secret');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const reloadedDialog = page.getByRole('dialog', { name: '设置' });
  await reloadedDialog
    .getByRole('button', { name: 'API 配置', exact: true })
    .click();
  await reloadedDialog
    .getByRole('button', { name: 'ByteDance API', exact: true })
    .click();
  await expect(
    reloadedDialog.getByRole('button', { name: 'API Key', exact: true }),
  ).toHaveClass(/bg-white(?:\/15)?/);
  await expect(reloadedDialog.getByLabel('API Key ID')).toHaveValue(
    'api-key-id',
  );
  await expect(reloadedDialog.getByLabel('API Key Secret')).toHaveValue(
    'api-key-secret',
  );
  await expect(reloadedDialog.getByLabel('ProjectName')).toHaveValue(
    'project-one',
  );
  await expect(reloadedDialog.getByLabel('默认 Asset Group ID')).toHaveValue(
    'group-one',
  );
});

test('tests Volcengine credentials and manages asset groups', async ({
  page,
}) => {
  const actions: string[] = [];
  await page.route('**/api/byte-dance', async (route) => {
    const body = route.request().postDataJSON() as {
      action?: string;
      name?: string;
    };
    actions.push(body.action ?? '');
    if (body.action === 'detect-jimeng') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ jimeng: { available: false } }),
      });
      return;
    }
    if (body.action === 'test-credentials') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          status: 200,
          message: '连接成功，凭证鉴权有效',
        }),
      });
      return;
    }
    if (body.action === 'list-asset-groups') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'group-reference',
              name: 'Reference Assets',
              groupType: 'AIGC',
            },
          ],
          totalCount: 1,
        }),
      });
      return;
    }
    if (body.action === 'create-asset-group') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          group: {
            id: 'group-created',
            name: body.name,
            groupType: 'AIGC',
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 400, body: '{}' });
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'ByteDance API', exact: true })
    .click();
  await dialog.getByLabel('Access Key ID').fill('access-id');
  await dialog.getByLabel('Secret Access Key').fill('access-secret');
  await dialog.getByLabel('ProjectName').fill('asset-project');

  await dialog
    .getByTitle('测试火山引擎 Visual 鉴权')
    .click();
  await expect(
    dialog.getByText('连接成功，凭证鉴权有效', { exact: true }),
  ).toBeVisible();
  await dialog.getByTitle('测试连接并刷新资产组').click();
  await expect(
    dialog.getByText('Reference Assets', { exact: true }),
  ).toBeVisible();
  await dialog.getByRole('button', { name: '设为默认', exact: true }).click();
  await expect(dialog.getByLabel('默认 Asset Group ID')).toHaveValue(
    'group-reference',
  );
  await dialog
    .getByPlaceholder('新资产组名称')
    .fill('Created Assets');
  await dialog.getByRole('button', { name: '新建资产组', exact: true }).click();
  await expect(
    dialog.getByText('Created Assets', { exact: true }),
  ).toBeVisible();
  expect(actions).toEqual(
    expect.arrayContaining([
      'detect-jimeng',
      'test-credentials',
      'list-asset-groups',
      'create-asset-group',
    ]),
  );
});

test('activates local Pro research entitlement and unlocks ComfyUI', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'UW Pro', exact: true }).click();
  await dialog
    .getByLabel('激活码')
    .fill('LOCAL-PRO-RESEARCH');
  await dialog.getByRole('button', { name: '激活', exact: true }).click();
  await expect(
    dialog.getByText('已激活 · 本地研究', { exact: true }),
  ).toBeVisible();

  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await expect(
    dialog.getByRole('button', { name: 'ComfyUI API', exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: 'ComfyUI API', exact: true })
    .click();
  await expect(
    dialog.getByText('ComfyUI 服务器', { exact: true }),
  ).toBeVisible();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const reloadedDialog = page.getByRole('dialog', { name: '设置' });
  await reloadedDialog
    .getByRole('button', { name: 'API 配置', exact: true })
    .click();
  await expect(
    reloadedDialog.getByRole('button', { name: 'ComfyUI API', exact: true }),
  ).toBeVisible();
});

test('matches reference ComfyUI settings geometry', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'RESEARCH',
          activatedAt: Date.now(),
          localDeviceId: 'local-test-device',
        },
        version: 1,
      }),
    );
  });
  await page.route('**/api/comfyui', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: { online: false } }),
    });
  });
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'ComfyUI API', exact: true })
    .click();
  await page.waitForTimeout(250);

  const measurements = await dialog.evaluate((element) => {
    const rect = (target: Element | undefined | null) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const all = Array.from(element.querySelectorAll('*'));
    const text = (value: string) =>
      all.find(
        (candidate) =>
          candidate.children.length === 0 &&
          candidate.textContent?.trim() === value,
      );
    const button = (value: string) =>
      Array.from(element.querySelectorAll('button')).find(
        (candidate) => candidate.textContent?.trim() === value,
      );
    const title = text('ComfyUI 服务器');
    return {
      title: rect(title),
      test: rect(button('测试')),
      url: rect(
        element.querySelector('input[aria-label="ComfyUI 服务器地址"]'),
      ),
      importButton: rect(button('从 ComfyUI 导入工作流')),
      card: rect(title?.parentElement?.parentElement),
      list: rect(text('应用列表')),
      restore: rect(button('恢复默认')),
      add: rect(button('添加应用')),
      firstApp: rect(text('SeedVR2.5图片高清放大')),
      sync: rect(button('同步')),
    };
  });

  expect(measurements.title).toEqual({
    x: 549,
    y: 178,
    width: 103.203125,
    height: 20,
  });
  expect(measurements.test).toEqual({
    x: 1043,
    y: 175,
    width: 36,
    height: 26,
  });
  expect(measurements.url).toEqual({
    x: 549,
    y: 213,
    width: 530,
    height: 38,
  });
  expect(measurements.importButton).toEqual({
    x: 549,
    y: 263,
    width: 530,
    height: 34,
  });
  expect(measurements.card).toEqual({
    x: 532,
    y: 158,
    width: 564,
    height: 156,
  });
  expect(measurements.list).toEqual({
    x: 532,
    y: 335,
    width: 56,
    height: 20,
  });
  expect(measurements.restore).toEqual({
    x: 942,
    y: 330,
    width: 74,
    height: 30,
  });
  expect(measurements.add).toEqual({
    x: 1024,
    y: 331,
    width: 72,
    height: 28,
  });
  expect(measurements.firstApp).toEqual({
    x: 604,
    y: 435,
    width: 157.0625,
    height: 20,
  });
  expect(measurements.sync).toEqual({
    x: 946,
    y: 446,
    width: 40,
    height: 24,
  });
});

test('checks ComfyUI status and imports a workflow application', async ({
  page,
}) => {
  const actions: string[] = [];
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'RESEARCH',
          activatedAt: Date.now(),
          localDeviceId: 'local-test-device',
        },
        version: 1,
      }),
    );
  });
  await page.route('**/api/comfyui', async (route) => {
    const body = route.request().postDataJSON() as {
      action?: string;
    };
    actions.push(body.action ?? '');
    if (body.action === 'status') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: {
            online: true,
            version: '0.3.60',
            device: 'NVIDIA RTX 4090',
          },
        }),
      });
      return;
    }
    if (body.action === 'list-workflows') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          workflows: ['Demo Workflow.json'],
        }),
      });
      return;
    }
    if (body.action === 'sync-workflow') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          app: {
            id: 'comfyui-demo-workflow',
            name: 'Demo Workflow',
            description: 'Imported ComfyUI workflow',
            provider: 'ComfyUI',
            outputType: 'image',
            category: 'utility',
            params: [
              {
                id: '1.image',
                label: 'image',
                type: 'image',
                required: true,
              },
              {
                id: '2.text',
                label: 'text',
                type: 'string',
                required: true,
              },
            ],
            imageUploadStrategy: 'local',
            platformData: {
              workflowName: 'Demo Workflow.json',
            },
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 400, body: '{}' });
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'API 配置', exact: true }).click();
  await dialog
    .getByRole('button', { name: 'ComfyUI API', exact: true })
    .click();
  await expect(
    dialog.getByText('v0.3.60 · NVIDIA RTX 4090', { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole('button', { name: '从 ComfyUI 导入工作流', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: 'Demo Workflow', exact: true })
    .click();
  await expect(
    dialog.getByText('Demo Workflow', { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText('Imported ComfyUI workflow · 参数 2 个', {
      exact: true,
    }),
  ).toBeVisible();
  expect(actions).toEqual(
    expect.arrayContaining(['status', 'list-workflows', 'sync-workflow']),
  );
});

test('persists custom default canvas node size and applies it to new nodes', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '画布', exact: true }).click();

  const ranges = await dialog.evaluate((element) => {
    const byLabel = (label: string) =>
      element.querySelector<HTMLInputElement>(
        `input[type="range"][aria-label="${label}"]`,
      );
    return {
      zoom: byLabel('缩放灵敏度')?.getAttribute('min') + ':' +
        byLabel('缩放灵敏度')?.getAttribute('max') + ':' +
        byLabel('缩放灵敏度')?.getAttribute('step'),
      focus: byLabel('聚焦冗余')?.getAttribute('min') + ':' +
        byLabel('聚焦冗余')?.getAttribute('max') + ':' +
        byLabel('聚焦冗余')?.getAttribute('step'),
      islandCount: byLabel('灵动岛显示按钮数')?.getAttribute('min') + ':' +
        byLabel('灵动岛显示按钮数')?.getAttribute('max') + ':' +
        byLabel('灵动岛显示按钮数')?.getAttribute('step'),
    };
  });
  expect(ranges.zoom).toBe('0.1:2:0.1');
  expect(ranges.focus).toBe('0.25:1:0.05');
  expect(ranges.islandCount).toBe('5:15:1');

  await dialog.getByRole('button', { name: '自定义', exact: true }).click();
  const widthSlider = dialog.getByLabel('默认节点宽度');
  await widthSlider.evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '600');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(dialog.getByText('600x400', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '关闭设置', exact: true }).click();

  await gotoForSpa(page, '/canvas');
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 520, surface.y + 300);
  await page.getByRole('button', { name: '文本生成', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await expect(node).toBeVisible();
  expect(
    await node.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.width, style.height];
    }),
  ).toEqual(['600px', '400px']);

  const persisted = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-settings-domain');
    return raw ? JSON.parse(raw) : null;
  });
  expect(persisted.state.defaultNodeSizeMode).toBe('custom');
  expect(persisted.state.defaultNodeWidth).toBe(600);
  expect(persisted.state.defaultNodeHeight).toBe(400);
});

test('persists default generation models and per-type prompt modes', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '生成', exact: true }).click();

  await dialog.getByLabel('选择子Agent默认文本模型').click();
  await dialog.getByLabel('搜索子Agent默认文本模型').fill('Gemini 3.1 Pro');
  await dialog.getByRole('button', { name: 'Gemini 3.1 Pro', exact: true }).click();

  await dialog.getByLabel('选择默认生图模型').click();
  await dialog.getByLabel('搜索默认生图模型').fill('GPT Image 2.5 Flare');
  await dialog
    .getByRole('button', { name: 'GPT Image 2.5 Flare', exact: true })
    .click();

  await dialog.getByLabel('选择默认生视频模型').click();
  await dialog.getByLabel('搜索默认生视频模型').fill('Google Veo 3.1');
  await dialog
    .getByRole('button', { name: 'Google Veo 3.1', exact: true })
    .click();

  const imagePromptRow = dialog
    .getByText('图像生成', { exact: true })
    .locator('..');
  await imagePromptRow.getByRole('button', { name: 'Agent', exact: true }).click();
  const videoPromptRow = dialog
    .getByText('视频生成', { exact: true })
    .locator('..');
  await videoPromptRow
    .getByRole('button', { name: '自定义', exact: true })
    .click();
  await dialog.getByRole('button', { name: '关闭设置', exact: true }).click();

  await gotoForSpa(page, '/canvas');
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 420, surface.y + 250);
  await page.getByRole('button', { name: '图片生成', exact: true }).click();
  const imageNode = page.locator('[data-canvas-node-id]').first();
  await expect(
    imageNode.getByText('GPT Image 2.5 Flare', { exact: true }),
  ).toBeVisible();

  await page.mouse.dblclick(surface.x + 760, surface.y + 360);
  await page.getByRole('button', { name: '视频生成', exact: true }).click();
  const nodes = page.locator('[data-canvas-node-id]');
  await expect(nodes).toHaveCount(2);
  const videoNode = nodes.nth(1);
  await expect(
    videoNode.getByText('Google Veo 3.1', { exact: true }),
  ).toBeVisible();

  const persisted = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-settings-domain');
    return raw ? JSON.parse(raw) : null;
  });
  expect(persisted.state.defaultSubagentModel).toBe('Gemini 3.1 Pro');
  expect(persisted.state.defaultImageModel).toBe('GPT Image 2.5 Flare');
  expect(persisted.state.defaultVideoModel).toBe('Google Veo 3.1');
  expect(persisted.state.promptModes.image).toBe('agent');
  expect(persisted.state.promptModes.video).toBe('custom');
  expect(persisted.state.promptModes.audio).toBe('default');
});

test('persists reference-image and prompt optimization model templates', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '提示词', exact: true }).click();
  await dialog.getByRole('button', { name: '新建 Agent', exact: true }).click();
  const agentDialog = page.getByRole('dialog', { name: '新建 Agent' });
  await agentDialog.getByLabel('名称').fill('视觉优化导演');
  await agentDialog
    .getByLabel('系统提示词')
    .fill('你是一位视觉优化导演。输出可执行的提示词。');
  await agentDialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    dialog.getByText('视觉优化导演', { exact: true }),
  ).toBeVisible();

  await dialog.getByRole('button', { name: '生成', exact: true }).click();
  await dialog
    .getByRole('switch', { name: '引用图智能描述' })
    .click();
  await dialog.getByLabel('选择描述模型').click();
  await dialog.getByLabel('搜索描述模型').fill('Gemini 3.1 Pro');
  await dialog
    .getByRole('button', { name: 'Gemini 3.1 Pro', exact: true })
    .click();

  await dialog.getByLabel('选择反推提示词默认模型').click();
  await dialog.getByLabel('搜索反推提示词默认模型').fill('GPT 5.5');
  await dialog.getByRole('button', { name: 'GPT 5.5', exact: true }).click();
  const reverseSection = dialog
    .getByText('反推提示词', { exact: true })
    .locator('..');
  await reverseSection
    .getByRole('button', { name: '自定义', exact: true })
    .click();
  await reverseSection
    .getByLabel('自定义反推提示词')
    .fill('自定义反推提示词：描述主体、光线和构图。');
  await reverseSection
    .getByRole('switch', { name: '强制重新反推' })
    .click();
  await reverseSection
    .getByRole('switch', { name: '分发反推结果' })
    .click();
  await reverseSection
    .getByRole('button', { name: '中文', exact: true })
    .click();
  await reverseSection
    .getByRole('button', { name: 'EN', exact: true })
    .click();

  await dialog.getByLabel('选择提示词优化模型').click();
  await dialog.getByLabel('搜索提示词优化模型').fill('DeepSeek Flash');
  await dialog
    .getByRole('button', { name: /DeepSeek Flash/ })
    .click();
  const imageOptimizationRow = dialog
    .getByText('图像生成', { exact: true })
    .locator('..');
  await imageOptimizationRow
    .getByRole('button', { name: '自定义', exact: true })
    .click();
  await imageOptimizationRow
    .getByLabel('图像生成自定义提示词')
    .fill('自定义图像优化提示词');
  const videoOptimizationRow = dialog
    .getByText('视频生成', { exact: true })
    .locator('..');
  await videoOptimizationRow
    .getByRole('button', { name: 'Agent', exact: true })
    .click();
  const videoAgentSelect = videoOptimizationRow.getByLabel('视频生成 Agent');
  const videoAgentId = await videoAgentSelect
    .locator('option')
    .nth(1)
    .getAttribute('value');
  await videoAgentSelect.selectOption(videoAgentId ?? '');

  const persisted = await page.evaluate(() => {
    const settings = JSON.parse(
      localStorage.getItem('uw-next-settings-domain') ?? '{}',
    );
    const prompts = JSON.parse(
      localStorage.getItem('uw-next-prompts-domain') ?? '{}',
    );
    return { settings, prompts };
  });
  expect(persisted.settings.state.referenceAutoDescribe).toBe(true);
  expect(persisted.settings.state.referenceDescriptionModelId).toBe(
    'gemini-3.1-pro',
  );
  expect(persisted.settings.state.reversePromptModelId).toBe('gpt-5.5');
  expect(persisted.settings.state.reversePromptMode).toBe('custom');
  expect(persisted.settings.state.reversePromptCustomPrompt).toContain(
    '自定义反推提示词',
  );
  expect(persisted.settings.state.reversePromptRewrite).toBe(true);
  expect(persisted.settings.state.reversePromptDistribute).toBe(true);
  expect(persisted.settings.state.reversePromptDistributeFormats).toEqual({
    zh: true,
    en: true,
    json: false,
  });
  expect(persisted.settings.state.promptOptimizationModelId).toBe(
    'deepseek-flash',
  );
  expect(
    persisted.settings.state.promptOptimizationConfigs.image.customPrompt,
  ).toBe('自定义图像优化提示词');
  expect(
    persisted.settings.state.promptOptimizationConfigs.video.agentId,
  ).toBe(videoAgentId);
  expect(persisted.prompts.state.agents[0].name).toBe('视觉优化导演');
});

test('selects a custom Agent preset and injects its system prompt', async ({
  page,
}) => {
  let requestBody: {
    messages?: Array<{ role: string; content: string }>;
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
      };
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          choices: [{ message: { content: 'agent-preset-ok' } }],
          usage: {
            prompt_tokens: 1_234,
            completion_tokens: 56,
            total_tokens: 1_290,
            prompt_tokens_details: { cached_tokens: 234 },
          },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Agent preset mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        if (sessionStorage.getItem('agent-preset-seeded') === '1') return;
        sessionStorage.setItem('agent-preset-seeded', '1');
        const now = Date.now();
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: { baseUrl: apiBaseUrl, apiKey: 'agent-preset-key' },
              },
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
                  id: 'agent-visual-director',
                  name: '视觉导演',
                  systemPrompt: '你是一位视觉导演。回答必须给出镜头和光线建议。',
                  createdAt: now,
                },
              ],
            },
            version: 3,
          }),
        );
        localStorage.setItem(
          'uw-next-workspace-domain',
          JSON.stringify({
            state: {
              workspaces: [],
              selectedWorkspaceId: 'agent-preset-project',
              projects: [
                {
                  id: 'agent-preset-project',
                  name: 'Agent Preset Project',
                  path: '~/UnlimitedWorks/Agent Preset Project',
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
              conversations: [],
              activeConversationId: null,
              selectedModel: 'GPT 5.5',
              toolApprovalMode: 'auto',
              defaultAgentPresetId: null,
              runs: {},
            },
            version: 2,
          }),
        );
      },
      { apiBaseUrl: baseUrl },
    );

    await gotoForSpa(page, '/');
    await page
      .getByRole('button', { name: '标准模式', exact: true })
      .click();
    await page.getByRole('button', { name: /视觉导演/ }).click();
    await expect(
      page.getByRole('button', { name: '视觉导演', exact: true }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: '视觉导演', exact: true })
      .click();
    await page
      .getByRole('button', { name: '查看配置', exact: true })
      .click();
    const guideDialog = page.getByRole('dialog', {
      name: '视觉导演',
      exact: true,
    });
    await expect(
      guideDialog.getByRole('button', { name: '模式说明', exact: true }),
    ).toBeVisible();
    await expect(
      guideDialog.getByText(
        '你是一位视觉导演。回答必须给出镜头和光线建议。',
        { exact: true },
      ),
    ).toBeVisible();
    await guideDialog
      .getByRole('button', { name: '如何使用', exact: true })
      .click();
    await expect(
      guideDialog.getByRole('button', {
        name: '复制示例任务 修复一个问题',
        exact: true,
      }),
    ).toBeVisible();
    await guideDialog
      .getByRole('button', { name: '关闭', exact: true })
      .last()
      .click();
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('给我一个镜头建议');
    await page.getByLabel('发送').click();
    await expect(page.getByText('agent-preset-ok', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(requestBody.messages?.[0]).toEqual({
      role: 'system',
      content: expect.stringContaining(
        '你是一位视觉导演。回答必须给出镜头和光线建议。',
      ),
    });

    const persistedConversation = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: {
          conversations?: Array<{ agentPresetId?: string; agentMode?: string }>;
        };
      };
      return parsed.state?.conversations?.find(
        (conversation) =>
          conversation.agentPresetId === 'agent-visual-director',
      );
    });
    expect(persistedConversation?.agentPresetId).toBe(
      'agent-visual-director',
    );
    expect(persistedConversation?.agentMode).toBe('standard');

    await gotoForSpa(page, '/canvas');
    await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
    await expect(page.getByText('视觉导演', { exact: true }).first()).toBeVisible();
    await expect(
      page.getByRole('button', { name: '视觉导演', exact: true }),
    ).toBeDisabled();
    const usageMeter = page.getByRole('button', {
      name: /上下文用量/,
    });
    await usageMeter.click();
    await expect(page.getByText('Provider usage', { exact: true })).toBeVisible();
    await expect(page.getByText('19%', { exact: true })).toBeVisible();
    await expect(page.getByText('56', { exact: true })).toBeVisible();
    await usageMeter.click();
    await page.getByRole('tab', { name: '轨迹', exact: true }).click();
    await expect(page.getByLabel('会话轨迹')).toBeVisible();
    await expect(
      page.getByText('用户消息', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('模型响应', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('运行完成', { exact: true }),
    ).toBeVisible();
    await page.getByRole('tab', { name: '对话', exact: true }).click();
    await expect(
      page.getByRole('textbox', { name: '消息输入' }),
    ).toBeVisible();
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('manages built-in and custom Agent presets from settings', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const settings = page.getByRole('dialog', { name: '设置' });
  await settings
    .getByRole('button', { name: '提示词', exact: true })
    .click();
  await expect(
    settings.getByRole('heading', { name: 'Agent 预设', exact: true }),
  ).toBeVisible();
  await expect(
    settings.getByText('内置', { exact: true }),
  ).toBeVisible();
  await settings
    .getByRole('button', {
      name: '设为新任务默认 PTC 模式',
      exact: true,
    })
    .click();
  await expect(
    settings.getByText('新任务默认', { exact: true }),
  ).toBeVisible();
  await settings
    .getByRole('button', {
      name: '查看配置 PTC 模式',
      exact: true,
    })
    .click();
  const builtInGuide = page.getByRole('dialog', {
    name: 'PTC 模式',
    exact: true,
  });
  await expect(
    builtInGuide.getByText(/Programmatic Tool Calling/),
  ).toBeVisible();
  await builtInGuide.getByRole('button', { name: '关闭', exact: true }).last().click();

  await settings
    .getByRole('button', { name: '新建 Agent', exact: true })
    .click();
  const editor = page.getByRole('dialog', { name: '新建 Agent' });
  await editor.getByLabel('名称').fill('发布审查 Agent');
  await editor
    .getByLabel('系统提示词')
    .fill('你负责发布前审查，列出阻塞项和验证结果。');
  await editor.getByRole('button', { name: '保存', exact: true }).click();
  await settings
    .getByRole('button', {
      name: '设为新任务默认 发布审查 Agent',
      exact: true,
    })
    .click();
  const persisted = await page.evaluate(() => {
    const chat = JSON.parse(
      localStorage.getItem('uw-next-chat-domain') ?? '{}',
    );
    const prompts = JSON.parse(
      localStorage.getItem('uw-next-prompts-domain') ?? '{}',
    );
    return { chat, prompts };
  });
  expect(persisted.chat.state.agentMode).toBe('ptc');
  expect(persisted.chat.state.defaultAgentPresetId).toBeTruthy();
  expect(
    persisted.prompts.state.agents.some(
      (agent: { name?: string }) => agent.name === '发布审查 Agent',
    ),
  ).toBe(true);
});

test('creates a custom Agent preset through the Agent creator', async ({
  page,
}) => {
  let requestBody: {
    tools?: unknown[];
    messages?: Array<{ role?: string; content?: string }>;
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
        tools?: unknown[];
        messages?: Array<{ role?: string; content?: string }>;
      };
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"name":"发布审查 Agent","systemPrompt":"你负责发布前审查。列出阻塞项、风险和验证结果。"}\n```',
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
      throw new Error('Agent creator mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        if (sessionStorage.getItem('uw-agent-creator-seeded') === '1') return;
        sessionStorage.setItem('uw-agent-creator-seeded', '1');
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: {
                  baseUrl: apiBaseUrl,
                  apiKey: 'agent-creator-key',
                },
              },
            },
            version: 2,
          }),
        );
      },
      { apiBaseUrl: baseUrl },
    );
    await gotoForSpa(page, '/');
    await page
      .getByRole('button', { name: '设置', exact: true })
      .first()
      .click();
    const settings = page.getByRole('dialog', { name: '设置' });
    await settings
      .getByRole('button', { name: '提示词', exact: true })
      .click();
    await settings
      .getByRole('button', {
        name: '让 Agent 帮我创建预设模式',
        exact: true,
      })
      .click();
    const creator = page.getByRole('dialog', {
      name: '让 Agent 创建预设模式',
      exact: true,
    });
    await creator
      .getByLabel('描述你希望这个 Agent 如何工作')
      .fill('创建一个负责发布审查的 Agent。');
    await creator
      .getByRole('button', { name: '创建预设', exact: true })
      .click();
    await expect(
      settings.getByText('发布审查 Agent', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    expect(requestBody.tools).toBeUndefined();
    expect(requestBody.messages?.[0].content).toContain('只返回严格 JSON');
    const agents = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-prompts-domain');
      return JSON.parse(raw ?? '{}').state?.agents ?? [];
    });
    expect(
      agents.some(
        (agent: { name?: string; systemPrompt?: string }) =>
          agent.name === '发布审查 Agent' &&
          agent.systemPrompt?.includes('发布前审查'),
      ),
    ).toBe(true);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('matches the reference empty-canvas chrome measurements', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const measurements = await page.evaluate(() => {
    const rect = (element?: Element | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: Math.round(bounds.x * 1000) / 1000,
        y: Math.round(bounds.y * 1000) / 1000,
        width: Math.round(bounds.width * 1000) / 1000,
        height: Math.round(bounds.height * 1000) / 1000,
      };
    };
    const surface = document.querySelector('[data-canvas-surface]');
    const hudLabel = Array.from(document.querySelectorAll('body *')).find(
      (element) =>
        element.children.length === 0 &&
        /^FPS\s/.test(element.textContent?.trim() ?? ''),
    );
    const minimap = Array.from(document.querySelectorAll('div')).find(
      (element) =>
        getComputedStyle(element).width === '198px' &&
        getComputedStyle(element).height === '148px',
    );
    const bottom = document.querySelector(
      '[title="显示/隐藏小地图"]',
    )?.parentElement;
    const tab = Array.from(document.querySelectorAll('button')).find(
      (button) => button.title === '双击重命名',
    );
    const sidebar = document.querySelector('#workspace-sidebar');
    const minimapViewport = minimap?.lastElementChild;
    return {
      surface: rect(surface ?? null),
      surfaceBackground: surface
        ? getComputedStyle(surface).backgroundColor
        : null,
      surfaceBackgroundImage: surface
        ? getComputedStyle(surface).backgroundImage
        : null,
      surfaceBackgroundSize: surface
        ? getComputedStyle(surface).backgroundSize
        : null,
      hud: rect(hudLabel?.parentElement ?? null),
      hudText: hudLabel?.parentElement?.textContent,
      minimap: rect(minimap ?? null),
      minimapParent: rect(minimap?.parentElement ?? null),
      minimapBackground: minimap
        ? getComputedStyle(minimap).backgroundColor
        : null,
      minimapViewportBorder: minimapViewport
        ? getComputedStyle(minimapViewport).borderColor
        : null,
      sidebarBackground: sidebar
        ? getComputedStyle(sidebar).backgroundColor
        : null,
      bottom: rect(bottom ?? null),
      tab: rect(tab ?? null),
      tabText: tab?.textContent?.trim(),
      tabVisibility: tab ? getComputedStyle(tab).visibility : null,
      hasSplitMode: Boolean(
        document.querySelector('button[aria-label="独立连线模式"]'),
      ),
    };
  });
  expect(measurements.surface).toEqual({
    x: 168,
    y: 32,
    width: 1272,
    height: 868,
  });
  expect(measurements.surfaceBackground).toBe('rgb(9, 9, 11)');
  expect(measurements.surfaceBackgroundImage).toContain(
    'radial-gradient',
  );
  expect(measurements.surfaceBackgroundImage).toContain(
    'rgba(39, 39, 42, 0.85)',
  );
  expect(measurements.surfaceBackgroundSize).toBe('30px 30px');
  expect(measurements.hud).toEqual({ x: 1311, y: 48, width: 113, height: 66 });
  expect(measurements.hudText).toContain('Viewport 0');
  expect(measurements.minimap).toEqual({
    x: 185,
    y: 695,
    width: 198,
    height: 148,
  });
  expect(measurements.minimapParent).toEqual({
    x: 184,
    y: 694,
    width: 200,
    height: 150,
  });
  expect(measurements.minimapBackground).toBe('rgb(6, 6, 7)');
  expect(measurements.minimapViewportBorder).toBe(
    'rgba(255, 255, 255, 0.08)',
  );
  expect(measurements.sidebarBackground).toBe('rgb(27, 27, 28)');
  expect(measurements.bottom).toEqual({
    x: 184,
    y: 852,
    width: 152.922,
    height: 32,
  });
  expect(measurements.tab).toEqual({ x: 229, y: 47, width: 78, height: 28 });
  expect(measurements.tabText).toBe('未命名');
  expect(measurements.tabVisibility).toBe('hidden');
  expect(measurements.hasSplitMode).toBe(false);
});

test('matches the reference connected-project sidebar and session lifecycle', async ({
  page,
}) => {
  const projectId = 'connected-sidebar-project';
  const projectName = 'Parity Project';
  const projectPath = '/tmp/Parity Project';
  await page.addInitScript(
    ({ id, name, projectPath: path }) => {
      localStorage.setItem('uw-next-splash-shown', '1');
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: null,
            selectedProjectId: null,
            projects: [
              {
                id,
                name,
                path,
                createdAt: Date.now() - 60_000,
                updatedAt: Date.now() - 30_000,
              },
            ],
          },
          version: 3,
        }),
      );
    },
    { id: projectId, name: projectName, projectPath },
  );

  await gotoForSpa(
    page,
    `/canvas?project=${encodeURIComponent(projectId)}`,
  );
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const projectButton = page
    .locator('#workspace-sidebar')
    .getByTitle(projectPath);
  await expect(projectButton).toHaveText(projectName);
  await expect(page.getByText('暂无会话', { exact: true })).toBeVisible();

  const measurements = await page.evaluate((path) => {
    const rect = (element?: Element | null) => {
      if (!element) return null;
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const button = (title: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (element) => element.title === title,
      );
    const projectName = button(path);
    return {
      projectRow: rect(projectName?.parentElement ?? null),
      projectName: rect(projectName),
      collapse: rect(button('折叠会话')),
      fresh: rect(button('新会话')),
      more: rect(button('更多')),
      emptySessions: rect(
        Array.from(document.querySelectorAll('div')).find(
          (element) =>
            element.textContent?.trim() === '暂无会话' &&
            element.getBoundingClientRect().width < 140,
        ) ?? null,
      ),
      tab: rect(
        Array.from(document.querySelectorAll('button')).find(
          (element) =>
            element.textContent?.trim() === 'Parity Project' &&
            element.getBoundingClientRect().y < 100,
        ) ?? null,
      ),
    };
  }, projectPath);
  expect(measurements.projectRow).toEqual({
    x: 8,
    y: 325,
    width: 152,
    height: 34,
  });
  expect(measurements.projectName).toEqual({
    x: 38,
    y: 331,
    width: 58,
    height: 22,
  });
  expect(measurements.collapse).toEqual({
    x: 16,
    y: 332,
    width: 16,
    height: 20,
  });
  expect(measurements.fresh).toEqual({
    x: 102,
    y: 330,
    width: 24,
    height: 24,
  });
  expect(measurements.more).toEqual({
    x: 128,
    y: 330,
    width: 24,
    height: 24,
  });
  expect(measurements.emptySessions).toEqual({
    x: 24,
    y: 359,
    width: 136,
    height: 28.5,
  });
  expect(measurements.tab).toEqual({
    x: 229,
    y: 47,
    width: 122.46875,
    height: 28,
  });

  await page.getByRole('button', { name: '折叠会话' }).click();
  await expect(page.getByText('暂无会话', { exact: true })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: '展开会话' }),
  ).toBeVisible();
  await page.getByRole('button', { name: '展开会话' }).click();
  await expect(page.getByText('暂无会话', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '更多', exact: true }).click();
  const menu = page.getByRole('menu');
  const menuBox = await menu.boundingBox();
  expect(menuBox).toEqual({ x: 128, y: 360, width: 176, height: 66 });
  await expect(menu.getByRole('menuitem')).toHaveText([
    '设为主工作区',
    '从列表移除',
  ]);
  await menu.getByRole('menuitem', { name: '设为主工作区' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-workspace-domain');
        return JSON.parse(raw ?? '{}').state?.selectedProjectId ?? null;
      }),
    )
    .toBe(projectId);

  await page.getByRole('button', { name: '新会话' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page.locator('#workspace-sidebar').getByTitle(projectPath),
  ).toBeVisible();
  const conversation = page.locator('aside button[title="新对话"]');
  await expect(conversation).toBeVisible();
  expect(
    await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const state = JSON.parse(raw ?? '{}').state;
      return state?.conversations?.[0]?.projectId ?? null;
    }),
  ).toBe(projectId);

  await page.getByRole('button', { name: '更多', exact: true }).click();
  await page
    .getByRole('menuitem', { name: '从列表移除' })
    .click();
  await expect(
    page.locator('#workspace-sidebar').getByTitle(projectPath),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-workspace-domain');
      return JSON.parse(raw ?? '{}').state?.projects?.length ?? -1;
    }),
  ).toBe(0);
});

test('synchronizes native titlebar theme and sends images to Blender LiveLink', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __desktopShellCalls?: Array<{
        command: string;
        args?: Record<string, unknown>;
      }>;
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const calls: Array<{
      command: string;
      args?: Record<string, unknown>;
    }> = [];
    desktopWindow.__desktopShellCalls = calls;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push({ command, args });
        if (command === 'set_title_bar_theme') return { ok: true };
        if (command === 'blender:probe-livelink') {
          return {
            available: true,
            connected: true,
            version: '4.5',
            endpoint: 'ws://127.0.0.1:9876',
          };
        }
        if (command === 'blender:send-livelink-image') {
          return { ok: true };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/canvas');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('图片输入', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.locator('input[type="file"]').last().setInputFiles({
    name: 'blender-live.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKcK0AAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await node.click();
  await node.getByRole('button', { name: 'Blender', exact: true }).click();
  await expect(
    page.getByText('当前图片已发送到 Blender LiveLink。', {
      exact: true,
    }),
  ).toBeVisible();

  await page
    .getByRole('button', {
      name: '当前深色主题，切换为浅色',
      exact: true,
    })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const calls =
          (
            window as typeof window & {
              __desktopShellCalls?: Array<{
                command: string;
                args?: Record<string, unknown>;
              }>;
            }
          ).__desktopShellCalls ?? [];
        return calls
          .filter((call) => call.command === 'set_title_bar_theme')
          .map((call) => call.args?.dark);
      }),
    )
    .toEqual(expect.arrayContaining([true, false]));
  expect(
    await page.evaluate(() => {
      const calls =
        (
          window as typeof window & {
            __desktopShellCalls?: Array<{
              command: string;
              args?: Record<string, unknown>;
            }>;
          }
        ).__desktopShellCalls ?? [];
      return calls
        .filter(
          (call) => call.command === 'blender:send-livelink-image',
        )
        .map((call) => call.args);
    }),
  ).toEqual([
    expect.objectContaining({
      nodeId: expect.any(String),
      mimeType: 'image/png',
      base64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlKcK0AAAAASUVORK5CYII=',
    }),
  ]);
});

test('gates project Run behind the reference Pro capability', async ({
  page,
}) => {
  const projectId = 'pro-gate-project';
  await page.addInitScript((id) => {
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          selectedProjectId: id,
          projects: [
            {
              id,
              name: 'Pro Gate Project',
              path: '/tmp/Pro Gate Project',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
        },
        version: 3,
      }),
    );
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          globalApiKey: 'pro-gate-api-key',
          globalBaseUrl: 'https://api.example.test/v1',
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'pro-gate-api-key',
            },
          },
        },
        version: 3,
      }),
    );
  }, projectId);

  await gotoForSpa(
    page,
    `/canvas?project=${encodeURIComponent(projectId)}`,
  );
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('文本生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.click();
  const run = node
    .locator('button')
    .filter({ hasText: /^Run$/ })
    .first();
  await expect(run).toBeDisabled();
  await expect(run).toHaveAttribute('title', '请先激活 UW Pro');
});

test('enables project Run after Pro and prompt prerequisites', async ({
  page,
}) => {
  const projectId = 'run-ready-project';
  await page.addInitScript((id) => {
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: null,
          selectedProjectId: id,
          projects: [
            {
              id,
              name: 'Run Ready Project',
              path: '/tmp/Run Ready Project',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
        },
        version: 3,
      }),
    );
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          globalApiKey: 'run-ready-api-key',
          globalBaseUrl: 'https://api.example.test/v1',
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'run-ready-api-key',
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
          activationCode: 'RUN-READY-PRO',
          activatedAt: Date.now(),
          localDeviceId: 'run-ready-device',
        },
        version: 1,
      }),
    );
  }, projectId);

  await gotoForSpa(
    page,
    `/canvas?project=${encodeURIComponent(projectId)}`,
  );
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('文本生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.click();
  const run = node
    .locator('button')
    .filter({ hasText: /^Run$/ })
    .first();
  await expect(run).toBeDisabled();
  expect(
    await run.evaluate(
      (button) => (button as HTMLButtonElement).title,
    ),
  ).toBe('');

  await node
    .getByRole('textbox', { name: '文本生成提示词' })
    .fill('Parity run-ready prompt');
  await expect(run).toBeEnabled();
  expect(
    await run.evaluate(
      (button) => (button as HTMLButtonElement).title,
    ),
  ).toBe('');
});

test('matches reference create-menu and text-node measurements', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
    if (!surface) throw new Error('Canvas surface was not rendered');
    const bounds = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: bounds.x + 650,
        clientY: bounds.y + 330,
      }),
    );
  });
  const menuRow = page.getByText('文本生成', { exact: true }).last();
  await expect(menuRow).toBeVisible();
  const menuRect = await menuRow.evaluate((element) => {
    const bounds = (element.closest('button') ?? element).getBoundingClientRect();
    return {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
    };
  });
  expect(menuRect).toEqual({ x: 829, y: 469, width: 154, height: 32 });
  await menuRow.click();
  const node = page.locator('[data-canvas-node-id]').first();
  await expect(node).toBeVisible();
  await page.waitForTimeout(400);
  const measurements = await node.evaluate((element) => {
    const rect = (target: Element | null | undefined) => {
      if (!target) return null;
      const bounds = target.getBoundingClientRect();
      return {
        x: Math.round(bounds.x * 100) / 100,
        y: Math.round(bounds.y * 100) / 100,
        width: Math.round(bounds.width * 100) / 100,
        height: Math.round(bounds.height * 100) / 100,
      };
    };
    const action = (label: string) =>
      rect(element.querySelector(`button[aria-label="${label}"]`));
    const buttons = Array.from(element.querySelectorAll('button'));
    const dock = element.querySelector<HTMLElement>(
      '[data-canvas-node-prompt-dock]',
    );
    const promptEditor = element.querySelector<HTMLElement>(
      '[data-rich-editor="1"][data-editor-variant="node"]',
    );
    const promptFooter = dock?.lastElementChild as HTMLElement | null;
    const body = element.querySelector<HTMLElement>('[data-canvas-node-body]');
    const preview = element.querySelector<HTMLElement>(
      '[data-canvas-node-content-preview]',
    );
    const minimapCanvas = document.querySelector<HTMLCanvasElement>(
      'canvas[aria-label="画布迷你地图"]',
    );
    const minimapContext = minimapCanvas?.getContext('2d');
    const minimapPixels =
      minimapCanvas && minimapContext
        ? minimapContext.getImageData(
            0,
            0,
            minimapCanvas.width,
            minimapCanvas.height,
          ).data
        : null;
    let minimapNodePixels = 0;
    if (minimapPixels) {
      for (let index = 0; index < minimapPixels.length; index += 4) {
        const red = minimapPixels[index];
        const green = minimapPixels[index + 1];
        const blue = minimapPixels[index + 2];
        if (green > 80 && green > red * 2 && green > blue * 1.2) {
          minimapNodePixels += 1;
        }
      }
    }
    return {
      node: rect(element),
      split: action('分镜拆分'),
      fixedText: action('固定文本'),
      kling: action('Kling Elements'),
      actionPill: rect(
        element
          .querySelector('button[aria-label="分镜拆分"]')
          ?.parentElement,
      ),
      dock: rect(dock),
      promptEditor: rect(promptEditor),
      promptEditorStyle: promptEditor
        ? {
            background: getComputedStyle(promptEditor).backgroundColor,
            fontSize: getComputedStyle(promptEditor).fontSize,
            lineHeight: getComputedStyle(promptEditor).lineHeight,
            padding: getComputedStyle(promptEditor).padding,
            placeholder: getComputedStyle(promptEditor, '::before').content,
          }
        : null,
      promptOptimizerOpacity: (() => {
        const optimizer = element.querySelector<HTMLElement>(
          '[data-prompt-optimizer="1"]',
        )?.parentElement;
        return optimizer ? getComputedStyle(optimizer).opacity : null;
      })(),
      promptFooter: rect(promptFooter),
      promptFooterBackground: promptFooter
        ? getComputedStyle(promptFooter).backgroundColor
        : null,
      body: body
        ? {
            ...rect(body),
            background: getComputedStyle(body).backgroundColor,
            borderTopColor: getComputedStyle(body).borderTopColor,
            boxShadow: getComputedStyle(body).boxShadow,
          }
        : null,
      previewStyle: preview
        ? {
            color: getComputedStyle(preview).color,
            fontSize: getComputedStyle(preview).fontSize,
            lineHeight: getComputedStyle(preview).lineHeight,
          }
        : null,
      minimapCanvas: rect(minimapCanvas),
      minimapNodePixels,
      model: rect(
        buttons.find((button) => button.textContent?.includes('GPT 5.5')),
      ),
      settings: rect(
        element.querySelector('button[title="Prompt Tool 设置"]'),
      ),
      run: rect(
        buttons.find((button) => button.textContent?.trim() === 'Run'),
      ),
      inputPort: rect(
        element.querySelector('[data-node-port-type="input"]'),
      ),
      outputPort: rect(
        element.querySelector('[data-node-port-type="output"]'),
      ),
      inputPortBackground: getComputedStyle(
        element.querySelector('[data-node-port-type="input"]')!,
      ).backgroundColor,
      portIcon: rect(
        element.querySelector('[data-node-port-type="input"] svg'),
      ),
      hasSingleSelectionToolbar: Array.from(
        document.querySelectorAll('body *'),
      ).some(
        (target) =>
          target.children.length === 0 &&
          target.textContent?.trim() === '已选 1',
      ),
      runDisabled: (
        buttons.find((button) => button.textContent?.trim() === 'Run') as
          | HTMLButtonElement
          | undefined
      )?.disabled,
      runTitle: buttons.find((button) => button.textContent?.trim() === 'Run')
        ?.title,
      visibleResizeBars: Array.from(
        element.querySelectorAll<HTMLElement>('[data-node-no-drag="1"]'),
      ).filter((target) => {
        const style = getComputedStyle(target);
        return (
          style.cursor.includes('resize') &&
          style.backgroundColor !== 'rgba(0, 0, 0, 0)'
        );
      }).length,
    };
  });
  expect(measurements.node).toEqual({
    x: 818,
    y: 362,
    width: 420,
    height: 280,
  });
  expect(measurements.split).toEqual({ x: 982, y: 328, width: 28, height: 28 });
  expect(measurements.fixedText).toEqual({
    x: 1014,
    y: 328,
    width: 28,
    height: 28,
  });
  expect(measurements.kling).toEqual({
    x: 1046,
    y: 328,
    width: 28,
    height: 28,
  });
  expect(measurements.actionPill).toEqual({
    x: 977,
    y: 323,
    width: 102,
    height: 38,
  });
  expect(measurements.dock).toEqual({
    x: 848,
    y: 658,
    width: 360,
    height: 162,
  });
  expect(measurements.promptEditor).toEqual({
    x: 861,
    y: 671,
    width: 334,
    height: 90,
  });
  expect(measurements.promptEditorStyle).toEqual({
    background: 'rgba(0, 0, 0, 0)',
    fontSize: '16px',
    lineHeight: '24px',
    padding: '0px',
    placeholder: '"Type \'/\' for commands or ask AI..."',
  });
  expect(measurements.promptOptimizerOpacity).toBe('0');
  expect(measurements.promptFooter).toEqual({
    x: 849,
    y: 773,
    width: 358,
    height: 46,
  });
  expect(measurements.promptFooterBackground).toBe('rgba(0, 0, 0, 0.4)');
  expect(measurements.body).toMatchObject({
    x: 818,
    y: 362,
    width: 420,
    height: 280,
    background: 'rgb(20, 20, 20)',
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  });
  expect(measurements.body?.boxShadow).toContain('rgb(16, 185, 129)');
  expect(measurements.previewStyle).toEqual({
    color: 'rgba(255, 255, 255, 0.15)',
    fontSize: '14px',
    lineHeight: '22.75px',
  });
  expect(measurements.minimapCanvas).toEqual({
    x: 185,
    y: 695,
    width: 198,
    height: 148,
  });
  expect(measurements.minimapNodePixels).toBeGreaterThan(100);
  expect(measurements.model?.x).toBe(861);
  expect(measurements.model?.y).toBe(782);
  expect(measurements.model?.width).toBe(116.61);
  expect(measurements.model?.height).toBe(29);
  expect(measurements.settings?.x).toBe(985.61);
  expect(measurements.settings?.y).toBe(784.25);
  expect(measurements.settings?.width).toBe(75.14);
  expect(measurements.run).toEqual({
    x: 1126.92,
    y: 783,
    width: 68.08,
    height: 27,
  });
  expect(measurements.inputPort).toEqual({
    x: 786,
    y: 490,
    width: 24,
    height: 24,
  });
  expect(measurements.outputPort).toEqual({
    x: 1246,
    y: 490,
    width: 24,
    height: 24,
  });
  expect(measurements.inputPortBackground).toBe('rgba(0, 0, 0, 0)');
  expect(measurements.portIcon).toEqual({
    x: 788,
    y: 492,
    width: 20,
    height: 20,
  });
  expect(measurements.hasSingleSelectionToolbar).toBe(false);
  expect(measurements.runDisabled).toBe(true);
  expect(measurements.runTitle).toBe('请先创建或加载工程');
  expect(measurements.visibleResizeBars).toBe(0);

  const promptEditor = node.getByRole('textbox', {
    name: '文本生成提示词',
  });
  await expect(promptEditor).toHaveAttribute('contenteditable', 'true');
  await promptEditor.fill('参考端富文本提示词');
  await expect(promptEditor).toHaveText('参考端富文本提示词');

  const minimap = page.locator('canvas[aria-label="画布迷你地图"]');
  const minimapBounds = await minimap.boundingBox();
  const nodeBeforeMinimapPan = await node.boundingBox();
  if (!minimapBounds || !nodeBeforeMinimapPan) {
    throw new Error('Minimap interaction targets were not rendered');
  }
  await page.mouse.click(
    minimapBounds.x + minimapBounds.width / 2,
    minimapBounds.y + minimapBounds.height / 2,
  );
  await expect
    .poll(async () => {
      const nodeAfterMinimapPan = await node.boundingBox();
      if (!nodeAfterMinimapPan) return 0;
      return (
        Math.abs(nodeAfterMinimapPan.x - nodeBeforeMinimapPan.x) +
        Math.abs(nodeAfterMinimapPan.y - nodeBeforeMinimapPan.y)
      );
    })
    .toBeGreaterThan(20);

  const surface = page.locator('[data-canvas-surface]');
  const surfaceBounds = await surface.boundingBox();
  if (!surfaceBounds) throw new Error('Canvas surface disappeared');
  await page.mouse.click(surfaceBounds.x + 120, surfaceBounds.y + 120);
  const inputPort = node.locator('[data-node-port-type="input"]');
  await expect(inputPort).toHaveCSS('opacity', '0');
  const idleStyles = await node.evaluate((element) => ({
    borderWidth: getComputedStyle(
      element.querySelector<HTMLElement>('.relative.z-10.flex.h-full.w-full')!,
    ).borderTopWidth,
  }));
  expect(idleStyles.borderWidth).toBe('1px');
  await node.hover();
  await page.waitForTimeout(220);
  await expect(inputPort).toHaveCSS('opacity', '1');
});

test('matches the reference multi-selection island and node-group geometry', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  const createTextNode = async (x: number, y: number) => {
    await page.mouse.dblclick(surface.x + x, surface.y + y);
    await page.getByText('文本生成', { exact: true }).last().click();
    await page.waitForTimeout(120);
  };
  await createTextNode(500, 300);
  await createTextNode(1000, 600);

  const nodes = page.locator('[data-canvas-node-id]');
  await nodes.nth(0).click({ force: true });
  await page.keyboard.down('Shift');
  await nodes.nth(1).click({ force: true });
  await page.keyboard.up('Shift');

  const island = page.locator('[data-multi-selection-island]');
  await expect(island).toBeVisible();
  await expect(island).toHaveText(/加入对话.*打组.*下载全部/);
  const selection = await page.evaluate(() => {
    const rect = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('[data-canvas-node-id]'),
    ).map(rect);
    const surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
    const island = document.querySelector<HTMLElement>(
      '[data-multi-selection-island]',
    );
    if (!surface || !island) throw new Error('Selection structure missing');
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const maxX = Math.max(...nodes.map((node) => node.x + node.width));
    return {
      nodes,
      island: rect(island),
      expectedX: (minX + maxX) / 2 - island.getBoundingClientRect().width / 2,
      expectedY: minY - 38,
    };
  });
  expect(selection.island.x).toBeCloseTo(selection.expectedX, 1);
  expect(selection.island.y).toBeCloseTo(selection.expectedY, 1);
  expect(selection.island.height).toBe(26);

  await page
    .getByRole('button', { name: '打组', exact: true })
    .evaluate((button) => (button as HTMLButtonElement).click());
  const group = page.locator('[data-group-id]').first();
  await expect(group).toBeVisible();
  const groupMetrics = await page.evaluate(() => {
    const rect = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('[data-canvas-node-id]'),
    ).map(rect);
    const group = document.querySelector<HTMLElement>('[data-group-id]');
    if (!group) throw new Error('Node group was not rendered');
    const groupBounds = rect(group);
    const runButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.title === '整组运行');
    const centralToolbar =
      runButton?.closest<HTMLElement>('[data-group-toolbar]') ?? null;
    const centralShell = centralToolbar?.parentElement ?? null;
    const iconClass = (title: string) =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.title === title)
        ?.querySelector('svg')
        ?.getAttribute('class') ?? null;
    const dragIcon =
      document
        .querySelector<HTMLElement>('[data-group-drag-handle="1"] svg')
        ?.getAttribute('class') ?? null;
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const maxX = Math.max(...nodes.map((node) => node.x + node.width));
    const maxY = Math.max(...nodes.map((node) => node.y + node.height));
    return {
      groupBounds,
      expected: {
        x: minX - 40,
        y: minY - 80,
        width: maxX - minX + 80,
        height: maxY - minY + 120,
      },
      background: getComputedStyle(group).backgroundColor,
      outline: getComputedStyle(group).outline,
      title: group.parentElement?.innerText,
      centralToolbarOpacity: centralShell
        ? getComputedStyle(centralShell).opacity
        : null,
      runIcon: iconClass('整组运行'),
      ungroupIcon: iconClass('解组'),
      reversePromptIcon: iconClass('批量反推提示词'),
      dragIcon,
      groupToolbarButtons: Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[data-group-toolbar] button',
        ),
      ).map((button) => button.title),
    };
  });
  expect(groupMetrics.groupBounds.x).toBeCloseTo(
    groupMetrics.expected.x,
    1,
  );
  expect(groupMetrics.groupBounds.y).toBeCloseTo(
    groupMetrics.expected.y,
    1,
  );
  expect(groupMetrics.groupBounds.width).toBeCloseTo(
    groupMetrics.expected.width,
    1,
  );
  expect(groupMetrics.groupBounds.height).toBeCloseTo(
    groupMetrics.expected.height,
    1,
  );
  expect(groupMetrics.background).toBe('rgba(236, 72, 153, 0.14)');
  expect(groupMetrics.outline).toContain('rgba(236, 72, 153, 0.55)');
  expect(groupMetrics.title).toContain('节点组');
  expect(groupMetrics.centralToolbarOpacity).toBe('0');
  expect(groupMetrics.runIcon).toContain('lucide-lock');
  expect(groupMetrics.ungroupIcon).toContain('lucide-unlink');
  expect(groupMetrics.reversePromptIcon).toContain('lucide-lock');
  expect(groupMetrics.dragIcon).toContain('lucide-layers');
  expect(groupMetrics.groupToolbarButtons).toEqual(
    expect.arrayContaining(['整组运行', '解组']),
  );
  await expect(
    page.getByTitle('整组运行', { exact: true }).first(),
  ).toBeDisabled();
});

test('batch-reverses image prompts for every image in a node group', async ({
  page,
}) => {
  let reverseRequests = 0;
  await page.route('**/api/chat', async (route) => {
    reverseRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: JSON.stringify({
          zh: `批量反推中文 ${reverseRequests}`,
          en: `batch reverse prompt ${reverseRequests}`,
          json: {
            subject: `subject-${reverseRequests}`,
            lighting: 'soft light',
          },
        }),
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          reversePromptModelId: 'gpt-5.5',
          reversePromptRewrite: true,
          reversePromptDistribute: true,
          reversePromptDistributeFormats: {
            zh: true,
            en: true,
            json: false,
          },
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'batch-reverse-key',
            },
          },
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'GROUP-RUN-PRO',
          activatedAt: Date.now(),
          localDeviceId: 'group-run-device',
        },
        version: 1,
      }),
    );
  });

  await gotoForSpa(page, '/canvas?project=batch-reverse-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
  );
  const first = await createNode({ x: 220, y: 170 }, '图片输入');
  await first.locator('input[type="file"]').setInputFiles({
    name: 'reverse-a.png',
    mimeType: 'image/png',
    buffer: png,
  });
  const second = await createNode({ x: 220, y: 520 }, '图片输入');
  await second.locator('input[type="file"]').setInputFiles({
    name: 'reverse-b.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(first.locator('img[alt="reverse-a.png"]')).toBeVisible();
  await expect(second.locator('img[alt="reverse-b.png"]')).toBeVisible();

  await first.click({ force: true });
  await page.keyboard.down('Shift');
  await second.click({ force: true });
  await page.keyboard.up('Shift');
  await page.keyboard.press('Control+g');
  await expect(page.locator('[data-group-id]')).toBeVisible();
  await page
    .getByRole('button', { name: '拖动节点组', exact: true })
    .hover();
  const reverseButton = page
    .getByTitle('批量反推提示词', { exact: true })
    .first();
  await expect(reverseButton).toBeEnabled();
  await reverseButton.click();

  await expect(
    page.getByText('已完成 2 张图片的反推提示词。', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(reverseRequests).toBe(2);
  await expect(
    page.locator('[data-canvas-node-id]').filter({
      hasText: '反推 · 中文',
    }),
  ).toHaveCount(2);
  await expect(
    page.locator('[data-canvas-node-id]').filter({
      hasText: '反推 · EN',
    }),
  ).toHaveCount(2);

  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                type?: string;
                reversePrompt?: { zh?: string; en?: string };
              }>;
              edges?: Array<{ from?: string; to?: string }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        const documents = record?.workspace?.documents ?? [];
        const nodes = documents.flatMap((document) => document.nodes ?? []);
        const edges = documents.flatMap((document) => document.edges ?? []);
        const reversedImages = nodes.filter(
          (node) =>
            node.type === 'image-input' &&
            Boolean(node.reversePrompt?.zh) &&
            Boolean(node.reversePrompt?.en),
        );
        const textNodes = nodes.filter(
          (node) =>
            node.type === 'text' &&
            ['反推 · 中文', '反推 · EN'].includes(
              (node as { title?: string }).title ?? '',
            ),
        );
        return {
          reversedImages: reversedImages.length,
          textNodes: textNodes.length,
          edges: edges.length,
        };
      }),
    )
    .toEqual({
      reversedImages: 2,
      textNodes: 4,
      edges: 4,
    });
});

test('starts and stops a whole node-group run', async ({ page }) => {
  let requests = 0;
  await page.route('**/api/chat', async (route) => {
    requests += 1;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ content: 'group-run-result' }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'group-run-key',
            },
          },
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-pro-entitlement-domain',
      JSON.stringify({
        state: {
          localResearchUnlocked: true,
          activationCode: 'GROUP-RUN-PRO',
          activatedAt: Date.now(),
          localDeviceId: 'group-run-device',
        },
        version: 1,
      }),
    );
  });

  await gotoForSpa(page, '/canvas?project=group-run-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createTextNode = async (x: number, y: number) => {
    await surface.dblclick({ position: { x, y } });
    await page.getByText('文本生成', { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    return node;
  };
  const first = await createTextNode(240, 180);
  const second = await createTextNode(240, 520);
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  await expect(page.locator('[data-group-id]')).toBeVisible();

  await page
    .getByRole('button', { name: '拖动节点组', exact: true })
    .hover();
  await page.getByTitle('整组运行', { exact: true }).first().click();
  await expect
    .poll(() => requests)
    .toBeGreaterThan(0);
  const stop = page.getByTitle('停止运行', { exact: true }).first();
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(
    page.getByText('已停止整组运行。', { exact: true }),
  ).toBeVisible();

  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{ type?: string; status?: string }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return (
          record?.workspace?.documents
            ?.flatMap((document) => document.nodes ?? [])
            .filter((node) => node.type === 'text')
            .every((node) => node.status === 'idle') ?? false
        );
      }),
    )
    .toBe(true);
});

test('collapses and expands a multi-node selection from the floating island', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=selection-collapse-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createTextNode = async (x: number, y: number) => {
    await surface.dblclick({ position: { x, y } });
    await page.getByText('文本生成', { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
  };
  await createTextNode(180, 140);
  await createTextNode(700, 260);
  await createTextNode(260, 620);
  await page.keyboard.press('Control+a');

  const island = page.locator('[data-multi-selection-island]');
  await expect(island).toBeVisible();
  const collapse = island.getByRole('button', {
    name: '折叠',
    exact: true,
  });
  await expect(collapse).toBeVisible();
  await collapse.click();
  const nodes = page.locator('[data-canvas-node-id]');
  await expect(nodes).toHaveCount(3);
  expect(
    await nodes.evaluateAll((elements) =>
      elements.map((element) => (element as HTMLElement).style.height),
    ),
  ).toEqual(['64px', '64px', '64px']);

  const expand = island.getByRole('button', {
    name: '取消折叠',
    exact: true,
  });
  await expect(expand).toBeVisible();
  await expand.click();
  expect(
    await nodes.evaluateAll((elements) =>
      elements.map((element) => (element as HTMLElement).style.height),
    ),
  ).toEqual(['280px', '280px', '280px']);
});

test('executes Canvas Agent group and comment tools from a real tool round', async ({
  page,
}) => {
  let requestCount = 0;
  const requestBodies: Array<{
    tools?: Array<{ function?: { name?: string } }>;
  }> = [];
  await page.route('**/api/chat', async (route) => {
    requestCount += 1;
    const body = route.request().postDataJSON() as {
      tools?: Array<{ function?: { name?: string } }>;
    };
    requestBodies.push(body);
    if (requestCount === 1) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: '',
          toolCalls: [
            {
              id: 'structure-call-group',
              type: 'function',
              function: {
                name: 'create_group',
                arguments: JSON.stringify({
                  title: 'Agent 节点组',
                  nodeIds: groupNodeIds,
                  colorHex: '#22c55e',
                }),
              },
            },
            {
              id: 'structure-call-comment',
              type: 'function',
              function: {
                name: 'create_comment_box',
                arguments: JSON.stringify({
                  title: 'Agent 注释',
                  text: '由 Canvas Agent 创建',
                  nodeIds: groupNodeIds,
                }),
              },
            },
          ],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content: 'structure-tools-ok',
      }),
    });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'structure-tools-key',
            },
          },
        },
        version: 2,
      }),
    );
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          accessMode: 'full',
          toolApprovalMode: 'auto',
          selectedModel: 'DeepSeek Flash',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas?project=structure-tools-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createTextNode = async (x: number, y: number) => {
    await surface.dblclick({ position: { x, y } });
    await page.getByText('文本生成', { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    return (await node.getAttribute('data-canvas-node-id')) ?? '';
  };
  const groupNodeIds = [
    await createTextNode(220, 180),
    await createTextNode(760, 360),
  ];

  await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('为这两个节点创建分组和注释');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('structure-tools-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('[data-group-id]')).toHaveCount(1);
  await expect(page.locator('[data-comment-box-id]')).toHaveCount(1);
  await expect(page.getByText('Agent 节点组', { exact: true })).toBeVisible();
  await expect(page.getByText('Agent 注释', { exact: true })).toBeVisible();
  expect(requestBodies[0]?.tools?.map((tool) => tool.function?.name)).toEqual(
    expect.arrayContaining([
      'create_group',
      'delete_group',
      'create_comment_box',
      'delete_comment_box',
    ]),
  );
});

test('matches the reference comment-box wrapping and linked movement', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 650, surface.y + 330);
  await page.getByText('文本生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').first();
  await expect(node).toBeVisible();
  await node.click();
  await page.keyboard.press('c');

  const comment = page.locator('[data-comment-box-id]').first();
  await expect(comment).toBeVisible();
  const before = await page.evaluate(() => {
    const rect = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      return {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
    };
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    const comment = document.querySelector<HTMLElement>(
      '[data-comment-box-id]',
    );
    const titlebar = document.querySelector<HTMLElement>(
      '[data-cbox-titlebar-id]',
    );
    if (!node || !comment || !titlebar) {
      throw new Error('Comment structure missing');
    }
    return {
      node: rect(node),
      comment: rect(comment),
      titlebar: rect(titlebar),
      titlebarText: titlebar.innerText,
      background: getComputedStyle(comment.firstElementChild!).backgroundColor,
      outline: getComputedStyle(comment.firstElementChild!).outline,
    };
  });
  expect(before.comment).toEqual({
    x: before.node.x - 50,
    y: before.node.y - 86,
    width: before.node.width + 100,
    height: before.node.height + 136,
  });
  expect(before.titlebar.y).toBeCloseTo(
    before.comment.y,
    1,
  );
  expect(before.titlebarText).toBe('注释');
  expect(before.background).toBe('rgba(99, 102, 241, 0.08)');
  expect(before.outline).toContain('rgba(99, 102, 241, 0.2)');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          'canvas[aria-label="画布迷你地图"]',
        );
        const context = canvas?.getContext('2d');
        if (!canvas || !context) return 0;
        const pixels = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        ).data;
        let commentPixels = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          const red = pixels[index];
          const green = pixels[index + 1];
          const blue = pixels[index + 2];
          if (
            blue > 24 &&
            blue > red * 1.4 &&
            blue > green * 1.4
          ) {
            commentPixels += 1;
          }
        }
        return commentPixels;
      }),
    )
    .toBeGreaterThan(20);

  const titlebar = page.locator('[data-cbox-titlebar-id]').first();
  await titlebar.click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          getComputedStyle(
            document.querySelector('[data-comment-box-id]')!
              .firstElementChild!,
          ).outline,
      ),
    )
    .toContain('rgba(99, 102, 241, 0.6)');
  await titlebar.dispatchEvent('dblclick');
  const titleEditor = titlebar.locator('textarea');
  await expect(titleEditor).toHaveValue('注释');
  await titleEditor.fill('角色设定');
  await titleEditor.press('Enter');
  await expect(titlebar).toHaveText('角色设定');

  const box = await titlebar.boundingBox();
  if (!box) throw new Error('Comment title bar disappeared');
  await titlebar.evaluate(
    (element, point) => {
      element.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          clientX: point.x,
          clientY: point.y,
          button: 0,
          buttons: 1,
          pointerId: 1,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: point.x + 80,
          clientY: point.y + 50,
          buttons: 1,
          pointerId: 1,
        }),
      );
      window.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          clientX: point.x + 80,
          clientY: point.y + 50,
          pointerId: 1,
        }),
      );
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  const after = await page.evaluate(() => {
    const rect = (element: Element) => {
      const bounds = element.getBoundingClientRect();
      return { x: bounds.x, y: bounds.y };
    };
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    const comment = document.querySelector<HTMLElement>(
      '[data-comment-box-id]',
    );
    if (!node || !comment) throw new Error('Comment structure missing');
    return { node: rect(node), comment: rect(comment) };
  });
  expect(after.node.x).toBeCloseTo(before.node.x + 80, 1);
  expect(after.node.y).toBeCloseTo(before.node.y + 50, 1);
  expect(after.comment.x).toBeCloseTo(before.comment.x + 80, 1);
  expect(after.comment.y).toBeCloseTo(before.comment.y + 50, 1);
});

test('matches the reference image-generation node dock', async ({ page }) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
    if (!surface) throw new Error('Canvas surface was not rendered');
    const bounds = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: bounds.x + 650,
        clientY: bounds.y + 330,
      }),
    );
  });
  await page.getByText('图片生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').first();
  await expect(node.getByText('NO IMAGE', { exact: true })).toBeVisible();
  const metrics = await node.evaluate((element) => {
    const bounds = (target: Element | null | undefined) => {
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return {
        x: Math.round(rect.x * 100) / 100,
        y: Math.round(rect.y * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
      };
    };
    const buttons = Array.from(element.querySelectorAll('button'));
    const buttonWithText = (text: string) =>
      buttons.find((button) => button.textContent?.trim() === text);
    const autos = buttons.filter(
      (button) => button.textContent?.trim() === 'Auto',
    );
    return {
      node: bounds(element),
      dock: bounds(
        element.querySelector('[data-canvas-node-prompt-dock]'),
      ),
      promptArea: bounds(
        element.querySelector('[data-canvas-node-prompt-area]'),
      ),
      editor: bounds(
        element.querySelector('[data-editor-variant="node"]'),
      ),
      footer: bounds(
        element.querySelector('[data-canvas-node-dock-footer]'),
      ),
      model: bounds(buttonWithText('GPT Image 2')),
      autos: autos.map((button) => bounds(button)),
      camera: bounds(buttonWithText('摄像机控制')?.parentElement),
      count: bounds(buttonWithText('x1')),
      draw: bounds(buttonWithText('Draw')),
    };
  });
  expect(metrics.node).toEqual({ x: 818, y: 362, width: 420, height: 280 });
  expect(metrics.dock).toEqual({ x: 728, y: 658, width: 600, height: 188 });
  expect(metrics.promptArea).toEqual({
    x: 728,
    y: 658,
    width: 600,
    height: 144,
  });
  expect(metrics.editor).toEqual({
    x: 740,
    y: 670,
    width: 576,
    height: 120,
  });
  expect(metrics.footer).toEqual({
    x: 728,
    y: 802,
    width: 600,
    height: 44,
  });
  expect(metrics.model).toEqual({
    x: 740,
    y: 812.25,
    width: 141.39,
    height: 24.5,
  });
  expect(metrics.autos).toEqual([
    { x: 898.39, y: 812.25, width: 57.55, height: 24.5 },
    { x: 963.94, y: 812.25, width: 57.55, height: 24.5 },
  ]);
  expect(metrics.camera).toEqual({
    x: 1029.48,
    y: 812.25,
    width: 93,
    height: 24.5,
  });
  expect(metrics.count).toEqual({
    x: 1168.13,
    y: 812.25,
    width: 62.16,
    height: 24.5,
  });
  expect(metrics.draw).toEqual({
    x: 1238.28,
    y: 811,
    width: 77.72,
    height: 27,
  });
  await page.getByRole('button', { name: '摄像机控制' }).click();
  await expect(page.getByText('CAMERA POSE CONTROL')).toBeVisible();
});

test('selects and persists image and video generation menus', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=generation-menus-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });

  const createNode = async (label: string, x: number, y: number) => {
    await page.evaluate(
      ({ clientX, clientY }) => {
        const target = document.querySelector<HTMLElement>(
          '[data-canvas-surface]',
        );
        if (!target) throw new Error('Canvas surface was not rendered');
        target.dispatchEvent(
          new MouseEvent('dblclick', {
            bubbles: true,
            clientX,
            clientY,
          }),
        );
      },
      { clientX: x, clientY: y },
    );
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };

  const imageNode = await createNode('图片生成', 818, 362);
  const imageNodeId = await imageNode.getAttribute('data-canvas-node-id');
  await imageNode.locator('[data-generation-model-trigger="image-gen"]').click();
  const imageModelMenu = imageNode.locator(
    '[data-generation-model-menu="image"]',
  );
  await expect(imageModelMenu).toBeVisible();
  await expect(
    imageModelMenu.locator('[data-generation-provider="OpenAI"]'),
  ).toContainText('OpenAI');
  await imageModelMenu
    .locator('[data-generation-model="GPT Image 2.5 Flare"]')
    .click();
  await expect(
    imageNode.locator('[data-generation-model-trigger="image-gen"]'),
  ).toContainText('GPT Image 2.5 Flare');

  await imageNode.locator('[data-generation-control="image-resolution"]').click();
  await imageNode
    .locator('[data-generation-option="4K"]')
    .click();
  await expect(
    imageNode.locator('[data-generation-control="image-resolution"]'),
  ).toContainText('4K');
  await imageNode.locator('[data-generation-model-trigger="image-gen"]').click();
  await imageNode
    .locator('[data-generation-provider="ByteDance"]')
    .click();
  await imageNode
    .locator('[data-generation-model="Seedream 5.0 Pro"]')
    .click();
  await expect(
    imageNode.locator('[data-generation-control="image-resolution"]'),
  ).toContainText('Auto');
  await imageNode.locator('[data-generation-control="image-resolution"]').click();
  await expect(
    imageNode.locator('[data-generation-option="4K"]'),
  ).toHaveCount(0);
  await imageNode
    .locator('[data-generation-option="2K"]')
    .click();
  await expect(
    imageNode.locator('[data-generation-control="image-resolution"]'),
  ).toContainText('2K');
  await imageNode.locator('[data-generation-control="image-ratio"]').click();
  await expect(
    imageNode.locator('[data-generation-option="3:2"]'),
  ).toBeVisible();
  await imageNode.locator('[data-generation-option="3:2"]').click();
  await expect(
    imageNode.locator('[data-generation-control="image-ratio"]'),
  ).toContainText('3:2');

  await surface.click({ position: { x: 100, y: 100 } });
  const videoNode = await createNode('视频生成', 568, 422);
  const videoNodeId = await videoNode.getAttribute('data-canvas-node-id');
  await videoNode.locator('[data-generation-control="video-duration"]').click();
  await expect(
    videoNode.locator('[data-generation-option="7s"]'),
  ).toBeVisible();
  await videoNode.locator('[data-generation-option="7s"]').click();
  await videoNode.locator('[data-generation-control="video-ratio"]').click();
  await videoNode.locator('[data-generation-option="9:16"]').click();
  await videoNode
    .locator('[data-generation-control="video-resolution"]')
    .click();
  await videoNode.locator('[data-generation-option="720P"]').click();
  await expect(
    videoNode.locator('[data-generation-control="video-duration"]'),
  ).toContainText('7s');
  await expect(
    videoNode.locator('[data-generation-control="video-ratio"]'),
  ).toContainText('9:16');
  await expect(
    videoNode.locator('[data-generation-control="video-resolution"]'),
  ).toContainText('720P');
  await videoNode.locator('[data-generation-model-trigger="video-gen"]').click();
  await videoNode
    .locator('[data-generation-provider="Google"]')
    .click();
  await expect(
    videoNode.locator('[data-generation-model="Google Veo 3.1 Lite"]'),
  ).toBeVisible();
  await videoNode
    .locator('[data-generation-model="Google Veo 3.1 Fast"]')
    .click();
  await expect(
    videoNode.locator('[data-generation-control="video-duration"]'),
  ).toContainText('8s');
  await expect(
    videoNode.locator('[data-generation-control="video-resolution"]'),
  ).toContainText('720P');
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  await videoNode
    .locator('[data-video-advanced-toggle="veoMultiRef"]')
    .click();
  await expect(
    videoNode.locator('[data-video-advanced-toggle="veoMultiRef"]'),
  ).toHaveAttribute('aria-pressed', 'true');
  await videoNode
    .locator('[data-video-advanced-input="veo-negative-prompt"]')
    .fill('text overlays, flicker');
  await videoNode
    .locator('[data-video-advanced-input="veo-seed"]')
    .fill('42');

  await expect
    .poll(async () => {
      return page.evaluate(
        async ({ imageId, videoId }) => {
          const database = await new Promise<IDBDatabase>((resolve, reject) => {
            const request = indexedDB.open('unlimited-works-canvas', 1);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          const record = await new Promise<{
            workspace?: {
              documents?: Array<{
                nodes?: Array<{
                  id?: string;
                  model?: string;
                  generation?: {
                    resolution?: string;
                    ratio?: string;
                    duration?: number;
                    videoAdvanced?: {
                      veoMultiRef?: boolean;
                      negativePrompt?: string;
                      seed?: number;
                    };
                  };
                }>;
              }>;
            };
          } | undefined>((resolve, reject) => {
            const request = database
              .transaction('workspaces', 'readonly')
              .objectStore('workspaces')
              .get('default');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          database.close();
          const nodes =
            record?.workspace?.documents?.flatMap(
              (document) => document.nodes ?? [],
            ) ?? [];
          const image = nodes.find((node) => node.id === imageId);
          const video = nodes.find((node) => node.id === videoId);
          return {
            image: {
              model: image?.model,
              resolution: image?.generation?.resolution,
              ratio: image?.generation?.ratio,
            },
            video: {
              model: video?.model,
              duration: video?.generation?.duration,
              resolution: video?.generation?.resolution,
              ratio: video?.generation?.ratio,
              videoAdvanced: video?.generation?.videoAdvanced,
            },
          };
        },
        { imageId: imageNodeId, videoId: videoNodeId },
      );
    })
    .toEqual({
      image: {
        model: 'Seedream 5.0 Pro',
        resolution: '2K',
        ratio: '3:2',
      },
      video: {
        model: 'Google Veo 3.1 Fast',
        duration: 8,
        resolution: '720P',
        ratio: '9:16',
        videoAdvanced: {
          veoFramesMode: false,
          veoMultiRef: true,
          negativePrompt: 'text overlays, flicker',
          seed: 42,
        },
      },
    });

  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restoredImage = page.locator(
    `[data-canvas-node-id="${imageNodeId}"]`,
  );
  await restoredImage.click();
  await expect(
    restoredImage.locator('[data-generation-model-trigger="image-gen"]'),
  ).toContainText('Seedream 5.0 Pro');
  await expect(
    restoredImage.locator('[data-generation-control="image-resolution"]'),
  ).toContainText('2K');
  await expect(
    restoredImage.locator('[data-generation-control="image-ratio"]'),
  ).toContainText('3:2');
});

test('optimizes node prompts with extra instructions and restores the previous prompt', async ({
  page,
}) => {
  const requests: Array<{
    messages?: Array<{ role?: string; content?: string }>;
  }> = [];
  let responseIndex = 0;
  await page.route('**/api/chat', async (route) => {
    requests.push(route.request().postDataJSON());
    responseIndex += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        content:
          responseIndex === 1 ? '优化后的电影感提示词' : '优化后的赛博朋克提示词',
        usage: {
          promptTokens: 10,
          completionTokens: 5,
          totalTokens: 15,
          cachedTokens: 0,
        },
      }),
    });
  });

  await gotoForSpa(page, '/canvas?project=prompt-optimizer-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('图片生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  const editor = node.getByRole('textbox', { name: '图片生成提示词' });
  await editor.fill('一只猫');
  const optimizer = node.locator('[data-prompt-optimizer="1"]');
  await editor.hover();
  await optimizer.click();
  await expect(editor).toHaveText('优化后的电影感提示词');
  expect(requests).toHaveLength(1);
  expect(requests[0].messages?.[0]?.content).toContain(
    '专业的 AI 绘画提示词优化专家',
  );
  expect(requests[0].messages?.[1]?.content).toBe('一只猫');

  await optimizer.click({ modifiers: ['Alt'] });
  await expect(editor).toHaveText('一只猫');
  page.once('dialog', (dialog) => void dialog.accept('增加赛博朋克霓虹'));
  await optimizer.click({ modifiers: ['Meta'] });
  await expect(editor).toHaveText('优化后的赛博朋克提示词');
  expect(requests).toHaveLength(2);
  expect(requests[1].messages?.[0]?.content).toContain(
    '额外要求：增加赛博朋克霓虹',
  );
});

test('resizes and persists generated prompt dock geometry', async ({ page }) => {
  await gotoForSpa(page, '/canvas?project=prompt-dock-resize-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('图片生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  const dock = node.locator('[data-canvas-node-prompt-dock]');
  const editor = node.locator('[data-editor-variant="node"]');

  const rightHandle = node.locator('[data-prompt-dock-resize="right"]');
  const rightBounds = await rightHandle.boundingBox();
  if (!rightBounds) throw new Error('Right dock resize handle is missing');
  await page.mouse.move(
    rightBounds.x + rightBounds.width / 2,
    rightBounds.y + rightBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    rightBounds.x + rightBounds.width / 2 + 60,
    rightBounds.y + rightBounds.height / 2,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await dock.boundingBox())?.width ?? 0)
    .toBe(720);
  expect((await editor.boundingBox())?.width).toBe(696);

  const bottomHandle = node.locator('[data-prompt-dock-resize="bottom"]');
  const bottomBounds = await bottomHandle.boundingBox();
  if (!bottomBounds) throw new Error('Bottom dock resize handle is missing');
  await page.mouse.move(
    bottomBounds.x + bottomBounds.width / 2,
    bottomBounds.y + bottomBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bottomBounds.x + bottomBounds.width / 2,
    bottomBounds.y + bottomBounds.height / 2 + 50,
    { steps: 5 },
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await dock.boundingBox())?.height ?? 0)
    .toBe(238);
  expect((await editor.boundingBox())?.height).toBe(170);

  await expect
    .poll(async () => {
      return page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                promptDock?: {
                  width?: number;
                  editorHeight?: number;
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return (
          record?.workspace?.documents
            ?.flatMap((document) => document.nodes ?? [])
            .find((candidate) => candidate.id === targetNodeId)?.promptDock ??
          null
        );
      }, nodeId);
    })
    .toEqual({ width: 720, editorHeight: 170 });

  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restoredNode = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await restoredNode.click();
  expect(
    (await restoredNode
      .locator('[data-canvas-node-prompt-dock]')
      .boundingBox())?.width,
  ).toBe(720);
  expect(
    (await restoredNode
      .locator('[data-editor-variant="node"]')
      .boundingBox())?.height,
  ).toBe(170);
});

test('paginates and filters a large RichEditor mention catalog', async ({
  page,
}) => {
  const now = Date.now();
  await page.addInitScript(
    ({ createdAt }) => {
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: null,
            selectedProjectId: 'large-mention-project',
            projects: [
              {
                id: 'large-mention-project',
                name: 'Large Mention Project',
                path: '~/UnlimitedWorks/Large Mention Project',
                createdAt,
                updatedAt: createdAt,
              },
            ],
          },
          version: 3,
        }),
      );
      localStorage.setItem(
        'uw-next-canvas-workspace',
        JSON.stringify({
          activeDocumentId: 'large-mention-document',
          documents: [
            {
              id: 'large-mention-document',
              projectId: 'large-mention-project',
              name: 'Large Mention Catalog',
              nodes: Array.from({ length: 35 }, (_, index) => ({
                id: `large-node-${index + 1}`,
                type: 'text',
                title: `CatalogNode${String(index + 1).padStart(2, '0')}`,
                x: 80 + (index % 5) * 440,
                y: 80 + Math.floor(index / 5) * 320,
                width: 420,
                height: 280,
                prompt: '',
                content: `Catalog content ${index + 1}`,
                model: 'DeepSeek Flash',
                status: 'idle',
                fixedText: false,
                createdAt: createdAt + index,
              })),
              edges: [],
              groups: [],
              comments: [],
              viewport: { x: 0, y: 0, zoom: 1 },
              updatedAt: createdAt,
            },
          ],
        }),
      );
    },
    { createdAt: now },
  );

  await gotoForSpa(
    page,
    '/canvas?project=large-mention-project',
  );
  await page
    .getByRole('button', { name: 'AI 对话', exact: true })
    .click();
  const composer = page.getByRole('textbox', { name: '消息输入' });
  await composer.fill('@');
  const mentionMenu = page.locator('[data-mention-menu-root="1"]');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('(10/35)');
  await expect(mentionMenu.locator('[data-mention-index]')).toHaveCount(10);

  for (let index = 0; index < 10; index += 1) {
    await page.keyboard.press('ArrowDown');
  }
  await expect(mentionMenu).toContainText('(20/35)');
  await expect(mentionMenu.locator('[data-mention-index]')).toHaveCount(20);
  await page.keyboard.press('Enter');
  await expect(
    composer.locator('[data-text-ref-id="large-node-11"]'),
  ).toHaveCount(1);

  await composer.fill('@CatalogNode27');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('CatalogNode27');
  await expect(mentionMenu.locator('[data-mention-index]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(
    composer.locator('[data-text-ref-id="large-node-27"]'),
  ).toHaveCount(1);
});

test('scopes node prompt markers to connected image slots', async ({
  page,
}) => {
  const now = Date.now();
  await page.addInitScript(
    ({ createdAt }) => {
      localStorage.setItem(
        'uw-next-workspace-domain',
        JSON.stringify({
          state: {
            workspaces: [],
            selectedWorkspaceId: null,
            selectedProjectId: 'slot-marker-project',
            projects: [
              {
                id: 'slot-marker-project',
                name: 'Slot Marker Project',
                path: '~/UnlimitedWorks/Slot Marker Project',
                createdAt,
                updatedAt: createdAt,
              },
            ],
          },
          version: 3,
        }),
      );
      localStorage.setItem(
        'uw-next-canvas-workspace',
        JSON.stringify({
          activeDocumentId: 'slot-marker-document',
          documents: [
            {
              id: 'slot-marker-document',
              projectId: 'slot-marker-project',
              name: 'Slot Marker Catalog',
              nodes: [
                {
                  id: 'slot-source-a',
                  type: 'image-input',
                  title: 'SlotSourceA',
                  x: 80,
                  y: 80,
                  width: 420,
                  height: 280,
                  prompt: '',
                  content: '',
                  model: 'GPT Image 2',
                  status: 'idle',
                  fixedText: false,
                  createdAt,
                  markers: [
                    {
                      id: 'marker-a',
                      label: '主体A',
                      x: 0.1,
                      y: 0.1,
                      width: 0.2,
                      height: 0.2,
                      color: '#f59e0b',
                    },
                  ],
                },
                {
                  id: 'slot-source-b',
                  type: 'image-input',
                  title: 'SlotSourceB',
                  x: 560,
                  y: 80,
                  width: 420,
                  height: 280,
                  prompt: '',
                  content: '',
                  model: 'GPT Image 2',
                  status: 'idle',
                  fixedText: false,
                  createdAt: createdAt + 1,
                  markers: [
                    {
                      id: 'marker-b',
                      label: '主体B',
                      x: 0.2,
                      y: 0.2,
                      width: 0.2,
                      height: 0.2,
                      color: '#3b82f6',
                    },
                  ],
                },
                {
                  id: 'slot-target',
                  type: 'image-gen',
                  title: 'SlotTarget',
                  x: 80,
                  y: 500,
                  width: 420,
                  height: 280,
                  prompt: '',
                  content: '',
                  model: 'GPT Image 2',
                  status: 'idle',
                  fixedText: false,
                  createdAt: createdAt + 2,
                },
              ],
              edges: [
                {
                  id: 'slot-edge-a',
                  from: 'slot-source-a',
                  to: 'slot-target',
                },
              ],
              groups: [],
              comments: [],
              viewport: { x: 0, y: 0, zoom: 1 },
              updatedAt: createdAt,
            },
          ],
        }),
      );
    },
    { createdAt: now },
  );

  await gotoForSpa(
    page,
    '/canvas?project=slot-marker-project',
  );
  const target = page.locator('[data-canvas-node-id="slot-target"]');
  await target.click({ force: true });
  const targetEditor = target.getByRole('textbox', {
    name: 'SlotTarget提示词',
  });
  await targetEditor.fill('@');
  const mentionMenu = page.locator('[data-mention-menu-root="1"]');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('主体A');
  await expect(mentionMenu).not.toContainText('主体B');
  await page.keyboard.press('Escape');

  const source = page.locator('[data-canvas-node-id="slot-source-a"]');
  await source.click({ force: true });
  const sourceEditor = source.getByRole('textbox', {
    name: 'SlotSourceA提示词',
  });
  await sourceEditor.fill('@');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('主体A');
  await expect(mentionMenu).not.toContainText('主体B');
});

test('creates, restores, and mentions a persisted image marker', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>(
      '[data-canvas-surface]',
    );
    if (!surface) throw new Error('Canvas surface was not rendered');
    const bounds = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: bounds.x + 650,
        clientY: bounds.y + 330,
      }),
    );
  });
  await page.getByText('图片输入', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').first();
  await node.locator('input[type="file"]').setInputFiles({
    name: 'marker-target.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  const markerSurface = node.locator('[data-image-marker-surface="1"]');
  await expect(markerSurface).toBeVisible({ timeout: 15_000 });
  await node.hover();
  await node.getByRole('button', { name: '标记模式', exact: true }).click();
  await expect(markerSurface).toHaveAttribute(
    'data-image-marker-editable',
    'true',
  );
  const bounds = await markerSurface.boundingBox();
  if (!bounds) throw new Error('Marker surface disappeared');
  page.once('dialog', (dialog) => void dialog.accept('主体'));
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.25,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.65,
    bounds.y + bounds.height * 0.7,
    { steps: 6 },
  );
  await page.mouse.up();
  const marker = node.locator('[data-image-marker-id]');
  await expect(marker).toHaveCount(1);
  await expect(marker).toContainText('主体');
  const markerId = await marker.getAttribute('data-image-marker-id');
  expect(markerId).toMatch(/^image-marker-/);
  const nodeId = await node.getAttribute('data-canvas-node-id');
  expect(nodeId).toBeTruthy();

  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const restoredNode = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await expect(
    restoredNode.locator('[data-image-marker-id]'),
  ).toHaveCount(1);

  await page
    .getByRole('button', { name: 'AI 对话', exact: true })
    .click();
  const composer = page.getByRole('textbox', { name: '消息输入' });
  await composer.fill('@主体');
  const mentionMenu = page.locator('[data-mention-menu-root="1"]');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('标记');
  await expect(mentionMenu).toContainText('主体');
  await page.keyboard.press('Enter');
  const markerReference = page.locator(
    `[data-marker-ref-id="${markerId}"]`,
  );
  await expect(markerReference).toHaveCount(1);
  await expect(markerReference).toHaveAttribute(
    'contenteditable',
    'false',
  );
  const markerToken = await markerReference.getAttribute(
    'data-uw-reference-token',
  );
  expect(markerToken).toContain(`[[marker:${nodeId}:${markerId}|`);
  expect(markerToken).toContain('主体');
  expect(
    await page.evaluate(() => {
      const parsed = JSON.parse(
        localStorage.getItem('uw-next-chat-domain') ?? '{}',
      ) as {
        state?: {
          conversations?: Array<{
            contextRefs?: Array<{ markerId?: string }>;
          }>;
        };
      };
      return (parsed.state?.conversations ?? []).some((conversation) =>
        (conversation.contextRefs ?? []).some(
          (reference) => Boolean(reference.markerId),
        ),
      );
    }),
  ).toBe(true);
});

test('persists canvas-node prompt mentions across reloads', async ({ page }) => {
  await gotoForSpa(page, '/canvas?project=prompt-refs-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });

  const createNode = async (label: string, x: number, y: number) => {
    await page.evaluate(
      ({ clientX, clientY }) => {
        const target = document.querySelector<HTMLElement>(
          '[data-canvas-surface]',
        );
        if (!target) throw new Error('Canvas surface was not rendered');
        target.dispatchEvent(
          new MouseEvent('dblclick', {
            bubbles: true,
            clientX,
            clientY,
          }),
        );
      },
      { clientX: x, clientY: y },
    );
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };

  const sourceNode = await createNode('图片输入', 818, 362);
  const sourceNodeId = await sourceNode.getAttribute('data-canvas-node-id');
  expect(sourceNodeId).toBeTruthy();
  await surface.click({ position: { x: 100, y: 100 } });
  const textNode = await createNode('文本生成', 568, 422);
  const textNodeId = await textNode.getAttribute('data-canvas-node-id');
  expect(textNodeId).toBeTruthy();

  const editor = textNode.getByRole('textbox', {
    name: '文本生成提示词',
  });
  await editor.fill('@');
  const mentionMenu = page.locator('[data-mention-menu-root="1"]');
  await expect(mentionMenu).toBeVisible();
  await mentionMenu
    .getByRole('button')
    .filter({ hasText: '图片输入' })
    .click();
  const sourceChip = editor.locator('[data-uw-reference-id]').first();
  await expect(sourceChip).toHaveCount(1);
  await expect(sourceChip).toHaveAttribute(
    'data-image-ref-id',
    sourceNodeId ?? '',
  );
  await expect(sourceChip).toHaveAttribute('contenteditable', 'false');

  await expect
    .poll(async () => {
      return page.evaluate(async (nodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                promptRefs?: unknown[];
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return (
          record?.workspace?.documents
            ?.flatMap((document) => document.nodes ?? [])
            .find((node) => node.id === nodeId)?.promptRefs?.length ?? 0
        );
      }, textNodeId);
    })
    .toBe(1);
  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restoredTextNode = page.locator(
    `[data-canvas-node-id="${textNodeId}"]`,
  );
  await restoredTextNode.click();
  const restoredEditor = restoredTextNode.getByRole('textbox', {
    name: '文本生成提示词',
  });
  const restoredChip = restoredEditor.locator('[data-uw-reference-id]').first();
  await expect(restoredChip).toHaveCount(1);
  await expect(restoredChip).toHaveAttribute(
    'data-image-ref-id',
    sourceNodeId ?? '',
  );

  await restoredChip.click();
  await expect(
    page.locator(`[data-canvas-node-id="${sourceNodeId}"]`),
  ).toBeVisible();
});

test('persists RunningHUB Seedance 2.5 frame-reference mode', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=seedance-frames-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const rect = await surface.boundingBox();
  if (!rect) throw new Error('Canvas surface bounds were unavailable');
  await surface.dblclick({
    position: { x: 568, y: 422 },
  });
  await page.getByText('视频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  await node.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = node.locator('[data-generation-model-menu="video"]');
  await expect(menu).toBeVisible();
  await menu
    .locator('[data-generation-model="Seedance 2.5"]')
    .click();
  const modeControl = node.locator(
    '[data-generation-control="video-generation-mode"]',
  );
  await expect(modeControl).toContainText('全能参考');
  await modeControl.click();
  await node.locator('[data-generation-option="frames"]').click();
  await expect(modeControl).toContainText('首帧/首尾帧');
  await node.locator('[data-generation-control="video-advanced"]').click();
  const advancedPanel = node.locator('[data-video-advanced="1"]');
  await expect(advancedPanel).toBeVisible();
  await advancedPanel
    .locator('[data-video-advanced-toggle="generateAudio"]')
    .click();
  await advancedPanel
    .locator('[data-video-advanced-toggle="realPersonMode"]')
    .click();
  await advancedPanel
    .locator('[data-video-advanced-toggle="webSearch"]')
    .click();
  await advancedPanel
    .locator('[data-video-advanced-option="bitrate-high"]')
    .click();
  await advancedPanel
    .locator('[data-video-advanced-option="format-mov"]')
    .click();
  await advancedPanel.getByLabel('随机种子').fill('321');
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  seedanceFramesMode?: boolean;
                  videoAdvanced?: {
                    generateAudio?: boolean;
                    bitrateMode?: string;
                    seed?: number;
                    outputFormat?: string;
                  };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        const generation = record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation;
        return {
          framesMode: generation?.seedanceFramesMode === true,
          advanced: generation?.videoAdvanced,
        };
      }, nodeId),
    )
    .toEqual({
      framesMode: true,
      advanced: {
        generateAudio: false,
        realPersonMode: false,
        webSearch: true,
        bitrateMode: 'high',
        seed: 321,
        outputFormat: 'mov',
      },
    });

  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restored = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await restored.click();
  await expect(
    restored.locator('[data-generation-control="video-generation-mode"]'),
  ).toContainText('首帧/首尾帧');
  await restored.locator('[data-generation-control="video-advanced"]').click();
  await expect(
    restored.locator('[data-video-advanced-toggle="generateAudio"]'),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    restored.locator('[data-video-advanced-toggle="realPersonMode"]'),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    restored.locator('[data-video-advanced-toggle="webSearch"]'),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    restored.locator('[data-video-advanced-option="bitrate-high"]'),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    restored.locator('[data-video-advanced-option="format-mov"]'),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    restored.getByLabel('随机种子'),
  ).toHaveValue('321');
});

test('persists MiniMax H3 frame mode from the video dock', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=minimax-h3-frame-mode-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 568, y: 422 } });
  await page.getByText('视频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  await node.locator('[data-generation-model-trigger="video-gen"]').click();
  const modelMenu = node.locator('[data-generation-model-menu="video"]');
  await modelMenu
    .locator('[data-generation-provider="MiniMax"]')
    .click();
  await modelMenu
    .locator('[data-generation-model="MiniMax H3"]')
    .click();
  const modeControl = node.locator(
    '[data-generation-control="video-generation-mode"]',
  );
  await expect(modeControl).toContainText('全能参考');
  await modeControl.click();
  await node.locator('[data-generation-option="frames"]').click();
  await expect(modeControl).toContainText('首尾帧');
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: { framesMode?: boolean };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced?.framesMode;
      }, nodeId),
    )
    .toBe(true);
  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restored = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await restored.click();
  await expect(
    restored.locator('[data-generation-control="video-generation-mode"]'),
  ).toContainText('首尾帧');
});

test('persists Kling provider advanced controls', async ({ page }) => {
  await gotoForSpa(page, '/canvas?project=kling-advanced-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 568, y: 422 } });
  await page.getByText('视频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  await node.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = node.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 3.0"]').click();
  await node.locator('[data-generation-control="video-advanced"]').click();
  await node
    .locator('[data-video-advanced-option="kling-pro"]')
    .click();
  await node
    .locator('[data-video-advanced-input="kling-negative-prompt"]')
    .fill('blurry, duplicate limbs');
  await node
    .locator('[data-video-advanced-input="kling-cfg-scale"]')
    .fill('0.72');
  await node.locator('[data-video-advanced-toggle="soundEnabled"]').click();
  await node
    .locator('[data-video-advanced-toggle="multiShotEnabled"]')
    .click();
  await node
    .locator('[data-video-advanced-option="kling-shot-customize"]')
    .click();
  await node
    .locator('[data-video-advanced-action="add-kling-multi-prompt"]')
    .click();
  await node
    .locator('[data-video-advanced-input="kling-multi-prompt-0"]')
    .fill('Wide establishing shot');
  await node
    .locator('[data-video-advanced-input="kling-multi-duration-0"]')
    .fill('2');
  await node
    .locator('[data-video-advanced-action="add-kling-multi-prompt"]')
    .click();
  await node
    .locator('[data-video-advanced-input="kling-multi-prompt-1"]')
    .fill('Close-up reaction');
  await node
    .locator('[data-video-advanced-input="kling-multi-duration-1"]')
    .fill('4');
  await node
    .locator('[data-video-advanced-action="add-kling-element"]')
    .click();
  await node
    .locator('[data-video-advanced-input="kling-element-0"]')
    .fill('element-hero');
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: {
                    klingMode?: string;
                    negativePrompt?: string;
                    klingCfgScale?: number;
                    soundEnabled?: boolean;
                    multiShotEnabled?: boolean;
                    shotType?: string;
                    multiPrompt?: Array<{
                      prompt: string;
                      duration: number;
                    }>;
                    elementList?: Array<{
                      element_id: string;
                    }>;
                  };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced;
      }, nodeId),
    )
    .toMatchObject({
      klingMode: 'pro',
      negativePrompt: 'blurry, duplicate limbs',
      klingCfgScale: 0.72,
      soundEnabled: true,
      multiShotEnabled: true,
      shotType: 'customize',
      multiPrompt: [
        { prompt: 'Wide establishing shot', duration: 2 },
        { prompt: 'Close-up reaction', duration: 4 },
      ],
      elementList: [{ element_id: 'element-hero' }],
    });
});

test('persists conditional Kling O3 4K reference controls', async ({
  page,
}) => {
  await configureRunningHubVideoBase(page);
  await gotoForSpa(page, '/canvas?project=kling-o3-reference-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 568, y: 422 } });
  await page.getByText('视频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  await node.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = node.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 O3"]').click();
  await expect(
    node.locator('[data-generation-control="video-resolution"]'),
  ).toHaveCount(0);
  await expect(
    node.locator('[data-video-advanced-action="add-kling-element"]'),
  ).toBeVisible();
  await expect(
    node.locator('[data-video-advanced-action="add-kling-multi-prompt"]'),
  ).toHaveCount(0);
  await node.locator('[data-generation-control="video-advanced"]').click();
  await expect(
    node.locator('[data-video-advanced-toggle="klingReferenceMode"]'),
  ).toHaveCount(0);
  await node.locator('[data-video-advanced-option="kling-4k"]').click();
  const referenceToggle = node.locator(
    '[data-video-advanced-toggle="klingReferenceMode"]',
  );
  const keepSoundToggle = node.locator(
    '[data-video-advanced-toggle="keepOriginalSound"]',
  );
  await expect(referenceToggle).toBeVisible();
  await expect(keepSoundToggle).toHaveAttribute('aria-pressed', 'true');
  await referenceToggle.click();
  await keepSoundToggle.click();
  await expect(referenceToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(keepSoundToggle).toHaveAttribute('aria-pressed', 'false');
  const referenceZones = node.locator('[data-rh-kling-o3-4k-zones="1"]');
  await expect(referenceZones).toBeVisible();
  await expect
    .poll(() =>
      referenceZones.evaluate((element) => ({
        insideAdvanced: Boolean(
          element.closest('[data-video-advanced="1"]'),
        ),
        insidePromptArea: Boolean(
          element.closest('[data-canvas-node-prompt-area="1"]'),
        ),
      })),
    )
    .toEqual({ insideAdvanced: false, insidePromptArea: true });
  await expect(
    node.locator('[data-rh-kling-o3-main-prompt-label="1"]'),
  ).toContainText('主提示词');
  await expect
    .poll(() =>
      referenceZones.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          display: style.display,
          columnCount: style.gridTemplateColumns.split(' ').length,
          gap: style.gap,
        };
      }),
    )
    .toEqual({ display: 'grid', columnCount: 2, gap: '12px' });
  const videoZone = node.locator(
    '[data-rh-kling-o3-4k-zone="video"]',
  );
  const imageZone = node.locator(
    '[data-rh-kling-o3-4k-zone="images"]',
  );
  await expect(videoZone).toContainText('参考视频');
  await expect(videoZone).toContainText('0/1');
  await expect(imageZone).toContainText('多角度参考图');
  await expect(imageZone).toContainText('0/7');
  const emptyVideoSlot = videoZone.locator(
    'div.size-12.rounded-md.border-dashed',
  );
  const emptyImageSlot = imageZone.locator(
    'div.size-12.rounded-md.border-dashed',
  );
  await expect(emptyVideoSlot).toBeVisible();
  await expect(emptyImageSlot).toBeVisible();
  const emptyVideoBox = await emptyVideoSlot.boundingBox();
  const emptyImageBox = await emptyImageSlot.boundingBox();
  expect(emptyVideoBox?.width).toBeCloseTo(48, 1);
  expect(emptyVideoBox?.height).toBeCloseTo(48, 1);
  expect(emptyImageBox?.width).toBeCloseTo(48, 1);
  expect(emptyImageBox?.height).toBeCloseTo(48, 1);
  await node.locator('[data-video-advanced-option="kling-pro"]').click();
  await expect(referenceToggle).toHaveCount(0);
  await expect(keepSoundToggle).toHaveCount(0);
  await expect(referenceZones).toHaveCount(0);
  await node.locator('[data-video-advanced-option="kling-4k"]').click();
  await expect(referenceToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(keepSoundToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(referenceZones).toBeVisible();
  const promptDetails = node.locator(
    '[data-rh-kling-o3-prompt-details="1"]',
  );
  await expect(promptDetails).toBeVisible();
  await expect
    .poll(() =>
      promptDetails.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          display: style.display,
          direction: style.flexDirection,
          gap: style.gap,
        };
      }),
    )
    .toEqual({ display: 'flex', direction: 'column', gap: '12px' });
  await expect
    .poll(() =>
      promptDetails.evaluate((element) => ({
        insideAdvanced: Boolean(
          element.closest('[data-video-advanced="1"]'),
        ),
        insidePromptArea: Boolean(
          element.closest('[data-canvas-node-prompt-area="1"]'),
        ),
      })),
    )
    .toEqual({ insideAdvanced: false, insidePromptArea: true });
  await promptDetails
    .getByRole('textbox', { name: 'Kling O3 反向提示词' })
    .fill('flicker, warped labels');
  const negativeGroup = promptDetails.locator(
    '[data-rh-kling-o3-negative-prompt="1"]',
  );
  const negativeHeadingBox = await negativeGroup
    .getByText('反向提示词', { exact: true })
    .boundingBox();
  const negativeEditorBox = await negativeGroup
    .getByRole('textbox', { name: 'Kling O3 反向提示词' })
    .boundingBox();
  expect(
    (negativeEditorBox?.y ?? 0) -
      ((negativeHeadingBox?.y ?? 0) + (negativeHeadingBox?.height ?? 0)),
  ).toBeCloseTo(6, 0);
  await node
    .locator('[data-video-advanced-toggle="multiShotEnabled"]')
    .click();
  const footerOrder = await Promise.all(
    [
      '[data-generation-control="video-duration"]',
      '[data-generation-control="video-ratio"]',
      '[data-generation-control="video-advanced"]',
      '[data-video-advanced-action="add-kling-multi-prompt"]',
      '[data-video-advanced-action="add-kling-element"]',
    ].map(async (selector) => {
      const box = await node.locator(selector).boundingBox();
      return { selector, x: box?.x ?? Number.POSITIVE_INFINITY };
    }),
  );
  expect(footerOrder.map((item) => item.x)).toEqual(
    [...footerOrder.map((item) => item.x)].sort((left, right) => left - right),
  );
  await node
    .locator('[data-video-advanced-action="add-kling-multi-prompt"]')
    .click();
  await expect(
    promptDetails.locator('[data-rh-kling-o3-multi-prompts="1"]'),
  ).toBeVisible();
  const segmentCard = promptDetails.locator('[data-kling-multi-prompt="0"]');
  await expect
    .poll(() =>
      segmentCard.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          padding: style.padding,
          borderRadius: style.borderRadius,
        };
      }),
    )
    .toEqual({ padding: '10px', borderRadius: '8px' });
  await promptDetails
    .getByRole('textbox', { name: '分镜提示词 1' })
    .fill('Product rotates on the pedestal');
  const segmentEditorBox = await promptDetails
    .getByRole('textbox', { name: '分镜提示词 1' })
    .boundingBox();
  expect(segmentEditorBox?.height).toBeGreaterThanOrEqual(80);
  await promptDetails
    .getByLabel('分镜时长 1')
    .fill('2');
  await node
    .locator('[data-video-advanced-action="add-kling-element"]')
    .click();
  await promptDetails
    .getByRole('textbox', { name: '对象引用 1' })
    .fill('element-product');
  const elementCard = promptDetails.locator(
    '[data-rh-kling-o3-element-card="0"]',
  );
  await expect
    .poll(() =>
      elementCard.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          padding: style.padding,
          borderRadius: style.borderRadius,
        };
      }),
    )
    .toEqual({ padding: '10px', borderRadius: '8px' });
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: {
                    klingMode?: string;
                    klingReferenceMode?: boolean;
                    keepOriginalSound?: boolean;
                    negativePrompt?: string;
                    multiShotEnabled?: boolean;
                    multiPrompt?: Array<{
                      prompt: string;
                      duration: number;
                    }>;
                    elementList?: Array<{
                      element_id: string;
                    }>;
                  };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced;
      }, nodeId),
    )
    .toMatchObject({
      klingMode: '4k',
      klingReferenceMode: true,
      keepOriginalSound: false,
      negativePrompt: 'flicker, warped labels',
      multiShotEnabled: true,
      multiPrompt: [
        {
          prompt: 'Product rotates on the pedestal',
          duration: 2,
        },
      ],
      elementList: [{ element_id: 'element-product' }],
    });
});

test('gates Kling O3 special controls by provider channel', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=kling-o3-provider-gate-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 568, y: 422 } });
  await page.getByText('视频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  await expect(node).toBeVisible();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  await node.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = node.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 O3"]').click();
  await node.locator('[data-generation-control="video-advanced"]').click();
  await expect(
    node.locator('[data-video-advanced-option="kling-4k"]'),
  ).toHaveCount(0);
  await expect(
    node.locator('[data-video-advanced-input="kling-negative-prompt"]'),
  ).toBeVisible();
  const genericSettings = node.locator('[data-kling-generic-settings="1"]');
  await expect(genericSettings).toContainText('可灵设置');
  await expect(genericSettings).toContainText('负向提示词');
  await expect(genericSettings).toContainText('CFG Scale');
  await expect(genericSettings).toContainText('生成声音');
  await expect(
    genericSettings.locator('[data-video-advanced-input="kling-negative-prompt"]'),
  ).toHaveValue('blur, distort, and low quality');
  await expect(genericSettings.getByLabel('CFG Scale')).toHaveAttribute(
    'step',
    '0.05',
  );
  await expect(
    genericSettings.locator('[data-video-advanced-input="kling-cfg-scale"]'),
  ).toHaveAttribute('step', '0.05');
  await expect
    .poll(() =>
      genericSettings.evaluate((element) => {
        const style = getComputedStyle(element);
        const panel = element.closest('[data-video-advanced="1"]');
        return {
          width:
            panel?.parentElement?.getBoundingClientRect().width ?? 0,
          padding: style.padding,
        };
      }),
    )
    .toEqual({ width: 288, padding: '12px' });
  await expect(
    genericSettings.locator('[data-video-advanced-toggle="soundEnabled"]'),
  ).toContainText('关');
  await expect(
    node.locator('[data-video-advanced-action="add-kling-element"]'),
  ).toHaveCount(0);
  await expect(
    node.locator('[data-rh-kling-o3-prompt-details="1"]'),
  ).toHaveCount(0);
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{ id?: string; model?: string }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.model;
      }, nodeId),
    )
    .toBe('可灵 O3');
  await page.evaluate(() => {
    const key = 'uw-next-settings-domain';
    const parsed = JSON.parse(
      window.localStorage.getItem(key) ??
        '{"state":{},"version":2}',
    );
    parsed.state = {
      ...parsed.state,
      globalBaseUrl: 'https://www.runninghub.cn',
    };
    parsed.version = 2;
    window.localStorage.setItem(key, JSON.stringify(parsed));
  });
  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restored = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await restored.click();
  await restored
    .locator('[data-generation-control="video-advanced"]')
    .click();
  await expect(
    restored.locator('[data-video-advanced-option="kling-4k"]'),
  ).toHaveCount(1);
  await expect(
    restored.locator('[data-video-advanced-input="kling-negative-prompt"]'),
  ).toHaveCount(0);
  await expect(
    restored.locator('[data-video-advanced-action="add-kling-element"]'),
  ).toBeVisible();
  await expect(
    restored.locator('[data-rh-kling-o3-prompt-details="1"]'),
  ).toBeVisible();
});

test('persists RunningHUB Kling 2.6 motion transfer controls', async ({
  page,
}) => {
  await configureRunningHubVideoBase(page);
  await gotoForSpa(page, '/canvas?project=kling-motion-transfer-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const connect = async (source: typeof surface, target: typeof surface) => {
    const output = source.locator('[data-node-port-type="output"]');
    const input = target.locator('[data-node-port-type="input"]');
    await output.click();
    await expect(output).toHaveAttribute('data-node-port-active', '1');
    await input.click();
    await expect(output).toHaveAttribute('data-node-port-active', '0');
  };
  const imageNode = await createNode({ x: 130, y: 140 }, '图片输入');
  await imageNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(
    imageNode.locator('img[alt="overlay-image.png"]'),
  ).toBeVisible({ timeout: 15_000 });
  const videoInput = await createNode({ x: 130, y: 560 }, '视频输入');
  await videoInput.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoInput.locator('video')).toBeVisible({
    timeout: 15_000,
  });
  const videoNode = await createNode({ x: 760, y: 320 }, '视频生成');
  const videoNodeId = await videoNode.getAttribute('data-canvas-node-id');
  await connect(imageNode, videoNode);
  await connect(videoInput, videoNode);
  await videoNode.click();
  await videoNode.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = videoNode.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 2.6"]').click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  await videoNode.locator('[data-video-advanced-option="kling-pro"]').click();
  const motionToggle = videoNode.locator(
    '[data-video-advanced-toggle="motionTransferMode"]',
  );
  await expect(motionToggle).toBeVisible();
  await motionToggle.click();
  const orientationToggle = videoNode.locator(
    '[data-video-advanced-toggle="motionTransferOrientation"]',
  );
  const keepSoundToggle = videoNode.locator(
    '[data-video-advanced-toggle="keepOriginalSound"]',
  );
  await expect(orientationToggle).toContainText('跟视频一致');
  await expect(keepSoundToggle).toHaveAttribute('aria-pressed', 'true');
  const [keepSoundBounds, generateBounds] = await Promise.all([
    keepSoundToggle.boundingBox(),
    videoNode.getByRole('button', { name: /^GEN$/ }).boundingBox(),
  ]);
  if (!keepSoundBounds || !generateBounds) {
    throw new Error('Kling motion-transfer footer controls were not measurable');
  }
  expect(keepSoundBounds.x + keepSoundBounds.width).toBeLessThanOrEqual(
    generateBounds.x - 8,
  );
  await orientationToggle.click();
  await keepSoundToggle.click();
  await expect(orientationToggle).toContainText('跟图片一致');
  await expect(keepSoundToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(
    videoNode.getByRole('textbox', { name: '视频生成提示词' }),
  ).toHaveAttribute(
    'data-placeholder',
    '描述动作迁移的额外指引（可选）...',
  );
  await expect(
    videoNode.locator('[data-video-reference-group="image"]'),
  ).toHaveAttribute('data-video-reference-limit', '1');
  await expect(
    videoNode.locator('[data-video-reference-group="video"]'),
  ).toHaveAttribute('data-video-reference-limit', '1');
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: {
                    klingMode?: string;
                    motionTransferMode?: boolean;
                    motionTransferOrientation?: string;
                    keepOriginalSound?: boolean;
                  };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced;
      }, videoNodeId),
    )
    .toMatchObject({
      klingMode: 'pro',
      motionTransferMode: true,
      motionTransferOrientation: 'image',
      keepOriginalSound: false,
    });
});

test('manages populated Kling O3 4K reference zones', async ({
  page,
}) => {
  await configureRunningHubVideoBase(page);
  await gotoForSpa(page, '/canvas?project=kling-o3-reference-zones-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const connect = async (source: typeof surface, target: typeof surface) => {
    const output = source.locator('[data-node-port-type="output"]');
    const input = target.locator('[data-node-port-type="input"]');
    await output.click();
    await expect(output).toHaveAttribute('data-node-port-active', '1');
    await input.click();
    await expect(output).toHaveAttribute('data-node-port-active', '0');
  };
  const imageOne = await createNode({ x: 110, y: 110 }, '图片输入');
  await imageOne.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(
    imageOne.locator('img[alt="overlay-image.png"]'),
  ).toBeVisible({ timeout: 15_000 });
  const imageTwo = await createNode({ x: 110, y: 470 }, '图片输入');
  await imageTwo.locator('input[type="file"]').setInputFiles({
    name: 'angles-blue.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(
    imageTwo.locator('img[alt="angles-blue.png"]'),
  ).toBeVisible({ timeout: 15_000 });
  const videoInput = await createNode({ x: 500, y: 110 }, '视频输入');
  await videoInput.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoInput.locator('video')).toBeVisible({
    timeout: 15_000,
  });
  const videoNode = await createNode({ x: 790, y: 350 }, '视频生成');
  const videoNodeId = await videoNode.getAttribute('data-canvas-node-id');
  for (const source of [imageOne, imageTwo, videoInput]) {
    await connect(source, videoNode);
  }
  await videoNode.click();
  await videoNode.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = videoNode.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 O3"]').click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  await videoNode.locator('[data-video-advanced-option="kling-4k"]').click();
  await videoNode
    .locator('[data-video-advanced-toggle="klingReferenceMode"]')
    .click();
  const videoZone = videoNode.locator(
    '[data-rh-kling-o3-4k-zone="video"]',
  );
  const imageZone = videoNode.locator(
    '[data-rh-kling-o3-4k-zone="images"]',
  );
  await expect(videoZone).toContainText('1/1');
  await expect(imageZone).toContainText('2/7');
  const videoReferences = videoZone.locator('[data-video-reference-asset]');
  const imageReferences = imageZone.locator('[data-video-reference-asset]');
  await expect(videoReferences).toHaveCount(1);
  await expect(imageReferences).toHaveCount(2);
  await expect(videoReferences).toHaveAttribute(
    'data-video-reference-number',
    '1',
  );
  await expect(imageReferences.nth(0)).toHaveAttribute(
    'data-video-reference-number',
    '1',
  );
  await expect(imageReferences.nth(1)).toHaveAttribute(
    'data-video-reference-number',
    '2',
  );
  const firstImageAlt = await imageReferences
    .nth(0)
    .locator('img')
    .getAttribute('alt');
  const secondImageAlt = await imageReferences
    .nth(1)
    .locator('img')
    .getAttribute('alt');
  const firstImageId = await imageReferences
    .nth(0)
    .getAttribute('data-video-reference-asset');
  const secondImageId = await imageReferences
    .nth(1)
    .getAttribute('data-video-reference-asset');
  await imageReferences.nth(1).dragTo(imageReferences.nth(0));
  await expect(imageReferences.nth(0).locator('img')).toHaveAttribute(
    'alt',
    secondImageAlt ?? '',
  );
  await expect(imageReferences.nth(1).locator('img')).toHaveAttribute(
    'alt',
    firstImageAlt ?? '',
  );
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: { referenceOrder?: string[] };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced?.referenceOrder;
      }, videoNodeId),
    )
    .toEqual(expect.arrayContaining([secondImageId, firstImageId]));
  await imageReferences.nth(0).hover();
  await imageReferences
    .nth(0)
    .getByRole('button', { name: /删除/ })
    .click();
  await expect(imageZone).toContainText('1/7');
  await expect(imageZone.locator('[data-video-reference-asset]')).toHaveCount(
    1,
  );
  await videoReferences.hover();
  await videoReferences.getByRole('button', { name: /删除/ }).click();
  await expect(videoZone).toContainText('0/1');
  await expect(videoZone.locator('[data-video-reference-asset]')).toHaveCount(
    0,
  );
  await expect(
    videoZone.locator('div.size-12.rounded-md.border-dashed'),
  ).toBeVisible();
});

test('previews, replaces, locates, and removes video reference assets', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=video-reference-slots-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
  );
  const imageNode = await createNode({ x: 230, y: 190 }, '图片输入');
  const imageNodeId = await imageNode.getAttribute('data-canvas-node-id');
  await imageNode.locator('input[type="file"]').setInputFiles({
    name: 'reference-red.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(
    imageNode.locator('[data-image-marker-surface="1"] img'),
  ).toHaveAttribute('alt', 'reference-red.png');

  const videoNode = await createNode({ x: 650, y: 220 }, '视频生成');
  const videoNodeId = await videoNode.getAttribute('data-canvas-node-id');
  await videoNode
    .locator('[data-generation-model-trigger="video-gen"]')
    .click();
  await videoNode
    .locator('[data-generation-model-menu="video"]')
    .locator('[data-generation-model="Seedance 2.5"]')
    .click();
  const outputPort = imageNode.locator('[data-node-port-type="output"]');
  const inputPort = videoNode.locator('[data-node-port-type="input"]');
  await expect(outputPort).toHaveAttribute(
    'data-node-port-node-id',
    imageNodeId!,
  );
  await expect(inputPort).toHaveAttribute(
    'data-node-port-node-id',
    videoNodeId!,
  );
  await outputPort.click();
  await expect(outputPort).toHaveAttribute('data-node-port-active', '1');
  await inputPort.click();
  await expect(outputPort).toHaveAttribute('data-node-port-active', '0');
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              edges?: Array<{ from?: string; to?: string }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return (
          record?.workspace?.documents?.flatMap(
            (document) => document.edges ?? [],
          ).length ?? 0
        );
      }),
    )
    .toBe(1);
  await videoNode.click();
  await videoNode
    .locator('[data-generation-control="video-generation-mode"]')
    .click();
  await videoNode.locator('[data-generation-option="frames"]').click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  const slots = videoNode.locator('[data-video-reference-asset]');
  await expect(slots).toHaveCount(1);
  await expect(slots).toHaveAttribute('data-video-reference-kind', 'image');
  await expect(slots).toHaveAttribute('data-video-reference-number', '1');
  const slotBox = await slots.boundingBox();
  expect(slotBox?.width).toBeCloseTo(48, 1);
  expect(slotBox?.height).toBeCloseTo(48, 1);
  const referenceRow = videoNode.locator(
    '[data-video-reference-row="image"]',
  );
  await expect
    .poll(() =>
      referenceRow.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          display: style.display,
          gap: style.gap,
        };
      }),
    )
    .toEqual({ display: 'flex', gap: '6px' });
  await expect(
    videoNode.locator('[data-video-reference-group="image"]'),
  ).toHaveAttribute('data-video-reference-limit', '2');
  await expect(
    videoNode.locator('[data-video-reference-placeholder="last"]'),
  ).toBeVisible();
  await expect(slots.locator('img')).toBeVisible();
  await slots.hover();
  await slots.locator('input[type="file"]').setInputFiles({
    name: 'reference-green.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(
    imageNode.locator('[data-image-marker-surface="1"] img'),
  ).toHaveAttribute('alt', 'reference-green.png');
  await expect(videoNode.locator('[data-video-reference-asset] img')).toHaveAttribute(
    'alt',
    'reference-green.png',
  );
  await videoNode.locator('[data-video-reference-asset]').hover();
  await videoNode
    .locator('[data-video-reference-asset] input[type="file"]')
    .setInputFiles({
      name: 'reference-invalid.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
      ),
    });
  await expect(
    videoNode.locator('[data-video-reference-warning="format"]'),
  ).toContainText('1 条提示');
  await expect(
    videoNode.locator('[data-video-reference-warning="format"]'),
  ).toHaveAttribute('title', /不支持的图片格式/);
  await videoNode.locator('[data-video-reference-asset]').hover();
  await videoNode
    .locator('[data-video-reference-asset] input[type="file"]')
    .setInputFiles({
      name: 'reference-green.png',
      mimeType: 'image/png',
      buffer: png,
    });
  const replacedSlot = videoNode.locator('[data-video-reference-asset]');
  await replacedSlot.hover();
  await replacedSlot.click();
  await expect
    .poll(async () =>
      imageNode.getAttribute('data-canvas-node-selected'),
    )
    .toBe('1');
  await videoNode.click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  const removableSlot = videoNode.locator('[data-video-reference-asset]');
  await removableSlot.hover();
  await removableSlot
    .getByRole('button', { name: /删除 reference-green\.png/ })
    .click();
  await expect(videoNode.locator('[data-video-reference-asset]')).toHaveCount(0);
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{ edges?: Array<{ from?: string; to?: string }> }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return (
          record?.workspace?.documents?.flatMap(
            (document) => document.edges ?? [],
          ).length ?? 0
        );
      }),
    )
    .toBe(0);
});

test('reorders and persists grouped video reference slots', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=video-reference-order-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
    'base64',
  );
  const redNode = await createNode({ x: 170, y: 160 }, '图片输入');
  await redNode.locator('input[type="file"]').setInputFiles({
    name: 'order-red.png',
    mimeType: 'image/png',
    buffer: png,
  });
  const blueNode = await createNode({ x: 170, y: 470 }, '图片输入');
  await blueNode.locator('input[type="file"]').setInputFiles({
    name: 'order-blue.png',
    mimeType: 'image/png',
    buffer: png,
  });
  const videoNode = await createNode({ x: 690, y: 240 }, '视频生成');
  await videoNode
    .locator('[data-generation-model-trigger="video-gen"]')
    .click();
  await videoNode
    .locator('[data-generation-model-menu="video"]')
    .locator('[data-generation-model="Seedance 2.5"]')
    .click();
  for (const source of [redNode, blueNode]) {
    const output = source.locator('[data-node-port-type="output"]');
    await output.evaluate((element) => (element as HTMLElement).click());
    await expect(output).toHaveAttribute('data-node-port-active', '1');
    await videoNode
      .locator('[data-node-port-type="input"]')
      .evaluate((element) => (element as HTMLElement).click());
    await expect(output).toHaveAttribute('data-node-port-active', '0');
  }
  await videoNode.click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  await expect(
    videoNode.locator('[data-video-reference-group="image"]'),
  ).toContainText('参考图片');
  const slots = videoNode.locator('[data-video-reference-asset]');
  await expect(slots).toHaveCount(2);
  await expect(slots.nth(0).locator('img')).toHaveAttribute(
    'alt',
    'order-red.png',
  );
  await expect(slots.nth(1).locator('img')).toHaveAttribute(
    'alt',
    'order-blue.png',
  );
  const redId = await slots.nth(0).getAttribute('data-video-reference-asset');
  const blueId = await slots.nth(1).getAttribute('data-video-reference-asset');
  await slots.nth(1).dragTo(slots.nth(0));
  await expect(slots.nth(0).locator('img')).toHaveAttribute(
    'alt',
    'order-blue.png',
  );
  await expect(slots.nth(1).locator('img')).toHaveAttribute(
    'alt',
    'order-red.png',
  );
  await expect
    .poll(async () =>
      page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  videoAdvanced?: { referenceOrder?: string[] };
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        return record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((item) => item.id === targetNodeId)?.generation
          ?.videoAdvanced?.referenceOrder;
      }, await videoNode.getAttribute('data-canvas-node-id')),
    )
    .toEqual([blueId, redId]);
  const videoNodeId = await videoNode.getAttribute('data-canvas-node-id');
  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restoredVideo = page.locator(
    `[data-canvas-node-id="${videoNodeId}"]`,
  );
  await restoredVideo.click();
  await restoredVideo
    .locator('[data-generation-control="video-advanced"]')
    .click();
  await expect(
    restoredVideo
      .locator('[data-video-reference-asset]')
      .nth(0)
      .locator('img'),
  ).toHaveAttribute('alt', 'order-blue.png');
  await expect(
    restoredVideo
      .locator('[data-video-reference-asset]')
      .nth(1)
      .locator('img'),
  ).toHaveAttribute('alt', 'order-red.png');
});

test('applies model-specific video reference media groups', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=video-reference-capabilities-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const createNode = async (
    position: { x: number; y: number },
    label: string,
  ) => {
    await surface.dblclick({ position });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const id = await node.getAttribute('data-canvas-node-id');
    return page.locator(`[data-canvas-node-id="${id}"]`);
  };
  const connect = async (source: typeof surface, target: typeof surface) => {
    const output = source.locator('[data-node-port-type="output"]');
    const input = target.locator('[data-node-port-type="input"]');
    await output.click();
    await expect(output).toHaveAttribute('data-node-port-active', '1');
    await input.click();
    await expect(output).toHaveAttribute('data-node-port-active', '0');
  };
  const imageNode = await createNode({ x: 170, y: 150 }, '图片输入');
  await imageNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(
    imageNode.locator('img[alt="overlay-image.png"]'),
  ).toBeVisible({ timeout: 15_000 });
  const audioNode = await createNode({ x: 170, y: 500 }, '音频输入');
  await audioNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-tone.wav',
  );
  await expect(audioNode.locator('audio')).toBeVisible({ timeout: 15_000 });
  const videoNode = await createNode({ x: 720, y: 240 }, '视频生成');
  await connect(imageNode, videoNode);
  await connect(audioNode, videoNode);
  await videoNode.click();
  await videoNode.locator('[data-generation-model-trigger="video-gen"]').click();
  const menu = videoNode.locator('[data-generation-model-menu="video"]');
  await menu.locator('[data-generation-provider="Kuaishou"]').click();
  await menu.locator('[data-generation-model="可灵 3.0 Omni"]').click();
  await videoNode.locator('[data-generation-control="video-advanced"]').click();
  await expect(
    videoNode.locator('[data-video-reference-group="image"]'),
  ).toHaveAttribute('data-video-reference-limit', '7');
  await expect(
    videoNode.locator('[data-video-reference-group="audio"]'),
  ).toHaveCount(0);
  await expect(
    videoNode.locator('[data-video-reference-unsupported="audio"]'),
  ).toContainText('当前模型不支持音频参考');
});

test('matches the reference video and audio generation docks', async ({
  page,
}) => {
  const rectFor = async (label: string) => {
    await page.evaluate(() => {
      const surface =
        document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (!surface) throw new Error('Canvas surface was not rendered');
      const bounds = surface.getBoundingClientRect();
      surface.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: bounds.x + 650,
          clientY: bounds.y + 330,
        }),
      );
    });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const metrics = await node.evaluate((element) => {
      const bounds = (target: Element | null | undefined) => {
        if (!target) return null;
        const rect = target.getBoundingClientRect();
        return {
          x: Math.round(rect.x * 100) / 100,
          y: Math.round(rect.y * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
        };
      };
      const buttons = Array.from(element.querySelectorAll('button'));
      const buttonWithText = (text: string) =>
        buttons.find((button) => button.textContent?.trim() === text);
      const emptyVideoLabel = Array.from(element.querySelectorAll('span')).find(
        (label) => label.textContent?.trim() === 'NO VIDEO',
      );
      return {
        node: bounds(element),
        body: bounds(
          element.querySelector('[data-canvas-node-body]'),
        ),
        dock: bounds(
          element.querySelector('[data-canvas-node-prompt-dock]'),
        ),
        metadata: bounds(
          element.querySelector('[data-canvas-node-audio-metadata]'),
        ),
        promptArea: bounds(
          element.querySelector('[data-canvas-node-prompt-area]'),
        ),
        editor: bounds(
          element.querySelector('[data-editor-variant="node"]'),
        ),
        footer: bounds(
          element.querySelector('[data-canvas-node-dock-footer]'),
        ),
        model: bounds(buttonWithText(
          element.textContent?.includes('Seedance 1.5 Pro')
            ? 'Seedance 1.5 Pro'
            : 'Suno',
        )),
        duration: bounds(buttonWithText('5s')),
        ratio: bounds(buttonWithText('16:9')),
        resolution: bounds(buttonWithText('1080P')),
        version: bounds(buttonWithText('版本 5.5')),
        custom: bounds(buttonWithText('Custom 自定义')),
        gen: bounds(buttonWithText('GEN')),
        emptyVideoLabel: emptyVideoLabel
          ? {
              ...bounds(emptyVideoLabel),
              color: getComputedStyle(emptyVideoLabel).color,
              fontSize: getComputedStyle(emptyVideoLabel).fontSize,
              letterSpacing: getComputedStyle(emptyVideoLabel).letterSpacing,
            }
          : null,
      };
    });
    await page.locator('[data-canvas-surface]').click({
      position: { x: 100, y: 100 },
    });
    return metrics;
  };

  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const video = await rectFor('视频生成');
  expect(video.node).toEqual({ x: 818, y: 362, width: 420, height: 280 });
  expect(video.body).toEqual({ x: 818, y: 362, width: 420, height: 280 });
  expect(video.dock).toEqual({ x: 718, y: 658, width: 620, height: 148 });
  expect(video.promptArea).toEqual({
    x: 718,
    y: 658,
    width: 620,
    height: 104,
  });
  expect(video.editor).toEqual({
    x: 730,
    y: 670,
    width: 596,
    height: 80,
  });
  expect(video.footer).toEqual({
    x: 718,
    y: 762,
    width: 620,
    height: 44,
  });
  expect(video.model).toEqual({
    x: 730,
    y: 772.25,
    width: 160.16,
    height: 24.5,
  });
  expect(video.duration?.x).toBe(907.16);
  expect(video.ratio?.x).toBe(991.5);
  expect(video.resolution?.x).toBe(1086.55);
  expect(video.gen).toEqual({ x: 1260.64, y: 771, width: 65.36, height: 27 });
  expect(video.emptyVideoLabel).toEqual({
    x: 994.22,
    y: 514,
    width: 67.56,
    height: 16,
    color: 'rgb(75, 85, 99)',
    fontSize: '12px',
    letterSpacing: '1.2px',
  });

  const surface = page.locator('[data-canvas-surface]');
  const surfaceBounds = await surface.boundingBox();
  if (!surfaceBounds) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surfaceBounds.x + 650, surfaceBounds.y + 330);
  await page.getByText('视频生成', { exact: true }).last().click();
  const videoActionNode = page.locator('[data-canvas-node-id]').last();
  await expect(videoActionNode).toBeVisible();
  const videoActionDock = videoActionNode.locator(
    '[data-canvas-action-dock]',
  );
  await expect(videoActionDock).toHaveCSS('opacity', '0');
  await videoActionNode.hover();
  await expect(videoActionDock).toBeVisible();
  await expect(videoActionDock).toHaveCSS('opacity', '1');
  expect(await videoActionDock.boundingBox()).toMatchObject({
    x: 961,
    y: 316,
    width: 134,
    height: 38,
  });
  expect(
    await videoActionDock.locator('button').evaluateAll((buttons) =>
      buttons.map((button) => (button as HTMLButtonElement).title),
    ),
  ).toEqual([
    '视频画质增强',
    '启用工作流模式',
    '启用即梦模式',
    'Asset ID / 资产管理',
  ]);
  await videoActionDock.locator('button').first().click();
  await expect(page.getByText('请先连接一个视频输入节点。')).toBeVisible();

  const audio = await rectFor('音频生成');
  expect(audio.node).toEqual({ x: 818, y: 362, width: 420, height: 280 });
  expect(audio.dock).toEqual({ x: 788, y: 658, width: 480, height: 235 });
  expect(audio.metadata).toEqual({
    x: 789,
    y: 659,
    width: 478,
    height: 45,
  });
  expect(audio.promptArea).toEqual({
    x: 789,
    y: 704,
    width: 478,
    height: 144,
  });
  expect(audio.editor).toEqual({
    x: 801,
    y: 716,
    width: 454,
    height: 120,
  });
  expect(audio.footer).toEqual({
    x: 789,
    y: 848,
    width: 478,
    height: 44,
  });
  expect(audio.model).toEqual({
    x: 801,
    y: 858.25,
    width: 97.75,
    height: 24.5,
  });
  expect(audio.version).toEqual({
    x: 906.75,
    y: 858.25,
    width: 91.47,
    height: 24.5,
  });
  expect(audio.custom).toEqual({
    x: 1006.22,
    y: 858.25,
    width: 126.95,
    height: 24.5,
  });
  expect(audio.gen).toEqual({
    x: 1187.64,
    y: 857,
    width: 67.36,
    height: 27,
  });
});

test('persists audio title and style metadata across reloads', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=audio-metadata-e2e');
  const surface = page.locator('[data-canvas-surface]');
  await expect(surface).toBeVisible({ timeout: 30_000 });
  await surface.dblclick({ position: { x: 650, y: 330 } });
  await page.getByText('音频生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]').last();
  const nodeId = await node.getAttribute('data-canvas-node-id');
  expect(nodeId).toBeTruthy();
  await node.locator('[data-suno-version-button]').click();
  const versionMenu = node.locator('[data-suno-version-menu="1"]');
  await expect(versionMenu).toContainText('Suno 4.5');
  await expect(versionMenu).toContainText('Suno 5');
  await expect(versionMenu).toContainText('Suno 5.5');
  await versionMenu.getByRole('button', { name: 'Suno 5', exact: true }).click();
  await expect(node.locator('[data-suno-version-button]')).toContainText(
    '版本 5',
  );
  await node.locator('[data-suno-mode-button]').click();
  const modeMenu = node.locator('[data-suno-mode-menu="1"]');
  await expect(modeMenu).toContainText('Single 简单模式');
  await expect(modeMenu).toContainText('Custom 自定义');
  await modeMenu
    .getByRole('button', { name: 'Single 简单模式', exact: true })
    .click();
  await expect(node.locator('[data-suno-mode-button]')).toContainText(
    'Single 简单模式',
  );
  await node.getByLabel('歌曲标题').fill('夜航');
  await node.getByLabel('歌曲风格').fill('dream pop, female vocals');

  await expect
    .poll(async () => {
      return page.evaluate(async (targetNodeId) => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-canvas', 1);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const record = await new Promise<{
          workspace?: {
            documents?: Array<{
              nodes?: Array<{
                id?: string;
                generation?: {
                  audioTitle?: string;
                  audioStyle?: string;
                  audioVersion?: string;
                  audioMode?: string;
                };
              }>;
            }>;
          };
        } | undefined>((resolve, reject) => {
          const request = database
            .transaction('workspaces', 'readonly')
            .objectStore('workspaces')
            .get('default');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        database.close();
        const storedNode = record?.workspace?.documents
          ?.flatMap((document) => document.nodes ?? [])
          .find((candidate) => candidate.id === targetNodeId);
        return {
          title: storedNode?.generation?.audioTitle,
          style: storedNode?.generation?.audioStyle,
          version: storedNode?.generation?.audioVersion,
          mode: storedNode?.generation?.audioMode,
        };
      }, nodeId);
    })
    .toEqual({
      title: '夜航',
      style: 'dream pop, female vocals',
      version: '5',
      mode: 'single',
    });

  await page.reload();
  await expect(surface).toBeVisible({ timeout: 30_000 });
  const restoredNode = page.locator(
    `[data-canvas-node-id="${nodeId}"]`,
  );
  await restoredNode.click();
  await expect(restoredNode.getByLabel('歌曲标题')).toHaveValue('夜航');
  await expect(restoredNode.getByLabel('歌曲风格')).toHaveValue(
    'dream pop, female vocals',
  );
  await expect(
    restoredNode.locator('[data-suno-version-button]'),
  ).toContainText('版本 5');
  await expect(restoredNode.locator('[data-suno-mode-button]')).toContainText(
    'Single 简单模式',
  );
  await restoredNode
    .locator('[data-generation-model-trigger="audio-gen"]')
    .click();
  const audioModelMenu = restoredNode.locator(
    '[data-generation-model-menu="audio"]',
  );
  await expect(
    audioModelMenu.locator('[data-generation-provider="Suno"]'),
  ).toContainText('Suno');
  await audioModelMenu
    .locator('[data-generation-provider="MiniMax"]')
    .click();
  await audioModelMenu
    .locator('[data-generation-model="MiniMax Speech"]')
    .click();
  await expect(
    restoredNode.locator('[data-generation-model-trigger="audio-gen"]'),
  ).toContainText('MiniMax Speech');
  await expect(restoredNode.locator('[data-suno-version-button]')).toHaveCount(
    0,
  );
  await expect(restoredNode.locator('[data-suno-mode-button]')).toHaveCount(0);
  await expect(
    restoredNode.locator('[data-canvas-node-audio-metadata="1"]'),
  ).toHaveCount(0);
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-version"]'),
  ).toContainText('2.8');
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-quality"]'),
  ).toContainText('HD');
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-emotion"]'),
  ).toContainText('默认');
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-voice"]'),
  ).toContainText('青涩青年');
  await expect(
    restoredNode.locator('[data-audio-provider-control="parameters"]'),
  ).toBeVisible();
  await restoredNode
    .locator('[data-audio-provider-control="minimax-quality"]')
    .click();
  await restoredNode
    .locator('[data-generation-option="Standard"]')
    .click();
  await restoredNode
    .locator('[data-audio-provider-control="minimax-emotion"]')
    .click();
  await restoredNode
    .locator('[data-generation-option="悲伤"]')
    .click();
  await restoredNode
    .locator('[data-audio-provider-control="minimax-voice"]')
    .click();
  await restoredNode
    .locator('[data-generation-option="female-shaonv"]')
    .click();
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-quality"]'),
  ).toContainText('Standard');
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-emotion"]'),
  ).toContainText('悲伤');
  await expect(
    restoredNode.locator('[data-audio-provider-control="minimax-voice"]'),
  ).toContainText('少女音色');
});

test('matches the reference 3D node and stage empty states', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const create = async (label: string) => {
    await page.evaluate(() => {
      const surface =
        document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (!surface) throw new Error('Canvas surface was not rendered');
      const bounds = surface.getBoundingClientRect();
      surface.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: bounds.x + 650,
          clientY: bounds.y + 330,
        }),
      );
    });
    await page.getByText(label, { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    return node;
  };
  const threeD = await create('3D生成');
  const metrics = await threeD.evaluate((element) => {
    const bounds = (target: Element | null | undefined) => {
      if (!target) return null;
      const rect = target.getBoundingClientRect();
      return {
        x: Math.round(rect.x * 100) / 100,
        y: Math.round(rect.y * 100) / 100,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
      };
    };
    const buttons = Array.from(element.querySelectorAll('button'));
    const buttonWithText = (text: string) =>
      buttons.find((button) => button.textContent?.trim() === text);
    return {
      node: bounds(element),
      dock: bounds(
        element.querySelector('[data-canvas-node-prompt-dock]'),
      ),
      promptArea: bounds(
        element.querySelector('[data-canvas-node-prompt-area]'),
      ),
      editor: bounds(
        element.querySelector('[data-editor-variant="node"]'),
      ),
      footer: bounds(
        element.querySelector('[data-canvas-node-dock-footer]'),
      ),
      model: bounds(
        buttons.find((button) =>
          button.textContent?.includes('Seed 3D 2.0'),
        ),
      ),
      format: bounds(buttonWithText('GLB')),
      mesh: bounds(buttonWithText('中面数')),
      gen: bounds(buttonWithText('GEN')),
    };
  });
  await expect(threeD.getByText('No 3D Model', { exact: true })).toBeVisible();
  expect(metrics.node).toEqual({ x: 818, y: 362, width: 420, height: 280 });
  expect(metrics.dock).toEqual({ x: 718, y: 658, width: 620, height: 228 });
  expect(metrics.promptArea).toEqual({
    x: 718,
    y: 658,
    width: 620,
    height: 184,
  });
  expect(metrics.editor).toEqual({
    x: 730,
    y: 670,
    width: 596,
    height: 160,
  });
  expect(metrics.footer).toEqual({
    x: 718,
    y: 842,
    width: 620,
    height: 44,
  });
  expect(metrics.model).toEqual({
    x: 730,
    y: 852.25,
    width: 126.52,
    height: 24.5,
  });
  expect(metrics.format?.x).toBe(873.52);
  expect(metrics.mesh?.x).toBe(966.95);
  expect(metrics.gen).toEqual({
    x: 1258.64,
    y: 851,
    width: 67.36,
    height: 27,
  });
  await threeD.locator('[data-generation-model-trigger="3d-gen"]').click();
  await threeD
    .locator('[data-generation-provider="影眸科技"]')
    .click();
  await threeD
    .locator('[data-generation-model="Hyper3d Gen2"]')
    .click();
  await expect(
    threeD.locator('[data-generation-control="3d-parameters"]'),
  ).toBeVisible();
  await expect(
    threeD.locator('[data-generation-control="3d-format"]'),
  ).toContainText('GLB');
  await threeD.locator('[data-generation-model-trigger="3d-gen"]').click();
  await threeD
    .locator('[data-generation-provider="Tripo"]')
    .click();
  await threeD
    .locator('[data-generation-model="Tripo H3.1"]')
    .click();
  await expect(
    threeD.locator('[data-generation-control="tripo-settings"]'),
  ).toBeVisible();
  await expect(
    threeD.locator('[data-generation-control="3d-format"]'),
  ).toHaveCount(0);
  await expect(
    threeD.locator('[data-generation-control="3d-mesh"]'),
  ).toHaveCount(0);
  await threeD.locator('[data-generation-control="tripo-settings"]').click();
  const tripoSettings = threeD.getByRole('dialog', {
    name: 'Tripo 生成与后处理设置',
  });
  await expect(tripoSettings).toBeVisible();
  expect(await tripoSettings.evaluate((element) => {
    const trigger = element.parentElement?.querySelector(
      '[data-generation-control="tripo-settings"]',
    );
    if (!trigger) throw new Error('Tripo settings trigger is missing');
    const panelBounds = element.getBoundingClientRect();
    const triggerBounds = trigger.getBoundingClientRect();
    return {
      width: panelBounds.width,
      height: panelBounds.height,
      rightOffset: panelBounds.right - triggerBounds.right,
      topOffset: panelBounds.top - triggerBounds.bottom,
    };
  })).toEqual({
    width: 420,
    height: 514.5,
    rightOffset: 0,
    topOffset: 8,
  });
  await tripoSettings.getByLabel('生成模式').selectOption('text');
  await tripoSettings
    .getByLabel('负向提示词')
    .fill('avoid disconnected parts');
  await tripoSettings.getByLabel('模型种子').fill('42');
  await tripoSettings.getByLabel('可编辑分件').check();
  await expect(tripoSettings.getByLabel('生成贴图')).toBeDisabled();
  await expect(tripoSettings.getByLabel('生成贴图')).not.toBeChecked();
  await expect(tripoSettings.getByLabel('PBR 材质')).toBeDisabled();
  await expect(tripoSettings.getByLabel('PBR 材质')).not.toBeChecked();
  await tripoSettings
    .getByRole('button', { name: '模型后处理', exact: true })
    .click();
  await expect(tripoSettings.getByLabel('后处理功能')).toHaveValue('texture');
  await expect(
    tripoSettings.locator('[data-tripo-post-process="texture"]'),
  ).toBeDisabled();
  await expect(
    tripoSettings.locator('[data-tripo-post-process="texture"]'),
  ).toHaveAttribute('title', '请先完成一次 Tripo 模型生成');
  await expect(
    tripoSettings.getByText(/^执行生成贴图$/),
  ).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  const restoredThreeD = page.locator('[data-canvas-node-id]').last();
  await expect(restoredThreeD).toBeVisible();
  await restoredThreeD.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await restoredThreeD
    .locator('[data-generation-control="tripo-settings"]')
    .click();
  const restoredTripoSettings = restoredThreeD.getByRole('dialog', {
    name: 'Tripo 生成与后处理设置',
  });
  await expect(restoredTripoSettings.getByLabel('后处理功能')).toHaveValue(
    'texture',
  );
  await restoredTripoSettings
    .getByRole('button', { name: '生成参数', exact: true })
    .click();
  await expect(restoredTripoSettings.getByLabel('生成模式')).toHaveValue('text');
  await expect(restoredTripoSettings.getByLabel('负向提示词')).toHaveValue(
    'avoid disconnected parts',
  );
  await expect(restoredTripoSettings.getByLabel('模型种子')).toHaveValue('42');
  await expect(restoredTripoSettings.getByLabel('可编辑分件')).toBeChecked();
  await restoredTripoSettings
    .getByRole('button', { name: '模型后处理', exact: true })
    .click();
  await page.locator('[data-canvas-surface]').click({
    position: { x: 100, y: 100 },
  });
  const stage = await create('导演台');
  await expect(
    stage.getByText('点击打开,编排 3D 场景', { exact: true }),
  ).toBeVisible();
  expect(await stage.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return [bounds.width, bounds.height];
  })).toEqual([420, 280]);
});

test('matches the reference full-screen stage editor shell', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 560, surface.y + 310);
  await page.getByRole('button', { name: '导演台', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await node.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await node
    .getByRole('button', { name: '打开导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());

  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  const shell = await editor.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    const sidebar = element.querySelector('aside')?.getBoundingClientRect();
    const close = element.querySelector<HTMLButtonElement>(
      'button[aria-label="关闭导演台"]',
    )?.getBoundingClientRect();
    return {
      editor: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      },
      sidebar: sidebar
        ? { x: sidebar.x, width: sidebar.width, height: sidebar.height }
        : null,
      close: close ? { x: close.x, y: close.y, width: close.width } : null,
      text: element.textContent,
      toolButtons: Array.from(
        element.querySelectorAll<HTMLButtonElement>('button[title]'),
      ).map((button) => button.title),
    };
  });
  expect(shell.editor).toEqual({
    x: 0,
    y: 0,
    width: 1440,
    height: 900,
  });
  expect(shell.sidebar?.x).toBe(1120);
  expect(shell.sidebar?.width).toBe(320);
  expect(shell.sidebar?.height).toBe(722);
  expect(shell.close).toEqual({
    x: 1074,
    y: 12,
    width: 32,
  });
  expect(shell.text).toContain('空导演台场景');
  expect(shell.text).toContain('场景大纲');
  expect(shell.text).toContain('导演台资产');
  expect(shell.text).toContain('0 资产');
  expect(shell.toolButtons).toEqual(
    expect.arrayContaining([
      '选择模式',
      '移动 gizmo',
      '旋转 gizmo',
      '缩放 gizmo',
      '隐藏地面网格',
      '截取缩略图',
    ]),
  );
  await editor
    .getByLabel('上传导演台图片背景')
    .setInputFiles(
      '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
    );
  await expect(
    editor.locator('[data-stage-background-image="1"]'),
  ).toBeVisible();
  await expect(
    editor.locator('[data-stage-background-controls="1"]'),
  ).toBeVisible();
  await editor
    .getByLabel('导演台背景图适配方式')
    .selectOption('contain');
  const setStageBackgroundRange = async (
    label: string,
    value: string,
  ) => {
    await editor.getByLabel(label).evaluate((element, nextValue) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, nextValue);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  };
  await setStageBackgroundRange('导演台背景缩放', '1.3');
  await setStageBackgroundRange('导演台背景水平移动', '12');
  await setStageBackgroundRange('导演台背景垂直移动', '-8');

  await page.getByRole('button', { name: '添加机位' }).click();
  const cameraName = page.getByLabel('机位名称');
  await expect(cameraName).toBeVisible();
  await cameraName.fill('主镜头');
  await page.getByLabel('机位位置 x').fill('1.5');
  await page.getByLabel('机位目标 y').fill('0.8');
  await page.getByLabel('机位 FOV').fill('58');
  await page.getByRole('button', { name: '激活机位' }).click();
  await page.getByRole('button', { name: '关闭导演台' }).click();
  await expect(editor).toHaveCount(0);

  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await expect(
    editor.locator('[data-stage-background-image="1"]'),
  ).toBeVisible();
  await expect(editor.getByLabel('导演台背景图适配方式')).toHaveValue(
    'contain',
  );
  await expect(editor.getByLabel('导演台背景缩放')).toHaveValue('1.3');
  await expect(editor.getByLabel('导演台背景水平移动')).toHaveValue('12');
  await expect(editor.getByLabel('导演台背景垂直移动')).toHaveValue('-8');
  const cameraOutlinerItem = editor.getByRole('button', {
    name: '主镜头',
    exact: true,
  });
  await expect(cameraOutlinerItem).toBeVisible();
  await cameraOutlinerItem.click();
  await expect(page.getByLabel('机位名称')).toHaveValue('主镜头');
  await expect(page.getByLabel('机位位置 x')).toHaveValue('1.5');
  await expect(page.getByLabel('机位目标 y')).toHaveValue('0.8');
  await expect(page.getByLabel('机位 FOV')).toHaveValue('58');
  await expect(editor.getByText(/主镜头 · 活动/)).toBeVisible();

  await editor
    .getByRole('button', { name: '相机时间线', exact: true })
    .click();
  await editor.getByRole('button', { name: '添加相机关键帧' }).click();
  const timeline = page.locator('[data-stage-camera-timeline]');
  const timelineBounds = await timeline.boundingBox();
  if (!timelineBounds) throw new Error('Camera timeline disappeared');
  await page.mouse.click(
    timelineBounds.x + timelineBounds.width * 0.6,
    timelineBounds.y + timelineBounds.height / 2,
  );
  await page.getByLabel('机位位置 x').fill('3.5');
  await page.getByLabel('机位 FOV').fill('70');
  await editor.getByRole('button', { name: '添加相机关键帧' }).click();
  await expect(
    editor.getByRole('button', { name: /相机关键帧 .* 秒/ }),
  ).toHaveCount(2);
  await editor
    .getByRole('button', { name: /相机关键帧 0\.00 秒/ })
    .click();
  await expect(editor).toHaveAttribute('data-stage-preview-x', '1.500');
  await expect(editor).toHaveAttribute('data-stage-preview-fov', '58.00');
  await editor.getByRole('button', { name: '播放相机时间线' }).click();
  await expect(
    editor.getByRole('button', { name: '暂停相机时间线' }),
  ).toBeVisible();
  await page.waitForTimeout(120);
  await editor
    .getByRole('button', { name: '暂停相机时间线' })
    .evaluate((button) => (button as HTMLButtonElement).click());

  await page.getByRole('button', { name: '关闭导演台' }).click();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await editor
    .getByRole('button', { name: '相机时间线', exact: true })
    .click();
  await expect(
    editor.getByRole('button', { name: /相机关键帧 .* 秒/ }),
  ).toHaveCount(2);

  await page.getByRole('button', { name: '隐藏地面网格' }).click();
  await expect(
    page.getByRole('button', { name: '显示地面网格' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
});

test('adds a Stage mannequin with persisted color, pose, and custom preset', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 560, surface.y + 310);
  await page.getByRole('button', { name: '导演台', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await node.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await node.hover();
  await page.waitForTimeout(250);
  await node.getByRole('button', { name: '打开导演台' }).click();

  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: '添加角色' }).click();
  await expect(
    editor.getByRole('button', { name: '小白人 1', exact: true }).first(),
  ).toBeVisible();
  await expect(
    editor.locator('[data-stage-mannequin-controls="1"]'),
  ).toBeVisible({ timeout: 30_000 });
  await editor.getByRole('button', { name: '进入姿态模式' }).click();
  await expect(editor).toHaveAttribute('data-stage-pose-mode', 'true');
  await expect(editor).toHaveAttribute('data-stage-gizmo', 'rotate');
  await expect(editor.locator('[data-stage-pose-status="1"]')).toBeVisible();
  await editor
    .getByLabel('骨骼', { exact: true })
    .selectOption({ label: 'mixamorigRightArm' });
  await expect(editor).toHaveAttribute(
    'data-stage-pose-bone',
    'mixamorigRightArm',
  );
  await page.keyboard.press('Escape');
  await expect(editor).toHaveAttribute('data-stage-pose-mode', 'false');
  await expect(editor).toBeVisible();

  await editor.getByRole('button', { name: '设置角色颜色 薄荷' }).click();
  const stageCanvas = page.locator('[data-stage-canvas]');
  await expect(stageCanvas).toHaveAttribute('data-stage-mannequin-applied', '1');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-mannequin-colors',
    /:#34d399$/,
  );
  await expect(
    editor.getByRole('button', { name: '设置角色颜色 薄荷' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await editor.getByRole('button', { name: '应用姿势 挥手' }).click();
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-mannequin-poses',
    /:wave$/,
  );
  await expect(
    editor.getByRole('button', { name: '应用姿势 挥手' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await editor
    .getByRole('button', { name: '保存当前姿势为自定义预设' })
    .click();
  const presetName = editor.getByLabel('自定义姿势名称');
  await expect(presetName).toBeVisible();
  await presetName.fill('Kickoff Pose');
  await presetName.press('Enter');
  await expect(
    editor.getByRole('button', { name: '应用姿势 Kickoff Pose' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    editor.locator('button[aria-label="删除姿势预设 Kickoff Pose"]'),
  ).toHaveCount(1);

  await editor
    .getByRole('button', { name: '复制对象 小白人 1', exact: true })
    .click();
  const duplicate = editor.getByRole('button', {
    name: '小白人 1 副本',
    exact: true,
  }).first();
  await expect(duplicate).toBeVisible();
  await expect(editor.getByText('2 项', { exact: true })).toBeVisible();
  await duplicate.click();
  await editor
    .getByRole('button', { name: '删除对象 小白人 1 副本', exact: true })
    .click();
  await expect(duplicate).toHaveCount(0);
  await expect(editor.getByText('1 项', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '关闭导演台' }).click();
  await expect(node.getByText('1 个场景对象', { exact: true })).toBeVisible();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await editor
    .getByRole('button', { name: '小白人 1', exact: true })
    .first()
    .click();
  await expect(
    editor.getByRole('button', { name: '设置角色颜色 薄荷' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    editor.getByRole('button', { name: '应用姿势 Kickoff Pose' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('persists Stage camera optics, Main camera, first-person binding, and gizmo space', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 560, surface.y + 310);
  await page.getByRole('button', { name: '导演台', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();

  const editor = page.locator('[data-stage-editor]');
  const stageCanvas = page.locator('[data-stage-canvas]');
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: '添加角色' }).click();
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-mannequin-applied',
    '1',
  );
  await editor.getByRole('button', { name: '添加机位' }).click();
  await editor
    .getByRole('button', { name: '设为 Main 相机 机位 1' })
    .click();
  await expect(
    editor.getByRole('button', { name: '取消 Main 相机 机位 1' }),
  ).toBeVisible();
  await expect(editor.getByText('Main', { exact: true })).toBeVisible();
  const mainCameraPip = editor.locator('[data-stage-main-camera-pip="1"]');
  const mainCameraCanvas = mainCameraPip.locator(
    '[data-stage-main-camera-canvas="1"]',
  );
  await expect(mainCameraPip).toBeVisible();
  await expect(mainCameraCanvas).toBeVisible();
  await page.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-stage-main-camera-canvas="1"]',
    );
    return Boolean(canvas && canvas.toDataURL('image/png').length > 5000);
  });
  await editor
    .getByRole('button', { name: '隐藏 Main 相机画中画' })
    .click();
  await expect(mainCameraPip).toBeHidden();
  await editor
    .getByRole('button', { name: '显示 Main 相机画中画' })
    .click();
  await expect(mainCameraPip).toBeVisible();

  await editor.getByLabel('机位 FOV').fill('60');
  const focalLengthAfterFov = Number(
    await editor.getByLabel('机位焦距').inputValue(),
  );
  expect(focalLengthAfterFov).toBeGreaterThan(25.5);
  expect(focalLengthAfterFov).toBeLessThan(26.5);
  await editor.getByLabel('机位焦距').fill('50');
  const fovAfterFocalLength = Number(
    await editor.getByLabel('机位 FOV').inputValue(),
  );
  expect(fovAfterFocalLength).toBeGreaterThan(33);
  expect(fovAfterFocalLength).toBeLessThan(34);
  await editor.getByLabel('机位画幅比例').selectOption('4:3');
  await editor.getByRole('button', { name: '机位分辨率 1080×1920' }).click();
  await expect(
    editor.getByRole('button', { name: '机位分辨率 1080×1920' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByLabel('机位分辨率宽')).toHaveValue('1080');
  await expect(editor.getByLabel('机位分辨率高')).toHaveValue('1920');
  await editor.getByLabel('切换场景相机标签').check();
  await editor.getByLabel('机位名称 偏移Y').fill('0.25');
  await editor.getByLabel('机位名称 缩放').fill('1.2');
  await editor.getByLabel('机位名称 透明度').fill('0.8');
  await editor
    .getByLabel('机位第一人称绑定')
    .selectOption({ label: '小白人 1' });
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-camera-first-person',
    /^mannequin-/,
  );
  await expect(editor.getByText('1st', { exact: true })).toBeVisible();

  await editor
    .getByRole('button', { name: '小白人 1', exact: true })
    .first()
    .click();
  await editor.getByRole('button', { name: '移动 gizmo' }).click();
  await expect(
    editor.getByRole('button', { name: '切换世界/局部坐标系' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await editor
    .getByRole('button', { name: '切换世界/局部坐标系' })
    .click();
  await expect(
    editor.getByRole('button', { name: '切换世界/局部坐标系' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(stageCanvas).toHaveAttribute('data-stage-gizmo-space', 'local');
  await page.keyboard.press('v');
  await expect(
    editor.getByRole('button', { name: '切换世界/局部坐标系' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(stageCanvas).toHaveAttribute('data-stage-gizmo-space', 'world');
  await page.keyboard.press('v');
  await expect(
    editor.getByRole('button', { name: '切换世界/局部坐标系' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(editor).toHaveAttribute('data-stage-gizmo', 'rotate');

  await page.getByRole('button', { name: '关闭导演台' }).click();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await editor
    .getByRole('button', { name: /机位 1/ })
    .first()
    .click();
  await expect(editor.getByLabel('机位焦距')).toHaveValue('50');
  await expect(editor.getByLabel('机位画幅比例')).toHaveValue('4:3');
  await expect(editor.getByLabel('机位分辨率宽')).toHaveValue('1080');
  await expect(editor.getByLabel('机位分辨率高')).toHaveValue('1920');
  await expect(editor.getByLabel('切换场景相机标签')).toBeChecked();
  await expect(editor.getByLabel('机位名称 偏移Y')).toHaveValue('0.25');
  await expect(editor.getByLabel('机位第一人称绑定')).toHaveValue(
    /mannequin-/,
  );
  await expect(
    editor.getByRole('button', { name: '取消 Main 相机 机位 1' }),
  ).toBeVisible();
  await editor
    .getByRole('button', { name: '小白人 1', exact: true })
    .first()
    .click();
  await editor.getByRole('button', { name: '移动 gizmo' }).click();
  await expect(
    editor.getByRole('button', { name: '切换世界/局部坐标系' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('persists Stage camera hierarchy and exports a preset camera to the canvas', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 560, surface.y + 310);
  await page.getByRole('button', { name: '导演台', exact: true }).click();
  const stageNode = page.locator('[data-canvas-node-id]').first();
  await stageNode.click();
  await stageNode.getByRole('button', { name: '打开导演台' }).click();

  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: '添加角色' }).click();
  await expect(
    page.locator('[data-stage-canvas]'),
  ).toHaveAttribute('data-stage-mannequin-applied', '1');
  await editor.getByRole('button', { name: '添加机位' }).click();
  await editor.getByLabel('机位名称').fill('主机位');
  await editor.getByRole('button', { name: '添加机位' }).click();
  await editor.getByLabel('机位名称').fill('子机位');
  await editor.getByLabel('父机位').selectOption({ label: '主机位' });
  await editor.getByLabel('机位位置 x').fill('1');
  await editor.getByLabel('机位位置 y').fill('0.5');
  await editor.getByLabel('机位位置 z').fill('0.25');
  await editor.getByRole('button', { name: '激活机位' }).click();

  await editor.getByRole('button', { name: '预设机位', exact: true }).click();
  await expect(
    editor.getByRole('button', { name: '选择预设机位 子机位' }),
  ).toBeVisible();
  await editor.getByRole('button', { name: '导出当前机位' }).click();
  await expect(
    page.getByText('已导出机位「子机位」并创建图片节点。'),
  ).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: '关闭导演台' }).click();
  await expect(page.locator('[data-canvas-node-id]')).toHaveCount(2);
  await expect(page.getByText(/机位 子机位/)).toBeVisible();
  await stageNode.click();
  await stageNode.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await editor
    .getByRole('button', { name: /子机位/ })
    .first()
    .click();
  await expect(editor.getByLabel('父机位')).toHaveValue(/camera-/);
  await expect(editor.getByLabel('机位位置 x')).toHaveValue('1');
  await expect(editor.getByLabel('机位位置 y')).toHaveValue('0.5');
  await expect(editor.getByLabel('机位位置 z')).toHaveValue('0.25');
});

test('reparents Stage objects through the outliner and restores hierarchy state', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 560, surface.y + 310);
  await page.getByRole('button', { name: '导演台', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();

  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  await editor.getByRole('button', { name: '添加角色' }).click();
  await editor.getByRole('button', { name: '添加角色' }).click();
  await expect(
    page.locator('[data-stage-canvas]'),
  ).toHaveAttribute('data-stage-mannequin-applied', '2', {
    timeout: 30_000,
  });
  const firstObject = editor
    .locator('[data-stage-object-parent-target]')
    .filter({ hasText: '小白人 1' })
    .first();
  const secondObject = editor
    .locator('[data-stage-object-parent-target]')
    .filter({ hasText: '小白人 2' })
    .first();
  const parentId = await firstObject.getAttribute(
    'data-stage-object-parent-target',
  );
  const secondId = await secondObject.getAttribute(
    'data-stage-object-parent-target',
  );
  if (!parentId) throw new Error('Parent Stage object ID is missing');
  if (!secondId) throw new Error('Child Stage object ID is missing');
  const stableSecondObject = editor.locator(
    `[data-stage-object-parent-target="${secondId}"]`,
  );
  await secondObject.dragTo(firstObject);
  await secondObject
    .getByRole('button', { name: '小白人 2', exact: true })
    .click();
  await expect(editor.getByLabel('对象父级')).toHaveValue(parentId);
  await expect(secondObject).toHaveAttribute(
    'style',
    /padding-left:\s*16px/,
  );
  await editor.getByLabel('模型变换 x').fill('1');
  await editor.getByLabel('模型变换 y').fill('0.5');
  await editor.getByLabel('模型变换 z').fill('0.25');
  await secondObject
    .getByRole('button', { name: '小白人 2', exact: true })
    .click();
  await page.keyboard.press('F2');
  const objectNameEditor = editor.getByLabel('对象名称');
  await expect(objectNameEditor).toBeVisible();
  await objectNameEditor.fill('角色B');
  await objectNameEditor.press('Enter');
  await expect(
    stableSecondObject.getByRole('button', { name: '角色B', exact: true }),
  ).toBeVisible();
  await editor.getByRole('button', { name: '隐藏对象 角色B' }).click();
  await expect(
    editor.getByRole('button', { name: '显示对象 角色B' }),
  ).toBeVisible();
  await editor.getByRole('button', { name: '显示对象 角色B' }).click();
  await editor.getByRole('button', { name: '仅显示选中对象' }).click();
  await expect(
    editor.getByRole('button', { name: '显示对象 小白人 1' }),
  ).toBeVisible();
  await editor.getByRole('button', { name: '显示全部对象' }).click();

  await firstObject
    .getByRole('button', { name: '小白人 1', exact: true })
    .click();
  const parentOptions = await editor
    .getByLabel('对象父级')
    .locator('option')
    .allTextContents();
  expect(parentOptions).not.toContain('小白人 2');

  await page.getByRole('button', { name: '关闭导演台' }).click();
  await node.click();
  await node.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  const restoredSecond = editor
    .locator('[data-stage-object-parent-target]')
    .filter({ hasText: '角色B' })
    .first();
  await restoredSecond
    .getByRole('button', { name: '角色B', exact: true })
    .click();
  await expect(editor.getByLabel('对象父级')).toHaveValue(parentId);
  await expect(editor.getByLabel('模型变换 x')).toHaveValue('1');
  await expect(editor.getByLabel('模型变换 y')).toHaveValue('0.5');
  await expect(editor.getByLabel('模型变换 z')).toHaveValue('0.25');

  const restoredFirst = editor
    .locator('[data-stage-object-parent-target]')
    .filter({ hasText: '小白人 1' })
    .first();
  await restoredFirst
    .getByRole('button', { name: '小白人 1', exact: true })
    .click();
  await editor
    .getByRole('button', { name: '删除对象 小白人 1', exact: true })
    .click();
  await restoredSecond
    .getByRole('button', { name: '角色B', exact: true })
    .click();
  await expect(editor.getByLabel('对象父级')).toHaveValue('');
});

test('creates, drags, and restores a canvas node', async ({ page }) => {
  await seedResearchPro(page);
  await gotoForSpa(page, '/canvas?project=canvas-e2e');
  const result = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    let surface: HTMLElement | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (surface) break;
      await sleep(50);
    }
    if (!surface) throw new Error('Canvas surface was not rendered');

    const surfaceRect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: surfaceRect.x + 520,
        clientY: surfaceRect.y + 300,
      }),
    );
    await sleep(80);
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '文本生成',
    );
    if (!createButton) throw new Error('Node creation menu did not open');
    createButton.click();

    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (document.querySelector('[data-canvas-node-id]')) break;
      await sleep(30);
    }
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    const handle = document.querySelector<HTMLElement>(
      '[data-canvas-node-drag-handle]',
    );
    if (!node || !handle) throw new Error('Canvas node was not created');

    const relativeLeft = () =>
      node.getBoundingClientRect().x - surfaceRect.x;
    const before = relativeLeft();
    const handleRect = handle.getBoundingClientRect();
    handle.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        clientX: handleRect.x + 12,
        clientY: handleRect.y + 10,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        button: 0,
        buttons: 1,
        clientX: handleRect.x + 162,
        clientY: handleRect.y + 120,
      }),
    );
    await sleep(80);
    const midDrag = relativeLeft();
    window.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        button: 0,
        clientX: handleRect.x + 162,
        clientY: handleRect.y + 120,
      }),
    );
    await sleep(80);
    const afterDrag = relativeLeft();

    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        key: 'z',
        ctrlKey: true,
      }),
    );
    await sleep(80);
    const afterUndo = relativeLeft();
    const runButton = Array.from(node.querySelectorAll('button')).find(
      (button) => button.textContent?.trim().toLowerCase() === 'run',
    );
    if (!runButton) throw new Error('Canvas node run button was not rendered');
    const promptEditor = node.querySelector<HTMLElement>(
      '[contenteditable="true"][data-rich-editor="1"]',
    );
    if (promptEditor) {
      promptEditor.focus();
      document.execCommand('insertText', false, 'E2E text prompt');
      await sleep(120);
    }
    if (!runButton || runButton.disabled) {
      throw new Error('Canvas node run button remained disabled');
    }
    runButton?.click();
    let executionFinished = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const raw = localStorage.getItem('uw-next-generation-tasks');
        const tasks =
          JSON.parse(raw ?? '{}').state?.tasks ?? [];
        executionFinished = tasks.some(
          (task: { nodeType?: string; status?: string }) =>
            task.nodeType === 'text' && task.status === 'succeeded',
        );
      } catch {
        executionFinished = false;
      }
      if (executionFinished) break;
      await sleep(50);
    }
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'z' }),
    );
    await sleep(80);
    const collapsedHeight = Number.parseFloat(node.style.height);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'z' }),
    );
    await sleep(80);
    const restoredHeight = Number.parseFloat(node.style.height);
    await sleep(400);
    return {
      before,
      midDrag,
      afterDrag,
      afterUndo,
      executionFinished,
      executionText: node.textContent,
      collapsedHeight,
      restoredHeight,
      actionLabels: Array.from(node.querySelectorAll<HTMLButtonElement>('button[aria-label]'))
        .map((button) => button.getAttribute('aria-label'))
        .filter(Boolean),
    };
  });

  expect(result.midDrag).toBeGreaterThan(result.before + 100);
  expect(result.afterDrag).toBeGreaterThan(result.before + 100);
  expect(result.afterUndo).toBeLessThan(result.afterDrag - 80);
  expect(result.executionFinished).toBe(true);
  expect(result.collapsedHeight).toBeLessThanOrEqual(64);
  expect(result.restoredHeight).toBeGreaterThanOrEqual(140);
  expect(result.actionLabels).toEqual(
    expect.arrayContaining(['分镜拆分', '固定文本', 'Kling Elements']),
  );

  await page.reload();
  const restoredLeft = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const surface = document.querySelector<HTMLElement>(
        '[data-canvas-surface]',
      );
      const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
      if (node && surface) {
        return node.getBoundingClientRect().x - surface.getBoundingClientRect().x;
      }
      await sleep(50);
    }
    return null;
  });
  expect(restoredLeft).not.toBeNull();
  expect(Math.abs(restoredLeft! - result.afterUndo)).toBeLessThan(2);
});

test('migrates a legacy canvas document into IndexedDB', async ({
  context,
  page,
}) => {
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem('uw-legacy-seeded') === '1') return;
    window.sessionStorage.setItem('uw-legacy-seeded', '1');
    window.localStorage.setItem(
      'uw-next-canvas-document',
      JSON.stringify({
        id: 'legacy-canvas',
        name: 'Legacy Canvas',
        nodes: [
          {
            id: 'legacy-node',
            type: 'text',
            title: 'Legacy Node',
            x: 160,
            y: 120,
            width: 420,
            height: 280,
            prompt: 'legacy',
            content: 'legacy',
            model: 'GPT 5.5',
            status: 'idle',
            fixedText: false,
            createdAt: Date.now(),
          },
          {
            id: 'legacy-node-2',
            type: 'text',
            title: 'Legacy Node 2',
            x: 700,
            y: 120,
            width: 420,
            height: 280,
            prompt: 'legacy 2',
            content: 'legacy 2',
            model: 'GPT 5.5',
            status: 'idle',
            fixedText: false,
            createdAt: Date.now(),
          },
        ],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        updatedAt: Date.now(),
      }),
    );
    window.localStorage.setItem(
      'uw-next-automations-domain',
      JSON.stringify({
        state: {
          automations: [
            {
              id: 'legacy-migration-automation',
              title: '迁移保留自动化计划',
              type: 'once',
              expression: '3600',
              content: '验证画布迁移不会清空其他持久化域',
              enabled: true,
              createdAt: Date.now(),
            },
          ],
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas');
  await expect(
    page.locator('[data-canvas-node-id="legacy-node"]'),
  ).toHaveCount(1, { timeout: 30_000 });
  await page.evaluate(() => {
    window.localStorage.removeItem('uw-next-canvas-document');
  });
  await page.waitForTimeout(400);
  await page.reload();
  const persistedAutomationState = await page.evaluate(() =>
    window.localStorage.getItem('uw-next-automations-domain'),
  );
  expect(persistedAutomationState).toContain('迁移保留自动化计划');
  await expect(
    page.locator('[data-canvas-node-id="legacy-node"]'),
  ).toHaveCount(1, { timeout: 30_000 });

  const chatPanel = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    const selectAllNodes = async () => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>('[data-canvas-node-id]'),
      );
      nodes.forEach((node, index) => {
        const bounds = node.getBoundingClientRect();
        node.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: bounds.x + 24,
            clientY: bounds.y + 24,
            button: 0,
            buttons: 1,
            shiftKey: index > 0,
            pointerId: index + 1,
          }),
        );
        node.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            cancelable: true,
            clientX: bounds.x + 24,
            clientY: bounds.y + 24,
            button: 0,
            pointerId: index + 1,
          }),
        );
      });
      await sleep(80);
    };
    await selectAllNodes();
    await sleep(80);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'g', ctrlKey: true }),
    );
    await sleep(80);
    const groupCreated = document.body.textContent?.includes('节点组') === true;
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'z' }),
    );
    await sleep(80);
    const collapsed = !document.querySelector(
      '[data-canvas-node-id="legacy-node"]',
    );
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'z' }),
    );
    await sleep(80);
    await selectAllNodes();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'c' }),
    );
    await sleep(80);
    const commentCreated =
      document.querySelector('[data-comment-box-id]')?.textContent?.trim() ===
      '注释';
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 's' }),
    );
    await sleep(80);
    const splitMode =
      document
        .querySelector<HTMLElement>('[data-canvas-surface]')
        ?.getAttribute('data-canvas-split-mode') === 'true';
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        bubbles: true,
        key: 'e',
        shiftKey: true,
      }),
    );
    await sleep(80);
    const workflowMenu = document.body.textContent?.includes('工作流资产') === true;
    window.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }),
    );
    await sleep(80);
    const assetSelectMode = document.body.textContent?.includes('选择资产') === true;
    document
      .querySelector<HTMLButtonElement>('button[title="关闭资产面板"]')
      ?.click();
    await sleep(60);
    document
      .querySelector<HTMLButtonElement>(
        'button[aria-label="展开 UW Agent ChatPanel"]',
      )
      ?.click();
    await sleep(180);
    const contextChipElement = document.querySelector<HTMLElement>(
      '[data-text-ref-id="legacy-node"]',
    );
    const contextChipStyle = contextChipElement
      ? getComputedStyle(contextChipElement)
      : null;
    return {
      contextChip: contextChipElement?.textContent,
      contextChipContentEditable:
        contextChipElement?.getAttribute('contenteditable'),
      contextChipToken:
        contextChipElement?.getAttribute('data-uw-reference-token'),
      contextChipStyle: contextChipStyle
        ? {
            height: contextChipStyle.height,
            fontSize: contextChipStyle.fontSize,
            fontWeight: contextChipStyle.fontWeight,
            display: contextChipStyle.display,
          }
        : null,
      renameButton: Boolean(document.querySelector('button[title="重命名"]')),
      historyButton: Array.from(document.querySelectorAll('button')).some(
        (button) => button.textContent?.trim() === '历史对话',
      ),
      groupCreated,
      collapsed,
      commentCreated,
      splitMode,
      workflowMenu,
      assetSelectMode,
    };
  });
  expect(chatPanel.contextChip).toContain('Legacy Node');
  expect(chatPanel.contextChipContentEditable).toBe('false');
  expect(chatPanel.contextChipToken).toBe(
    '[[text:legacy-node|Legacy Node]]',
  );
  expect(chatPanel.contextChipStyle).toEqual({
    height: '22px',
    fontSize: '11px',
    fontWeight: '600',
    display: 'inline-flex',
  });
  expect(chatPanel.renameButton).toBe(true);
  expect(chatPanel.historyButton).toBe(true);
  expect(chatPanel.groupCreated).toBe(true);
  expect(chatPanel.collapsed).toBe(true);
  expect(chatPanel.commentCreated).toBe(true);
  expect(chatPanel.splitMode).toBe(true);
  expect(chatPanel.workflowMenu).toBe(true);
  expect(chatPanel.assetSelectMode).toBe(true);

  const referenceChip = page.locator('[data-text-ref-id="legacy-node"]');
  await expect(referenceChip).toHaveCount(1);
  await context.grantPermissions([
    'clipboard-read',
    'clipboard-write',
  ]);
  const composerEditor = page.getByRole('textbox', { name: '消息输入' });
  await composerEditor.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('ControlOrMeta+C');
  expect(
    await page.evaluate(() => navigator.clipboard.readText()),
  ).toContain('[[text:legacy-node|Legacy Node]]');
  await referenceChip.hover();
  await referenceChip.locator('.uw-chip-remove').click();
  await expect(referenceChip).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      const parsed = JSON.parse(
        localStorage.getItem('uw-next-chat-domain') ?? '{}',
      ) as {
        state?: {
          conversations?: Array<{
            contextRefs?: Array<{ nodeId?: string }>;
          }>;
        };
      };
      return (parsed.state?.conversations ?? []).some((conversation) =>
        (conversation.contextRefs ?? []).some(
          (reference) => reference.nodeId === 'legacy-node',
        ),
      );
    }),
  ).toBe(false);

  await composerEditor.focus();
  await page.keyboard.type('@Legacy');
  const mentionMenu = page.locator('[data-mention-menu-root="1"]');
  await expect(mentionMenu).toBeVisible();
  await expect(mentionMenu).toContainText('Mention 引用');
  await expect(mentionMenu).toContainText('Legacy Node');
  const mentionBounds = await mentionMenu.boundingBox();
  expect(mentionBounds?.width).toBeLessThanOrEqual(460);
  await page.keyboard.press('Enter');
  await expect(mentionMenu).toHaveCount(0);
  await expect(page.locator('[data-text-ref-id="legacy-node"]')).toHaveCount(1);
  await composerEditor.fill('');

  await composerEditor.evaluate((element) => {
    const clipboard = new DataTransfer();
    clipboard.setData(
      'text/plain',
      '粘贴 [[text:unknown-node|未知引用]] 内容',
    );
    element.dispatchEvent(
      new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboard,
      }),
    );
  });
  await expect
    .poll(() =>
      composerEditor.evaluate((element) =>
        element instanceof HTMLElement
          ? element.innerText
          : (element.textContent ?? ''),
      ),
    )
    .toContain('未知引用');
  await expect
    .poll(() =>
      composerEditor.evaluate((element) =>
        element instanceof HTMLElement
          ? element.innerText
          : (element.textContent ?? ''),
      ),
    )
    .not.toContain('[[text:');
  await composerEditor.fill('');

  await page.getByLabel('上传创作附件').last().setInputFiles({
    name: 'inline-reference.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  const imageReference = page.locator('[data-image-ref-id]').last();
  await expect(imageReference).toHaveCount(1);
  await imageReference.hover();
  await imageReference.locator('.uw-chip-remove').click();
  await expect(page.locator('[data-image-ref-id]')).toHaveCount(0);
});

test('lists, creates, restores, and deletes project directory backups', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas?project=backup-project');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const backupInfo = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const workflow = await root.getDirectoryHandle('Workflow', {
      create: true,
    });
    const documentName =
      document.querySelector<HTMLButtonElement>('button[title="双击重命名"]')
        ?.textContent?.trim() || '未命名';
    const fileName = `${documentName.replace(/[\\/:*?"<>|]/g, '-').trim() || 'canvas'}.uw.json`;
    const canvasPayload = {
      id: 'current-canvas',
      name: '未命名',
      nodes: [],
      edges: [],
      groups: [],
      comments: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: Date.now(),
    };
    const currentFile = await workflow.getFileHandle(fileName, {
      create: true,
    });
    const currentWritable = await currentFile.createWritable();
    await currentWritable.write(JSON.stringify(canvasPayload));
    await currentWritable.close();

    const backups = await workflow.getDirectoryHandle('Backups', {
      create: true,
    });
    const backupName = `${fileName}.${Date.now()}.bak`;
    const backupPayload = {
      id: 'backup-canvas',
      name: documentName,
      nodes: [
        {
          id: 'backup-node',
          type: 'text',
          title: 'Backup Node',
          x: 160,
          y: 140,
          width: 420,
          height: 280,
          prompt: 'backup',
          content: 'restored from backup',
          model: 'GPT 5.5',
          status: 'idle',
          fixedText: false,
          createdAt: Date.now(),
        },
      ],
      edges: [],
      groups: [],
      comments: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: Date.now(),
    };
    const backupFile = await backups.getFileHandle(backupName, {
      create: true,
    });
    const backupWritable = await backupFile.createWritable();
    await backupWritable.write(JSON.stringify(backupPayload));
    await backupWritable.close();

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-projects', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('directory-handles')) {
          db.createObjectStore('directory-handles', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(
        'directory-handles',
        'readwrite',
      );
      transaction.objectStore('directory-handles').put({
        id: 'backup-project',
        handle: root,
        updatedAt: Date.now(),
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
    return { backupName };
  });

  await page.locator('button[title="工程管理"]').click();
  await page.getByText('恢复备份', { exact: true }).click();
  const backupDialog = page.getByRole('dialog');
  await expect(backupDialog.getByText(backupInfo.backupName)).toBeVisible({
    timeout: 20_000,
  });
  await expect(backupDialog.getByText(/KB|MB/).last()).toBeVisible();
  await backupDialog.getByRole('button', { name: '立即备份' }).click();
  await expect(page.getByText(/已创建备份/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    backupDialog.getByText(backupInfo.backupName),
  ).toBeVisible();

  await backupDialog.getByRole('button', { name: '恢复' }).last().click();
  await expect(
    page.locator('[data-canvas-node-id="backup-node"]'),
  ).toHaveCount(1, { timeout: 20_000 });

  await page.locator('button[title="工程管理"]').click();
  await page.getByText('恢复备份', { exact: true }).click();
  await backupDialog.getByRole('button', { name: '删除' }).first().click();
  await expect(page.getByText(/已删除备份/)).toBeVisible({
    timeout: 20_000,
  });
});

test('reconciles interrupted generation tasks after reload', async ({ page }) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-generation-tasks',
      JSON.stringify({
        state: {
          tasks: [
            {
              id: 'stale-generation-task',
              nodeId: 'stale-node',
              nodeType: '3d-gen',
              kind: '3d',
              title: 'Stale Generation',
              model: 'Seed3D',
              prompt: 'stale prompt',
              status: 'running',
              createdAt: now - 60_000,
              updatedAt: now - 60_000,
            },
          ],
        },
        version: 1,
      }),
    );
  });
  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 640, surface.y + 320);
  await page.getByRole('button', { name: '3D生成', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').last();
  await node.hover();
  await node.getByRole('button', { name: '查询任务列表' }).click();
  await expect(page.getByText('interrupted', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  const persistedStatus = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-generation-tasks');
    const parsed = JSON.parse(raw ?? '{}') as {
      state?: { tasks?: Array<{ status?: string }> };
    };
    return parsed.state?.tasks?.[0]?.status;
  });
  expect(persistedStatus).toBe('interrupted');
});

test('resumes an interrupted provider-native task without resubmitting', async ({
  page,
}) => {
  const requests: string[] = [];
  let baseUrl = '';
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'GET' &&
      request.url === '/api/v3/contents/generations/tasks/resume-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'resume-task',
            status: 'succeeded',
            fileformat: 'gltf',
            content: { file_url: `${baseUrl}/resume-output.gltf` },
          },
        }),
      );
      return;
    }
    if (request.method === 'GET' && request.url === '/resume-output.gltf') {
      response.writeHead(200, { 'Content-Type': 'model/gltf+json' });
      response.end(JSON.stringify({ asset: { version: '2.0' }, scenes: [] }));
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider resume server failed');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((providerUrl) => {
      const now = Date.now();
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              bytedance: {
                baseUrl: providerUrl,
                apiKey: 'resume-key',
              },
            },
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-generation-tasks',
        JSON.stringify({
          state: {
            tasks: [
              {
                id: 'resume-task-record',
                nodeId: 'original-node',
                nodeType: '3d-gen',
                kind: '3d',
                title: 'Resume Task',
                model: 'Seed3D',
                prompt: 'resume this provider task',
                status: 'running',
                provider: 'bytedance',
                providerTaskId: 'resume-task',
                apiBaseUrl: providerUrl,
                createdAt: now - 60_000,
                updatedAt: now - 60_000,
              },
            ],
          },
          version: 1,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas');
    await expect(page.locator('[data-canvas-surface]')).toBeVisible({
      timeout: 30_000,
    });
    const surface = await page.locator('[data-canvas-surface]').boundingBox();
    if (!surface) throw new Error('Canvas surface disappeared');
    await page.mouse.dblclick(surface.x + 620, surface.y + 320);
    await page.getByRole('button', { name: '3D生成', exact: true }).click();
    const node = page.locator('[data-canvas-node-id]').last();
    await node.hover();
    await node.getByRole('button', { name: '查询任务列表' }).click();
    await expect(page.getByText('interrupted', { exact: true })).toBeVisible();
    await page
      .getByRole('button', { name: '恢复任务 resume-task' })
      .click();
    await expect(page.getByText('succeeded', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(node.getByText(/Resume Task-.*\.gltf/)).toBeVisible();
    expect(requests).toEqual([
      'GET /api/v3/contents/generations/tasks/resume-task',
      'GET /resume-output.gltf',
    ]);
    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-generation-tasks');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: {
          tasks?: Array<{
            status?: string;
            assetId?: string;
            providerFileUrl?: string;
          }>;
        };
      };
      return parsed.state?.tasks?.[0];
    });
    expect(persisted?.status).toBe('succeeded');
    expect(persisted?.assetId).toBeTruthy();
    expect(persisted?.providerFileUrl).toBe(
      `${baseUrl}/resume-output.gltf`,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('recovers a persisted long-running audio provider task', async ({
  page,
}) => {
  const requests: string[] = [];
  let baseUrl = '';
  let audioStatusAttempts = 0;
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'GET' &&
      request.url === '/api/v3/contents/generations/tasks/audio-resume-task'
    ) {
      audioStatusAttempts += 1;
      if (audioStatusAttempts === 1) {
        response.writeHead(503, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({ error: { message: 'audio provider busy' } }),
        );
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'audio-resume-task',
            status: 'succeeded',
            content: { file_url: `${baseUrl}/audio-result.mp3` },
          },
        }),
      );
      return;
    }
    if (request.method === 'GET' && request.url === '/audio-result.mp3') {
      response.writeHead(200, { 'Content-Type': 'audio/mpeg' });
      response.end(Buffer.from('ID3parity-audio'));
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock audio provider server failed');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((providerUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              bytedance: {
                baseUrl: providerUrl,
                apiKey: 'audio-resume-key',
              },
            },
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(
      page,
      '/canvas?project=audio-provider-recovery-e2e',
    );
    const surface = page.locator('[data-canvas-surface]');
    await expect(surface).toBeVisible({ timeout: 30_000 });
    await surface.dblclick({ position: { x: 620, y: 320 } });
    await page.getByText('音频生成', { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    const nodeId = await node.getAttribute('data-canvas-node-id');
    if (!nodeId) throw new Error('Audio node ID was unavailable');
    await page.waitForTimeout(500);
    await page.evaluate(
      ({ targetNodeId, providerUrl }) => {
        const now = Date.now();
        const raw = localStorage.getItem('uw-next-generation-tasks');
        const persisted = JSON.parse(raw ?? '{}') as {
          state?: { tasks?: unknown[] };
          version?: number;
        };
        const tasks = Array.isArray(persisted.state?.tasks)
          ? persisted.state.tasks
          : [];
        localStorage.setItem(
          'uw-next-generation-tasks',
          JSON.stringify({
            state: {
              tasks: [
                {
                  id: 'audio-resume-record',
                  nodeId: targetNodeId,
                  nodeType: 'audio-gen',
                  kind: 'audio',
                  title: 'Audio Resume',
                  model: 'seed-audio-1.0',
                  prompt: 'resume this audio task',
                  status: 'running',
                  provider: 'bytedance',
                  providerTaskId: 'audio-resume-task',
                  apiBaseUrl: providerUrl,
                  createdAt: now - 60_000,
                  updatedAt: now - 60_000,
                },
                ...tasks,
              ],
            },
            version: persisted.version ?? 1,
          }),
        );
      },
      { targetNodeId: nodeId, providerUrl: baseUrl },
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page
      .locator('[data-app-hydrated="true"]')
      .waitFor({ state: 'attached', timeout: 30_000 });
    const restoredNode = page.locator(
      `[data-canvas-node-id="${nodeId}"]`,
    );
    await expect(restoredNode).toBeVisible({ timeout: 30_000 });
    await restoredNode.click();
    await restoredNode
      .getByRole('button', { name: '查询音频任务' })
      .click();
    await expect(
      page.getByText('音频任务列表', { exact: true }),
    ).toBeVisible();
    await expect(page.getByText('interrupted', { exact: true })).toBeVisible();
    await page.getByTitle('刷新任务列表').click();
    await expect(
      page.getByText(/部分任务刷新失败，已保留原状态/),
    ).toBeVisible();
    await expect(page.getByText('interrupted', { exact: true })).toBeVisible();
    await page
      .getByRole('button', {
        name: '恢复任务 audio-resume-task',
      })
      .click();
    await expect(page.getByText('succeeded', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      restoredNode.getByText(/Audio Resume-.*\.mp3/),
    ).toBeVisible();
    expect(requests).toEqual([
      'GET /api/v3/contents/generations/tasks/audio-resume-task',
      'GET /api/v3/contents/generations/tasks/audio-resume-task',
      'GET /audio-result.mp3',
    ]);
    const persisted = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-generation-tasks');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: {
          tasks?: Array<{
            id?: string;
            status?: string;
            assetId?: string;
            providerFileUrl?: string;
          }>;
        };
      };
      return parsed.state?.tasks?.find(
        (task) => task.id === 'audio-resume-record',
      );
    });
    expect(persisted).toMatchObject({
      status: 'succeeded',
      providerFileUrl: `${baseUrl}/audio-result.mp3`,
    });
    expect(persisted?.assetId).toBeTruthy();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('records generation tasks and opens the 3D task panel', async ({ page }) => {
  await seedResearchPro(page);
  await gotoForSpa(page, '/canvas?project=generation-e2e');
  const taskPanel = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    let surface: HTMLElement | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (surface) break;
      await sleep(50);
    }
    if (!surface) throw new Error('Canvas surface was not rendered');
    const rect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: rect.x + 620,
        clientY: rect.y + 320,
      }),
    );
    await sleep(80);
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '3D生成',
    );
    if (!createButton) throw new Error('3D node creation entry was not rendered');
    createButton.click();
    await sleep(120);
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    if (!node) throw new Error('3D node was not created');
    const promptEditor = node.querySelector<HTMLElement>(
      '[data-rich-editor="1"]',
    );
    if (promptEditor) {
      promptEditor.textContent = 'E2E 3D prompt';
      promptEditor.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          inputType: 'insertText',
          data: 'E2E 3D prompt',
        }),
      );
      await sleep(80);
    }
    const runButton = Array.from(node.querySelectorAll('button')).find(
      (button) => button.textContent?.trim().toLowerCase() === 'gen',
    );
    runButton?.click();
    await sleep(1400);
    const taskButton = node.querySelector<HTMLButtonElement>(
      'button[aria-label="查询任务列表"]',
    );
    if (!taskButton) throw new Error('Task list action was not rendered');
    taskButton.click();
    let hasTask = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      hasTask = document.body.textContent?.includes('succeeded') === true;
      if (hasTask) break;
      await sleep(50);
    }
    return {
      panelVisible: document.body.textContent?.includes('Seed3D 任务列表') === true,
      hasTask,
    };
  });
  expect(taskPanel.panelVisible).toBe(true);
  expect(taskPanel.hasTask).toBe(true);
});

test('cancels a running provider task from the task panel', async ({ page }) => {
  await seedResearchPro(page);
  const calls: string[] = [];
  const server = http.createServer(async (request, response) => {
    calls.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'POST' &&
      request.url === '/api/v3/contents/generations/tasks'
    ) {
      for await (const _chunk of request) {
        // Consume the provider request.
      }
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ id: 'ui-cancel-task' }));
      return;
    }
    if (
      request.method === 'GET' &&
      request.url ===
        '/api/v3/contents/generations/tasks/ui-cancel-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'ui-cancel-task',
            status: 'running',
          },
        }),
      );
      return;
    }
    if (
      request.method === 'DELETE' &&
      request.url === '/api/v3/contents/generations/tasks/ui-cancel-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ id: 'ui-cancel-task' }));
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve),
  );
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock provider server failed to start');
    }
    const providerUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((baseUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: 'https://ai.comfly.org',
                apiKey: '',
              },
              runninghub: { baseUrl: '', apiKey: '' },
              comfyui: { baseUrl: '', apiKey: '' },
              bytedance: {
                baseUrl,
                apiKey: 'cancel-key',
              },
            },
          },
          version: 2,
        }),
      );
    }, providerUrl);
    await gotoForSpa(page, '/canvas?project=provider-cancel-ui-e2e');
    const surface = page.locator('[data-canvas-surface]');
    await expect(surface).toBeVisible({ timeout: 30_000 });
    await surface.dblclick({ position: { x: 620, y: 320 } });
    await page.getByText('3D生成', { exact: true }).last().click();
    const node = page.locator('[data-canvas-node-id]').last();
    await expect(node).toBeVisible();
    await node
      .getByRole('textbox', { name: '3D生成提示词' })
      .fill('E2E cancel prompt');
    await node
      .getByRole('button', { name: /^GEN$/ })
      .click();
    await page.waitForTimeout(1400);
    await expect(
      node.getByRole('button', { name: '查询任务列表' }),
    ).toBeVisible();
    await node.getByRole('button', { name: '查询任务列表' }).click();
    const cancel = page.getByRole('button', {
      name: '取消任务 ui-cancel-task',
    });
    await expect(cancel).toBeVisible();
    await cancel.click();
    await expect(cancel).toContainText('确认取消');
    await cancel.click();
    await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
    expect(calls).toContain(
      'DELETE /api/v3/contents/generations/tasks/ui-cancel-task',
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('persists camera pose controls with an image node', async ({ page }) => {
  await gotoForSpa(page, '/canvas');
  const saved = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    let surface: HTMLElement | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (surface) break;
      await sleep(50);
    }
    if (!surface) throw new Error('Canvas surface was not rendered');
    const rect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: rect.x + 680,
        clientY: rect.y + 360,
      }),
    );
    await sleep(80);
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '图片生成',
    );
    if (!createButton) throw new Error('Image node creation entry was not rendered');
    createButton.click();
    await sleep(120);
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    if (!node) throw new Error('Image node was not created');
    const poseButton = node.querySelector<HTMLButtonElement>(
      'button[aria-label="摄像机姿态"]',
    );
    if (!poseButton) throw new Error('Camera pose action was not rendered');
    poseButton.click();
    await sleep(80);
    const panelVisible =
      document.body.textContent?.includes('CAMERA POSE CONTROL') === true;
    const azimuth = document.querySelector<HTMLInputElement>(
      'input[aria-label="方位角"]',
    );
    if (!azimuth) throw new Error('Camera azimuth control was not rendered');
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(azimuth, '45');
    azimuth.dispatchEvent(new Event('input', { bubbles: true }));
    azimuth.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(40);
    const saveButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '保存姿态',
    );
    saveButton?.click();
    await sleep(450);
    return { panelVisible, saved: Boolean(saveButton) };
  });
  expect(saved.panelVisible).toBe(true);
  expect(saved.saved).toBe(true);

  await page.reload();
  const restoredActive = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
      if (node) {
        node.click();
        await sleep(60);
        const button = node.querySelector<HTMLButtonElement>(
          'button[aria-label="摄像机姿态"]',
        );
        return button?.className.includes('emerald') === true;
      }
      await sleep(50);
    }
    return false;
  });
  expect(restoredActive).toBe(true);
});

test('opens stage transform gizmos for an uploaded GLTF model', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
    if (!surface) throw new Error('Canvas surface was not rendered');
    const rect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: rect.x + 560,
        clientY: rect.y + 310,
      }),
    );
  });
  await page.getByRole('button', { name: '3D生成', exact: true }).click();
  const node = page.locator('[data-canvas-node-id]').first();
  await expect(node).toBeVisible();
  await node.locator('input[type="file"]').setInputFiles({
    name: 'stage-test.gltf',
    mimeType: 'model/gltf+json',
    buffer: Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        buffers: [
          {
            byteLength: 36,
            uri: 'data:application/octet-stream;base64,AAAAAAAAAAAAAAAAAACAPwAAAAAAAAAAAAAAAAAAgD8AAAAA',
          },
        ],
        bufferViews: [
          {
            buffer: 0,
            byteOffset: 0,
            byteLength: 36,
            target: 34962,
          },
        ],
        accessors: [
          {
            bufferView: 0,
            componentType: 5126,
            count: 3,
            type: 'VEC3',
            min: [0, 0, 0],
            max: [1, 1, 0],
          },
        ],
      }),
    ),
  });
  await expect(node.getByText('stage-test.gltf', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await node
    .getByRole('button', { name: '置入导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  const stageNode = page.locator('[data-canvas-node-id]').last();
  await expect(stageNode.getByText('1 个 3D 模型')).toBeVisible();
  await stageNode.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode
    .getByRole('button', { name: '打开导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByRole('button', { name: '移动 gizmo' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByRole('button', { name: '旋转 gizmo' }),
  ).toBeEnabled({ timeout: 20_000 });
  await page.getByRole('button', { name: '旋转 gizmo' }).click({ force: true });
  await expect(page.getByRole('button', { name: '旋转 gizmo' })).toHaveClass(
    /bg-\[#4772b3\]/,
  );
  await page.getByRole('button', { name: '缩放 gizmo' }).click({ force: true });
  await expect(page.getByRole('button', { name: '缩放 gizmo' })).toHaveClass(
    /bg-\[#4772b3\]/,
  );
  const editor = page.locator('[data-stage-editor]');
  await editor
    .getByRole('button', { name: '复制对象 stage-test.gltf', exact: true })
    .click();
  const duplicateStageObject = editor
    .getByRole('button', {
      name: 'stage-test 副本.gltf',
      exact: true,
    })
    .first();
  await expect(duplicateStageObject).toBeVisible();
  await expect(editor.getByText('2 项', { exact: true })).toBeVisible();
  await duplicateStageObject.click();
  await editor
    .getByRole('button', {
      name: '删除对象 stage-test 副本.gltf',
      exact: true,
    })
    .click();
  await expect(
    editor.getByRole('button', {
      name: 'stage-test 副本.gltf',
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(editor.getByText('1 项', { exact: true })).toBeVisible();
  await editor
    .getByRole('button', { name: 'stage-test.gltf', exact: true })
    .first()
    .click();

  await editor
    .getByRole('button', { name: '启用变换吸附' })
    .click({ force: true });
  await expect(
    editor.getByRole('button', { name: '启用变换吸附' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await editor.getByLabel('移动吸附步长').fill('0.25');
  await editor.getByLabel('旋转吸附角度').fill('30');
  await editor.getByLabel('缩放吸附步长').fill('0.2');
  const stageCanvas = page.locator('[data-stage-canvas]');
  await expect(stageCanvas).toHaveAttribute('data-stage-snap-enabled', 'true');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-snap-translation',
    '0.25',
  );
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-snap-rotation',
    '30',
  );
  await expect(stageCanvas).toHaveAttribute('data-stage-snap-scale', '0.2');
  await editor
    .getByRole('button', { name: '对象时间线', exact: true })
    .click({ force: true });
  await editor.getByRole('button', { name: '添加对象关键帧' }).click();
  const objectTimeline = page.locator('[data-stage-camera-timeline]');
  const objectTimelineBounds = await objectTimeline.boundingBox();
  if (!objectTimelineBounds) throw new Error('Object timeline disappeared');
  await page.mouse.click(
    objectTimelineBounds.x + objectTimelineBounds.width * 0.6,
    objectTimelineBounds.y + objectTimelineBounds.height / 2,
  );
  await editor.getByRole('button', { name: '属性' }).click();
  const initialModelX = await page.getByLabel('模型变换 x').inputValue();
  await page.getByLabel('模型变换 x').fill('2');
  await page.getByLabel('模型变换 rotationY').fill('0.5');
  await editor.getByRole('button', { name: '添加对象关键帧' }).click();
  await expect(
    editor.getByRole('button', { name: /对象关键帧 .* 秒/ }),
  ).toHaveCount(2);
  await editor
    .getByRole('button', { name: /对象关键帧 0\.00 秒/ })
    .click();
  await expect(editor).toHaveAttribute(
    'data-stage-object-preview-x',
    Number(initialModelX).toFixed(3),
  );
  await editor.getByRole('button', { name: '播放对象时间线' }).click();
  await expect(
    editor.getByRole('button', { name: '暂停对象时间线' }),
  ).toBeVisible();
  await page.waitForTimeout(120);
  await editor.getByRole('button', { name: '暂停对象时间线' }).click();
  await page.getByRole('button', { name: '关闭导演台' }).click();
  await stageNode.evaluate((element) => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode
    .getByRole('button', { name: '打开导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(editor).toBeVisible();
  await expect(
    editor.getByRole('button', { name: '启用变换吸附' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByLabel('移动吸附步长')).toHaveValue('0.25');
  await expect(editor.getByLabel('旋转吸附角度')).toHaveValue('30');
  await expect(editor.getByLabel('缩放吸附步长')).toHaveValue('0.2');
  await expect(stageCanvas).toHaveAttribute('data-stage-snap-enabled', 'true');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-snap-translation',
    '0.25',
  );
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-snap-rotation',
    '30',
  );
  await expect(stageCanvas).toHaveAttribute('data-stage-snap-scale', '0.2');
  await editor
    .getByRole('button', { name: '对象时间线', exact: true })
    .click({ force: true });
  await expect(
    editor.getByRole('button', { name: /对象关键帧 .* 秒/ }),
  ).toHaveCount(2);
});

test('box-selects multiple Stage models and enables a group transform gizmo', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  const modelBuffer = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      buffers: [
        {
          byteLength: 36,
          uri: 'data:application/octet-stream;base64,AAAAAAAAAAAAAAAAAACAPwAAAAAAAAAAAAAAAAAAgD8AAAAA',
        },
      ],
      bufferViews: [
        {
          buffer: 0,
          byteOffset: 0,
          byteLength: 36,
          target: 34962,
        },
      ],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
      ],
    }),
  );
  const addModelToStage = async (
    x: number,
    y: number,
    name: string,
  ) => {
    await page.mouse.dblclick(surface.x + x, surface.y + y);
    await page.getByRole('button', { name: '3D生成', exact: true }).click();
    const node = page.locator('[data-canvas-node-id]').last();
    await node.locator('input[type="file"]').setInputFiles({
      name,
      mimeType: 'model/gltf+json',
      buffer: modelBuffer,
    });
    await expect(node.getByText(name, { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await node.hover();
    await node.getByRole('button', { name: '置入导演台' }).click();
    await page.waitForTimeout(250);
  };
  await addModelToStage(420, 220, 'stage-a.gltf');
  await addModelToStage(780, 550, 'stage-b.gltf');

  const stageNode = page.locator('[data-canvas-node-id]').filter({
    hasText: '2 个 3D 模型',
  });
  await expect(stageNode).toHaveCount(1);
  await stageNode.click();
  await stageNode.getByRole('button', { name: '打开导演台' }).click();
  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  await expect(editor).toHaveAttribute('data-stage-selected-count', '1', {
    timeout: 20_000,
  });
  await editor
    .getByRole('button', { name: '选择模式' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  const overlay = page.locator('[data-stage-selection-overlay]');
  const viewport = await overlay.boundingBox();
  if (!viewport) throw new Error('Stage selection overlay disappeared');
  await page.mouse.move(viewport.x + 100, viewport.y + 100);
  await page.mouse.down();
  await page.mouse.move(
    viewport.x + viewport.width - 80,
    viewport.y + viewport.height - 60,
    { steps: 8 },
  );
  const dragDiagnostics = await page.evaluate(() => {
    const overlay = document.querySelector('[data-stage-selection-overlay]');
    const selection = overlay?.firstElementChild;
    if (!overlay || !selection) return null;
    const bounds = selection.getBoundingClientRect();
    const at = document.elementFromPoint(
      bounds.x + bounds.width / 2,
      bounds.y + bounds.height / 2,
    );
    return {
      selection: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      },
      at: {
        tag: at?.tagName,
        stageOverlay: at?.closest('[data-stage-selection-overlay]') !== null,
      },
    };
  });
  expect(dragDiagnostics?.selection.width).toBeGreaterThan(500);
  expect(dragDiagnostics?.at.stageOverlay).toBe(true);
  await page.mouse.up();

  await expect(editor).toHaveAttribute('data-stage-selected-count', '2');
  await expect(editor.getByText('已选中 2 个对象')).toBeVisible();
  await editor.getByRole('button', { name: '属性' }).click();
  await expect(editor.getByText('多对象选择')).toBeVisible();
  await editor.getByRole('button', { name: '移动 gizmo' }).click();
  await expect(editor).toHaveAttribute('data-stage-gizmo', 'translate');
  await expect(editor).toHaveAttribute('data-stage-group-transform', 'true');
  await expect(overlay).toHaveCount(0);

  await editor.getByRole('button', { name: '添加机位' }).click();
  await editor.getByLabel('机位约束').selectOption('follow');
  await editor.getByLabel('跟随模型').selectOption({ label: 'stage-b.gltf' });
  await editor.getByLabel('跟随偏移 x').fill('3');
  await editor.getByLabel('跟随偏移 y').fill('1');
  await editor.getByLabel('跟随偏移 z').fill('2');
  await editor.getByLabel('跟随阻尼').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '20');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const stageCanvas = page.locator('[data-stage-canvas]');
  await expect(stageCanvas).toHaveAttribute('data-stage-camera-follow', /.+/);
  const stageSidebar = editor.locator('aside');
  await stageSidebar
    .getByRole('button', { name: 'stage-b.gltf', exact: true })
    .click();
  await editor.getByLabel('模型变换 x').fill('6');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const raw = canvas?.getAttribute('data-stage-camera-target');
    const targetX = raw ? Number.parseFloat(raw.split(',')[0]) : Number.NaN;
    return Number.isFinite(targetX) && Math.abs(targetX - 6) < 0.2;
  });

  await stageSidebar
    .getByRole('button', { name: '机位 1', exact: true })
    .click();
  await editor.getByLabel('机位约束').selectOption('rail');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-camera-constraint',
    'rail',
  );
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const progress = Number.parseFloat(
      canvas?.getAttribute('data-stage-camera-rail-progress') ?? '',
    );
    return Number.isFinite(progress) && progress > 0.02;
  });
  await expect(editor.getByLabel('路径速度')).toHaveValue('0.08');
  await expect(editor.getByLabel('循环路径')).toBeChecked();
  await expect(editor.getByLabel('路径曲线类型')).toHaveValue('smooth');
  await expect(editor.getByLabel('曲线张力')).toHaveValue('0.5');
  await expect(editor.getByLabel('启用路径避障')).toBeChecked();
  await expect(editor.getByLabel('路径碰撞模式')).toHaveValue('raycast');
  await editor.getByLabel('路径碰撞半径').fill('0.4');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-camera-collision-mode',
    'raycast',
  );
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-camera-collision-adjusted',
    /true|false/,
  );
  await editor.getByLabel('路径曲线类型').selectOption('bezier');
  await expect(editor.getByRole('button', { name: 'P2' })).toBeVisible();
  await editor.getByRole('button', { name: 'P2' }).click();
  await editor.getByLabel('贝塞尔出柄 x').fill('0.4');
  await editor.getByLabel('贝塞尔入柄 y').fill('0.2');

  await editor.getByLabel('机位约束').selectOption('look-at');
  await editor.getByLabel('看向模型').selectOption({ label: 'stage-a.gltf' });
  await editor.getByLabel('看向阻尼').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '20');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-camera-constraint',
    'look-at',
  );
  await stageSidebar
    .getByRole('button', { name: 'stage-a.gltf', exact: true })
    .click();
  await editor.getByLabel('模型变换 x').fill('4');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const raw = canvas?.getAttribute('data-stage-camera-target');
    const targetX = raw ? Number.parseFloat(raw.split(',')[0]) : Number.NaN;
    return Number.isFinite(targetX) && Math.abs(targetX - 4) < 0.2;
  });

  await stageSidebar
    .getByRole('button', { name: '机位 1', exact: true })
    .click();
  await editor.getByLabel('看向模型').selectOption({ label: 'stage-b.gltf' });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const raw = canvas?.getAttribute('data-stage-camera-target');
    const targetX = raw ? Number.parseFloat(raw.split(',')[0]) : Number.NaN;
    return Number.isFinite(targetX) && Math.abs(targetX - 6) < 0.2;
  });
  await editor.getByLabel('机位约束').selectOption('none');
  await page.getByLabel('机位位置 x').fill('4');
  await page.getByLabel('机位位置 y').fill('0');
  await page.getByLabel('机位位置 z').fill('0');
  await editor.getByLabel('机位约束').selectOption('rail');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    return (
      canvas?.getAttribute('data-stage-camera-collision-adjusted') === 'true'
    );
  });
});

test('plays and persists a conditional GLTF animation sequence', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  const binary = Buffer.from(
    new Float32Array([
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      0, 1,
      0, 0, 0,
      0, 1, 0,
    ]).buffer,
  );
  await page.mouse.dblclick(surface.x + 580, surface.y + 300);
  await page.getByRole('button', { name: '3D生成', exact: true }).click();
  const modelNode = page.locator('[data-canvas-node-id]').first();
  await modelNode.locator('input[type="file"]').setInputFiles({
    name: 'animated.gltf',
    mimeType: 'model/gltf+json',
    buffer: Buffer.from(
      JSON.stringify({
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        buffers: [
          {
            byteLength: binary.length,
            uri: `data:application/octet-stream;base64,${binary.toString('base64')}`,
          },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 },
          { buffer: 0, byteOffset: 36, byteLength: 8 },
          { buffer: 0, byteOffset: 44, byteLength: 24 },
        ],
        accessors: [
          {
            bufferView: 0,
            componentType: 5126,
            count: 3,
            type: 'VEC3',
            min: [0, 0, 0],
            max: [1, 1, 0],
          },
          {
            bufferView: 1,
            componentType: 5126,
            count: 2,
            type: 'SCALAR',
            min: [0],
            max: [1],
          },
          {
            bufferView: 2,
            componentType: 5126,
            count: 2,
            type: 'VEC3',
          },
        ],
        animations: [
          {
            name: 'Idle Motion',
            samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
            channels: [
              {
                sampler: 0,
                target: { node: 0, path: 'translation' },
              },
            ],
          },
          {
            name: 'Wave Motion',
            samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
            channels: [
              {
                sampler: 0,
                target: { node: 0, path: 'translation' },
              },
            ],
          },
        ],
      }),
    ),
  });
  await expect(modelNode.getByText('animated.gltf', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await modelNode.hover();
  await modelNode.getByRole('button', { name: '置入导演台' }).click();
  const stageNode = page.locator('[data-canvas-node-id]').last();
  await stageNode.evaluate((node) => {
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode.hover();
  await page.waitForTimeout(250);
  await stageNode.getByRole('button', { name: '打开导演台' }).click();
  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  const openInspector = () =>
    page.evaluate(() => {
      const editor = document.querySelector('[data-stage-editor]');
      const button = Array.from(editor?.querySelectorAll('button') ?? []).find(
        (candidate) => candidate.textContent?.trim() === '属性',
      );
      if (!button) throw new Error('Stage inspector button was not rendered');
      button.click();
    });
  await openInspector();
  await expect(editor.getByLabel('动画片段', { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(editor.getByLabel('动画片段', { exact: true })).toHaveValue('0');
  await expect(
    editor.getByLabel('动画片段', { exact: true }),
  ).toContainText('Idle Motion');
  await editor.getByLabel('混合动画片段').selectOption('1');
  await editor.getByLabel('动画混合权重').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '0.35');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await editor.getByRole('button', { name: '播放动画片段' }).click();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const raw = canvas?.getAttribute('data-stage-animation-times') ?? '';
    const time = Number.parseFloat(raw.split(':').at(-1) ?? '');
    return Number.isFinite(time) && time > 0.05;
  });
  await expect
    .poll(async () =>
      page.locator('[data-stage-canvas]').getAttribute(
        'data-stage-animation-blend',
      ),
    )
    .toContain('0.65,0.35');
  await editor.getByRole('button', { name: '暂停动画片段' }).click();
  await editor.getByLabel('动画速度').fill('2');
  await editor.getByLabel('循环动画片段').evaluate((input) => {
    const checkbox = input as HTMLInputElement;
    if (checkbox.checked) checkbox.click();
  });
  await editor.getByLabel('启用动画序列').evaluate((input) => {
    (input as HTMLInputElement).click();
  });
  await editor.getByRole('button', { name: '+ 动画序列步骤' }).click();
  await editor.getByLabel('动画序列步骤 2 片段').selectOption('1');
  await editor.getByLabel('动画序列步骤 1 速度').fill('4');
  await editor.getByLabel('动画序列步骤 2 条件').selectOption('elapsed');
  await editor.getByLabel('动画序列步骤 2 等待秒数').fill('0.4');
  await editor.getByLabel('动画序列步骤 2 速度').fill('4');
  await editor.getByRole('button', { name: '+ 动画序列步骤' }).click();
  await editor.getByLabel('动画序列步骤 3 片段').selectOption('0');
  await editor.getByLabel('动画序列步骤 3 条件').selectOption('clip-loop');
  await editor.getByLabel('动画序列步骤 3 速度').fill('4');
  await editor.getByRole('button', { name: '播放动画序列' }).click();
  await expect
    .poll(
      async () =>
      page
        .locator('[data-stage-canvas]')
        .getAttribute('data-stage-animation-sequence'),
      { timeout: 30_000 },
    )
    .toMatch(/:1:playing$/);
  await expect
    .poll(
      async () =>
        page
          .locator('[data-stage-canvas]')
          .getAttribute('data-stage-animation-sequence'),
      { timeout: 30_000 },
    )
    .toMatch(/:2:(playing|completed)$/);
  await expect
    .poll(
      async () =>
        page
          .locator('[data-stage-canvas]')
          .getAttribute('data-stage-animation-sequence'),
      { timeout: 30_000 },
    )
    .toMatch(/:2:completed$/);
  await page.getByRole('button', { name: '关闭导演台' }).click();

  await stageNode.evaluate((node) => {
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode.hover();
  await page.waitForTimeout(250);
  await stageNode.getByRole('button', { name: '打开导演台' }).click();
  await expect(editor).toBeVisible();
  await openInspector();
  await expect(editor.getByLabel('动画片段', { exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    editor.getByLabel('动画片段', { exact: true }),
  ).toContainText('Idle Motion');
  await expect(editor.getByLabel('混合动画片段')).toHaveValue('1');
  await expect(editor.getByLabel('动画混合权重')).toHaveValue('0.35');
  await expect(editor.getByLabel('动画速度')).toHaveValue('2');
  await expect(editor.getByLabel('循环动画片段')).not.toBeChecked();
  await expect(editor.getByLabel('启用动画序列')).toBeChecked();
  await expect(editor.getByLabel('循环动画序列')).not.toBeChecked();
  await expect(editor.getByLabel('动画序列步骤 1 片段')).toHaveValue('0');
  await expect(editor.getByLabel('动画序列步骤 1 条件')).toHaveValue(
    'clip-end',
  );
  await expect(editor.getByLabel('动画序列步骤 1 速度')).toHaveValue('4');
  await expect(editor.getByLabel('动画序列步骤 2 片段')).toHaveValue('1');
  await expect(editor.getByLabel('动画序列步骤 2 条件')).toHaveValue(
    'elapsed',
  );
  await expect(editor.getByLabel('动画序列步骤 2 等待秒数')).toHaveValue(
    '0.4',
  );
  await expect(editor.getByLabel('动画序列步骤 2 速度')).toHaveValue('4');
  await expect(editor.getByLabel('动画序列步骤 3 片段')).toHaveValue('0');
  await expect(editor.getByLabel('动画序列步骤 3 条件')).toHaveValue(
    'clip-loop',
  );
  await expect(editor.getByLabel('动画序列步骤 3 速度')).toHaveValue('4');
});

test('edits and persists a Stage bone pose on the reference Xbot model', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 620, surface.y + 310);
  await page.getByRole('button', { name: '3D生成', exact: true }).click();
  const modelNode = page.locator('[data-canvas-node-id]').first();
  await modelNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/reference/compiled-frontend/assets/stage/Xbot.glb',
  );
  await expect(modelNode.getByText('Xbot.glb', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await modelNode.hover();
  await modelNode.getByRole('button', { name: '置入导演台' }).click();
  const stageNode = page.locator('[data-canvas-node-id]').last();
  await stageNode.evaluate((node) => {
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode
    .getByRole('button', { name: '打开导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  const editor = page.locator('[data-stage-editor]');
  await expect(editor).toBeVisible();
  const openBoneInspector = () =>
    page.evaluate(() => {
      const editor = document.querySelector('[data-stage-editor]');
      const button = Array.from(editor?.querySelectorAll('button') ?? []).find(
        (candidate) => candidate.textContent?.trim() === '属性',
      );
      if (!button) throw new Error('Stage inspector button was not rendered');
      button.click();
    });
  await openBoneInspector();
  const boneSelect = editor.getByLabel('骨骼', { exact: true });
  await expect(boneSelect).toBeVisible({ timeout: 30_000 });
  await boneSelect.selectOption({ index: 10 });
  const selectedBoneName = await boneSelect.inputValue();
  await editor.getByLabel('骨骼旋转 rotationX').fill('0.55');
  await editor.getByLabel('骨骼旋转 rotationY').fill('0.2');
  await editor.getByLabel('骨骼旋转 rotationZ').fill('-0.15');
  await expect(page.locator('[data-stage-canvas]')).toHaveAttribute(
    'data-stage-bone-pose-count',
    '1',
  );
  await editor.getByRole('button', { name: '+ IK 约束' }).click();
  await expect(editor.getByLabel('启用骨骼 IK')).toBeChecked();
  await editor.getByLabel('IK 链长').fill('4');
  await editor.getByLabel('IK 迭代').fill('12');
  await editor.getByLabel('IK 目标 x').fill('1');
  await editor.getByLabel('IK 目标 y').fill('1');
  await editor.getByLabel('IK 目标 z').fill('1');
  await editor.getByLabel('IK Pole x').fill('0.5');
  await editor.getByLabel('IK Pole y').fill('1.5');
  await editor.getByLabel('IK Pole z').fill('0.5');
  await editor.getByLabel('锁定 IK 目标').uncheck();
  await editor.getByLabel('脚部锁定').check();
  await editor.getByLabel('脚部锁定高度').fill('0.25');
  await editor.getByLabel('IK 关节限制 x 最小').fill('-45');
  await editor.getByLabel('IK 关节限制 x 最大').fill('45');
  await editor.getByLabel('IK 关节限制 y 最小').fill('-30');
  await editor.getByLabel('IK 关节限制 y 最大').fill('60');
  const stageCanvas = page.locator('[data-stage-canvas]');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-ik-constraint-count',
    '1',
  );
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-ik-foot-plant-count',
    '1',
  );
  await editor.getByLabel('启用 IK 自碰撞').evaluate((input) => {
    (input as HTMLInputElement).click();
  });
  await expect(editor.getByLabel('启用 IK 自碰撞')).toBeChecked();
  await editor.getByLabel('IK 碰撞半径').fill('0.65');
  await editor.getByLabel('IK 避障迭代').fill('3');
  await expect(stageCanvas).toHaveAttribute(
    'data-stage-ik-collision-constraint-count',
    '1',
  );
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-stage-canvas]');
    const error = Number.parseFloat(
      canvas?.getAttribute('data-stage-ik-error') ?? '',
    );
    const selfCollisions = Number.parseInt(
      canvas?.getAttribute('data-stage-ik-self-collision-count') ?? '',
      10,
    );
    const resolved = Number.parseInt(
      canvas?.getAttribute('data-stage-ik-self-collision-resolved-count') ??
        '',
      10,
    );
    return (
      Number.isFinite(error) &&
      Number.isFinite(selfCollisions) &&
      Number.isFinite(resolved)
    );
  });
  const collisionCorrections = await stageCanvas.evaluate((canvas) =>
    Number.parseInt(
      canvas.getAttribute('data-stage-ik-self-collision-resolved-count') ??
        '0',
      10,
    ),
  );
  expect(collisionCorrections).toBeGreaterThan(0);
  await page
    .getByRole('button', { name: '关闭导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());

  await stageNode.evaluate((node) => {
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await stageNode
    .getByRole('button', { name: '打开导演台' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(editor).toBeVisible();
  await openBoneInspector();
  const restoredBoneSelect = editor.getByLabel('骨骼', { exact: true });
  await expect(restoredBoneSelect).toBeVisible({ timeout: 30_000 });
  await restoredBoneSelect.selectOption({ index: 10 });
  await expect(restoredBoneSelect).toHaveValue(selectedBoneName);
  await expect(editor.getByLabel('骨骼旋转 rotationX')).toHaveValue('0.55');
  await expect(editor.getByLabel('骨骼旋转 rotationY')).toHaveValue('0.2');
  await expect(editor.getByLabel('骨骼旋转 rotationZ')).toHaveValue('-0.15');
  await expect(editor.getByLabel('启用骨骼 IK')).toBeChecked();
  await expect(editor.getByLabel('IK 链长')).toHaveValue('4');
  await expect(editor.getByLabel('IK 迭代')).toHaveValue('12');
  await expect(editor.getByLabel('IK 目标 x')).toHaveValue('1');
  await expect(editor.getByLabel('IK 目标 y')).toHaveValue('1');
  await expect(editor.getByLabel('IK 目标 z')).toHaveValue('1');
  await expect(editor.getByLabel('IK Pole x')).toHaveValue('0.5');
  await expect(editor.getByLabel('IK Pole y')).toHaveValue('1.5');
  await expect(editor.getByLabel('IK Pole z')).toHaveValue('0.5');
  await expect(editor.getByLabel('锁定 IK 目标')).not.toBeChecked();
  await expect(
    editor.getByLabel('脚部锁定', { exact: true }),
  ).toBeChecked();
  await expect(
    editor.getByLabel('脚部锁定高度', { exact: true }),
  ).toHaveValue('0.25');
  await expect(editor.getByLabel('启用 IK 自碰撞')).toBeChecked();
  await expect(editor.getByLabel('IK 碰撞半径')).toHaveValue('0.65');
  await expect(editor.getByLabel('IK 避障迭代')).toHaveValue('3');
  await expect(editor.getByLabel('IK 关节限制 x 最小')).toHaveValue('-45');
  await expect(editor.getByLabel('IK 关节限制 x 最大')).toHaveValue('45');
  await expect(editor.getByLabel('IK 关节限制 y 最小')).toHaveValue('-30');
  await expect(editor.getByLabel('IK 关节限制 y 最大')).toHaveValue('60');
});

test('creates a project-scoped skill from the project context', async ({
  page,
}) => {
  await gotoForSpa(page, '/skills?project=project-parity');
  const created = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await sleep(250);
    const installButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '安装技能',
    );
    installButton?.click();
    await sleep(120);
    const projectScope = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '当前项目',
    ) as HTMLButtonElement | undefined;
    projectScope?.click();
    const wizardButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '向导新建',
    );
    wizardButton?.click();
    await sleep(80);
    const setInput = (placeholder: string, value: string) => {
      const input = document.querySelector<HTMLInputElement>(
        `input[placeholder="${placeholder}"]`,
      );
      if (!input) throw new Error(`Input not found: ${placeholder}`);
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setInput('story-planning', 'project-parity-skill');
    setInput('一句话说明技能能力', '验证项目级技能安装边界');
    setInput('用户提出什么需求时应使用', '仅当前项目可用');
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '创建技能',
    );
    createButton?.click();
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (document.body.textContent?.includes('project-parity-skill')) {
        return {
          found: true,
          projectScoped:
            document.body.textContent?.includes('项目自定义') === true,
        };
      }
      await sleep(50);
    }
    return { found: false, projectScoped: false };
  });
  expect(created.found).toBe(true);
  expect(created.projectScoped).toBe(true);
});

test('applies persisted dock visibility preferences to node actions', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  const configured = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await sleep(250);
    document
      .querySelector<HTMLButtonElement>('button[aria-label="设置"]')
      ?.click();
    await sleep(100);
    const general = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '通用',
    );
    general?.click();
    await sleep(60);
    const canvasTab = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '画布',
    );
    canvasTab?.click();
    await sleep(60);
    const customize = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '自定义灵动岛按钮',
    );
    customize?.click();
    await sleep(60);
    const hideBlender = document.querySelector<HTMLButtonElement>(
      'button[aria-label="隐藏 Blender"]',
    );
    hideBlender?.click();
    await sleep(80);
    return Boolean(hideBlender);
  });
  expect(configured).toBe(true);

  await gotoForSpa(page, '/canvas');
  const actionLabels = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    let surface: HTMLElement | null = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
      if (surface) break;
      await sleep(50);
    }
    if (!surface) throw new Error('Canvas surface was not rendered');
    const rect = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: rect.x + 560,
        clientY: rect.y + 320,
      }),
    );
    await sleep(80);
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '图片输入',
    );
    createButton?.click();
    await sleep(120);
    const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
    return Array.from(node?.querySelectorAll<HTMLButtonElement>('button[aria-label]') ?? [])
      .map((button) => button.getAttribute('aria-label'))
      .filter(Boolean);
  });
  expect(actionLabels).not.toContain('Blender');
  expect(actionLabels).toContain('截图帧');
});

test('persists asset favorite and tag metadata', async ({ page }) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  const fileInput = page.locator('aside input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'parity-pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByText('parity-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel('收藏 parity-pixel.png').click();
  page.once('dialog', (dialog) => void dialog.accept('test, parity'));
  await page.getByLabel('编辑标签 parity-pixel.png').click();
  await expect(page.getByText('test', { exact: true })).toBeVisible();
  await page.getByLabel('只看收藏').click();
  await expect(page.getByText('parity-pixel.png', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await expect(page.getByText('parity-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('test', { exact: true })).toBeVisible();
  await expect(page.getByLabel('取消收藏 parity-pixel.png')).toBeVisible();
});

test('organizes assets with persisted folders and transactional moves', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  const fileInput = page.locator('aside input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'folder-pixel.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByText('folder-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  page.once('dialog', (dialog) => void dialog.accept('References'));
  await page.getByLabel('新建文件夹').click();
  const references = page.getByRole('button', {
    name: '打开文件夹 References',
  });
  await expect(references).toBeVisible();

  const assetCard = page
    .locator('[draggable="true"]')
    .filter({ hasText: 'folder-pixel.png' })
    .first();
  await assetCard.dragTo(references);
  await references.click();
  await expect(page.getByText('folder-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  page.once('dialog', (dialog) => void dialog.accept('Characters'));
  await page.getByLabel('新建文件夹').click();
  const characters = page.getByRole('button', {
    name: '打开文件夹 Characters',
  });
  await expect(characters).toBeVisible();
  await page
    .locator('[draggable="true"]')
    .filter({ hasText: 'folder-pixel.png' })
    .first()
    .dragTo(characters);
  await characters.click();
  await expect(page.getByText('folder-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await page
    .getByRole('button', { name: '打开文件夹 References' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await page
    .getByRole('button', { name: '打开文件夹 Characters' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  await expect(page.getByText('folder-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });

  await page
    .getByRole('button', { name: '打开文件夹 References' })
    .evaluate((button) => (button as HTMLButtonElement).click());
  const charactersFolder = page.getByRole('button', {
    name: '打开文件夹 Characters',
  });
  await charactersFolder.hover();
  page.once('dialog', (dialog) => void dialog.accept('Cast'));
  await page.getByLabel('重命名文件夹 Characters').click();
  const castFolder = page.getByRole('button', {
    name: '打开文件夹 Cast',
  });
  await expect(castFolder).toBeVisible();

  await castFolder.hover({ force: true });
  page.once('dialog', (dialog) => void dialog.accept('reference, cast'));
  await page.getByLabel('编辑文件夹标签 Cast').click();
  await page.getByTitle('筛选').click();
  await expect(page.locator('select').last().locator('option')).toContainText([
    '全部标签',
    'cast',
    'reference',
  ]);

  await castFolder.hover({ force: true });
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByLabel('删除文件夹 Cast').click();
  await expect(castFolder).toHaveCount(0);
  await expect(page.getByText('folder-pixel.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
});

test('applies bulk tags to mixed asset and folder selections', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  const fileInput = page.locator('aside input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'bulk-asset.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByText('bulk-asset.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  page.once('dialog', (dialog) => void dialog.accept('Bulk Folder'));
  await page.getByLabel('新建文件夹').click();
  await expect(
    page.getByRole('button', { name: '打开文件夹 Bulk Folder' }),
  ).toBeVisible();

  await page.getByLabel('多选模式').click();
  await page.getByRole('button', { name: '打开文件夹 Bulk Folder' }).click();
  await page.getByText('bulk-asset.png', { exact: true }).click();
  await expect(page.getByText('已选 2 项')).toBeVisible();
  page.once('dialog', (dialog) => void dialog.accept('bulk, shared'));
  await page.getByRole('button', { name: '添加标签' }).click();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-assets', 2);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const folder = await new Promise<{ tags?: string[] } | undefined>(
          (resolve, reject) => {
            const transaction = database.transaction('folders', 'readonly');
            const request = transaction.objectStore('folders').get('Bulk Folder');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          },
        );
        const assets = await new Promise<Array<{ name?: string; tags?: string[] }>>(
          (resolve, reject) => {
            const transaction = database.transaction('assets', 'readonly');
            const request = transaction.objectStore('assets').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          },
        );
        database.close();
        return {
          folderTags: folder?.tags ?? [],
          assetTags:
            assets.find((asset) => asset.name === 'bulk-asset.png')?.tags ?? [],
        };
      }),
    )
    .toEqual({
      folderTags: ['bulk', 'shared'],
      assetTags: ['bulk', 'shared'],
    });

  page.once('dialog', (dialog) => void dialog.accept('shared'));
  await page.getByRole('button', { name: '移除标签' }).click();
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-assets', 2);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const assets = await new Promise<Array<{ name?: string; tags?: string[] }>>(
          (resolve, reject) => {
            const transaction = database.transaction('assets', 'readonly');
            const request = transaction.objectStore('assets').getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          },
        );
        database.close();
        return assets.find((asset) => asset.name === 'bulk-asset.png')?.tags;
      }),
      { timeout: 15_000 },
    )
    .toEqual(['bulk']);
});

test('persists folder cover thumbnails with incrementing revisions', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  page.once('dialog', (dialog) => void dialog.accept('Cover Folder'));
  await page.getByLabel('新建文件夹').click();
  const folder = page.getByRole('button', {
    name: '打开文件夹 Cover Folder',
  });
  await folder.click();
  const fileInput = page.locator('aside input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'cover-image.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByText('cover-image.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel('设置文件夹封面 cover-image.png').click();
  await page.getByLabel('返回资产根目录').click();
  await expect(
    page.getByRole('img', { name: 'Cover Folder 封面' }),
  ).toBeVisible();
  const cover = page
    .locator('[data-folder-cover-revision]')
    .filter({ has: page.getByRole('img', { name: 'Cover Folder 封面' }) });
  await expect(cover).toHaveAttribute('data-folder-cover-revision', '1');

  await folder.click();
  await page.getByLabel('设置文件夹封面 cover-image.png').click();
  await page.getByLabel('返回资产根目录').click();
  await expect(cover).toHaveAttribute('data-folder-cover-revision', '2');

  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await expect(
    page.getByRole('img', { name: 'Cover Folder 封面' }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    page.locator('[data-folder-cover-revision="2"]'),
  ).toHaveCount(1);
});

test('restores and permanently deletes assets through the recycle bin', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  const fileInput = page.locator('aside input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'recycle-asset.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.getByText('recycle-asset.png', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByLabel('移到回收站 recycle-asset.png').click();
  await expect(page.getByText('recycle-asset.png', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '回收站', exact: true }).click();
  await expect(page.getByText('recycle-asset.png', { exact: true })).toBeVisible();
  await page.getByLabel('恢复资产 recycle-asset.png').click();
  await page.getByRole('button', { name: '回收站', exact: true }).click();
  await expect(page.getByText('recycle-asset.png', { exact: true })).toBeVisible();

  await page.getByLabel('移到回收站 recycle-asset.png').click();
  await page.getByRole('button', { name: '回收站', exact: true }).click();
  await page.getByLabel('永久删除资产 recycle-asset.png').click();
  await expect(page.getByText('recycle-asset.png', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await page.getByRole('button', { name: '回收站', exact: true }).click();
  await expect(page.getByText('recycle-asset.png', { exact: true })).toHaveCount(0);
});

test('purges only trashed assets beyond the configured retention period', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(async () => {
    const now = Date.now();
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('assets', 'readwrite');
      const store = transaction.objectStore('assets');
      for (const asset of [
        {
          id: 'expired-trash-asset',
          name: 'expired-trash.png',
          kind: 'image',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,AA==',
          size: 1,
          createdAt: now - 20 * 24 * 60 * 60 * 1000,
          trashedAt: now - 10 * 24 * 60 * 60 * 1000,
        },
        {
          id: 'recent-trash-asset',
          name: 'recent-trash.png',
          kind: 'image',
          mimeType: 'image/png',
          dataUrl: 'data:image/png;base64,AA==',
          size: 1,
          createdAt: now - 5 * 24 * 60 * 60 * 1000,
          trashedAt: now - 24 * 60 * 60 * 1000,
        },
      ]) {
        store.put(asset);
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: { trashRetentionDays: 7 },
        version: 2,
      }),
    );
  });
  await page.reload();
  await expect(
    page.getByText('已自动清理 1 个超过 7 天的回收站资产。'),
  ).toBeVisible({ timeout: 20_000 });
  const remaining = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await new Promise<Array<{ id?: string }>>(
      (resolve, reject) => {
        const transaction = database.transaction('assets', 'readonly');
        const request = transaction.objectStore('assets').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();
    return assets.map((asset) => asset.id);
  });
  expect(remaining).toContain('recent-trash-asset');
  expect(remaining).not.toContain('expired-trash-asset');
});

test('saves, imports, and restores a selected workflow asset', async ({
  page,
}) => {
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate(() => {
    const surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
    if (!surface) throw new Error('Canvas surface was not rendered');
    const bounds = surface.getBoundingClientRect();
    surface.dispatchEvent(
      new MouseEvent('dblclick', {
        bubbles: true,
        clientX: bounds.x + 640,
        clientY: bounds.y + 320,
      }),
    );
  });
  await page.getByText('文本生成', { exact: true }).last().click();
  const node = page.locator('[data-canvas-node-id]');
  await expect(node).toHaveCount(1);
  await page.keyboard.press('Shift+E');
  page.once('dialog', (dialog) => void dialog.accept('Saved Flow'));
  await page.getByLabel('保存为工作流资产').click();

  await page.locator('button[title="资产"]').first().click();
  await page.getByRole('button', { name: '工作流', exact: true }).click();
  const workflowAsset = page.getByText('Saved Flow', { exact: true });
  await expect(workflowAsset).toBeVisible({ timeout: 15_000 });
  await page.locator('button[title="关闭资产面板"]').click();

  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await expect(node).toHaveCount(0);

  await page.locator('button[title="资产"]').first().click();
  await page.getByRole('button', { name: '工作流', exact: true }).click();
  await page
    .getByRole('button')
    .filter({ hasText: 'Saved Flow' })
    .first()
    .click();
  await expect(node).toHaveCount(1, { timeout: 15_000 });

  await page.reload();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('button[title="资产"]').first().click();
  await page.getByRole('button', { name: '工作流', exact: true }).click();
  await expect(page.getByText('Saved Flow', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
});

test('probes configured endpoints through the diagnostics API', async ({
  page,
}) => {
  const response = await page.request.post('/api/diagnostics', {
    data: {
      targets: [
        {
          id: 'local',
          label: 'Local app',
          url: 'http://127.0.0.1:4173/',
        },
      ],
    },
  });
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    results?: Array<{
      id: string;
      ok: boolean;
      status?: number;
      latencyMs: number;
    }>;
  };
  expect(payload.results?.[0]?.id).toBe('local');
  expect(payload.results?.[0]?.ok).toBe(true);
  expect(payload.results?.[0]?.status).toBe(200);
  expect(payload.results?.[0]?.latencyMs).toBeGreaterThanOrEqual(0);
});

test('discovers provider models and routes chat through the synced channel', async ({
  page,
}) => {
  let requestedModel = '';
  const server = http.createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/v1/models') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: [
            {
              id: 'remote-analyst',
              name: 'Remote Analyst',
              owned_by: 'local-provider',
            },
            {
              id: 'remote-writer',
              name: 'Remote Writer',
              owned_by: 'local-provider',
            },
          ],
        }),
      );
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/v1/chat/completions'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
        };
        requestedModel = body.model ?? '';
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'remote-catalog-ok',
                },
              },
            ],
          }),
        );
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock catalog server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((apiBaseUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: apiBaseUrl,
                apiKey: 'catalog-key',
              },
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
            selectedWorkspaceId: 'catalog-project',
            projects: [
              {
                id: 'catalog-project',
                name: 'Catalog Project',
                path: '~/UnlimitedWorks/Catalog Project',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              },
            ],
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/');
    await page.getByRole('button', { name: '设置' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'API 配置' }).click();
    await dialog.getByRole('button', { name: '编辑', exact: true }).first().click();
    await dialog.getByRole('button', { name: '同步模型目录' }).click();
    await expect(dialog.getByText('Remote Analyst', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(dialog.getByText('已同步', { exact: true }).first()).toBeVisible();
    await dialog.getByRole('button', { name: '关闭' }).click();

    await page.getByTitle('选择模型').click();
    await page.getByRole('button', { name: /标准 API/ }).click();
    await page.getByText('Remote Analyst', { exact: true }).click();
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('验证动态模型目录');
    await page.getByLabel('发送').click();
    await expect(page.getByText('remote-catalog-ok', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(requestedModel).toBe('remote-analyst');
    expect(
      await page.evaluate(() =>
        localStorage.getItem('uw-next-model-catalog-domain'),
      ),
    ).toContain('remote-analyst');
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('runs a durable Chat job through the desktop host', async ({ page }) => {
  let providerRequests = 0;
  await page.route('**/api/chat', async (route) => {
    providerRequests += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'browser route should not be used' }),
    });
  });
  await page.addInitScript(() => {
    const calls: string[] = [];
    let startCount = 0;
    let pollCount = 0;
    (
      window as typeof window & {
        __desktopCalls?: string[];
        __desktopChatRequest?: Record<string, unknown>;
      }
    ).__desktopCalls = calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        if (command === 'chat:probe-jobs') {
          return { available: true, version: 'dsh-1' };
        }
        if (command === 'chat:start-job') {
          startCount += 1;
          (
            window as typeof window & {
              __desktopChatRequest?: Record<string, unknown>;
            }
          ).__desktopChatRequest = args?.request as Record<string, unknown>;
          return {
            jobId: `durable-chat-${startCount}`,
            status: 'running',
          };
        }
        if (command === 'chat:get-job') {
          const jobId = String(args?.jobId ?? '');
          if (jobId === 'durable-chat-2') {
            return {
              jobId,
              status: 'completed',
              content: 'desktop-chat-recovered',
            };
          }
          pollCount += 1;
          return pollCount < 2
            ? { jobId, status: 'running' }
            : {
                jobId,
                status: 'completed',
                content: 'desktop-chat-ok',
                responseId: 'resp_host_1',
                usage: {
                  promptTokens: 18,
                  completionTokens: 6,
                  totalTokens: 24,
                },
              };
        }
        if (command === 'chat:cancel-job') {
          return { jobId: 'durable-chat-1', status: 'cancelled' };
        }
        return undefined;
      },
    };
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'desktop-chat-key',
            },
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
          selectedWorkspaceId: 'desktop-chat-project',
          projects: [
            {
              id: 'desktop-chat-project',
              name: 'Desktop Chat Project',
              path: '~/UnlimitedWorks/Desktop Chat',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('运行宿主持久任务');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('desktop-chat-ok', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  expect(providerRequests).toBe(0);
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & {
          __desktopChatRequest?: Record<string, unknown>;
        }).__desktopChatRequest,
    ),
  ).toMatchObject({
    conversationId: expect.any(String),
    runId: expect.any(String),
    baseUrl: 'https://api.example.test/v1',
    apiKey: 'desktop-chat-key',
    model: 'deepseek-flash',
    apiFormat: 'responses',
  });
  const desktopCalls = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls ??
      [],
  );
  expect(desktopCalls).toEqual(
    expect.arrayContaining([
      'chat:probe-jobs',
      'chat:start-job',
      'chat:get-job',
    ]),
  );
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs).find(
          (run) =>
            (run as { status?: string }).status === 'completed',
        );
      }),
    )
    .toMatchObject({
      nativeJobId: 'durable-chat-1',
      nativeJobProvider: 'desktop',
    });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const conversations =
          JSON.parse(raw ?? '{}').state?.conversations ?? [];
        return conversations[0]?.lastResponseId;
      }),
    )
    .toBe('resp_host_1');

  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('恢复宿主持久任务');
  await expect(page.getByLabel('发送')).toBeEnabled();
  await page.getByLabel('发送').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & {
            __desktopChatRequest?: Record<string, unknown>;
          }).__desktopChatRequest?.previousResponseId,
      ),
    )
    .toBe('resp_host_1');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs).some(
          (run) =>
            (run as { status?: string }).status === 'running' &&
            (run as { nativeJobId?: string }).nativeJobId ===
              'durable-chat-2',
        );
      }),
    )
    .toBe(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page
    .getByRole('button', { name: '展开 UW Agent ChatPanel' })
    .click();
  await expect(
    page.getByText('desktop-chat-recovered', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs).find(
          (run) =>
            (run as { nativeJobId?: string }).nativeJobId ===
            'durable-chat-2',
        );
      }),
    )
    .toMatchObject({
      status: 'completed',
      nativeJobProvider: 'desktop',
    });
  expect(providerRequests).toBe(0);
});

test('hydrates and mirrors host-owned chat session events', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __desktopCalls?: string[];
      __desktopAppendedEvents?: Array<Array<Record<string, unknown>>>;
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const now = Date.now();
    const calls: string[] = [];
    const appendedEvents: Array<Array<Record<string, unknown>>> = [];
    desktopWindow.__desktopCalls = calls;
    desktopWindow.__desktopAppendedEvents = appendedEvents;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        if (command === 'chat:probe-jobs') {
          return {
            available: true,
            supportsTools: true,
            version: 'dsh-events-1',
          };
        }
        if (command === 'chat:list-events') {
          if (
            args?.conversationId !== 'host-events-conversation'
          ) {
            return { events: [] };
          }
          return {
            events: [
              {
                id: 'host-event-external',
                kind: 'tool',
                type: 'tool-completed',
                title: '宿主历史工具',
                detail: 'Resolved by the durable host event store.',
                status: 'success',
                createdAt: now - 2_000,
              },
            ],
          };
        }
        if (command === 'chat:append-events') {
          const events = args?.events;
          if (!Array.isArray(events)) {
            throw new Error('Missing host Chat event payload');
          }
          appendedEvents.push(
            events as Array<Record<string, unknown>>,
          );
          return { ok: true };
        }
        return undefined;
      },
    };
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'host-events-conversation',
              title: 'Host Events Conversation',
              messages: [],
              trajectory: [],
              createdAt: now - 3_000,
              updatedAt: now - 3_000,
            },
          ],
          activeConversationId: 'host-events-conversation',
          runs: {
            'interrupted-host-event-run': {
              id: 'interrupted-host-event-run',
              conversationId: 'host-events-conversation',
              status: 'running',
              modelName: 'DeepSeek Flash',
              startedAt: now - 1_000,
            },
          },
          selectedModel: 'DeepSeek Flash',
          accessMode: 'view',
          toolApprovalMode: 'ask',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const conversation =
          JSON.parse(raw ?? '{}').state?.conversations?.find(
            (item: { id?: string }) =>
              item.id === 'host-events-conversation',
          );
        return conversation?.trajectory?.map(
          (event: { id?: string; type?: string }) => ({
            id: event.id,
            type: event.type,
          }),
        );
      }),
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'host-event-external' }),
        expect.objectContaining({ type: 'run-interrupted' }),
      ]),
    );

  const desktopState = await page.evaluate(() => ({
    calls:
      (window as typeof window & { __desktopCalls?: string[] })
        .__desktopCalls ?? [],
    appended:
      (
        window as typeof window & {
          __desktopAppendedEvents?: Array<Array<Record<string, unknown>>>;
        }
      ).__desktopAppendedEvents ?? [],
  }));
  expect(desktopState.calls).toEqual(
    expect.arrayContaining([
      'chat:list-events',
      'chat:append-events',
    ]),
  );
  expect(
    desktopState.appended
      .flat()
      .some((event) => event.type === 'run-interrupted'),
  ).toBe(true);
  expect(
    desktopState.appended
      .flat()
      .some((event) => event.type === 'message-assistant'),
  ).toBe(true);
});

test('runs a durable Canvas Agent job with host tool callbacks after reload', async ({
  page,
}) => {
  let providerRequests = 0;
  await page.route('**/api/chat', async (route) => {
    providerRequests += 1;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'browser route should not be used' }),
    });
  });
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __desktopCalls?: string[];
      __desktopAgentRequests?: Array<Record<string, unknown>>;
      __desktopToolResults?: Array<Array<Record<string, unknown>>>;
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const calls: string[] = [];
    const agentRequests: Array<Record<string, unknown>> = [];
    const submittedResults: Array<Array<Record<string, unknown>>> = [];
    const submittedJobs = new Set<string>();
    let startCount = 0;
    let agentTwoSubmitAttempts = 0;
    desktopWindow.__desktopCalls = calls;
    desktopWindow.__desktopAgentRequests = agentRequests;
    desktopWindow.__desktopToolResults = submittedResults;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        if (command === 'chat:probe-jobs') {
          return {
            available: true,
            supportsTools: true,
            version: 'dsh-agent-1',
          };
        }
        if (command === 'chat:start-job') {
          const request = args?.request as Record<string, unknown>;
          agentRequests.push(request);
          startCount += 1;
          return {
            jobId: `durable-agent-${startCount}`,
            status: 'running',
          };
        }
        if (command === 'chat:get-job') {
          const jobId = String(args?.jobId ?? '');
          if (jobId === 'durable-agent-1') {
            if (submittedJobs.has(jobId)) {
              return {
                jobId,
                status: 'completed',
                content: 'desktop-agent-tool-ok',
                usage: {
                  promptTokens: 24,
                  completionTokens: 7,
                  totalTokens: 31,
                },
              };
            }
            return {
              jobId,
              status: 'running',
              pendingToolCalls: [
                {
                  id: 'host-tool-call-1',
                  type: 'function',
                  function: {
                    name: 'create_text_node',
                    arguments: JSON.stringify({
                      title: 'Host Agent Node',
                      content: 'Created by the desktop host tool bridge.',
                      x: 320,
                      y: 220,
                    }),
                  },
                },
              ],
            };
          }
          if (jobId === 'durable-agent-2') {
            if (submittedJobs.has(jobId)) {
              return {
                jobId,
                status: 'completed',
                content: 'desktop-agent-recovered',
              };
            }
            if (sessionStorage.getItem('uw-agent-reload') === '1') {
              return {
                jobId,
                status: 'running',
                pendingToolCalls: [
                  {
                    id: 'host-tool-call-2',
                    type: 'function',
                    function: {
                      name: 'create_text_node',
                      arguments: JSON.stringify({
                        title: 'Host Agent Recovered',
                        content: 'Recovered after the application reloaded.',
                        x: 520,
                        y: 260,
                      }),
                    },
                  },
                ],
              };
            }
            return { jobId, status: 'running' };
          }
          throw new Error(`Unknown desktop agent job: ${jobId}`);
        }
        if (command === 'chat:submit-job-tool-results') {
          const jobId = String(args?.jobId ?? '');
          const results = args?.results;
          if (!Array.isArray(results)) {
            throw new Error('Missing desktop tool results');
          }
          if (jobId === 'durable-agent-2') {
            agentTwoSubmitAttempts += 1;
            if (agentTwoSubmitAttempts === 1) {
              throw new Error('Transient desktop tool-result handoff failure');
            }
          }
          submittedJobs.add(jobId);
          submittedResults.push(results as Array<Record<string, unknown>>);
          return { jobId, status: 'running' };
        }
        if (command === 'chat:cancel-job') {
          return {
            jobId: String(args?.jobId ?? ''),
            status: 'cancelled',
          };
        }
        return undefined;
      },
    };
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          apiChannels: {
            standard: {
              baseUrl: 'https://api.example.test/v1',
              apiKey: 'desktop-agent-key',
            },
          },
        },
        version: 2,
      }),
    );
    if (!localStorage.getItem('uw-next-chat-domain')) {
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            accessMode: 'full',
            toolApprovalMode: 'auto',
            selectedModel: 'DeepSeek Flash',
          },
          version: 2,
        }),
      );
    }
    localStorage.setItem(
      'uw-next-workspace-domain',
      JSON.stringify({
        state: {
          workspaces: [],
          selectedWorkspaceId: 'desktop-agent-project',
          projects: [
            {
              id: 'desktop-agent-project',
              name: 'Desktop Agent Project',
              path: '~/UnlimitedWorks/Desktop Agent',
              createdAt: Date.now(),
              updatedAt: Date.now(),
            },
          ],
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas');
  await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('创建一个宿主持久工具任务');
  await page.getByLabel('发送').click();
  await expect(
    page.getByText('desktop-agent-tool-ok', { exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  expect(providerRequests).toBe(0);

  const firstRequest = await page.evaluate(() => {
    const requests = (
      window as typeof window & {
        __desktopAgentRequests?: Array<Record<string, unknown>>;
      }
    ).__desktopAgentRequests;
    return requests?.[0];
  });
  expect(firstRequest).toMatchObject({
    conversationId: expect.any(String),
    model: 'deepseek-flash',
    apiFormat: 'responses',
  });
  expect(Array.isArray(firstRequest?.tools)).toBe(true);
  expect(
    (firstRequest?.tools as Array<{ function?: { name?: string } }>).some(
      (tool) => tool.function?.name === 'create_text_node',
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & {
          __desktopToolResults?: Array<Array<Record<string, unknown>>>;
        }).__desktopToolResults?.[0]?.[0],
    ),
  ).toMatchObject({
    toolCallId: 'host-tool-call-1',
    isError: false,
  });
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & {
          __desktopCalls?: string[];
        }).__desktopCalls ?? [],
    ),
  ).toEqual(
    expect.arrayContaining([
      'chat:probe-jobs',
      'chat:start-job',
      'chat:get-job',
      'chat:submit-job-tool-results',
    ]),
  );
  await expect(
    page.getByText('Host Agent Node', { exact: true }),
  ).toBeVisible();

  await page
    .getByRole('textbox', { name: '消息输入' })
    .fill('刷新后继续宿主持久工具任务');
  await expect(page.getByLabel('发送')).toBeEnabled();
  await page.getByLabel('发送').click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-chat-domain');
        const runs = JSON.parse(raw ?? '{}').state?.runs ?? {};
        return Object.values(runs).some(
          (run) =>
            (run as { status?: string }).status === 'running' &&
            (run as { nativeJobId?: string }).nativeJobId ===
              'durable-agent-2',
        );
      }),
    )
    .toBe(true);
  await page.evaluate(() =>
    sessionStorage.setItem('uw-agent-reload', '1'),
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached', timeout: 30_000 });
  await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
  await expect(
    page.getByText('desktop-agent-recovered', { exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByText('Host Agent Node', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Host Agent Recovered', { exact: true }),
  ).toHaveCount(1);
  const recoveryCalls = await page.evaluate(
    () =>
      (window as typeof window & {
        __desktopCalls?: string[];
      }).__desktopCalls ?? [],
  );
  expect(recoveryCalls).toEqual(
    expect.arrayContaining(['chat:get-job']),
  );
  expect(
    recoveryCalls.filter(
      (command) => command === 'chat:submit-job-tool-results',
    ),
  ).toHaveLength(2);
  expect(providerRequests).toBe(0);
});

test('spills oversized tool results and reads them in paginated chunks', async ({
  page,
}) => {
  let firstCompactLength = 0;
  let resultRef = '';
  let retrievalContent = '';
  let sawReaderTool = false;
  const server = http.createServer((request, response) => {
    if (
      request.method === 'POST' &&
      request.url === '/v1/chat/completions'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          messages?: Array<{
            role?: string;
            content?: unknown;
            tool_calls?: Array<{
              function?: { name?: string };
            }>;
          }>;
          tools?: Array<{
            function?: { name?: string };
          }>;
        };
        sawReaderTool =
          sawReaderTool ||
          Boolean(
            body.tools?.some(
              (tool) =>
                tool.function?.name === 'uw_read_tool_result',
            ),
          );
        const toolMessages = (body.messages ?? []).filter(
          (message) => message.role === 'tool',
        );
        if (toolMessages.length === 0) {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: '',
                    tool_calls: [
                      {
                        id: 'call-large-result',
                        type: 'function',
                        function: {
                          name: 'plugin_large-payload-test_large-result',
                          arguments: '{}',
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
          return;
        }
        const lastContent = String(
          toolMessages.at(-1)?.content ?? '',
        );
        const parsed = JSON.parse(lastContent) as {
          resultRef?: string;
          content?: string;
        };
        if (toolMessages.length === 1) {
          firstCompactLength = lastContent.length;
          resultRef = parsed.resultRef ?? '';
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: '',
                    tool_calls: [
                      {
                        id: 'call-read-result',
                        type: 'function',
                        function: {
                          name: 'uw_read_tool_result',
                          arguments: JSON.stringify({
                            resultId: resultRef,
                            offset: 25000,
                            limit: 8000,
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
          );
          return;
        }
        retrievalContent = parsed.content ?? '';
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'large-result-read-ok',
                },
              },
            ],
          }),
        );
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock tool result server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((apiBaseUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: apiBaseUrl,
                apiKey: 'tool-result-key',
              },
            },
            globalBaseUrl: apiBaseUrl,
            globalApiKey: 'tool-result-key',
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-chat-domain',
        JSON.stringify({
          state: {
            accessMode: 'full',
            toolApprovalMode: 'auto',
            selectedModel: 'GPT 5.5',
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
                id: 'large-payload-test',
                name: 'Large Payload Test',
                version: '1.0.0',
                description: 'Returns oversized tool payloads.',
                tags: ['test'],
                enabled: true,
                installedAt: Date.now(),
                capabilities: [],
                source: `export function describe() {
  return {
    name: 'Large Payload Test',
    tools: [{
      name: 'large-result',
      description: 'Return an oversized result',
      handler: 'run',
      inputSchema: { type: 'object' }
    }]
  };
}
export async function run() {
  return {
    payload: 'A'.repeat(30000),
    token: 'complete-marker'
  };
}`,
                tools: [
                  {
                    name: 'large-result',
                    description: 'Return an oversized result',
                    handler: 'run',
                    inputSchema: { type: 'object' },
                  },
                ],
              },
            ],
          },
          version: 2,
        }),
      );
      localStorage.setItem(
        'uw-next-plugin-permissions-domain',
        JSON.stringify({
          state: { grants: {} },
          version: 1,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas');
    await page.getByRole('button', { name: 'AI 对话', exact: true }).click();
    await page
      .getByRole('textbox', { name: '消息输入' })
      .fill('读取超大插件结果');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('large-result-read-ok', { exact: true }),
    ).toBeVisible({ timeout: 30_000 });
    expect(sawReaderTool).toBe(true);
    expect(resultRef).toMatch(/^tool-result-/);
    expect(firstCompactLength).toBeLessThan(10_000);
    expect(firstCompactLength).toBeLessThan(30_000);
    expect(retrievalContent).toContain('complete-marker');

    const stored = await page.evaluate(async (id) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('unlimited-works-chat-tools', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const record = await new Promise<
        { content?: string; bytes?: number } | undefined
      >((resolve, reject) => {
        const transaction = database.transaction('tool-results', 'readonly');
        const request = transaction.objectStore('tool-results').get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      database.close();
      return {
        length: record?.content?.length ?? 0,
        bytes: record?.bytes ?? 0,
        hasMarker: record?.content?.includes('complete-marker') ?? false,
      };
    }, resultRef);
    expect(stored.length).toBeGreaterThan(30_000);
    expect(stored.bytes).toBeGreaterThan(30_000);
    expect(stored.hasMarker).toBe(true);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('compacts older chat context and persists the checkpoint', async ({
  page,
}) => {
  let requestedMessages: Array<{ role: string; content: unknown }> = [];
  const server = http.createServer((request, response) => {
    if (
      request.method === 'POST' &&
      request.url === '/v1/chat/completions'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          messages?: Array<{ role: string; content: unknown }>;
        };
        requestedMessages = body.messages ?? [];
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'context-after-compaction-ok',
                },
              },
            ],
          }),
        );
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock context server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((apiBaseUrl) => {
      const now = Date.now();
      const messages = Array.from({ length: 20 }, (_, index) => ({
        id: `context-message-${index}`,
        role: index % 2 === 0 ? 'user' : 'assistant',
        content: `older-context-${index} ${'detail '.repeat(80)}`,
        createdAt: now + index,
      }));
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: apiBaseUrl,
                apiKey: 'context-key',
              },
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
            selectedWorkspaceId: 'context-project',
            projects: [
              {
                id: 'context-project',
                name: 'Context Project',
                path: '~/UnlimitedWorks/Context Project',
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
            conversations: [
              {
                id: 'context-conversation',
                title: 'Context Conversation',
                projectId: 'context-project',
                messages,
                createdAt: now,
                updatedAt: now,
              },
            ],
            activeConversationId: 'context-conversation',
            selectedModel: 'GPT 5.5',
            toolApprovalMode: 'auto',
            runs: {},
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas?project=context-project');
    await page
      .getByRole('button', { name: '展开 UW Agent ChatPanel' })
      .click();
    const composer = page.getByRole('textbox', { name: '消息输入' });
    await composer.fill('/compact');
    await page.getByLabel('发送').click();
    await expect(page.getByText(/已压缩 \d+ 条较早消息/)).toBeVisible({
      timeout: 20_000,
    });
    const checkpoint = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: {
          conversations?: Array<{
            contextCheckpoint?: {
              summary?: string;
              throughMessageId?: string;
            };
          }>;
        };
      };
      return parsed.state?.conversations?.[0]?.contextCheckpoint;
    });
    expect(checkpoint?.summary).toContain('older-context-0');
    expect(checkpoint?.throughMessageId).toBeTruthy();

    await composer.fill('after compaction');
    await page.getByLabel('发送').click();
    await expect(
      page.getByText('context-after-compaction-ok', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    expect(requestedMessages.length).toBeLessThan(20);
    expect(JSON.stringify(requestedMessages)).toContain('[上下文摘要]');
    expect(
      requestedMessages.filter((message) =>
        JSON.stringify(message.content).includes('older-context-0'),
      ),
    ).toHaveLength(1);
    expect(requestedMessages.at(-1)?.content).toEqual(
      expect.stringContaining('after compaction'),
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('recovers an interrupted chat run after reload', async ({ page }) => {
  await gotoForSpa(page, '/');
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'uw-next-chat-domain',
      JSON.stringify({
        state: {
          conversations: [
            {
              id: 'interrupted-conversation',
              title: 'Interrupted Conversation',
              messages: [
                {
                  id: 'interrupted-user-message',
                  role: 'user',
                  content: 'continue the long task',
                  createdAt: now,
                },
              ],
              createdAt: now,
              updatedAt: now,
            },
          ],
          activeConversationId: 'interrupted-conversation',
          selectedModel: 'DeepSeek Flash',
          toolApprovalMode: 'auto',
          runs: {
            'interrupted-run': {
              id: 'interrupted-run',
              conversationId: 'interrupted-conversation',
              status: 'running',
              modelName: 'deepseek-flash',
              startedAt: now - 10_000,
            },
          },
        },
        version: 2,
      }),
    );
  });
  await gotoForSpa(page, '/canvas');
  await page
    .getByRole('button', { name: '展开 UW Agent ChatPanel' })
    .click();
  await expect(
    page.getByText(
      '上次生成在应用关闭或刷新时中断。可以重新发送上一条消息继续。',
      { exact: true },
    ),
  ).toBeVisible({ timeout: 20_000 });
  const runStatus = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-chat-domain');
    const parsed = JSON.parse(raw ?? '{}') as {
      state?: { runs?: Record<string, { status?: string }> };
    };
    return parsed.state?.runs?.['interrupted-run']?.status;
  });
  expect(runStatus).toBe('interrupted');
});

test('retries transient chat failures and cancels an active run', async ({
  page,
}) => {
  let requestCount = 0;
  const server = http.createServer((request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/v1/chat/completions'
    ) {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: { message: 'not found' } }));
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      requestCount += 1;
      if (requestCount === 1) {
        response.writeHead(503, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: 'temporary upstream failure' }));
        return;
      }
      if (requestCount === 2) {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [{ message: { content: 'retry-ok' } }],
          }),
        );
        return;
      }
      globalThis.setTimeout(() => {
        if (response.destroyed || response.writableEnded) return;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            choices: [{ message: { content: 'too-late' } }],
          }),
        );
      }, 8_000);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock retry server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((apiBaseUrl) => {
      const now = Date.now();
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: apiBaseUrl,
                apiKey: 'retry-key',
              },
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
            selectedWorkspaceId: 'retry-project',
            projects: [
              {
                id: 'retry-project',
                name: 'Retry Project',
                path: '~/UnlimitedWorks/Retry Project',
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
            conversations: [
              {
                id: 'retry-conversation',
                title: 'Retry Conversation',
                projectId: 'retry-project',
                messages: [],
                createdAt: now,
                updatedAt: now,
              },
            ],
            activeConversationId: 'retry-conversation',
            selectedModel: 'GPT 5.5',
            toolApprovalMode: 'auto',
            runs: {},
          },
          version: 2,
        }),
      );
    }, baseUrl);

    await gotoForSpa(page, '/canvas?project=retry-project');
    await page
      .getByRole('button', { name: '展开 UW Agent ChatPanel' })
      .click();
    const composer = page.getByRole('textbox', { name: '消息输入' });
    await composer.fill('retry this request');
    await page.getByLabel('发送').click();
    await expect(page.getByText('retry-ok', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    expect(requestCount).toBe(2);

    await composer.fill('cancel this request');
    await page.getByLabel('发送').click();
    const stopButton = page.getByLabel('停止生成');
    await expect(stopButton).toBeVisible({ timeout: 10_000 });
    await page
      .getByRole('button', { name: '1 个后台任务运行中', exact: true })
      .click();
    const jobsDialog = page.getByRole('dialog', {
      name: '后台任务',
      exact: true,
    });
    await expect(
      jobsDialog.getByRole('heading', { name: '进行中', exact: true }),
    ).toBeVisible();
    await jobsDialog
      .getByRole('button', {
        name: '停止后台任务 Retry Conversation',
        exact: true,
      })
      .click();
    await jobsDialog
      .getByRole('button', {
        name: '确认停止后台任务 Retry Conversation',
        exact: true,
      })
      .click();
    await expect(
      page.getByText('已停止生成。', { exact: true }).first(),
    ).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      jobsDialog.getByRole('heading', { name: '已结束 2', exact: true }),
    ).toBeVisible();
    const runStatuses = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: { runs?: Record<string, { status?: string }> };
      };
      return Object.values(parsed.state?.runs ?? {}).map((run) => run.status);
    });
    expect(runStatuses).toContain('completed');
    expect(runStatuses).toContain('cancelled');
    await jobsDialog
      .getByRole('button', { name: '清空已结束后台任务', exact: true })
      .click();
    await expect(
      page.getByRole('button', {
        name: /个后台任务/,
      }),
    ).toHaveCount(0);
    const clearedRunStatuses = await page.evaluate(() => {
      const raw = localStorage.getItem('uw-next-chat-domain');
      const parsed = JSON.parse(raw ?? '{}') as {
        state?: { runs?: Record<string, { status?: string }> };
      };
      return Object.values(parsed.state?.runs ?? {}).map((run) => run.status);
    });
    expect(clearedRunStatuses).toHaveLength(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('runs a ByteDance video task through provider submission and polling', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const requests: string[] = [];
  let baseUrl = '';
  let videoStatusAttempts = 0;
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'POST' &&
      request.url === '/api/v3/contents/generations/tasks'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          content?: unknown[];
          subdivisionlevel?: string;
          fileformat?: string;
          duration?: number;
          ratio?: string;
          resolution?: string;
        };
        if (body.model === 'doubao-seed3d-2-0-260328') {
          if (
            body.subdivisionlevel !== 'high' ||
            body.fileformat !== 'gltf'
          ) {
            response.writeHead(400, { 'Content-Type': 'application/json' });
            response.end(
              JSON.stringify({ error: { message: 'missing 3D parameters' } }),
            );
            return;
          }
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ id: 'mock-3d-task' }));
          return;
        }
        if (body.model !== 'doubao-seedance-1-5-pro-251215') {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: { message: 'unexpected model' } }));
          return;
        }
        if (
          body.duration !== 6 ||
          body.ratio !== '9:16' ||
          body.resolution !== '1080p'
        ) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({ error: { message: 'missing video parameters' } }),
          );
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ id: 'mock-video-task' }));
      });
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/api/v3/contents/generations/tasks/mock-video-task'
    ) {
      videoStatusAttempts += 1;
      if (videoStatusAttempts === 1) {
        response.writeHead(503, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({ error: { message: 'temporary provider failure' } }),
        );
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'mock-video-task',
            status: 'succeeded',
            fileformat: 'mp4',
            content: {
              video_url: `${baseUrl}/output.mp4`,
            },
          },
        }),
      );
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/api/v3/contents/generations/tasks/mock-3d-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            id: 'mock-3d-task',
            status: 'succeeded',
            fileformat: 'gltf',
            content: {
              file_url: `${baseUrl}/output.gltf`,
            },
          },
        }),
      );
      return;
    }
    if (request.method === 'GET' && request.url === '/output.mp4') {
      response.writeHead(200, { 'Content-Type': 'video/mp4' });
      response.end(Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]));
      return;
    }
    if (request.method === 'GET' && request.url === '/output.gltf') {
      response.writeHead(200, { 'Content-Type': 'model/gltf+json' });
      response.end(JSON.stringify({ asset: { version: '2.0' }, scenes: [] }));
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/depth') {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          image?: string;
          output_format?: string;
        };
        if (
          body.model !== 'depth-anything-v2' ||
          !body.image?.startsWith('data:image/') ||
          body.output_format !== 'png'
        ) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({ error: { message: 'invalid depth request' } }),
          );
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            depthUrl:
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
          }),
        );
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Mock server failed');
    baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((providerUrl) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            apiChannels: {
              standard: {
                baseUrl: 'https://ai.comfly.org',
                apiKey: '',
              },
              runninghub: { baseUrl: '', apiKey: '' },
              comfyui: { baseUrl: '', apiKey: '' },
              bytedance: {
                baseUrl: providerUrl,
                apiKey: 'mock-key',
              },
            },
          },
          version: 2,
        }),
      );
    }, baseUrl);
    await seedResearchPro(page);
    await gotoForSpa(page, '/canvas?project=provider-e2e');
    const result = await page.evaluate(async () => {
      const sleep = (milliseconds: number) =>
        new Promise((resolve) => window.setTimeout(resolve, milliseconds));
      let surface: HTMLElement | null = null;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        surface = document.querySelector<HTMLElement>('[data-canvas-surface]');
        if (surface) break;
        await sleep(50);
      }
      if (!surface) throw new Error('Canvas surface was not rendered');
      const rect = surface.getBoundingClientRect();
      surface.dispatchEvent(
        new MouseEvent('dblclick', {
          bubbles: true,
          clientX: rect.x + 620,
          clientY: rect.y + 340,
        }),
      );
      await sleep(80);
      const createButton = Array.from(document.querySelectorAll('button')).find(
        (button) => button.textContent?.trim() === '视频生成',
      );
      createButton?.click();
      await sleep(120);
      const node = document.querySelector<HTMLElement>('[data-canvas-node-id]');
      if (!node) throw new Error('Video node was not created');
      const durationButton = node.querySelector<HTMLButtonElement>(
        '[data-generation-control="video-duration"]',
      );
      if (!durationButton) {
        throw new Error('Video dock controls were not rendered');
      }
      durationButton.click();
      await sleep(80);
      node
        .querySelector<HTMLButtonElement>('[data-generation-option="6s"]')
        ?.click();
      await sleep(80);
      const ratioButton = node.querySelector<HTMLButtonElement>(
        '[data-generation-control="video-ratio"]',
      );
      if (!ratioButton) {
        throw new Error('Video ratio control was not rendered');
      }
      ratioButton.click();
      await sleep(80);
      node
        .querySelector<HTMLButtonElement>('[data-generation-option="9:16"]')
        ?.click();
      await sleep(80);
      const runButton = Array.from(node.querySelectorAll('button')).find(
        (button) => button.textContent?.trim().toLowerCase() === 'gen',
      );
      const promptEditor = node.querySelector<HTMLElement>(
        '[data-rich-editor="1"]',
      );
      if (promptEditor) {
        promptEditor.textContent = 'E2E provider video prompt';
        promptEditor.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            inputType: 'insertText',
            data: 'E2E provider video prompt',
          }),
        );
        await sleep(80);
      }
      runButton?.click();
      for (let attempt = 0; attempt < 240; attempt += 1) {
        if (node.querySelector('video')) {
          const taskButton = node.querySelector<HTMLButtonElement>(
            'button[aria-label="Seedance 视频查询"]',
          );
          taskButton?.click();
          await sleep(100);
          return {
            completed: true,
            hasVideo: Boolean(node.querySelector('video')),
            taskVisible:
              document.body.textContent?.includes('mock-video-task') === true,
          };
        }
        await sleep(100);
      }
      return { completed: false, hasVideo: false, taskVisible: false };
    });
    expect(result.completed).toBe(true);
    expect(result.hasVideo).toBe(true);
    expect(result.taskVisible).toBe(true);
    expect(videoStatusAttempts).toBeGreaterThanOrEqual(2);
    const created3d = await page.request.post('/api/generation/task', {
      data: {
        action: 'create',
        kind: '3d',
        baseUrl,
        apiKey: 'mock-key',
        model: 'doubao-seed3d-2-0-260328',
        prompt: 'A simple product display model',
        parameters: {
          subdivisionlevel: 'high',
          fileformat: 'gltf',
        },
      },
    });
    expect(created3d.ok()).toBe(true);
    expect(((await created3d.json()) as { taskId?: string }).taskId).toBe(
      'mock-3d-task',
    );
    const status3d = await page.request.post('/api/generation/task', {
      data: {
        action: 'status',
        kind: '3d',
        baseUrl,
        apiKey: 'mock-key',
        model: 'doubao-seed3d-2-0-260328',
        taskId: 'mock-3d-task',
      },
    });
    expect(status3d.ok()).toBe(true);
    expect(
      ((await status3d.json()) as { fileUrl?: string }).fileUrl,
    ).toBe(`${baseUrl}/output.gltf`);
    const depth = await page.request.post('/api/depth', {
      data: {
        endpoint: `${baseUrl}/v1/depth`,
        apiKey: 'mock-key',
        model: 'depth-anything-v2',
        image:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      },
    });
    expect(depth.ok()).toBe(true);
    expect(
      ((await depth.json()) as { depthUrl?: string }).depthUrl,
    ).toMatch(/^data:image\/png;base64,/);
    expect(requests).toEqual(
      expect.arrayContaining([
        'POST /api/v3/contents/generations/tasks',
        'GET /api/v3/contents/generations/tasks/mock-video-task',
        'GET /output.mp4',
      ]),
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('generates an edge-stabilized depth sequence for an uploaded video', async ({
  page,
}) => {
  let depthRequests = 0;
  const server = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/v1/depth') {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          image?: string;
        };
        if (
          body.model !== 'depth-anything-v2' ||
          !body.image?.startsWith('data:image/')
        ) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({ error: { message: 'invalid depth request' } }),
          );
          return;
        }
        depthRequests += 1;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            depthUrl:
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
          }),
        );
      });
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Mock depth server failed');
    }
    const providerUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript((url) => {
      localStorage.setItem(
        'uw-next-settings-domain',
        JSON.stringify({
          state: {
            depthProviderEndpoint: `${url}/v1/depth`,
            depthProviderApiKey: 'mock-key',
            depthProviderModel: 'depth-anything-v2',
          },
          version: 2,
        }),
      );
    }, providerUrl);

    await gotoForSpa(page, '/canvas');
    await expect(page.locator('[data-canvas-surface]')).toBeVisible({
      timeout: 30_000,
    });
    const surface = await page.locator('[data-canvas-surface]').boundingBox();
    if (!surface) throw new Error('Canvas surface disappeared');
    await page.mouse.dblclick(surface.x + 620, surface.y + 310);
    await page.getByRole('button', { name: '视频输入', exact: true }).click();
    const videoNode = page.locator('[data-canvas-node-id]').first();
    await videoNode.locator('input[type="file"]').setInputFiles(
      '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/depth-sequence.webm',
    );
    await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });
    await videoNode.click();
    await videoNode
      .getByRole('button', { name: '黑白深度视频', exact: true })
      .click();
    await expect(
      page.getByText(
        '已通过Provider生成 9 帧边缘保护时序稳定深度，并合成黑白深度视频。',
        { exact: true },
      ),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-canvas-node-id]')).toHaveCount(2);
    await expect(
      page
        .locator('[data-canvas-node-id]')
        .filter({ hasText: '黑白深度视频' }),
    ).toBeVisible();

    const depthAssets = await page.evaluate(async () => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('unlimited-works-assets', 2);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const assets = await new Promise<Array<{ name?: string }>>(
        (resolve, reject) => {
          const transaction = database.transaction('assets', 'readonly');
          const request = transaction.objectStore('assets').getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );
      database.close();
      return {
        frames: assets
          .map((asset) => asset.name ?? '')
          .filter(
            (name) =>
              name.startsWith('depth-sequence-depth-seq-') &&
              name.endsWith('-stable.png'),
          ),
        videos: assets
          .map((asset) => asset.name ?? '')
          .filter((name) =>
            name.startsWith('depth-sequence-depth-video'),
          ),
      };
    });
    expect(depthAssets.frames).toHaveLength(9);
    expect(depthAssets.videos).toHaveLength(1);
    expect(depthRequests).toBe(9);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('generates a locally inferred depth sequence without provider credentials', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    localStorage.setItem(
      'uw-next-settings-domain',
      JSON.stringify({
        state: {
          depthLocalEnabled: true,
          depthLocalModel: 'onnx-community/depth-anything-v2-small',
          depthProviderEndpoint: '',
          depthProviderApiKey: '',
        },
        version: 2,
      }),
    );
  });

  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 620, surface.y + 310);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const videoNode = page.locator('[data-canvas-node-id]').first();
  await videoNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/depth-sequence.webm',
  );
  await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });
  await videoNode.click();
  await videoNode
    .getByRole('button', { name: '黑白深度视频', exact: true })
    .click();
  await expect(
    page.getByText(
      '已通过本地模型生成 9 帧边缘保护时序稳定深度，并合成黑白深度视频。',
      { exact: true },
    ),
  ).toBeVisible({ timeout: 180_000 });
  await expect(page.locator('[data-canvas-node-id]')).toHaveCount(2);

  const depthAssets = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await new Promise<Array<{ name?: string }>>(
      (resolve, reject) => {
        const transaction = database.transaction('assets', 'readonly');
        const request = transaction.objectStore('assets').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();
    return {
      frames: assets
        .map((asset) => asset.name ?? '')
        .filter(
          (name) =>
            name.startsWith('depth-sequence-depth-seq-') &&
            name.endsWith('-stable.png'),
        ),
      videos: assets
        .map((asset) => asset.name ?? '')
        .filter((name) =>
          name.startsWith('depth-sequence-depth-video'),
        ),
    };
  });
  expect(depthAssets.frames).toHaveLength(9);
  expect(depthAssets.videos).toHaveLength(1);
});

test('creates, edits, exports, and restores a multi-video timeline node', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  const fixture =
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/depth-sequence.webm';
  const createVideoNode = async (x: number, y: number) => {
    await page.mouse.dblclick(surface.x + x, surface.y + y);
    await page.getByRole('button', { name: '视频输入', exact: true }).click();
    const node = page.locator('[data-canvas-node-id]').last();
    await node.locator('input[type="file"]').setInputFiles(fixture);
    await expect(node.locator('video')).toBeVisible({ timeout: 15_000 });
    const nodes = page.locator('[data-canvas-node-id]');
    return nodes.nth((await nodes.count()) - 1);
  };
  const firstVideo = await createVideoNode(420, 260);
  const secondVideo = await createVideoNode(940, 520);
  await firstVideo.click({ force: true });
  await page.keyboard.down('Shift');
  await secondVideo.click({ force: true });
  await page.keyboard.up('Shift');

  const island = page.locator('[data-multi-selection-island]');
  await expect(island).toBeVisible();
  await island
    .getByRole('button', { name: '创建剪辑时间线', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: '剪辑时间线' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await expect(dialog.getByText(/2 个片段 · 00:/)).toBeVisible();
  await dialog
    .locator('[data-video-timeline-clip-id]')
    .first()
    .click({ force: true });
  await dialog.getByLabel('片段画面适配').selectOption('cover');
  await dialog.getByLabel('片段旋转').selectOption('90');
  await dialog.getByRole('button', { name: '水平镜像', exact: true }).click();
  await dialog.getByRole('button', { name: '垂直镜像', exact: true }).click();
  const setTimelineRange = async (label: string, value: string) => {
    await dialog.getByLabel(label).evaluate((element, nextValue) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, nextValue);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  };
  await setTimelineRange('片段画面宽度', '70');
  await setTimelineRange('片段画面高度', '75');
  await setTimelineRange('片段水平位置', '10');
  await setTimelineRange('片段垂直位置', '12');
  await setTimelineRange('片段不透明度', '80');

  const rail = dialog.locator('[data-video-timeline-rail]');
  const railBounds = await rail.boundingBox();
  if (!railBounds) throw new Error('Timeline rail disappeared');
  await page.mouse.click(
    railBounds.x + railBounds.width * 0.35,
    railBounds.y + 46,
  );
  await dialog.getByLabel('时间线播放头').fill('1');
  await dialog.getByRole('button', { name: '分割', exact: true }).click();
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(3);

  await dialog.getByRole('button', { name: '添加字幕', exact: true }).click();
  await dialog.getByLabel('字幕文本').fill('时间线回归字幕');
  await dialog
    .getByLabel('入场转场', { exact: true })
    .selectOption('crossfade');
  await dialog.getByLabel('入场转场时长').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '0.5');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await dialog.getByLabel('时间线导出分辨率').selectOption('720P');
  await dialog.getByLabel('时间线导出帧率').selectOption('60');
  await dialog.getByLabel('时间线导出静音').check();

  await dialog.getByRole('button', { name: '关闭' }).click();
  const timelineNode = page
    .locator('[data-canvas-node-id]')
    .filter({ hasText: '3 个片段' });
  await expect(timelineNode).toHaveCount(1);
  await expect(timelineNode).toContainText('剪辑时间线');
  await timelineNode.click({ force: true });
  await timelineNode
    .getByRole('button', { name: '打开剪辑', exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(3);
  await expect(dialog.getByLabel('字幕文本')).toHaveValue('时间线回归字幕');
  await expect(
    dialog.getByLabel('入场转场', { exact: true }),
  ).toHaveValue('crossfade');
  await expect(dialog.getByLabel('入场转场时长')).toHaveValue('0.5');
  await expect(dialog.getByLabel('时间线导出分辨率')).toHaveValue('720P');
  await expect(dialog.getByLabel('时间线导出帧率')).toHaveValue('60');
  await expect(dialog.getByLabel('时间线导出静音')).toBeChecked();
  await expect(dialog.getByLabel('片段画面适配')).toHaveValue('cover');
  await expect(dialog.getByLabel('片段旋转')).toHaveValue('90');
  await expect(
    dialog.getByRole('button', { name: '水平镜像', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    dialog.getByRole('button', { name: '垂直镜像', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByLabel('片段画面宽度')).toHaveValue('70');
  await expect(dialog.getByLabel('片段画面高度')).toHaveValue('75');
  await expect(dialog.getByLabel('片段水平位置')).toHaveValue('10');
  await expect(dialog.getByLabel('片段垂直位置')).toHaveValue('12');
  await expect(dialog.getByLabel('片段不透明度')).toHaveValue('80');

  await dialog
    .getByRole('button', { name: '合成并追加生成新的视频节点' })
    .click();
  await expect(dialog).toBeHidden({ timeout: 120_000 });
  await expect(
    page.locator('[data-canvas-node-id]').filter({ hasText: '合成视频' }),
  ).toHaveCount(1, { timeout: 30_000 });
  await page.waitForTimeout(800);
  const persisted = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-canvas', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('workspaces', 'readonly');
    const request = transaction.objectStore('workspaces').getAll();
    const rows = await new Promise<
      Array<{
        workspace?: {
          documents?: Array<{
            nodes?: Array<Record<string, unknown>>;
          }>;
        };
      }>
    >((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    database.close();
    return rows
      .flatMap((row) => row.workspace?.documents ?? [])
      .flatMap((document) => document.nodes ?? [])
      .find((node) => node.type === 'video-timeline');
  });
  expect(persisted).toBeTruthy();
  const timeline = persisted?.videoTimeline as {
    clips?: unknown[];
    subtitles?: Array<{ text?: string }>;
    exportSettings?: { resolution?: string; fps?: number; muted?: boolean };
  };
  expect(timeline.clips).toHaveLength(3);
  expect(timeline.subtitles?.[0]?.text).toBe('时间线回归字幕');
  expect(timeline.exportSettings).toMatchObject({
    resolution: '720P',
    fps: 60,
    muted: true,
  });
  expect(
    (timeline.clips?.[0] as
      | {
          fit?: string;
          mirror?: boolean;
          mirrorVertical?: boolean;
          rotation?: number;
          opacity?: number;
          transform?: {
            x?: number;
            y?: number;
            width?: number;
            height?: number;
          };
        }
      | undefined),
  ).toMatchObject({
    fit: 'cover',
    mirror: true,
    mirrorVertical: true,
    rotation: 90,
    opacity: 0.8,
    transform: {
      x: 0.1,
      y: 0.12,
      width: 0.7,
      height: 0.75,
    },
  });

  await gotoForSpa(page, '/canvas');
  const restoredTimeline = page
    .locator('[data-canvas-node-id]')
    .filter({ hasText: '3 个片段' });
  await expect(restoredTimeline).toHaveCount(1);
});

test('detects hard scene cuts and splits timeline clips with smart editing', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  const fixture =
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm';
  const createVideoNode = async (x: number, y: number) => {
    await page.mouse.dblclick(surface.x + x, surface.y + y);
    await page.getByRole('button', { name: '视频输入', exact: true }).click();
    const node = page.locator('[data-canvas-node-id]').last();
    await node.locator('input[type="file"]').setInputFiles(fixture);
    await expect(node.locator('video')).toBeVisible({ timeout: 15_000 });
    const nodes = page.locator('[data-canvas-node-id]');
    return nodes.nth((await nodes.count()) - 1);
  };
  const firstVideo = await createVideoNode(430, 280);
  const secondVideo = await createVideoNode(930, 540);
  await firstVideo.click({ force: true });
  await page.keyboard.down('Shift');
  await secondVideo.click({ force: true });
  await page.keyboard.up('Shift');
  await page
    .locator('[data-multi-selection-island]')
    .getByRole('button', { name: '创建剪辑时间线', exact: true })
    .click();

  const dialog = page.getByRole('dialog', { name: '剪辑时间线' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await dialog.getByRole('button', { name: '智能剪辑', exact: true }).click();
  const smartPanel = dialog.locator('[data-video-shot-detection-panel]');
  await expect(smartPanel).toBeVisible();
  await expect(smartPanel.getByLabel('镜头检测灵敏度')).toHaveValue('0.55');
  await expect(smartPanel.getByLabel('最短镜头时长')).toHaveValue('0.6');
  await smartPanel
    .getByRole('button', { name: '开始检测镜头', exact: true })
    .click();
  await expect(
    smartPanel.locator('[data-video-shot-detection-message]'),
  ).toContainText('检测到 2 个镜头切换', { timeout: 60_000 });
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(4);
  await expect(
    dialog.getByText(/镜头 1/).first(),
  ).toBeVisible();

  await dialog.getByRole('button', { name: '关闭' }).click();
  const timelineNode = page
    .locator('[data-canvas-node-id]')
    .filter({ hasText: '4 个片段' });
  await expect(timelineNode).toHaveCount(1);
  await page.waitForTimeout(800);
  await gotoForSpa(page, '/canvas');
  await expect(
    page.locator('[data-canvas-node-id]').filter({ hasText: '4 个片段' }),
  ).toHaveCount(1);
});

test('opens full and smart video timelines from the single-video trim editor', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 620, surface.y + 320);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const videoNode = page.locator('[data-canvas-node-id]').first();
  await videoNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });

  await videoNode.click({ force: true });
  await videoNode.getByRole('button', { name: '剪辑', exact: true }).click();
  const trimDialog = page.getByRole('dialog', { name: '视频剪辑' });
  await expect(trimDialog).toBeVisible();
  await expect(
    trimDialog.locator('[data-quick-video-transform]'),
  ).toBeVisible();
  await trimDialog.getByLabel('快速剪辑画面适配').selectOption('cover');
  await trimDialog.getByLabel('快速剪辑片段旋转').selectOption('90');
  await trimDialog
    .getByRole('button', { name: '快速剪辑水平镜像', exact: true })
    .click();
  await trimDialog
    .getByRole('button', { name: '快速剪辑垂直镜像', exact: true })
    .click();
  const setQuickRange = async (label: string, value: string) => {
    await trimDialog.getByLabel(label).evaluate((element, nextValue) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(input, nextValue);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  };
  await setQuickRange('快速剪辑片段宽度', '70');
  await setQuickRange('快速剪辑片段高度', '75');
  await setQuickRange('快速剪辑片段水平位置', '10');
  await setQuickRange('快速剪辑片段垂直位置', '12');
  await setQuickRange('快速剪辑片段不透明度', '80');
  await expect(
    trimDialog.locator('[data-quick-video-preview="1"]'),
  ).toHaveAttribute('style', /rotate\(90deg\).*scaleX\(-1\).*scaleY\(-1\)/);
  await trimDialog
    .getByRole('button', { name: '完整时间线', exact: true })
    .click();
  const timelineDialog = page.getByRole('dialog', { name: '剪辑时间线' });
  await expect(timelineDialog).toBeVisible({ timeout: 30_000 });
  await expect(
    timelineDialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(1);
  await expect(timelineDialog.getByLabel('片段画面适配')).toHaveValue('cover');
  await expect(timelineDialog.getByLabel('片段旋转')).toHaveValue('90');
  await expect(timelineDialog.getByLabel('片段画面宽度')).toHaveValue('70');
  await expect(timelineDialog.getByLabel('片段画面高度')).toHaveValue('75');
  await expect(timelineDialog.getByLabel('片段水平位置')).toHaveValue('10');
  await expect(timelineDialog.getByLabel('片段垂直位置')).toHaveValue('12');
  await expect(timelineDialog.getByLabel('片段不透明度')).toHaveValue('80');
  await timelineDialog.getByRole('button', { name: '关闭' }).click();

  await videoNode.click({ force: true });
  await videoNode.getByRole('button', { name: '剪辑', exact: true }).click();
  await expect(trimDialog).toBeVisible();
  await trimDialog
    .getByRole('button', { name: '智能剪辑', exact: true })
    .click();
  await expect(timelineDialog).toBeVisible({ timeout: 60_000 });
  await expect(
    timelineDialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await expect(
    timelineDialog.getByText(/镜头 1/).first(),
  ).toBeVisible();
});

test('imports a local media file directly into the timeline source picker', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 620, surface.y + 320);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const videoNode = page.locator('[data-canvas-node-id]').first();
  await videoNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });
  await videoNode.click({ force: true });
  await videoNode.getByRole('button', { name: '剪辑', exact: true }).click();
  await page
    .getByRole('dialog', { name: '视频剪辑' })
    .getByRole('button', { name: '完整时间线', exact: true })
    .click();

  const dialog = page.getByRole('dialog', { name: '剪辑时间线' });
  await expect(dialog).toBeVisible({ timeout: 30_000 });
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(1);
  await dialog
    .getByRole('button', { name: '添加片段', exact: true })
    .click();
  await dialog
    .getByLabel('导入时间线本地素材')
    .setInputFiles(
      '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
    );
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  const overlayTrack = dialog.locator(
    '[data-video-timeline-track-type="image"]',
  );
  await expect(overlayTrack).toContainText('overlay-image.png');

  const importedAsset = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await new Promise<Array<{ name?: string }>>(
      (resolve, reject) => {
        const transaction = database.transaction('assets', 'readonly');
        const request = transaction.objectStore('assets').getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      },
    );
    database.close();
    return assets.find((asset) => asset.name === 'overlay-image.png');
  });
  expect(importedAsset).toBeTruthy();
});

test('uses the reference timeline tool rail, split tool, history, and zoom', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 620, surface.y + 320);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const videoNode = page.locator('[data-canvas-node-id]').first();
  await videoNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });
  await videoNode.click({ force: true });
  await videoNode.getByRole('button', { name: '剪辑', exact: true }).click();
  await page
    .getByRole('dialog', { name: '视频剪辑' })
    .getByRole('button', { name: '完整时间线', exact: true })
    .click();

  const dialog = page.getByRole('dialog', { name: '剪辑时间线' });
  const toolbar = dialog.locator('[data-timeline-toolbar]');
  await expect(toolbar).toBeVisible({ timeout: 30_000 });
  await expect(
    toolbar.getByRole('button', { name: '选择工具', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('b');
  await expect(
    toolbar.getByRole('button', { name: '分割工具', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const timelineClip = dialog
    .locator('[data-video-timeline-track-type="video"]')
    .locator('[data-video-timeline-clip-id]')
    .first();
  await timelineClip.click({
    position: { x: 120, y: 40 },
    force: true,
  });
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await page.keyboard.press('Meta+z');
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(1);
  await page.keyboard.press('Meta+y');
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await toolbar
    .getByRole('button', { name: '磁吸吸附', exact: true })
    .click();
  await expect(
    toolbar.getByRole('button', { name: '磁吸吸附', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('a');
  await expect(
    toolbar.getByRole('button', { name: '选择工具', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await toolbar.getByLabel('时间线缩放').fill('2');
  await expect(toolbar.getByLabel('时间线缩放')).toHaveValue('2');
  const railWidth = await dialog
    .locator('[data-video-timeline-rail]')
    .evaluate((element) => element.getBoundingClientRect().width);
  expect(railWidth).toBeGreaterThan(1000);
  const railBounds = await dialog
    .locator('[data-video-timeline-rail]')
    .boundingBox();
  if (!railBounds) throw new Error('Timeline rail disappeared');
  await page.mouse.move(railBounds.x + 4, railBounds.y + 4);
  await page.mouse.down();
  await page.mouse.move(
    railBounds.x + railBounds.width - 4,
    railBounds.y + railBounds.height - 4,
    { steps: 8 },
  );
  await expect(
    dialog.locator('[data-video-timeline-selection-box]'),
  ).toBeVisible();
  await page.mouse.up();
  await expect(
    dialog.locator('[data-video-timeline-clip-selected="true"]'),
  ).toHaveCount(2);
  const tabs = dialog.locator('[data-video-timeline-tabs]');
  await tabs.getByRole('button', { name: '新增时间线' }).click();
  await expect(tabs.getByText('时间线02', { exact: true })).toBeVisible();
  await tabs.getByText('时间线02', { exact: true }).dblclick();
  await tabs.getByLabel('时间线名称').fill('B-roll');
  await tabs.getByLabel('时间线名称').press('Enter');
  await expect(tabs.getByText('B-roll', { exact: true })).toBeVisible();
  await tabs.getByText('时间线01', { exact: true }).click();
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await tabs.getByText('B-roll', { exact: true }).click();
  await expect(
    dialog.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(0);
  await dialog.getByRole('button', { name: '关闭' }).click();

  const timelineNode = page.locator('[data-canvas-node-id]').filter({
    hasText: '剪辑时间线',
  });
  await timelineNode.click({ force: true });
  await timelineNode
    .getByRole('button', { name: '打开剪辑', exact: true })
    .click();
  await expect(
    dialog.locator('[data-video-timeline-tabs]').getByText('B-roll', {
      exact: true,
    }),
  ).toBeVisible();
});

test('mixes image overlays and an independent audio track into a timeline export', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');

  await page.mouse.dblclick(surface.x + 430, surface.y + 250);
  await page.getByRole('button', { name: '视频输入', exact: true }).click();
  const videoNode = page.locator('[data-canvas-node-id]').nth(0);
  await videoNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  );
  await expect(videoNode.locator('video')).toBeVisible({ timeout: 15_000 });

  await page.mouse.dblclick(surface.x + 930, surface.y + 250);
  await page.getByRole('button', { name: '图片输入', exact: true }).click();
  const imageNode = page.locator('[data-canvas-node-id]').nth(1);
  await imageNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-image.png',
  );
  await expect(
    imageNode.locator('img[alt="overlay-image.png"]'),
  ).toBeVisible({ timeout: 15_000 });

  await page.mouse.dblclick(surface.x + 430, surface.y + 620);
  await page.getByRole('button', { name: '音频输入', exact: true }).click();
  const audioNode = page.locator('[data-canvas-node-id]').nth(2);
  await audioNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-tone.wav',
  );
  await expect(audioNode.locator('audio')).toBeVisible({ timeout: 15_000 });

  await videoNode.click({ force: true });
  await videoNode.getByRole('button', { name: '剪辑', exact: true }).click();
  const trimDialog = page.getByRole('dialog', { name: '视频剪辑' });
  await trimDialog
    .getByRole('button', { name: '完整时间线', exact: true })
    .click();
  const timelineDialog = page.getByRole('dialog', { name: '剪辑时间线' });
  await expect(timelineDialog).toBeVisible({ timeout: 30_000 });
  const videoTimelineClip = timelineDialog
    .locator('[data-video-timeline-track-type="video"]')
    .locator('[data-video-timeline-clip-id]')
    .first();
  await videoTimelineClip.click({ button: 'right' });
  const clipMenu = page.locator('[data-timeline-clip-context-menu]');
  await expect(clipMenu).toBeVisible();
  await expect(clipMenu).toContainText('基础编辑');
  await clipMenu.getByText('基础编辑', { exact: true }).hover();
  await clipMenu.getByRole('button', { name: '镜像', exact: true }).click();
  await expect(clipMenu).toBeHidden();
  await timelineDialog.getByRole('button', { name: '倒放', exact: true }).click();
  await timelineDialog
    .getByRole('button', { name: '定格', exact: true })
    .click();
  await videoTimelineClip.click({ button: 'right' });
  await clipMenu
    .getByRole('button', { name: '分离音频', exact: true })
    .click();
  await expect(
    timelineDialog.getByRole('button', { name: '镜像', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    timelineDialog.getByRole('button', { name: '还原音频', exact: true }),
  ).toBeVisible();
  await expect(
    timelineDialog.getByRole('button', { name: '取消定格', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  await timelineDialog
    .getByLabel('出场转场', { exact: true })
    .selectOption('custom');
  await timelineDialog
    .getByLabel('出场转场曲线')
    .selectOption('ease-in-out');
  await timelineDialog
    .getByLabel('出场转场方向')
    .selectOption('up');

  await timelineDialog
    .getByRole('button', { name: '添加片段', exact: true })
    .click();
  await timelineDialog
    .locator('button')
    .filter({ hasText: 'overlay-image.png' })
    .click();
  const imageTrack = timelineDialog.locator(
    '[data-video-timeline-track-type="image"]',
  );
  await expect(
    imageTrack.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(1);
  await timelineDialog.getByLabel('图片叠加不透明度').evaluate((element) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set;
    setter?.call(input, '0.65');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await timelineDialog.getByLabel('图片叠加 x').fill('0.2');
  await timelineDialog.getByLabel('图片叠加 x').press('Tab');

  await timelineDialog
    .getByRole('button', { name: '添加片段', exact: true })
    .click();
  await timelineDialog
    .locator('button')
    .filter({ hasText: 'overlay-tone.wav' })
    .click();
  const audioTrack = timelineDialog.locator(
    '[data-video-timeline-track-type="audio"]',
  );
  await expect(
    audioTrack.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(1);
  await expect(
    audioTrack.locator('[data-audio-waveform] span'),
  ).toHaveCount(72);
  const gainLine = audioTrack.locator('[data-audio-gain-line]');
  await expect(gainLine).toBeVisible();
  const gainBounds = await gainLine.boundingBox();
  if (!gainBounds) throw new Error('Audio gain line disappeared');
  await page.mouse.move(
    gainBounds.x + gainBounds.width / 2,
    gainBounds.y,
  );
  await page.mouse.down();
  await page.mouse.move(
    gainBounds.x + gainBounds.width / 2,
    gainBounds.y - 5,
    { steps: 6 },
  );
  await page.mouse.up();
  await expect(timelineDialog.getByLabel('片段音量')).toHaveValue('2.5');
  await expect(timelineDialog.getByLabel('片段音量')).toHaveAttribute(
    'min',
    '-60',
  );
  await expect(timelineDialog.getByLabel('片段音量')).toHaveAttribute(
    'max',
    '30',
  );
  const audioMute = audioTrack.getByRole('button', {
    name: '静音音频轨',
    exact: true,
  });
  await audioMute.click();
  await expect(
    audioTrack.getByRole('button', {
      name: '取消静音音频轨',
      exact: true,
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await audioTrack
    .getByRole('button', { name: '取消静音音频轨', exact: true })
    .click();
  const audioSolo = audioTrack.getByRole('button', {
    name: '独奏音频轨',
    exact: true,
  });
  await audioSolo.click();
  await expect(
    audioTrack.getByRole('button', {
      name: '取消独奏音频轨',
      exact: true,
    }),
  ).toHaveAttribute('aria-pressed', 'true');
  await audioTrack
    .getByRole('button', { name: '取消独奏音频轨', exact: true })
    .click();
  await timelineDialog.getByLabel('片段轨道起点').fill('0.5');
  await timelineDialog.getByLabel('片段轨道起点').press('Tab');
  await expect(timelineDialog.getByLabel('片段轨道起点')).toHaveValue('0.50');
  await timelineDialog
    .getByRole('button', { name: '添加片段', exact: true })
    .click();
  await timelineDialog
    .locator('button')
    .filter({ hasText: 'overlay-tone.wav' })
    .click();
  await expect(
    audioTrack.locator('[data-video-timeline-clip-id]'),
  ).toHaveCount(2);
  await timelineDialog.getByLabel('片段轨道起点').fill('3');
  await timelineDialog.getByLabel('片段轨道起点').press('Tab');
  const audioTrackBounds = await audioTrack.boundingBox();
  if (!audioTrackBounds) throw new Error('Audio track disappeared');
  await audioTrack.click({
    button: 'right',
    position: {
      x: audioTrackBounds.width * (2.5 / 4.5),
      y: audioTrackBounds.height / 2,
    },
  });
  const gapMenu = page.locator('[data-timeline-gap-context-menu]');
  await expect(gapMenu).toBeVisible();
  await gapMenu
    .getByRole('button', { name: '关闭间隙', exact: true })
    .click();
  const firstAudioClip = audioTrack
    .locator('[data-video-timeline-clip-id]')
    .first();
  await firstAudioClip.click();
  const audioProcessing = timelineDialog.locator(
    '[data-timeline-audio-processing="1"]',
  );
  await expect(audioProcessing).toBeVisible();
  const processedAudioClipId = await audioProcessing.getAttribute(
    'data-timeline-audio-processing-clip-id',
  );
  expect(processedAudioClipId).toBeTruthy();
  await timelineDialog.getByLabel('低频 EQ').fill('3.5');
  await timelineDialog.getByLabel('中频 EQ').fill('-2');
  await timelineDialog.getByLabel('高频 EQ').fill('1.5');
  await timelineDialog.getByLabel('启用闪避 Ducking').check();
  await timelineDialog.getByLabel('闪避阈值').fill('-24');
  await timelineDialog.getByLabel('压缩比').fill('8');
  await timelineDialog.getByLabel('启动时间').fill('40');
  await timelineDialog.getByLabel('释放时间').fill('300');
  await timelineDialog.getByLabel('释放时间').press('Tab');
  await timelineDialog.getByLabel('时间线补帧方式').selectOption('optical');
  await timelineDialog.getByLabel('时间线导出 CRF').fill('20');
  await timelineDialog.getByLabel('时间线导出 CRF').press('Tab');
  await expect(timelineDialog.getByLabel('时间线导出静音')).not.toBeChecked();
  await timelineDialog
    .getByRole('button', { name: '添加字幕', exact: true })
    .click();
  await timelineDialog.getByLabel('字幕文本').fill('多轨字幕');
  await timelineDialog.getByLabel('字幕字体').selectOption('serif');
  await timelineDialog.getByLabel('字幕字号').fill('1.4');
  await timelineDialog.getByLabel('字幕颜色').fill('#ffcc00');
  await timelineDialog.getByLabel('字幕背景').fill('0.35');
  await timelineDialog.getByLabel('字幕位置').selectOption('top');
  await timelineDialog.getByLabel('字幕对齐').selectOption('left');
  await timelineDialog.getByLabel('字幕描边').uncheck();
  await timelineDialog.getByLabel('字幕预设名称').fill('E2E Warm');
  await timelineDialog
    .getByRole('button', { name: '保存字幕样式预设', exact: true })
    .click();
  await timelineDialog
    .getByLabel('字幕样式预设', { exact: true })
    .selectOption({ label: '极简留白' });
  await expect(timelineDialog.getByLabel('字幕背景')).toHaveValue('0.2');
  await timelineDialog
    .getByLabel('字幕样式预设', { exact: true })
    .selectOption({ label: 'E2E Warm · 自定义' });
  await expect(timelineDialog.getByLabel('字幕字体')).toHaveValue('serif');
  await expect(timelineDialog.getByLabel('字幕字号')).toHaveValue('1.4');
  await expect(timelineDialog.getByLabel('字幕颜色')).toHaveValue('#ffcc00');
  await expect(timelineDialog.getByLabel('字幕背景')).toHaveValue('0.35');
  await expect(timelineDialog.getByLabel('字幕位置')).toHaveValue('top');
  await expect(timelineDialog.getByLabel('字幕对齐')).toHaveValue('left');
  await expect(timelineDialog.getByLabel('字幕描边')).not.toBeChecked();

  await timelineDialog
    .getByRole('button', { name: '合成并追加生成新的视频节点' })
    .click();
  await expect(timelineDialog).toBeHidden({ timeout: 120_000 });
  const exportedNode = page
    .locator('[data-canvas-node-id]')
    .filter({ hasText: '合成视频' });
  await expect(exportedNode).toHaveCount(1, { timeout: 30_000 });
  await expect(exportedNode.locator('video')).toBeVisible();
  await page.waitForTimeout(800);

  const persisted = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-canvas', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('workspaces', 'readonly');
    const request = transaction.objectStore('workspaces').getAll();
    const rows = await new Promise<
      Array<{
        workspace?: {
          documents?: Array<{
            nodes?: Array<{
              type?: string;
              videoTimeline?: {
                tracks?: Array<{
                  type?: string;
                  hidden?: boolean;
                  locked?: boolean;
                  muted?: boolean;
                  solo?: boolean;
                }>;
                subtitles?: Array<{
                  text?: string;
                  style?: {
                    fontFamily?: string;
                    fontSizeScale?: number;
                    color?: string;
                    backgroundOpacity?: number;
                    position?: string;
                    alignment?: string;
                    outline?: boolean;
                  };
                }>;
                subtitlePresets?: Array<{
                  name?: string;
                  builtIn?: boolean;
                  style?: {
                    fontFamily?: string;
                    fontSizeScale?: number;
                    color?: string;
                    backgroundOpacity?: number;
                    position?: string;
                    alignment?: string;
                    outline?: boolean;
                  };
                }>;
                exportSettings?: {
                  frameInterpolation?: boolean;
                  crf?: number;
                };
                clips?: Array<{
                  id?: string;
                  kind?: string;
                  opacity?: number;
                  start?: number;
                  gain?: number;
                  mirror?: boolean;
                  reverse?: boolean;
                  audioDetached?: boolean;
                  freezeAt?: number | null;
                  transform?: { x?: number };
                  transitionOut?: string;
                  transitionOutCurve?: string;
                  transitionOutDirection?: string;
                  audioProcessing?: {
                    eq?: {
                      lowGainDb?: number;
                      midGainDb?: number;
                      highGainDb?: number;
                    };
                    ducking?: {
                      enabled?: boolean;
                      thresholdDb?: number;
                      ratio?: number;
                      attackMs?: number;
                      releaseMs?: number;
                    };
                  };
                }>;
              };
            }>;
          }>;
        };
      }>
    >((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return rows
      .flatMap((row) => row.workspace?.documents ?? [])
      .flatMap((document) => document.nodes ?? [])
      .find((node) => node.type === 'video-timeline')?.videoTimeline;
  });
  expect(persisted?.tracks?.map((track) => track.type)).toEqual([
    'video',
    'overlay',
    'audio',
  ]);
  expect(persisted?.tracks).toEqual([
    expect.objectContaining({ type: 'video', muted: false, solo: false }),
    expect.objectContaining({ type: 'overlay', hidden: false, locked: false }),
    expect.objectContaining({ type: 'audio', muted: false, solo: false }),
  ]);
  expect(persisted?.clips?.map((clip) => clip.kind)).toEqual([
    'video',
    'image',
    'audio',
    'audio',
  ]);
  const imageClip = persisted?.clips?.find((clip) => clip.kind === 'image');
  const audioClip = persisted?.clips?.find((clip) => clip.kind === 'audio');
  const processedAudioClip = persisted?.clips?.find(
    (clip) => clip.id === processedAudioClipId,
  );
  const audioStarts = persisted?.clips
    ?.filter((clip) => clip.kind === 'audio')
    .map((clip) => clip.start);
  const videoClip = persisted?.clips?.find((clip) => clip.kind === 'video');
  expect(imageClip?.opacity).toBeCloseTo(0.65);
  expect(imageClip?.transform?.x).toBeCloseTo(0.2);
  expect(audioClip?.start).toBeCloseTo(0.5);
  expect(audioClip?.gain).toBeCloseTo(1.3335, 3);
  expect(processedAudioClip?.audioProcessing).toMatchObject({
    eq: {
      lowGainDb: 3.5,
      midGainDb: -2,
      highGainDb: 1.5,
    },
    ducking: {
      enabled: true,
      thresholdDb: -24,
      ratio: 8,
      attackMs: 40,
      releaseMs: 300,
    },
  });
  expect(audioStarts).toEqual([0.5, 2]);
  expect(videoClip).toMatchObject({
    mirror: true,
    reverse: true,
    audioDetached: true,
    freezeAt: 0,
    transitionOut: 'custom',
    transitionOutCurve: 'ease-in-out',
    transitionOutDirection: 'up',
  });
  expect(persisted?.subtitles?.[0]?.text).toBe('多轨字幕');
  expect(persisted?.subtitles?.[0]?.style).toMatchObject({
    fontFamily: 'serif',
    fontSizeScale: 1.4,
    color: '#ffcc00',
    backgroundOpacity: 0.35,
    position: 'top',
    alignment: 'left',
    outline: false,
  });
  expect(persisted?.subtitlePresets).toEqual([
    expect.objectContaining({
      name: 'E2E Warm',
      builtIn: false,
      style: expect.objectContaining({
        fontFamily: 'serif',
        fontSizeScale: 1.4,
        color: '#ffcc00',
        backgroundOpacity: 0.35,
        position: 'top',
        alignment: 'left',
        outline: false,
      }),
    }),
  ]);
  expect(persisted?.exportSettings).toMatchObject({
    frameInterpolation: true,
    crf: 20,
  });

  const sampledPixel = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction('assets', 'readonly');
    const request = transaction.objectStore('assets').getAll();
    const assets = await new Promise<
      Array<{
        kind?: string;
        name?: string;
        createdAt?: number;
        dataUrl?: string;
      }>
    >((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    const output = assets
      .filter(
        (asset) =>
          asset.kind === 'video' &&
          asset.name?.includes('-timeline-') &&
          asset.dataUrl,
      )
      .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))[0];
    if (!output?.dataUrl) throw new Error('Timeline output asset not found');
    const video = document.createElement('video');
    video.src = output.dataUrl;
    video.muted = true;
    const loadResult = await new Promise<string | null>((resolve) => {
      video.addEventListener('loadeddata', () => resolve(null), { once: true });
      video.addEventListener(
        'error',
        () => resolve(`media-error-${video.error?.code ?? 0}`),
        { once: true },
      );
      video.load();
    });
    if (loadResult) {
      throw new Error(
        JSON.stringify({
          loadResult,
          bytes: output.dataUrl.length,
          prefix: output.dataUrl.slice(0, 48),
        }),
      );
    }
    await video.play();
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    video.pause();
    const captureStream = (
      video as HTMLVideoElement & {
        captureStream?: () => MediaStream;
      }
    ).captureStream;
    const audioTrackCount =
      captureStream?.call(video).getAudioTracks().length ?? 0;
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Pixel probe canvas unavailable');
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const pixel = context.getImageData(100, 45, 1, 1).data;
    return {
      loadResult,
      bytes: output.dataUrl.length,
      prefix: output.dataUrl.slice(0, 48),
      red: pixel[0],
      green: pixel[1],
      blue: pixel[2],
      audioTrackCount,
    };
  });
  expect(sampledPixel.loadResult).toBeNull();
  expect(sampledPixel.red).toBeLessThan(160);
  expect(sampledPixel.green).toBeGreaterThanOrEqual(20);
  expect(sampledPixel.blue).toBeLessThan(60);
  expect(sampledPixel.audioTrackCount).toBeGreaterThan(0);
});

test('runs optical interpolation and reports the encoded timeline media', async ({
  request,
}) => {
  test.setTimeout(180_000);
  const video = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  ).toString('base64');
  const response = await request.post('/api/timeline/export', {
    data: {
      durationSec: 2,
      clips: [
        {
          id: 'optical-video',
          kind: 'video',
          trackType: 'video',
          dataUrl: `data:video/webm;base64,${video}`,
          start: 0,
          duration: 2,
          sourceIn: 0,
          sourceOut: 2,
          gain: 1,
          opacity: 1,
          fit: 'contain',
          transform: { x: 0, y: 0, width: 1, height: 1 },
          transitionIn: 'none',
          transitionInDuration: 0,
          transitionOut: 'none',
          transitionOutDuration: 0,
        },
      ],
      export: {
        format: 'mp4',
        width: 160,
        height: 90,
        fps: 30,
        frameInterpolation: true,
        crf: 22,
        bitrateKbps: 3_000,
        muted: true,
        fit: 'contain',
      },
    },
    timeout: 150_000,
  });
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    dataUrl?: string;
    frameInterpolation?: boolean;
    crf?: number;
    outputFrameRate?: number;
    videoCodec?: string | null;
    audioCodec?: string | null;
    bytes?: number;
  };
  expect(payload.frameInterpolation).toBe(true);
  expect(payload.crf).toBe(22);
  expect(payload.outputFrameRate).toBeCloseTo(30, 1);
  expect(payload.videoCodec).toBe('h264');
  expect(payload.audioCodec).toBeNull();
  expect(payload.bytes).toBeGreaterThan(1_000);
  expect(payload.dataUrl).toMatch(/^data:video\/mp4;base64,/);
  const bytes = Buffer.from(payload.dataUrl!.split(',')[1], 'base64');
  expect(bytes.subarray(4, 8).toString()).toBe('ftyp');
});

test('omits audio from muted or non-solo timeline tracks', async ({
  request,
}) => {
  test.setTimeout(180_000);
  const video = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  ).toString('base64');
  const audio = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-tone.wav',
  ).toString('base64');
  const response = await request.post('/api/timeline/export', {
    data: {
      durationSec: 2,
      clips: [
        {
          id: 'muted-video',
          kind: 'video',
          trackType: 'video',
          trackHidden: false,
          audioEnabled: false,
          dataUrl: `data:video/webm;base64,${video}`,
          start: 0,
          duration: 2,
          sourceIn: 0,
          sourceOut: 2,
          gain: 1,
          opacity: 1,
          mirror: false,
          reverse: false,
          audioDetached: false,
          freezeAt: null,
          fit: 'contain',
          transform: { x: 0, y: 0, width: 1, height: 1 },
          transitionIn: 'none',
          transitionInDuration: 0,
          transitionOut: 'none',
          transitionOutDuration: 0,
        },
        {
          id: 'muted-audio',
          kind: 'audio',
          trackType: 'audio',
          trackHidden: false,
          audioEnabled: false,
          dataUrl: `data:audio/wav;base64,${audio}`,
          start: 0,
          duration: 2,
          sourceIn: 0,
          sourceOut: 2,
          gain: 1,
          opacity: 1,
          mirror: false,
          reverse: false,
          audioDetached: false,
          freezeAt: null,
          fit: 'contain',
          transform: { x: 0, y: 0, width: 1, height: 1 },
          transitionIn: 'none',
          transitionInDuration: 0,
          transitionOut: 'none',
          transitionOutDuration: 0,
        },
      ],
      export: {
        format: 'mp4',
        width: 160,
        height: 90,
        fps: 30,
        frameInterpolation: false,
        crf: 22,
        bitrateKbps: 3_000,
        muted: false,
        fit: 'contain',
      },
    },
    timeout: 150_000,
  });
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    audioCodec?: string | null;
    videoCodec?: string | null;
    bytes?: number;
  };
  expect(payload.videoCodec).toBe('h264');
  expect(payload.audioCodec).toBeNull();
  expect(payload.bytes).toBeGreaterThan(1_000);
});

test('composes a crossfade transition with overlap-adjusted duration', async ({
  request,
}) => {
  test.setTimeout(180_000);
  const video = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  ).toString('base64');
  const baseClip = {
    kind: 'video',
    trackType: 'video',
    dataUrl: `data:video/webm;base64,${video}`,
    duration: 2,
    sourceIn: 0,
    sourceOut: 2,
    gain: 1,
    opacity: 1,
    mirror: true,
    reverse: true,
    audioDetached: true,
    freezeAt: 0.5,
    fit: 'contain',
    transform: { x: 0, y: 0, width: 1, height: 1 },
    transitionInDuration: 0.5,
    transitionOutDuration: 0.5,
  };
  const response = await request.post('/api/timeline/export', {
    data: {
      durationSec: 3.5,
      clips: [
        {
          ...baseClip,
          id: 'crossfade-a',
          start: 0,
          transitionIn: 'none',
          transitionOut: 'crossfade',
        },
        {
          ...baseClip,
          id: 'crossfade-b',
          start: 1.5,
          transitionIn: 'crossfade',
          transitionOut: 'none',
        },
      ],
      export: {
        format: 'mp4',
        width: 160,
        height: 90,
        fps: 30,
        frameInterpolation: false,
        crf: 20,
        bitrateKbps: 3_000,
        muted: true,
        fit: 'contain',
      },
    },
    timeout: 150_000,
  });
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    outputDurationSec?: number;
    outputFrameRate?: number;
    videoCodec?: string | null;
  };
  expect(payload.outputDurationSec).toBeCloseTo(3.5, 1);
  expect(payload.outputFrameRate).toBeCloseTo(30, 1);
  expect(payload.videoCodec).toBe('h264');
});

test('executes a custom Bezier wipe transition in FFmpeg', async ({
  request,
}) => {
  test.setTimeout(180_000);
  const video = readFileSync(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/shot-cut.webm',
  ).toString('base64');
  const baseClip = {
    kind: 'video',
    trackType: 'video',
    dataUrl: `data:video/webm;base64,${video}`,
    duration: 2,
    sourceIn: 0,
    sourceOut: 2,
    gain: 1,
    opacity: 1,
    mirror: false,
    reverse: false,
    audioDetached: true,
    freezeAt: null,
    fit: 'contain',
    transform: { x: 0, y: 0, width: 1, height: 1 },
    transitionInDuration: 0.5,
    transitionOutDuration: 0.5,
  };
  const response = await request.post('/api/timeline/export', {
    data: {
      durationSec: 3.5,
      clips: [
        {
          ...baseClip,
          id: 'bezier-a',
          start: 0,
          transitionIn: 'none',
          transitionOut: 'custom',
          transitionOutCurve: 'ease-in-out',
          transitionOutDirection: 'up',
        },
        {
          ...baseClip,
          id: 'bezier-b',
          start: 1.5,
          transitionIn: 'custom',
          transitionInCurve: 'ease-in-out',
          transitionInDirection: 'up',
          transitionOut: 'none',
        },
      ],
      export: {
        format: 'mp4',
        width: 160,
        height: 90,
        fps: 30,
        frameInterpolation: false,
        crf: 20,
        bitrateKbps: 3_000,
        muted: true,
        fit: 'contain',
      },
    },
    timeout: 150_000,
  });
  expect(response.ok()).toBe(true);
  const payload = (await response.json()) as {
    outputDurationSec?: number;
    videoCodec?: string | null;
    bytes?: number;
  };
  expect(payload.outputDurationSec).toBeCloseTo(3.5, 1);
  expect(payload.videoCodec).toBe('h264');
  expect(payload.bytes).toBeGreaterThan(1_000);
});

test('supports MiniMax, OpenAI speech, and Suno audio providers', async ({
  page,
}) => {
  let minimaxRequestBody:
    | {
        model?: string;
        text?: string;
        voice_setting?: {
          voice_id?: string;
          emotion?: string;
        };
      }
    | undefined;
  let sunoRequestBody:
    | {
        model?: string;
        prompt?: string;
        custom?: boolean;
        title?: string;
        style?: string;
        version?: string;
        mode?: 'single' | 'custom';
      }
    | undefined;
  const server = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/v1/t2a_v2') {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          text?: string;
          voice_setting?: {
            voice_id?: string;
            emotion?: string;
          };
        };
        minimaxRequestBody = body;
        if (body.model !== 'speech-2.8-hd' || !body.text) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              base_resp: { status_code: 1001, status_msg: 'invalid request' },
            }),
          );
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({
            base_resp: { status_code: 0, status_msg: 'success' },
            data: { audio: '4944330400000000' },
          }),
        );
      });
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/audio/speech') {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          input?: string;
        };
        if (body.model !== 'openai-tts' || !body.input) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: { message: 'invalid request' } }));
          return;
        }
        response.writeHead(200, { 'Content-Type': 'audio/mpeg' });
        response.end(Buffer.from([73, 68, 51, 4, 0, 0, 0, 0]));
      });
      return;
    }
    if (request.method === 'POST' && request.url === '/v1/music/generations') {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          prompt?: string;
          custom?: boolean;
          title?: string;
          style?: string;
          version?: string;
          mode?: 'single' | 'custom';
        };
        sunoRequestBody = body;
        if (body.model !== 'suno' || !body.prompt) {
          response.writeHead(400, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: { message: 'invalid request' } }));
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ data: { task_id: 'suno-task-1' } }));
      });
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/v1/music/tasks/suno-task-1'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            status: 'complete',
            result: {
              music: [
                {
                  audio_url: 'https://cdn.example.test/suno.mp3',
                  title: 'Mock track',
                  duration: 12,
                },
              ],
            },
          },
        }),
      );
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Mock server failed');
    const minimax = await page.request.post('/api/audio', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'mock-key',
        model: 'speech-2.8-hd',
        prompt: 'A short narration test.',
        voice: 'female-shaonv',
        quality: 'Standard',
        emotion: '悲伤',
        version: '2.8',
      },
    });
    expect(minimax.ok()).toBe(true);
    expect(
      ((await minimax.json()) as { audioUrl?: string }).audioUrl,
    ).toMatch(/^data:audio\/mpeg;base64,/);
    expect(minimaxRequestBody).toMatchObject({
      model: 'speech-2.8-hd',
      text: 'A short narration test.',
      voice_setting: {
        voice_id: 'female-shaonv',
        emotion: '悲伤',
      },
    });

    const openai = await page.request.post('/api/audio', {
      data: {
        provider: 'openai',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'mock-key',
        model: 'openai-tts',
        prompt: 'A short narration test.',
      },
    });
    expect(openai.ok()).toBe(true);
    expect(
      ((await openai.json()) as { audioUrl?: string }).audioUrl,
    ).toMatch(/^data:audio\/mpeg;base64,/);

    const sunoCreate = await page.request.post('/api/audio', {
      data: {
        action: 'suno-create',
        provider: 'suno',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'mock-key',
        prompt: 'A bright synthwave track.',
        title: 'Neon Drive',
        style: 'synthwave, female vocals',
        custom: true,
        version: '5',
        mode: 'custom',
      },
    });
    expect(sunoCreate.ok()).toBe(true);
    expect(((await sunoCreate.json()) as { taskId?: string }).taskId).toBe(
      'suno-task-1',
    );
    expect(sunoRequestBody).toMatchObject({
      custom: true,
      title: 'Neon Drive',
      style: 'synthwave, female vocals',
      version: '5',
      mode: 'custom',
    });
    const sunoStatus = await page.request.post('/api/audio', {
      data: {
        action: 'suno-status',
        provider: 'suno',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'mock-key',
        taskId: 'suno-task-1',
      },
    });
    expect(sunoStatus.ok()).toBe(true);
    expect(
      ((await sunoStatus.json()) as { audioUrls?: string[] }).audioUrls?.[0],
    ).toBe('https://cdn.example.test/suno.mp3');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('runs Tripo file upload, generation, polling, and model download', async ({
  page,
}) => {
  const requests: string[] = [];
  let generationBody:
    | {
        model?: string;
        input?: string;
        texture?: boolean;
        pbr?: boolean;
        model_seed?: number;
        image_seed?: number;
        face_limit?: number;
        texture_seed?: number;
        texture_quality?: string;
        geometry_quality?: string;
        texture_alignment?: string;
        orientation?: string;
        export_orientation?: string;
        auto_size?: boolean;
        quad?: boolean;
        smart_low_poly?: boolean;
        enable_image_autofix?: boolean;
        export_uv?: boolean;
        compress?: string;
      }
    | undefined;
  let postProcessBody:
    | {
        input?: string;
        texture_prompt?: { text?: string };
        texture_seed?: number;
        texture_quality?: string;
        texture_alignment?: string;
        pbr?: boolean;
        bake?: boolean;
      }
    | undefined;
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (request.method === 'POST' && request.url === '/v3/files') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({ code: 0, data: { file_token: 'tripo-file-token' } }),
      );
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/v3/generation/image-to-model'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        generationBody = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        ) as typeof generationBody;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({ code: 0, data: { task_id: 'tripo-task-1' } }),
        );
      });
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/v3/tasks/tripo-task-1'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            status: 'success',
            progress: 100,
            output: {
              model_url: 'https://models.example.test/result.glb',
            },
          },
        }),
      );
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/v3/models/texture'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        postProcessBody = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        ) as typeof postProcessBody;
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(
          JSON.stringify({ code: 0, data: { task_id: 'tripo-post-task' } }),
        );
      });
      return;
    }
    if (
      request.method === 'GET' &&
      request.url === '/v3/tasks/tripo-post-task'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          code: 0,
          data: {
            status: 'success',
            progress: 100,
            output: {
              model_url: 'https://models.example.test/post-result.glb',
            },
          },
        }),
      );
      return;
    }
    if (request.method === 'GET' && request.url === '/result.glb') {
      response.writeHead(200, { 'Content-Type': 'model/gltf-binary' });
      response.end(Buffer.from([0x67, 0x6c, 0x54, 0x46]));
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Mock server failed');
    const response = await page.request.post('/api/tripo', {
      data: {
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'tripo-key',
        modelName: 'v3.1-20260211',
        prompt: 'A stylized chair',
        mode: 'image',
        images: [
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
        ],
        settings: {
          mode: 'image',
          negativePrompt: 'avoid disconnected parts',
          modelSeed: 42,
          imageSeed: 7,
          faceLimit: 5000,
          textureSeed: 9,
          textureQuality: 'detailed',
          geometryQuality: 'detailed',
          textureAlignment: 'geometry',
          orientation: 'align_image',
          exportOrientation: '-y',
          texture: false,
          pbr: false,
          autoSize: true,
          quad: true,
          smartLowPoly: true,
          enableImageAutofix: true,
          exportUv: true,
          compress: 'geometry',
        },
      },
    });
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({
      taskId: 'tripo-task-1',
      fileUrl: 'https://models.example.test/result.glb',
      fileformat: 'glb',
      apiBaseUrl: `http://127.0.0.1:${address.port}/v3`,
    });
    expect(generationBody).toMatchObject({
      model: 'v3.1-20260211',
      input: 'tripo-file-token',
      model_seed: 42,
      image_seed: 7,
      face_limit: 5000,
      texture_seed: 9,
      texture_quality: 'detailed',
      geometry_quality: 'detailed',
      texture_alignment: 'geometry',
      orientation: 'align_image',
      export_orientation: '-y',
      texture: false,
      pbr: false,
      auto_size: true,
      quad: true,
      smart_low_poly: true,
      enable_image_autofix: true,
      export_uv: true,
      compress: 'geometry',
    });
    expect(requests).toContain('POST /v3/files');
    expect(requests).toContain('POST /v3/generation/image-to-model');
    expect(requests).toContain('GET /v3/tasks/tripo-task-1');

    const postProcess = await page.request.post('/api/tripo', {
      data: {
        action: 'post-process',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'tripo-key',
        modelName: 'v3.1-20260211',
        sourceTaskId: 'tripo-task-1',
        operation: 'texture',
        settings: {
          texturePrompt: 'blue ceramic',
          textureSeed: 18,
          textureQuality: 'detailed',
          textureAlignment: 'geometry',
          pbr: true,
          bake: true,
        },
      },
    });
    expect(postProcess.ok()).toBe(true);
    expect(await postProcess.json()).toMatchObject({
      taskId: 'tripo-post-task',
      fileUrl: 'https://models.example.test/post-result.glb',
      fileformat: 'glb',
    });
    expect(postProcessBody).toEqual({
      input: 'tripo-task-1',
      texture_prompt: { text: 'blue ceramic' },
      pbr: true,
      texture_seed: 18,
      texture_alignment: 'geometry',
      texture_quality: 'detailed',
      bake: true,
    });
    expect(requests).toContain('POST /v3/models/texture');
    expect(requests).toContain('GET /v3/tasks/tripo-post-task');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('runs RunningHUB audio upload, separation, query, and result mapping', async ({
  page,
}) => {
  const requests: string[] = [];
  let separationBody: { videoUrl?: string } | undefined;
  const server = http.createServer((request, response) => {
    requests.push(`${request.method ?? 'GET'} ${request.url ?? '/'}`);
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/media/upload/binary'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            download_url: 'https://media.example.test/source.mp3',
          },
        }),
      );
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/rhart-audio/extract-vocal'
    ) {
      const chunks: Buffer[] = [];
      request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      request.on('end', () => {
        separationBody = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        ) as { videoUrl?: string };
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ data: { taskId: 'rh-audio-task-1' } }));
      });
      return;
    }
    if (
      request.method === 'POST' &&
      request.url === '/openapi/v2/query'
    ) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          data: {
            status: 'SUCCESS',
            results: [
              {
                url: 'https://media.example.test/vocals.wav',
                outputType: 'wav',
              },
            ],
          },
        }),
      );
      return;
    }
    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: { message: 'not found' } }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Mock server failed');
    const response = await page.request.post(
      '/api/runninghub/audio-separation',
      {
        data: {
          baseUrl: `http://127.0.0.1:${address.port}`,
          apiKey: 'rh-key',
          sourceUrl: 'data:audio/mpeg;base64,SUQzBAAAAAAA',
          mode: 'vocals',
        },
      },
    );
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({
      taskId: 'rh-audio-task-1',
      audioUrl: 'https://media.example.test/vocals.wav',
      fileformat: 'wav',
      apiBaseUrl: `http://127.0.0.1:${address.port}`,
    });
    expect(separationBody).toEqual({
      videoUrl: 'https://media.example.test/source.mp3',
    });
    expect(requests).toContain('POST /openapi/v2/media/upload/binary');
    expect(requests).toContain('POST /openapi/v2/rhart-audio/extract-vocal');
    expect(requests).toContain('POST /openapi/v2/query');
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('creates and connects a result node from RunningHUB vocal separation', async ({
  page,
}) => {
  let separationRequest:
    | {
        apiKey?: string;
        sourceUrl?: string;
        mode?: string;
      }
    | undefined;
  let downloadRequest: { action?: string; fileUrl?: string } | undefined;
  await page.route('**/api/runninghub/audio-separation', async (route) => {
    separationRequest = route.request().postDataJSON() as typeof separationRequest;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        taskId: 'rh-vocal-task-1',
        audioUrl: 'https://media.example.test/vocals.wav',
        fileformat: 'wav',
        apiBaseUrl: 'https://www.runninghub.cn',
      }),
    });
  });
  await page.route('**/api/generation/task', async (route) => {
    downloadRequest = route.request().postDataJSON() as typeof downloadRequest;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        dataUrl: 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEA',
      }),
    });
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const settings = page.getByRole('dialog', { name: '设置' });
  await settings
    .getByRole('button', { name: 'API 配置', exact: true })
    .click();
  await settings
    .getByRole('button', { name: 'RH 工作流 API', exact: true })
    .click();
  await settings.getByTitle('管理 Key').click();
  await settings.getByRole('button', { name: '添加 Key', exact: true }).click();
  await settings.getByLabel('RunningHUB Key 标签').fill('E2E');
  await settings.getByLabel('RunningHUB Key 标签').press('Enter');
  await settings.getByLabel('RunningHUB API Key').fill('rh-e2e-key');
  await settings.getByRole('button', { name: '关闭' }).click();

  await gotoForSpa(page, '/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const surface = await page.locator('[data-canvas-surface]').boundingBox();
  if (!surface) throw new Error('Canvas surface disappeared');
  await page.mouse.dblclick(surface.x + 520, surface.y + 320);
  await page.getByRole('button', { name: '音频输入', exact: true }).click();
  const sourceNode = page.locator('[data-canvas-node-id]').last();
  await sourceNode.locator('input[type="file"]').setInputFiles(
    '/Users/linjm/Desktop/work/allWork/UnlimitedWorks/prototype/tests/fixtures/overlay-tone.wav',
  );
  await expect(sourceNode.locator('audio')).toBeVisible({ timeout: 15_000 });
  const sourceNodeId = await sourceNode.getAttribute('data-canvas-node-id');
  expect(sourceNodeId).toBeTruthy();

  await sourceNode.click({ force: true });
  await sourceNode
    .getByRole('button', { name: '人声分离', exact: true })
    .click();
  const menu = sourceNode.locator('[data-vocal-separation-menu="1"]');
  await expect(menu).toBeVisible();
  await menu
    .getByRole('button', { name: '仅保留人声', exact: true })
    .click();

  const resultNode = page
    .locator(
      `[data-canvas-node-media-separation-parent="${sourceNodeId}"]`,
    )
    .last();
  await expect(resultNode).toBeVisible({ timeout: 15_000 });
  await expect(resultNode).toHaveAttribute(
    'data-canvas-node-media-separation-kind',
    'vocals',
  );
  await expect(resultNode.getByText('音频输入-人声', { exact: true })).toBeVisible();
  await expect(resultNode.locator('audio')).toBeVisible();
  expect(separationRequest).toMatchObject({
    apiKey: 'rh-e2e-key',
    mode: 'vocals',
  });
  expect(separationRequest?.sourceUrl).toMatch(/^data:audio\/wav;base64,/);
  expect(downloadRequest).toEqual({
    action: 'download',
    fileUrl: 'https://media.example.test/vocals.wav',
  });
  await page.waitForTimeout(800);

  const persisted = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-canvas', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const record = await new Promise<{
      workspace: {
        documents: Array<{
          nodes: Array<{
            id: string;
            mediaSeparation?: {
              parentNodeId?: string;
              kind?: string;
              taskId?: string;
            };
          }>;
          edges: Array<{ from: string; to: string }>;
        }>;
      };
    }>((resolve, reject) => {
      const transaction = database.transaction('workspaces', 'readonly');
      const request = transaction
        .objectStore('workspaces')
        .get('default');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return record.workspace.documents[0];
  });
  const resultRecord = persisted.nodes.find(
    (node) => node.mediaSeparation?.parentNodeId === sourceNodeId,
  );
  expect(resultRecord?.mediaSeparation).toMatchObject({
    parentNodeId: sourceNodeId,
    kind: 'vocals',
    taskId: 'rh-vocal-task-1',
  });
  expect(persisted.edges).toContainEqual(
    expect.objectContaining({
      from: sourceNodeId,
      to: resultRecord?.id,
    }),
  );
});

test('opens every settings section without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await expect(dialog).toBeVisible();

  const sections = [
    '通用',
    'UW Harness',
    '资产库',
    'API 配置',
    '代理设置',
    '性能',
    '日志',
    'UW Pro',
    '关于',
  ];
  for (const section of sections) {
    const sectionButton = dialog.getByRole('button', {
      name: section,
      exact: true,
    });
    await sectionButton.click();
    await expect(
      sectionButton,
    ).toHaveAttribute('aria-pressed', 'true');
  }

  await dialog.getByRole('button', { name: '性能', exact: true }).click();
  await expect(dialog.getByText('本地缓存遥测', { exact: true })).toBeVisible();
  await expect(dialog.getByText('浏览器已用', { exact: true })).toBeVisible();
  await expect(dialog.getByText('生成任务缓存', { exact: true })).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: '清理生成缓存', exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test('scans an external asset library directory into the asset store', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const libraryRoot = await root.getDirectoryHandle('External Library', {
      create: true,
    });
    const nested = await libraryRoot.getDirectoryHandle('References', {
      create: true,
    });
    const imageBytes = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      ),
      (character) => character.charCodeAt(0),
    );
    const imageFile = await nested.getFileHandle('external.png', {
      create: true,
    });
    const writable = await imageFile.createWritable();
    await writable.write(imageBytes);
    await writable.close();

    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-asset-libraries', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('libraries')) {
          db.createObjectStore('libraries', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('libraries', 'readwrite');
      transaction.objectStore('libraries').put({
        id: 'external-library',
        name: 'External Library',
        createdAt: Date.now(),
        handle: libraryRoot,
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  });

  await page.getByRole('button', { name: '设置' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '资产库' }).click();
  await expect(dialog.getByText('External Library')).toBeVisible({
    timeout: 20_000,
  });
  await dialog.getByRole('button', { name: '扫描资产库 External Library' }).click();
  await expect(page.getByText(/扫描 1 个文件，新增 1 个资产/)).toBeVisible({
    timeout: 30_000,
  });
  await expect(dialog.getByText(/1 个文件 · 1 个已导入/)).toBeVisible();
  const imported = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await new Promise<
      Array<{ libraryId?: string; libraryPath?: string }>
    >((resolve, reject) => {
      const transaction = database.transaction('assets', 'readonly');
      const request = transaction.objectStore('assets').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return assets.find((asset) => asset.libraryId === 'external-library');
  });
  expect(imported?.libraryPath).toBe('References/external.png');

  await dialog.getByRole('button', { name: '移除资产库 External Library' }).click();
  await expect(dialog.getByText('尚未连接外部资产库目录')).toBeVisible();
});

test('scans a desktop asset library through native file commands', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (
      window as typeof window & { __desktopCalls?: string[] }
    ).__desktopCalls = calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        const path = typeof args?.path === 'string' ? args.path : '';
        if (command === 'dialog:select-path') {
          return { canceled: false, path: '/tmp/DesktopAssets' };
        }
        if (command === 'filesystem:list-directory') {
          if (path === '/tmp/DesktopAssets') {
            return [
              {
                name: 'References',
                kind: 'directory',
                path: '/tmp/DesktopAssets/References',
              },
            ];
          }
          if (path === '/tmp/DesktopAssets/References') {
            return [
              {
                name: 'desktop.png',
                kind: 'file',
                path: '/tmp/DesktopAssets/References/desktop.png',
                size: 68,
                updatedAt: Date.now(),
              },
            ];
          }
          return [];
        }
        if (command === 'filesystem:read-base64') {
          return {
            exists: true,
            base64:
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
            mimeType: 'image/png',
            size: 68,
            updatedAt: Date.now(),
          };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog
    .getByRole('button', { name: '资产库', exact: true })
    .click();
  await dialog
    .getByRole('button', { name: '添加资产库目录', exact: true })
    .click();
  await expect(dialog.getByText('DesktopAssets', { exact: true })).toBeVisible();
  await dialog
    .getByRole('button', { name: '扫描资产库 DesktopAssets', exact: true })
    .click();
  await expect(
    page.getByText(/扫描 1 个文件，新增 1 个资产/),
  ).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByText(/1 个文件 · 1 个已导入/)).toBeVisible();
  const imported = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-assets', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const assets = await new Promise<
      Array<{ libraryPath?: string; mimeType?: string }>
    >((resolve, reject) => {
      const transaction = database.transaction('assets', 'readonly');
      const request = transaction.objectStore('assets').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return assets.find(
      (asset) => asset.libraryPath === 'References/desktop.png',
    );
  });
  expect(imported?.mimeType).toBe('image/png');
  const calls = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls ??
      [],
  );
  expect(calls).toEqual(
    expect.arrayContaining([
      'dialog:select-path',
      'filesystem:list-directory',
      'filesystem:read-base64',
    ]),
  );
});

test('probes the desktop bridge and invokes native window controls', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls =
      calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (command: string, args?: Record<string, unknown>) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        calls.push(command);
        if (command === 'plugin:app|version') return '9.9.9-test';
        if (command === 'dialog:select-path') {
          return { canceled: false, path: '/tmp/uw-bridge-check' };
        }
        if (command === 'background:schedule-task') {
          return { taskId: 'desktop-task-check', scheduledAt: Date.now() };
        }
        if (command === 'media:probe-tools') {
          return {
            ffmpeg: {
              available: true,
              path: '/opt/homebrew/bin/ffmpeg',
              version: 'ffmpeg version 8.0',
            },
            ffprobe: {
              available: true,
              path: '/opt/homebrew/bin/ffprobe',
              version: 'ffprobe version 8.0',
            },
            checkedAt: Date.now(),
          };
        }
        if (command === 'chat:probe-jobs') {
          return {
            available: true,
            supportsTools: true,
            version: 'dsh-1',
          };
        }
        return undefined;
      },
    };
    (
      window as typeof window & {
        __TAURI__?: { app?: { getVersion?: () => Promise<string> } };
      }
    ).__TAURI__ = {
      app: {
        getVersion: async () => '9.9.9-test',
      },
    };
  });
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '最小化窗口' }).click();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls,
    ),
  ).toContain('plugin:window|minimize');

  await page.getByRole('button', { name: '设置' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '关于' }).click();
  await dialog.getByRole('button', { name: '检测桌面桥接' }).click();
  await expect(dialog.getByText(/桥接正常 · .*Host 9\.9\.9-test/)).toBeVisible({
    timeout: 20_000,
  });
  await dialog
    .getByRole('button', { name: '验证桌面扩展桥接', exact: true })
    .click();
  await expect(
    dialog.getByText('扩展桥接正常 · 5 个命令', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await dialog
    .getByRole('button', { name: '检测原生 FFmpeg', exact: true })
    .click();
  await expect(
    dialog.getByText(/原生 FFmpeg 就绪 · \/opt\/homebrew\/bin\/ffmpeg/),
  ).toBeVisible({ timeout: 20_000 });
  await dialog
    .getByRole('button', { name: '检测宿主 Chat Job', exact: true })
    .click();
  await expect(
    dialog.getByText(
      '宿主持久 Chat 就绪 · 支持工具回调 · dsh-1',
      { exact: true },
    ),
  ).toBeVisible({ timeout: 20_000 });
  const desktopCalls = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls ??
      [],
  );
  expect(desktopCalls).toEqual(
    expect.arrayContaining([
      'dialog:select-path',
      'filesystem:open-path',
      'background:schedule-task',
      'background:cancel-task',
      'notification:show',
      'media:probe-tools',
      'chat:probe-jobs',
    ]),
  );
});

test('dispatches automation schedules through the desktop background host', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    let taskIndex = 0;
    (
      window as typeof window & { __desktopCalls?: string[] }
    ).__desktopCalls = calls;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        calls.push(command);
        if (command === 'background:schedule-task') {
          taskIndex += 1;
          return {
            taskId: `desktop-automation-${taskIndex}`,
            scheduledAt: Date.now(),
          };
        }
        if (command === 'plugin:window|minimize') return undefined;
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/automations');
  await expect(page.getByPlaceholder('例如：每日发布清单')).toBeVisible();
  await page.getByPlaceholder('例如：每日发布清单').fill('桌面后台计划');
  await page
    .getByPlaceholder('例如：检查今天的发布清单并汇总未完成项。')
    .fill('通过桌面宿主执行后台计划');
  await page.getByRole('button', { name: '添加计划', exact: true }).click();
  await expect(page.getByText('桌面后台计划', { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-automations-domain');
        return JSON.parse(raw ?? '{}').state?.automations?.[0]?.nativeTaskId;
      }),
    )
    .toBe('desktop-automation-1');

  const scheduleSwitch = page.getByRole('checkbox', { name: '启用轮询' });
  await scheduleSwitch.click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-plugin-settings-domain');
        return JSON.parse(raw ?? '{}').state?.values?.schedule?.enabled;
      }),
    )
    .toBe(false);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls ?? [],
      ),
    )
    .toContain('background:cancel-task');
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-automations-domain');
        return JSON.parse(raw ?? '{}').state?.automations?.[0]?.nativeTaskId;
      }),
    )
    .toBeUndefined();

  await scheduleSwitch.click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('uw-next-automations-domain');
        return JSON.parse(raw ?? '{}').state?.automations?.[0]?.nativeTaskId;
      }),
    )
    .toBe('desktop-automation-2');
  const callsBeforeDelete = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls
        ?.filter((call) => call === 'background:cancel-task').length ?? 0,
  );

  await page
    .getByRole('button', { name: '删除 桌面后台计划', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls
            ?.filter((call) => call === 'background:cancel-task').length ?? 0,
      ),
    )
    .toBe(callsBeforeDelete + 1);
  await expect(
    page.getByText('桌面后台计划', { exact: true }),
  ).toHaveCount(0);
});

test('opens and saves a desktop project through native file commands', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const calls: string[] = [];
    const files = new Map<string, string>();
    const binaries = new Map<
      string,
      { base64: string; mimeType: string }
    >();
    const directories = new Set<string>([
      '/tmp/DesktopProject',
      '/tmp/DesktopProject/Workflow',
      '/tmp/DesktopProject/Workflow/Backups',
      '/tmp/DesktopProject/Content',
      '/tmp/DesktopProject/Config',
    ]);
    (
      window as typeof window & {
        __desktopCalls?: string[];
        __desktopFiles?: Map<string, string>;
        __desktopBinaries?: Map<
          string,
          { base64: string; mimeType: string }
        >;
        __desktopDirectories?: Set<string>;
      }
    ).__desktopCalls = calls;
    (
      window as typeof window & {
        __desktopFiles?: Map<string, string>;
      }
    ).__desktopFiles = files;
    (
      window as typeof window & {
        __desktopBinaries?: Map<
          string,
          { base64: string; mimeType: string }
        >;
      }
    ).__desktopBinaries = binaries;
    (
      window as typeof window & {
        __desktopDirectories?: Set<string>;
      }
    ).__desktopDirectories = directories;
    (
      window as typeof window & {
        __TAURI_INTERNALS__?: {
          invoke: (
            command: string,
            args?: Record<string, unknown>,
          ) => Promise<unknown>;
        };
      }
    ).__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        calls.push(command);
        const filePath =
          typeof args?.path === 'string' ? args.path : '';
        if (command === 'dialog:select-path') {
          return {
            canceled: false,
            path: '/tmp/DesktopProject',
          };
        }
        if (
          command === 'filesystem:write-text' ||
          command === 'filesystem:write-text-atomic'
        ) {
          files.set(filePath, String(args?.content ?? ''));
          return { ok: true };
        }
        if (
          command === 'filesystem:write-base64' ||
          command === 'filesystem:write-base64-atomic'
        ) {
          binaries.set(filePath, {
            base64: String(args?.base64 ?? ''),
            mimeType: String(args?.mimeType ?? ''),
          });
          return { ok: true };
        }
        if (command === 'filesystem:create-directory') {
          directories.add(filePath);
          return { ok: true, path: filePath };
        }
        if (command === 'filesystem:move-to-trash') {
          files.delete(filePath);
          binaries.delete(filePath);
          return { ok: true, path: filePath };
        }
        if (command === 'filesystem:read-text') {
          const content = files.get(filePath);
          return content === undefined
            ? { exists: false }
            : {
                exists: true,
                content,
                size: content.length,
                updatedAt: Date.now(),
              };
        }
        if (command === 'filesystem:read-base64') {
          const binary = binaries.get(filePath);
          return binary
            ? {
                exists: true,
                ...binary,
                size: binary.base64.length,
                updatedAt: Date.now(),
              }
            : { exists: false };
        }
        if (command === 'filesystem:list-directory') {
          const prefix = `${filePath.replace(/\/+$/, '')}/`;
          const childDirectories = Array.from(directories)
            .filter((directory) => directory.startsWith(prefix))
            .map((directory) => directory.slice(prefix.length))
            .filter(
              (relative) =>
                relative.length > 0 && !relative.includes('/'),
            )
            .map((relative) => ({
              name: relative,
              kind: 'directory',
              path: `${filePath}/${relative}`.replace(/\/+/g, '/'),
            }));
          const childFiles = [
            ...Array.from(files.entries()).map(([path, content]) => ({
              path,
              size: content.length,
            })),
            ...Array.from(binaries.entries()).map(([path, binary]) => ({
              path,
              size: binary.base64.length,
            })),
          ]
            .filter((entry) => entry.path.startsWith(prefix))
            .map((entry) => {
              const path = String(entry.path);
              const contentSize = Number(entry.size);
              const relative = path.slice(prefix.length);
              if (relative.includes('/')) return null;
              return {
                name: relative.split('/')[0],
                kind: 'file',
                path,
                size: contentSize,
                updatedAt: Date.now(),
              };
            })
            .filter((entry): entry is NonNullable<typeof entry> =>
              Boolean(entry),
            );
          return [...childDirectories, ...childFiles];
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/projects');
  await page
    .getByRole('button', { name: '打开文件夹', exact: true })
    .click();
  const projectLink = page.getByRole('link', { name: /DesktopProject/ });
  await expect(projectLink).toBeVisible();
  await projectLink.click();
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  await page
    .getByRole('button', { name: '保存/导出', exact: true })
    .click();
  await page.getByRole('button', { name: '保存工程', exact: true }).click();
  await expect(
    page.getByText('画布工程已写入项目 Workflow 目录。', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  const desktopFiles = await page.evaluate(() =>
    Array.from(
      (
        window as typeof window & {
          __desktopFiles?: Map<string, string>;
        }
      ).__desktopFiles?.entries() ?? [],
    ),
  );
  expect(desktopFiles).toEqual([
    [
      '/tmp/DesktopProject/Workflow/DesktopProject.uw.json',
      expect.stringContaining('"nodes"'),
    ],
  ]);
  const calls = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls ??
      [],
  );
  expect(calls).toEqual(
    expect.arrayContaining([
      'dialog:select-path',
      'filesystem:write-text-atomic',
      'filesystem:read-text',
    ]),
  );
  await page
    .getByRole('button', { name: '工程管理', exact: true })
    .click();
  await page
    .getByRole('button', { name: '浏览项目文件', exact: true })
    .click();
  await expect(
    page.getByRole('dialog', { name: '项目文件', exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls ?? [],
      ),
    )
    .toContain('filesystem:list-directory');
  const projectFilesDialog = page.getByRole('dialog', {
    name: '项目文件',
    exact: true,
  });
  await projectFilesDialog
    .getByRole('button', { name: '新建文件夹', exact: true })
    .click();
  await projectFilesDialog.getByLabel('新文件夹名称').fill('Agent Notes');
  await projectFilesDialog
    .getByRole('button', { name: '创建', exact: true })
    .click();
  await expect(
    projectFilesDialog.getByText('Agent Notes', { exact: true }),
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls ?? [],
      ),
    )
    .toContain('filesystem:create-directory');
  await projectFilesDialog.getByLabel('上传项目文件').setInputFiles({
    name: 'export-check.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls ?? [],
      ),
    )
    .toContain('filesystem:write-base64-atomic');
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __desktopCalls?: string[] })
          .__desktopCalls ?? [],
    ),
  ).toContain('filesystem:read-base64');
  expect(
    await page.evaluate(() =>
      Array.from(
        (
          window as typeof window & {
            __desktopBinaries?: Map<
              string,
              { base64: string; mimeType: string }
            >;
          }
        ).__desktopBinaries?.entries() ?? [],
      ),
    ),
  ).toEqual([
    [
      '/tmp/DesktopProject/export-check.png',
      {
        base64:
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZQmcAAAAASUVORK5CYII=',
        mimeType: 'image/png',
      },
    ],
  ]);
  await expect(
    projectFilesDialog.getByText('export-check.png', { exact: true }),
  ).toBeVisible();
  await projectFilesDialog
    .getByText('export-check.png', { exact: true })
    .click();
  await expect(
    projectFilesDialog.locator('[data-project-binary-preview="image"]'),
  ).toBeVisible({ timeout: 10_000 });
  await expect(
    projectFilesDialog.getByRole('link', { name: '下载', exact: true }),
  ).toHaveAttribute('download', 'export-check.png');
  await projectFilesDialog
    .getByRole('button', { name: '移到回收站', exact: true })
    .click();
  await projectFilesDialog
    .getByRole('button', { name: '确认移到回收站', exact: true })
    .click();
  await expect(
    projectFilesDialog.getByText('export-check.png', { exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { __desktopCalls?: string[] })
          .__desktopCalls ?? [],
    ),
  ).toContain('filesystem:move-to-trash');
  await page
    .getByRole('dialog', { name: '项目文件', exact: true })
    .getByRole('button', { name: '关闭', exact: true })
    .last()
    .click();

  await page
    .getByRole('button', { name: '工程管理', exact: true })
    .click();
  await page
    .getByRole('button', { name: '工程管理', exact: true })
    .click();
  await page.getByRole('button', { name: '恢复备份', exact: true }).click();
  const backupDialog = page.getByRole('dialog', {
    name: '工程备份',
    exact: true,
  });
  await backupDialog
    .getByRole('button', { name: '立即备份', exact: true })
    .click();
  await expect(backupDialog.getByText(/\.bak$/)).toBeVisible({
    timeout: 20_000,
  });
  await backupDialog
    .getByRole('button', { name: '关闭', exact: true })
    .click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const settingsDialog = page.getByRole('dialog', { name: '设置' });
  await settingsDialog
    .getByRole('button', { name: '性能', exact: true })
    .click();
  await expect(
    settingsDialog.locator('[data-diagnostic-metric="项目备份"]'),
  ).toContainText('1 个');
  await expect(
    settingsDialog.locator('[data-diagnostic-metric="备份覆盖项目"]'),
  ).toHaveText(/1 \/ 1/);
  await expect(
    settingsDialog.locator('[data-diagnostic-metric="最近备份"]'),
  ).not.toContainText('暂无');
  await settingsDialog
    .getByRole('button', { name: '关闭设置', exact: true })
    .click();
  await expect(settingsDialog).toBeHidden();
  await page
    .getByRole('button', { name: '工程管理', exact: true })
    .click();
  await page
    .getByRole('button', { name: '工程管理', exact: true })
    .click();
  await page.getByRole('button', { name: '恢复备份', exact: true }).click();
  await expect(backupDialog.getByText(/\.bak$/)).toBeVisible({
    timeout: 20_000,
  });
  await backupDialog
    .getByRole('button', { name: '删除', exact: true })
    .click();
  await expect(page.getByText(/已删除备份/)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as typeof window & { __desktopCalls?: string[] })
            .__desktopCalls ?? [],
      ),
    )
    .toContain('filesystem:move-to-trash');
});

test('validates, runs, and persists an automation schedule', async ({
  page,
}) => {
  await gotoForSpa(page, '/automations', { waitUntil: 'domcontentloaded' });
  await expect(page.getByPlaceholder('例如：每日发布清单')).toBeVisible({
    timeout: 30_000,
  });
  await page.getByPlaceholder('例如：每日发布清单').fill('研究自动化');
  await page
    .getByPlaceholder('例如：检查今天的发布清单并汇总未完成项。')
    .fill('整理今天的研究进展');
  await page.getByRole('button', { name: '添加计划' }).click();
  await expect(page.getByText('研究自动化', { exact: true })).toBeVisible();
  await expect(page.getByText(/每天定时 · 下次/)).toBeVisible();

  await page.reload();
  expect(
    await page.evaluate(() =>
      window.localStorage.getItem('uw-next-automations-domain'),
    ),
  ).toContain('研究自动化');
  await expect(
    page.getByText('研究自动化', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  const persistedSchedule = await page.evaluate(() => {
    const raw = localStorage.getItem('uw-next-automations-domain');
    return JSON.parse(raw ?? '{}').state?.automations?.[0];
  });
  expect(persistedSchedule.schedule).toEqual({
    kind: 'daily',
    time: '09:00',
  });
  expect(persistedSchedule.prompt).toBe('整理今天的研究进展');

  await page.evaluate(() => {
    const key = 'uw-next-automations-domain';
    const domain = JSON.parse(localStorage.getItem(key) ?? '{}');
    const automation = domain.state.automations[0];
    automation.schedule = { kind: 'after', intervalMs: 1_000 };
    automation.createdAt = Date.now() - 5_000;
    automation.nextAt = Date.now() - 1_000;
    automation.status = 'active';
    delete automation.lastAt;
    delete automation.lastRunAt;
    localStorage.setItem(key, JSON.stringify(domain));
  });
  await page.reload();
  await expect(
    page.getByText('研究自动化', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page
    .getByRole('button', { name: '立即检查一次', exact: true })
    .click();
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const raw = localStorage.getItem('uw-next-automations-domain');
          return JSON.parse(raw ?? '{}').state?.automations?.[0]?.runCount;
        }),
      { timeout: 20_000 },
    )
    .toBe(1);
  await expect(page.getByText(/N 秒后一次 · 下次 已结束/)).toBeVisible();
});

test('compiles and installs a source plugin through the sandbox', async ({
  page,
}) => {
  await gotoForSpa(page, '/plugins');
  const installed = await page.evaluate(async () => {
    const sleep = (milliseconds: number) =>
      new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await sleep(250);
    const createButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '制作插件',
    );
    createButton?.click();
    await sleep(100);
    const installButton = Array.from(document.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === '安装插件',
    );
    installButton?.click();
    for (let attempt = 0; attempt < 300; attempt += 1) {
      if (document.body.textContent?.includes('Text Helper')) {
        return {
          found: true,
          runnable: true,
        };
      }
      await sleep(100);
    }
    return { found: false, runnable: false };
  });
  expect(installed.found).toBe(true);
  await page
    .getByRole('button', { name: '查看插件 Text Helper', exact: true })
    .click();
  await expect(
    page.getByRole('main', { name: '插件详情' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '运行工具', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '插件列表', exact: true }).click();
  await page.getByRole('tab', { name: '内置插件' }).click();
  await expect(page.getByText('随包运行能力')).toBeVisible();
  await expect(page.getByText('运行时就绪').first()).toBeVisible();
  await expect(
    page.getByText(/运行时依赖就绪|缺少 FFmpeg/).first(),
  ).toBeVisible();
});

test('bridges a capability-gated clipboard call from a plugin worker', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type DesktopWindow = typeof window & {
      __nativePluginExecutionCalls?: string[];
      __TAURI_INTERNALS__?: {
        invoke: (
          command: string,
          args?: Record<string, unknown>,
        ) => Promise<unknown>;
      };
    };
    const desktopWindow = window as DesktopWindow;
    const calls: string[] = [];
    desktopWindow.__nativePluginExecutionCalls = calls;
    desktopWindow.__TAURI_INTERNALS__ = {
      invoke: async (command) => {
        calls.push(command);
        if (command === 'plugin:probe-dependencies') {
          return { results: [] };
        }
        return undefined;
      },
    };
  });
  await gotoForSpa(page, '/plugins');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        readText: async () => 'bridge-ok',
        writeText: async () => undefined,
      },
    });
  });
  await page.getByRole('button', { name: '制作插件' }).click();
  await page
    .getByLabel('插件 TypeScript 源码')
    .fill(`export function describe() {
  return {
    name: 'Clipboard Bridge',
    tools: [{
      name: 'read-clipboard',
      description: 'Read host clipboard',
      handler: 'run',
      inputSchema: { type: 'object' }
    }]
  };
}
export async function run() {
  return await uw.clipboard.readText();
}`);
  await page.getByRole('tab', { name: '插件声明' }).click();
  await page.getByLabel('插件 JSON 声明').fill(
    JSON.stringify(
      {
        id: 'clipboard-bridge-test',
        name: 'Clipboard Bridge Test',
        version: '1.0.0',
        description: 'Reads the host clipboard through a granted capability.',
        capabilities: ['clipboard'],
      },
      null,
      2,
    ),
  );
  await page.getByRole('button', { name: '安装插件' }).click();
  await expect(page.getByText('Clipboard Bridge Test')).toBeVisible({
    timeout: 15_000,
  });
  await page
    .getByRole('button', {
      name: '查看插件 Clipboard Bridge Test',
      exact: true,
    })
    .click();
  await page.getByRole('button', { name: '运行工具', exact: true }).click();
  await expect(
    page.getByRole('button', { name: '运行工具' }).last(),
  ).toBeDisabled();
  await page
    .getByLabel('授予 clipboard 能力 Clipboard Bridge Test')
    .last()
    .click();
  await expect(
    page.getByRole('button', { name: '运行工具' }).last(),
  ).toBeEnabled();
  await page.getByRole('button', { name: '运行工具' }).last().click();
  await expect(page.getByText('bridge-ok', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.reload();
  await page
    .getByRole('button', {
      name: '查看插件 Clipboard Bridge Test',
      exact: true,
    })
    .click();
  await expect(
    page.getByLabel('撤销 clipboard 能力 Clipboard Bridge Test'),
  ).toBeVisible({ timeout: 15_000 });
  await page
    .getByLabel('撤销 clipboard 能力 Clipboard Bridge Test')
    .click();
  await expect(
    page.getByLabel('授予 clipboard 能力 Clipboard Bridge Test'),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (
          window as typeof window & {
            __nativePluginExecutionCalls?: string[];
          }
        ).__nativePluginExecutionCalls ?? [],
    ),
  ).not.toContain('plugin:execute-tool');
});
