import { request as playwrightRequest } from '@playwright/test';
import { expect, getAuthToken, test } from './helpers/session';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8080';
const PROVIDER_SLUG = 'e2e-mock-github';
const MOCK_URL = 'https://app.mockatoo.globalunderdog.com';
const email = process.env.MOCKATOO_TEST_EMAIL;
const password = process.env.MOCKATOO_TEST_PASSWORD;

test.describe('GitHub OAuth sign-in through Mockatoo', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  let providerId: string;

  test.beforeAll(async () => {
    const api = await playwrightRequest.newContext();
    const headers = {
      Authorization: `Bearer ${getAuthToken()}`,
      'Content-Type': 'application/json',
    };
    const existing = await api.get(`${BASE_URL}/api/settings/oauth-providers/`, {
      headers,
    });
    expect(existing.ok()).toBeTruthy();
    const providers = (await existing.json()) as Array<{
      id: string;
      slug: string;
    }>;
    const current = providers.find((provider) => provider.slug === PROVIDER_SLUG);
    if (current) {
      providerId = current.id;
      await api.dispose();
      return;
    }

    const response = await api.post(`${BASE_URL}/api/settings/oauth-providers/`, {
      headers,
      data: {
        slug: PROVIDER_SLUG,
        display_name: 'GitHub',
        provider_type: 'github',
        client_id: 'mockatoo',
        client_secret: 'mockatoo-secret',
        authorize_url: `${MOCK_URL}/github/login/oauth/authorize`,
        token_url: `${MOCK_URL}/github/login/oauth/access_token`,
        userinfo_url: `${MOCK_URL}/github/api/v3/user`,
        scopes: 'read:user user:email',
      },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
    providerId = ((await response.json()) as { id: string }).id;
    await api.dispose();
  });

  test.afterAll(async () => {
    if (!providerId) return;
    const api = await playwrightRequest.newContext();
    await api.delete(`${BASE_URL}/api/settings/oauth-providers/${providerId}`, {
      headers: { Authorization: `Bearer ${getAuthToken()}` },
    });
    await api.dispose();
  });

  test('clicking GitHub sign-in reaches Mockatoo', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
    await expect(page).toHaveURL((url) => url.origin === MOCK_URL);
    await expect(page.locator('#email')).toBeVisible();
  });

  test('completes GitHub sign-in', async ({ page }) => {
    test.skip(!email || !password, 'MOCKATOO_TEST_EMAIL and MOCKATOO_TEST_PASSWORD are not set');

    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign in with GitHub' }).click();
    await page.locator('#email').fill(email as string);
    await page.locator('#password').fill(password as string);
    await page.getByRole('button', { name: 'Log in with password' }).click();
    await page.getByRole('button', { name: 'Authorize' }).click();
    await expect(page).toHaveURL(/\/($|\?)/);
    await expect(page.getByRole('combobox', { name: 'Search the catalog...' })).toBeVisible();
  });
});
