import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const mockFirestoreContent = fs.readFileSync(
  path.resolve(__dirname, '../../common/mocks/firestore-service.browser.js'),
  'utf8',
);
const mockStorageContent = fs.readFileSync(
  path.resolve(__dirname, '../../common/mocks/storage-service.browser.js'),
  'utf8',
);

test.describe('Web Functional Smoke (Layer 1 CI)', () => {
  let pageErrors;
  let consoleErrors;

  test.beforeEach(async ({ page }) => {
    pageErrors = [];
    consoleErrors = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Mock Firebase config so CI and fresh clones without .env never hit auth/invalid-api-key
    await page.route(/\/src\/js\/config\/firebase-config\.js/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `export default {
          apiKey: 'demo-ci-api-key',
          authDomain: 'demo-cookbook.firebaseapp.com',
          projectId: 'demo-cookbook',
          storageBucket: 'demo-cookbook.appspot.com',
          messagingSenderId: '000000000000',
          appId: '1:000000000000:web:0000000000000000',
        };`,
      });
    });

    // Mock Firestore & Storage services so CI runs deterministically without live Firebase
    await page.route(/\/src\/js\/services\/_firebase\/firestore-service\.js/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: mockFirestoreContent,
      });
    });

    await page.route(/\/src\/js\/services\/_firebase\/storage-service\.js/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: mockStorageContent,
      });
    });
  });

  test.afterEach(() => {
    expect(pageErrors, `Unexpected uncaught page errors: ${pageErrors.join('; ')}`).toEqual([]);
    expect(consoleErrors, `Unexpected console.error messages: ${consoleErrors.join('; ')}`).toEqual(
      [],
    );
  });

  test('renders /home with header and featured recipe cards', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.header-container')).toBeVisible();
    await expect(page.locator('#featured-recipes-strip')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('recipe-card').first()).toBeVisible({ timeout: 15000 });
  });

  test('renders /categories with category header and recipe grid', async ({ page }) => {
    await page.goto('/categories', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.header-container')).toBeVisible();
    await expect(page.locator('.categories-page')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#category-header')).toBeVisible();
  });

  test('renders /recipe/mock-recipe-1 detail view', async ({ page }) => {
    await page.goto('/recipe/mock-recipe-1', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.header-container')).toBeVisible();
    await expect(page.locator('recipe-component')).toBeVisible({ timeout: 10000 });
  });

  test('renders /my-meal page shell', async ({ page }) => {
    await page.goto('/my-meal', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.header-container')).toBeVisible();
    await expect(page.locator('#spa-content')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#spa-content')).not.toBeEmpty({ timeout: 10000 });
  });

  test('renders /games page with game cards', async ({ page }) => {
    await page.goto('/games', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.header-container')).toBeVisible();
    await expect(page.locator('.games-page-card').first()).toBeVisible({ timeout: 10000 });
  });
});
