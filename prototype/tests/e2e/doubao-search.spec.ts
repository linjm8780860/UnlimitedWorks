import { expect, test, type Page } from '@playwright/test';
import {
  buildDoubaoSearchRequest,
  normalizeDoubaoSearchResponse,
} from '@/lib/doubao-search';
import {
  extractWebFetchText,
  isPrivateWebFetchAddress,
  paginateWebFetchText,
  prepareWebFetchUrl,
} from '@/lib/web-fetch';

async function gotoForSpa(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page
    .locator('[data-app-hydrated="true"]')
    .waitFor({ state: 'attached' });
}

test.describe('Doubao search provider contract', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('uw-doubao-search-e2e') === '1') return;
      localStorage.clear();
      localStorage.setItem('uw-next-splash-shown', '1');
      sessionStorage.setItem('uw-doubao-search-e2e', '1');
    });
  });

  test('builds Global and Custom request bodies with reference bounds', () => {
    const globalRequest = buildDoubaoSearchRequest({
      apiKey: 'global-key',
      query: '故宫 图片',
      edition: 'global',
      searchType: 'image',
      count: 99,
      trafficTag: 'skill_web_search_common',
    });
    expect(globalRequest.endpoint).toBe(
      'https://open.feedcoopapi.com/search_api/global_search',
    );
    expect(globalRequest.body).toEqual({
      Query: '故宫 图片',
      SearchType: 'image',
      DocCount: 20,
      MaxSnippetLength: 800,
      MaxImageCountPerDoc: 1,
    });
    expect(globalRequest.headers).toMatchObject({
      Authorization: 'Bearer global-key',
      'X-Traffic-Tag': 'skill_web_search_common',
    });

    const customRequest = buildDoubaoSearchRequest({
      apiKey: 'custom-key',
      query: '最近一周的官方公告',
      edition: 'custom',
      searchType: 'web',
      count: 120,
      timeRange: 'OneWeek',
      authLevel: 1,
      queryRewrite: true,
    });
    expect(customRequest.endpoint).toBe(
      'https://open.feedcoopapi.com/search_api/web_search',
    );
    expect(customRequest.body).toEqual({
      Query: '最近一周的官方公告',
      SearchType: 'web',
      Count: 50,
      NeedSummary: true,
      TimeRange: 'OneWeek',
      Filter: { AuthInfoLevel: 1 },
      QueryControl: { QueryRewrite: true },
    });
  });

  test('normalizes metadata, snippets, ranks, and provider errors', () => {
    expect(
      normalizeDoubaoSearchResponse({
        ResponseMetadata: { RequestId: 'request-1' },
        Result: {
          ErrorCode: 0,
          TotalDocCount: 2,
          Documents: [
            {
              Rank: 1,
              Title: '  Official result  ',
              Url: 'https://example.com/docs',
              Snippet: [
                { Type: 'text', Text: ' First snippet ' },
                { Type: 'image', Text: 'ignored' },
              ],
              DocumentInfo: { PublishTime: '2026-11-15' },
              HostInfo: { Hostname: 'example.com' },
            },
            {
              Title: '',
              Url: 'javascript:alert(1)',
            },
          ],
        },
      }),
    ).toEqual({
      requestId: 'request-1',
      totalCount: 2,
      documents: [
        {
          rank: 1,
          title: 'Official result',
          url: 'https://example.com/docs',
          snippets: ['First snippet'],
          publishTime: '2026-11-15',
          hostname: 'example.com',
        },
      ],
    });

    expect(() =>
      normalizeDoubaoSearchResponse({
        ResponseMetadata: {
          Error: { CodeN: 400, Message: 'invalid key' },
        },
        Result: { ErrorCode: 400, ErrorMsg: 'invalid key' },
      }),
    ).toThrow('Doubao search failed (400): invalid key');
  });

  test('prepares, extracts, and paginates web_fetch content', () => {
    expect(
      prepareWebFetchUrl(
        'https://github.com/example/project/blob/main/README.md',
      ),
    ).toEqual({
      url: 'https://raw.githubusercontent.com/example/project/main/README.md',
    });
    expect(
      prepareWebFetchUrl('https://github.com/example/project'),
    ).toMatchObject({
      url: 'https://api.github.com/repos/example/project/readme',
      headers: {
        Accept: 'application/vnd.github.raw+json',
      },
    });
    expect(
      extractWebFetchText(
        '<html><nav>ignore</nav><body><h1>Title</h1><script>bad()</script><p>A &amp; B</p></body></html>',
        'text/html',
      ),
    ).toBe('Title\nA & B');
    expect(
      paginateWebFetchText({
        text: 'abcdef',
        startChar: 2,
        maxChars: 3,
      }),
    ).toEqual({
      text: 'cde',
      startChar: 2,
      endChar: 5,
      nextStartChar: 5,
      totalChars: 6,
      truncated: true,
      complete: false,
    });
    expect(isPrivateWebFetchAddress('127.0.0.1')).toBe(true);
    expect(isPrivateWebFetchAddress('192.168.1.10')).toBe(true);
    expect(isPrivateWebFetchAddress('::1')).toBe(true);
    expect(isPrivateWebFetchAddress('8.8.8.8')).toBe(false);
  });

  test('runs the installed built-in tool with persisted settings and fallback keys', async ({
    page,
  }) => {
    let requestBody: Record<string, unknown> = {};
    let fetchBody: Record<string, unknown> = {};
    await page.route('**/api/plugins/doubao-search', async (route) => {
      requestBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          requestId: 'doubao-e2e',
          totalCount: 1,
          provider: 'doubao-custom',
          edition: 'custom',
          query: '官方公告',
          documents: [
            {
              rank: 1,
              title: 'Official announcement',
              url: 'https://example.com/announcement',
              snippets: ['Verified result'],
              hostname: 'example.com',
            },
          ],
        }),
      });
    });
    await page.route('**/api/plugins/web-fetch', async (route) => {
      fetchBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://example.com/article',
          finalUrl: 'https://example.com/article',
          statusCode: 200,
          contentType: 'text/html; charset=utf-8',
          text: 'Fetched article body',
          startChar: 0,
          endChar: 21,
          totalChars: 21,
          truncated: false,
          complete: true,
        }),
      });
    });

    await gotoForSpa(page, '/plugins');
    await page.getByRole('tab', { name: '内置插件', exact: true }).click();
    await page
      .getByRole('button', { name: '查看插件 豆包搜索', exact: true })
      .click();
    const detail = page.getByRole('main', { name: '插件详情' });
    await detail
      .getByRole('button', { name: '重新安装', exact: true })
      .click();
    await expect(
      detail
        .getByRole('region', { name: '插件安装操作' })
        .getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    await detail.getByLabel('主 API Key').fill('primary-key');
    await detail.getByLabel('主 API Key').blur();
    await detail.getByLabel('备用 API Key').fill('fallback-key');
    await detail.getByLabel('备用 API Key').blur();
    await detail.getByLabel('搜索版本').selectOption('custom');
    await detail
      .getByLabel('授予 network 能力 豆包搜索')
      .click();

    await detail.getByRole('button', { name: '运行工具', exact: true }).click();
    const runtime = page.getByRole('dialog', {
      name: '运行插件 · 豆包搜索',
    });
    await runtime.getByLabel('输入 JSON').fill(
      JSON.stringify({
        query: '官方公告',
        result_count: 3,
        type: 'web',
        time_range: 'OneWeek',
        auth_level: 1,
        query_rewrite: true,
      }),
    );
    await runtime
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    await expect(runtime.getByText(/Official announcement/)).toBeVisible({
      timeout: 20_000,
    });

    expect(requestBody).toMatchObject({
      query: '官方公告',
      result_count: 3,
      type: 'web',
      time_range: 'OneWeek',
      auth_level: 1,
      query_rewrite: true,
      edition: 'custom',
      primaryKey: 'primary-key',
      fallbackKey: 'fallback-key',
      trafficTag: 'skill_web_search_common',
    });
    await runtime.getByLabel('工具').selectOption('web_fetch');
    await runtime.getByLabel('输入 JSON').fill(
      JSON.stringify({
        url: 'https://example.com/article',
        start_char: 0,
        max_chars: 2000,
      }),
    );
    await runtime
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    await expect(runtime.getByText(/Fetched article body/)).toBeVisible({
      timeout: 20_000,
    });
    expect(fetchBody).toEqual({
      url: 'https://example.com/article',
      start_char: 0,
      max_chars: 2000,
    });

    await runtime.getByRole('button', { name: '关闭', exact: true }).click();
    await detail.getByRole('button', { name: '插件列表', exact: true }).click();
    await page.getByRole('tab', { name: '内置插件', exact: true }).click();
    await page
      .getByRole('button', { name: '查看插件 网页搜索', exact: true })
      .click();
    const webSearchDetail = page.getByRole('main', { name: '插件详情' });
    await webSearchDetail
      .getByRole('button', { name: '重新安装', exact: true })
      .click();
    await expect(
      webSearchDetail
        .getByRole('region', { name: '插件安装操作' })
        .getByText('已完成', { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(webSearchDetail.getByLabel('搜索提供方')).toHaveValue(
      'byted',
    );
    await webSearchDetail
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    const webSearchRuntime = page.getByRole('dialog', {
      name: '运行插件 · 网页搜索',
    });
    await webSearchRuntime.getByLabel('输入 JSON').fill(
      JSON.stringify({
        query: 'provider bridge',
        result_count: 2,
        type: 'web',
      }),
    );
    await webSearchRuntime
      .getByRole('button', { name: '运行工具', exact: true })
      .click();
    await expect(
      webSearchRuntime.getByText(/Official announcement/),
    ).toBeVisible({ timeout: 20_000 });
    expect(requestBody).toMatchObject({
      query: 'provider bridge',
      result_count: 2,
      type: 'web',
      edition: 'custom',
      primaryKey: 'primary-key',
      fallbackKey: 'fallback-key',
    });
  });

  test('rejects API requests without a configured key before network access', async ({
    page,
  }) => {
    const response = await page.request.post(
      '/api/plugins/doubao-search',
      { data: { query: 'without key' } },
    );
    expect(response.status()).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: 'Configure a Doubao search API key first',
    });
  });

  test('rejects private web_fetch targets at the API boundary', async ({
    page,
  }) => {
    for (const url of [
      'http://127.0.0.1/secret',
      'http://localhost/secret',
      'http://192.168.1.2/secret',
    ]) {
      const response = await page.request.post('/api/plugins/web-fetch', {
        data: { url },
      });
      expect(response.status()).toBe(400);
      await expect(response.json()).resolves.toEqual({
        error: 'web_fetch rejects private or localhost URLs',
      });
    }
  });
});
