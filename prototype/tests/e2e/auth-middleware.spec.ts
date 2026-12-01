import { expect, test } from '@playwright/test';
import { resolveBizyairProxyTarget } from '../../src/lib/bizyair-server-config';

test.use({
  storageState: {
    cookies: [],
    origins: [],
  },
});

test.beforeEach(async ({ context }) => {
  await context.clearCookies();
});

test('maps public proxy prefixes without duplicating API versions', () => {
  expect(resolveBizyairProxyTarget('/api/meta/v1/user/info')).toBe(
    'https://meta.bizyair.ai/v1/user/info',
  );
  expect(resolveBizyairProxyTarget('/api/finance/v1/wallet')).toBe(
    'https://finance.bizyair.ai/v1/wallet',
  );
  expect(resolveBizyairProxyTarget('/api/pricing/v1/playground/indicative_price')).toBe(
    'https://pricing.bizyair.ai/v1/playground/indicative_price',
  );
  expect(resolveBizyairProxyTarget('/api/v1/modelzoo/tasks/openapi/test')).toBe(
    'https://api.bizyair.ai/v1/modelzoo/tasks/openapi/test',
  );
  expect(resolveBizyairProxyTarget('/comfy-api/system_stats')).toBe(
    'https://comfy.bizyair.ai/system_stats',
  );
});

test('redirects unauthenticated workspace requests to login', async ({
  page,
}) => {
  await page.goto('/canvas?project=auth-e2e', {
    waitUntil: 'domcontentloaded',
  });
  await expect(
    page.getByRole('heading', { name: '登录 Unlimited Works' }),
  ).toBeVisible();
  await expect(page).toHaveURL(
    /\/login\?next=%2Fcanvas%3Fproject%3Dauth-e2e$/,
  );
  await expect(
    page.getByRole('button', { name: '使用 Google 登录' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: '发送验证码' }),
  ).toBeVisible();
  await expect(
    page.locator('iframe[src*="google.com/recaptcha"]'),
  ).toBeVisible({ timeout: 15_000 });
});

test('rejects authenticated API proxy requests without a session', async ({
  request,
}) => {
  const response = await request.get('/api/meta/v1/user/info');
  expect(response.status()).toBe(401);
  await expect(response.json()).resolves.toMatchObject({
    code: 401,
    message: '请先登录 BizyAir。',
  });
});

test('rejects email-code requests without a reCAPTCHA token', async ({
  request,
}) => {
  const response = await request.post('/api/meta/v1/auth/email', {
    data: { email: 'example@example.com' },
  });
  expect(response.status()).toBe(403);
  await expect(response.json()).resolves.toMatchObject({
    code: 403,
    message: '请先完成人机验证。',
  });
});

test('session endpoint reports an anonymous session without a cookie', async ({
  request,
}) => {
  const response = await request.get('/api/auth/session');
  expect(response.status()).toBe(200);
  await expect(response.json()).resolves.toEqual({
    authenticated: false,
    user: null,
  });
});
