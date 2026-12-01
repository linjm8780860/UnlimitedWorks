import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

async function resetMcpState(request: APIRequestContext) {
  const response = await request.get('/api/mcp/tokens');
  if (response.ok()) {
    const payload = (await response.json()) as {
      tokens?: Array<{ id: string }>;
    };
    for (const token of payload.tokens ?? []) {
      await request.delete(`/api/mcp/tokens?id=${encodeURIComponent(token.id)}`);
    }
  }
  await request.post('/api/mcp/toggle', { data: { enabled: false } });
}

async function unlockPro(page: Page, preserveRoute = false) {
  if (!preserveRoute) await page.goto('/');
  await expect(page.locator('[data-app-hydrated="true"]')).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: 'UW Pro', exact: true }).click();
  await dialog
    .getByPlaceholder('输入激活码后点击"激活"按钮完成激活')
    .fill('MCP-LOCAL-RESEARCH');
  await dialog.getByRole('button', { name: '激活', exact: true }).click();
  await expect(dialog.getByText('已激活 · 本地研究', { exact: true })).toBeVisible();
  return dialog;
}

async function openMcpSettings(page: Page) {
  const dialog = await unlockPro(page, true);
  await dialog.getByRole('button', { name: '通用', exact: true }).click();
  await dialog.getByRole('button', { name: '生成', exact: true }).click();
  return dialog;
}

async function enableMcp(dialog: Awaited<ReturnType<typeof unlockPro>>) {
  const toggle = dialog.getByRole('switch', { name: '启用 MCP Server' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(dialog.getByText(/端口 \d+/)).toBeVisible();
}

async function createToken(
  dialog: Awaited<ReturnType<typeof unlockPro>>,
  label: string,
) {
  const tokenInput = dialog.getByLabel('Token 标签（可选）');
  await tokenInput.fill(label);
  await tokenInput
    .locator('..')
    .getByRole('button', { name: '生成', exact: true })
    .click();
  await expect(
    dialog.getByText('Token 已生成（仅显示一次，请立即复制）', {
      exact: true,
    }),
  ).toBeVisible();
  const token = await dialog.locator('code').first().textContent();
  expect(token).toMatch(/^uwmcp_/);
  return token ?? '';
}

test.beforeEach(async ({ request }) => {
  await resetMcpState(request);
});

test.afterEach(async ({ request }) => {
  await resetMcpState(request);
});

test('gates MCP behind Pro and persists token metadata without secrets', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.locator('[data-app-hydrated="true"]')).toBeVisible();
  await page.getByRole('button', { name: '设置', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '设置' });
  await dialog.getByRole('button', { name: '生成', exact: true }).click();
  const lockedToggle = dialog.getByRole('switch', { name: '启用 MCP Server' });
  await lockedToggle.click();
  await expect(
    dialog.getByRole('button', { name: 'UW Pro', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  await dialog
    .getByPlaceholder('输入激活码后点击"激活"按钮完成激活')
    .fill('MCP-LOCAL-RESEARCH');
  await dialog.getByRole('button', { name: '激活', exact: true }).click();
  await dialog.getByRole('button', { name: '通用', exact: true }).click();
  await dialog.getByRole('button', { name: '生成', exact: true }).click();
  await enableMcp(dialog);
  const token = await createToken(dialog, '回归测试 Token');

  await expect(
    dialog.getByText('回归测试 Token', { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText(/永久有效/)).toBeVisible();
  const apiTokens = await page.request.get('/api/mcp/tokens');
  expect(apiTokens.ok()).toBe(true);
  const payload = (await apiTokens.json()) as {
    enabled: boolean;
    tokens: Array<Record<string, unknown>>;
    bridgePath: string;
  };
  expect(payload.enabled).toBe(true);
  expect(payload.tokens).toHaveLength(1);
  expect(payload.tokens[0]).not.toHaveProperty('token');
  expect(payload.tokens[0]).not.toHaveProperty('hash');
  expect(payload.tokens[0].label).toBe('回归测试 Token');
  expect(payload.bridgePath).toContain('uwMcpHttpBridge.mjs');

  const httpDownloadPromise = page.waitForEvent('download');
  await dialog
    .getByRole('button', { name: '导出 HTTP 直连配置', exact: true })
    .click();
  const httpDownload = await httpDownloadPromise;
  const httpPath = await httpDownload.path();
  if (!httpPath) throw new Error('HTTP config download has no path');
  const httpConfig = JSON.parse(await readFile(httpPath, 'utf8')) as {
    mcpServers: {
      'unlimited-works-local': {
        transport: string;
        url: string;
        headers: { Authorization: string };
      };
    };
  };
  expect(
    httpConfig.mcpServers['unlimited-works-local'].transport,
  ).toBe('http');
  expect(httpConfig.mcpServers['unlimited-works-local'].url).toContain(
    '/api/mcp',
  );
  expect(httpConfig.mcpServers['unlimited-works-local'].headers.Authorization).toBe(
    `Bearer ${token}`,
  );

  const bridgeDownloadPromise = page.waitForEvent('download');
  await dialog
    .getByRole('button', { name: '导出 Bridge 配置', exact: true })
    .click();
  const bridgeDownload = await bridgeDownloadPromise;
  const bridgePath = await bridgeDownload.path();
  if (!bridgePath) throw new Error('Bridge config download has no path');
  const bridgeConfig = JSON.parse(await readFile(bridgePath, 'utf8')) as {
    mcpServers: {
      'unlimited-works-local': { command: string; args: string[] };
    };
  };
  expect(
    bridgeConfig.mcpServers['unlimited-works-local'].command,
  ).toBe('node');
  expect(bridgeConfig.mcpServers['unlimited-works-local'].args[0]).toContain(
    'uwMcpHttpBridge.mjs',
  );

  await dialog.getByTitle('撤销').click();
  await expect(
    dialog.getByText('回归测试 Token', { exact: true }),
  ).not.toBeVisible();
  const afterRevoke = await page.request.get('/api/mcp/tokens');
  expect(((await afterRevoke.json()) as { tokens: unknown[] }).tokens).toHaveLength(
    0,
  );
});

test('authenticates MCP requests and executes remote canvas tools', async ({
  page,
}) => {
  await page.goto('/canvas');
  await expect(page.locator('[data-canvas-surface]')).toBeVisible({
    timeout: 30_000,
  });
  const runtimeClientId = await page
    .locator('html')
    .getAttribute('data-mcp-runtime-client-id');
  expect(runtimeClientId).toBeTruthy();
  const dialog = await openMcpSettings(page);
  await enableMcp(dialog);
  const token = await createToken(dialog, '画布自动化');

  const initialize = await page.request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'playwright', version: '1.0.0' },
      },
    },
  });
  expect(initialize.ok()).toBe(true);
  const initializePayload = (await initialize.json()) as {
    result: {
      protocolVersion: string;
      serverInfo: { name: string };
      capabilities: { tools: unknown };
    };
  };
  expect(initializePayload.result.protocolVersion).toBe('2025-06-18');
  expect(initializePayload.result.serverInfo.name).toBe(
    'unlimited-works-local',
  );
  expect(initializePayload.result.capabilities.tools).toBeTruthy();

  const unauthorized = await page.request.post('/api/mcp', {
    headers: { Authorization: 'Bearer invalid' },
    data: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  });
  expect(unauthorized.status()).toBe(401);

  const tools = await page.request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${token}` },
    data: { jsonrpc: '2.0', id: 3, method: 'tools/list' },
  });
  const toolsPayload = (await tools.json()) as {
    result: { tools: Array<{ name: string; inputSchema: unknown }> };
  };
  expect(toolsPayload.result.tools.map((tool) => tool.name)).toEqual(
    expect.arrayContaining([
      'canvas_summary',
      'canvas_create_text_node',
      'canvas_update_node',
      'canvas_run_node',
    ]),
  );

  await expect
    .poll(async () => {
      const response = await page.request.get('/api/mcp/tokens');
      const payload = (await response.json()) as {
        connections: Array<{ client_id: string; client_name: string }>;
      };
      return payload.connections.some(
        (connection) => connection.client_id === runtimeClientId,
      );
    })
    .toBe(true);

  const baselineSummary = await page.request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jsonrpc: '2.0',
      id: 'baseline-summary',
      method: 'tools/call',
      params: { name: 'canvas_summary', arguments: {} },
    },
  });
  const baselinePayload = (await baselineSummary.json()) as {
    result: {
      structuredContent: {
        canvas: { nodeCount: number };
      };
    };
  };
  const baselineNodeCount =
    baselinePayload.result.structuredContent.canvas.nodeCount;

  const create = await page.request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'canvas_create_text_node',
        arguments: {
          title: 'MCP 创建节点',
          content: '通过标准 JSON-RPC 创建',
        },
      },
    },
  });
  expect(create.ok()).toBe(true);
  const createPayload = (await create.json()) as {
    result: {
      isError: boolean;
      structuredContent: { ok: boolean; nodeId: string };
    };
  };
  expect(createPayload.result.isError).toBe(false);
  expect(createPayload.result.structuredContent.ok).toBe(true);
  const nodeId = createPayload.result.structuredContent.nodeId;
  expect(nodeId).toBeTruthy();

  await dialog.getByRole('button', { name: '关闭设置', exact: true }).click();
  await expect(page.getByText('MCP 创建节点', { exact: true })).toBeVisible();

  const summary = await page.request.post('/api/mcp', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'canvas_summary', arguments: {} },
    },
  });
  const summaryPayload = (await summary.json()) as {
    result: {
      structuredContent: {
        nodes: Array<{ id: string; title: string }>;
        canvas: { nodeCount: number };
      };
    };
  };
  expect(summaryPayload.result.structuredContent.canvas.nodeCount).toBe(
    baselineNodeCount + 1,
  );
  expect(summaryPayload.result.structuredContent.nodes.map((node) => node.id)).toContain(
    nodeId,
  );
});

test('forwards JSON-RPC through the exported stdio bridge', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const dialog = await openMcpSettings(page);
  await enableMcp(dialog);
  const token = await createToken(dialog, 'bridge');
  const baseURL = String(testInfo.project.use.baseURL);
  const child = spawn(
    process.execPath,
    ['scripts/uwMcpHttpBridge.mjs', `${baseURL}/api/mcp`, token],
    {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  );
  let stdout = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
  });
  child.stdin.write(
    `${JSON.stringify({
      jsonrpc: '2.0',
      id: 11,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'bridge-test', version: '1.0.0' },
      },
    })}\n`,
  );
  child.stdin.end();
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error('stdio bridge timed out')),
      20_000,
    );
    child.on('exit', (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(new Error(`stdio bridge exited with ${code}`));
        return;
      }
      resolve();
    });
    child.on('error', reject);
  });
  const message = JSON.parse(stdout.trim()) as {
    id: number;
    result: { serverInfo: { name: string } };
  };
  expect(message.id).toBe(11);
  expect(message.result.serverInfo.name).toBe('unlimited-works-local');
});
