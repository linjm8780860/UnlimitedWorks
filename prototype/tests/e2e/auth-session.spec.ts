import { expect, test } from '@playwright/test';

test('exposes the seeded HttpOnly session without returning the token', async ({
  request,
}) => {
  const response = await request.get('/api/auth/session');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body).toEqual({
    authenticated: true,
    user: null,
  });
  expect(JSON.stringify(body)).not.toContain('uw-e2e-auth');
});

test('logout clears the session cookie', async ({ request }) => {
  const logout = await request.delete('/api/auth/session');
  expect(logout.status()).toBe(200);
  const session = await request.get('/api/auth/session');
  await expect(session.json()).resolves.toEqual({
    authenticated: false,
    user: null,
  });
});

test('redirects authenticated users away from the login page', async ({
  page,
}) => {
  await page.goto('/login?next=%2Fcanvas', {
    waitUntil: 'domcontentloaded',
  });
  await expect(page).toHaveURL(/\/canvas$/, { timeout: 15_000 });
});
