import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { expect, test, type Page } from '@playwright/test';

function storedZip(files: Array<{ path: string; content: string }>) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const file of files) {
    const name = Buffer.from(file.path);
    const content = Buffer.from(file.content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(content.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, content);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(content.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + content.length;
  }
  const localData = Buffer.concat(localParts);
  const centralData = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralData.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralData, end]);
}

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(async () => {
    window.localStorage.clear();
    window.localStorage.setItem('uw-next-splash-shown', '1');
    for (const database of [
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

test('loads the reference built-in skill catalog and manages a skill detail', async ({
  page,
}) => {
  await gotoForSpa(page, '/skills');
  const firstCard = page.getByRole('button', {
    name: '查看技能 3d-animation-short-generator',
  });
  await expect(firstCard).toBeVisible();
  await expect(
    page.locator('[aria-label^="查看技能 "]'),
  ).toHaveCount(73);
  await expect(
    page.getByText('已安装 73', { exact: true }),
  ).toBeVisible();

  await firstCard.click();
  const detail = page.getByRole('dialog', { name: '对话框' });
  await expect(
    detail.getByRole('heading', {
      name: '3d-animation-short-generator',
      exact: true,
    }),
  ).toBeVisible();
  const enabled = detail.getByRole('switch', {
    name: '启用技能 3d-animation-short-generator',
  });
  await expect(enabled).toHaveAttribute('aria-checked', 'true');
  await enabled.click();
  await expect(enabled).toHaveAttribute('aria-checked', 'false');
  await detail.getByRole('button', { name: '关闭技能详情' }).click();
  await expect(firstCard).toHaveAttribute(
    'title',
    /3d-animation-short-generator.*已停用/,
  );

  await firstCard.click();
  await detail.getByRole('button', { name: '更多技能操作' }).click();
  await detail
    .getByRole('button', {
      name: '删除技能 3d-animation-short-generator',
    })
    .click();
  await expect(firstCard).toHaveCount(0);
  await expect(
    page.getByText('已安装 72', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: '恢复内置技能' }).click();
  await expect(firstCard).toBeVisible();
  await expect(
    page.getByText('已安装 73', { exact: true }),
  ).toBeVisible();
});

test('manages, edits, resets, and exports skills from General settings', async ({
  page,
}) => {
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '技能', exact: true }).click();
  await expect(
    dialog.getByText('全选 (共 73 项)', { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText('3d-animation-short-generator', { exact: true }),
  ).toBeVisible();

  await dialog.getByRole('button', { name: '重置', exact: true }).click();
  await expect(dialog.getByText('全选 (共 73 项)', { exact: true })).toBeVisible();
  await expect(
    dialog.getByText('3d-animation-short-generator', { exact: true }),
  ).toBeVisible();
  await dialog.getByLabel('搜索设置技能').fill('video-production');
  await expect(
    dialog.getByText('video-production', { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText('3d-animation-short-generator', { exact: true }),
  ).not.toBeVisible();
  await dialog.getByLabel('搜索设置技能').fill('');

  await dialog.getByRole('button', { name: '安装', exact: true }).click();
  const installDialog = page.getByRole('dialog', { name: '安装技能' });
  await installDialog.getByRole('button', { name: '向导新建', exact: true }).click();
  await installDialog.getByLabel('技能名').fill('shot-review');
  await installDialog.getByLabel('描述').fill('检查镜头设计和视觉连续性');
  await installDialog
    .getByLabel('使用场景 (when_to_use)')
    .fill('用户要求检查镜头语言、构图或视觉连续性时');
  await installDialog
    .getByLabel('正文 (Markdown)')
    .fill('# Shot Review\n\n逐镜头检查景别、机位和视觉连续性。');
  await installDialog
    .getByRole('button', { name: '创建技能', exact: true })
    .click();
  await expect(
    dialog.getByText('shot-review', { exact: true }),
  ).toBeVisible();

  await dialog.getByLabel('编辑技能 shot-review').click();
  const editDialog = page.getByRole('dialog', { name: '编辑技能 · shot-review' });
  await editDialog
    .getByLabel('描述')
    .fill('检查镜头、构图、光线与视觉连续性');
  await editDialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(
    dialog.getByText('检查镜头、构图、光线与视觉连续性', { exact: true }),
  ).toBeVisible();

  await dialog.getByLabel('选择技能 shot-review').check();
  const downloadPromise = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '导出', exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  if (!path) throw new Error('Skill export has no path');
  const exported = JSON.parse(await readFile(path, 'utf8')) as {
    skills: Array<{ name: string; markdown: string; implicit: boolean }>;
  };
  expect(exported.skills).toHaveLength(1);
  expect(exported.skills[0].name).toBe('shot-review');
  expect(exported.skills[0].implicit).toBe(true);
  expect(exported.skills[0].markdown).toContain('allow_implicit_invocation: true');

  await dialog.getByRole('button', { name: '重置', exact: true }).click();
  await expect(dialog.getByText('shot-review', { exact: true })).toBeVisible();
  await expect(dialog.getByText('全选 (共 74 项)', { exact: true })).toBeVisible();
  await dialog.getByLabel('删除技能 shot-review').click();
  await expect(dialog.getByText('shot-review', { exact: true })).toHaveCount(0);
  await expect(dialog.getByText('全选 (共 73 项)', { exact: true })).toBeVisible();
});

test('installs a skill directory through the desktop file bridge', async ({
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
          return {
            canceled: false,
            path: '/tmp/desktop-skill',
          };
        }
        if (command === 'filesystem:list-directory') {
          if (path === '/tmp/desktop-skill') {
            return [
              {
                name: 'SKILL.md',
                kind: 'file',
                path: '/tmp/desktop-skill/SKILL.md',
                size: 240,
                updatedAt: Date.now(),
              },
              {
                name: 'references',
                kind: 'directory',
                path: '/tmp/desktop-skill/references',
              },
            ];
          }
          if (path === '/tmp/desktop-skill/references') {
            return [
              {
                name: 'notes.md',
                kind: 'file',
                path: '/tmp/desktop-skill/references/notes.md',
                size: 42,
                updatedAt: Date.now(),
              },
            ];
          }
          return [];
        }
        if (command === 'filesystem:read-text') {
          if (path.endsWith('/SKILL.md')) {
            return {
              exists: true,
              content:
                '---\nname: desktop-skill\ndescription: Desktop skill\nwhen_to_use: Use the desktop skill\nuser-invocable: true\nallow_implicit_invocation: true\n---\n\n# Workflow\n\nUse {{file:references/notes.md}}.',
              size: 240,
              updatedAt: Date.now(),
            };
          }
          if (path.endsWith('/notes.md')) {
            return {
              exists: true,
              content: 'Desktop resource content.',
              size: 42,
              updatedAt: Date.now(),
            };
          }
          return { exists: false };
        }
        return undefined;
      },
    };
  });

  await gotoForSpa(page, '/skills');
  await page.getByRole('button', { name: '安装技能', exact: true }).click();
  const installDialog = page.getByRole('dialog', { name: '安装技能' });
  await installDialog
    .getByRole('button', { name: '本地文件夹', exact: true })
    .click();
  await expect(
    page.getByText('desktop-skill', { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  const persisted = await page.evaluate(() => {
    const skills = JSON.parse(
      localStorage.getItem('uw-next-skills-domain') ?? '{}',
    );
    return skills.state?.skills?.find(
      (skill: { name?: string }) => skill.name === 'desktop-skill',
    );
  });
  expect(persisted?.resources).toEqual([
    { path: 'references/notes.md', size: 42 },
  ]);
  const calls = await page.evaluate(
    () =>
      (window as typeof window & { __desktopCalls?: string[] }).__desktopCalls ??
      [],
  );
  expect(calls).toEqual(
    expect.arrayContaining([
      'dialog:select-path',
      'filesystem:list-directory',
      'filesystem:read-text',
    ]),
  );
});

test('injects explicit and implicit skills with expanded resources', async ({
  page,
}) => {
  const requests: Array<Record<string, unknown>> = [];
  let responseIndex = 0;
  const server = http.createServer((request, response) => {
    if (
      request.method !== 'POST' ||
      request.url !== '/v1/chat/completions'
    ) {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    request.on('end', () => {
      requests.push(
        JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
          string,
          unknown
        >,
      );
      responseIndex += 1;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(
        JSON.stringify({
          choices: [
            { message: { content: `skill-response-${responseIndex}` } },
          ],
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Skill mock server failed');
    }
    const baseUrl = `http://127.0.0.1:${address.port}`;
    await page.addInitScript(
      async ({ apiBaseUrl }: { apiBaseUrl: string }) => {
        const now = Date.now();
        localStorage.setItem(
          'uw-next-settings-domain',
          JSON.stringify({
            state: {
              apiChannels: {
                standard: {
                  baseUrl: apiBaseUrl,
                  apiKey: 'skill-key',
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
              selectedWorkspaceId: 'skill-project',
              projects: [
                {
                  id: 'skill-project',
                  name: 'Skill Project',
                  path: '~/UnlimitedWorks/Skill Project',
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
              runs: {},
            },
            version: 2,
          }),
        );
        localStorage.setItem(
          'uw-next-skills-domain',
          JSON.stringify({
            state: {
              skills: [
                {
                  id: 'shoot-rules',
                  name: 'shoot-rules',
                  description: '显式镜头规范',
                  whenToUse: '用户使用 /shoot-rules 调用时',
                  content:
                    '# 显式镜头规范\n\n{{file:references/style.md}}\n显式技能标记。',
                  source: 'global',
                  category: '规范',
                  enabled: true,
                  slash: true,
                  implicit: false,
                  resources: [
                    { path: 'references/style.md', size: 48 },
                  ],
                  createdAt: now,
                },
                {
                  id: 'visual-language',
                  name: 'visual-language',
                  description: '分析镜头语言、构图和画面节奏',
                  whenToUse: '用户要求分析镜头语言的时候使用',
                  content: '# Visual Language\n\n隐式镜头规则已启用。',
                  source: 'global',
                  category: '分析',
                  enabled: true,
                  slash: false,
                  implicit: true,
                  resources: [],
                  createdAt: now,
                },
              ],
            },
            version: 3,
          }),
        );
        const database = await new Promise<IDBDatabase>((resolve, reject) => {
          const request = indexedDB.open('unlimited-works-skills', 2);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains('directories')) {
              db.createObjectStore('directories', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('resources')) {
              db.createObjectStore('resources', { keyPath: 'id' });
            }
          };
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        await new Promise<void>((resolve, reject) => {
          const transaction = database.transaction(
            'resources',
            'readwrite',
          );
          transaction.objectStore('resources').put({
            id: 'shoot-rules',
            resources: [
              {
                path: 'references/style.md',
                size: 48,
                text: '资源内容：所有镜头保持轴线一致。',
              },
            ],
            updatedAt: now,
          });
          transaction.oncomplete = () => resolve();
          transaction.onerror = () => reject(transaction.error);
        });
        database.close();
      },
      { apiBaseUrl: baseUrl },
    );

    await gotoForSpa(page, '/');
    const input = page.getByRole('textbox', { name: '消息输入' });
    await input.fill('/shoot-rules 检查这场戏');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(
      page.getByText('skill-response-1', { exact: true }),
    ).toBeVisible();
    expect(requests).toHaveLength(1);
    const firstMessages = requests[0].messages as Array<{
      role: string;
      content: string;
    }>;
    expect(firstMessages[0].role).toBe('system');
    expect(firstMessages[0].content).toContain('mode="slash"');
    expect(firstMessages[0].content).toContain(
      '资源内容：所有镜头保持轴线一致。',
    );
    expect(firstMessages[0].content).not.toContain('[资源待加载:');

    await input.fill('请分析镜头语言和构图节奏');
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(
      page.getByText('skill-response-2', { exact: true }),
    ).toBeVisible();
    expect(requests).toHaveLength(2);
    const secondMessages = requests[1].messages as Array<{
      role: string;
      content: string;
    }>;
    expect(secondMessages[0].content).toContain('mode="implicit"');
    expect(secondMessages[0].content).toContain('隐式镜头规则已启用。');

    await input.fill(
      '/3d-animation-short-generator 验证内置技能资源展开',
    );
    await page.getByRole('button', { name: '发送', exact: true }).click();
    await expect(
      page.getByText('skill-response-3', { exact: true }),
    ).toBeVisible();
    expect(requests).toHaveLength(3);
    const builtInMessages = requests[2].messages as Array<{
      role: string;
      content: string;
    }>;
    expect(builtInMessages[0].content).toContain('六列标准镜头信息表');
    expect(builtInMessages[0].content).not.toContain(
      '[资源待加载: references/shot-storyboard-workflow.md]',
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test('installs a ZIP skill and retains nested text resources', async ({
  page,
}) => {
  const archive = storedZip([
    {
      path: 'zip-skill/skill.md',
      content: [
        '---',
        'name: zip-skill',
        'description: ZIP 安装技能',
        'when_to_use: 用户要求验证 ZIP 技能时',
        'category: 导入',
        'user-invocable: true',
        'allow_implicit_invocation: true',
        '---',
        '',
        '# ZIP Skill',
        '',
        '{{file:references/guide.md}}',
      ].join('\n'),
    },
    {
      path: 'zip-skill/references/guide.md',
      content: 'ZIP 嵌套资源内容',
    },
  ]);
  await gotoForSpa(page, '/');
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '技能', exact: true }).click();
  await dialog.getByRole('button', { name: '安装', exact: true }).click();
  const install = page.getByRole('dialog', { name: '安装技能' });
  await install.getByRole('button', { name: '文件导入', exact: true }).click();
  await install
    .locator('input[type="file"][accept*=".zip"]')
    .setInputFiles({
      name: 'zip-skill.zip',
      mimeType: 'application/zip',
      buffer: archive,
    });
  await expect(dialog.getByText('zip-skill', { exact: true })).toBeVisible();
  const snapshot = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('unlimited-works-skills', 2);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const records = await new Promise<
      Array<{
        id: string;
        resources: Array<{ path: string; text?: string }>;
      }>
    >((resolve, reject) => {
      const transaction = database.transaction('resources', 'readonly');
      const request = transaction.objectStore('resources').getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return records;
  });
  expect(snapshot).toHaveLength(1);
  expect(snapshot[0].resources[0]).toEqual({
    path: 'references/guide.md',
    size: Buffer.byteLength('ZIP 嵌套资源内容'),
    text: 'ZIP 嵌套资源内容',
  });
});
