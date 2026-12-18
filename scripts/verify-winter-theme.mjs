import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:7100').replace(/\/+$/, '');
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
await mkdir(artifacts, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

try {
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('.hero').waitFor();
  const classicAccent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  assert.equal(classicAccent, '#d85d3f');

  await page.getByRole('button', { name: /Зимняя тема/ }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'winter');
  const winterAccent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  assert.equal(winterAccent, '#167fae');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.join-panel .primary-button')).backgroundColor === 'rgb(22, 127, 174)');
  const buttonColor = await page.locator('.join-panel .primary-button').first().evaluate((element) => getComputedStyle(element).backgroundColor);
  assert.equal(buttonColor, 'rgb(22, 127, 174)');
  assert.equal(await page.locator('.winter-snowflake').count(), 14);
  const snowPositionBefore = await page.locator('.winter-snowflake').first().evaluate((element) => getComputedStyle(element).transform);
  await page.waitForTimeout(250);
  const snowPositionAfter = await page.locator('.winter-snowflake').first().evaluate((element) => getComputedStyle(element).transform);
  assert.notEqual(snowPositionAfter, snowPositionBefore);
  assert.equal(await page.locator('.winter-garland').count(), 1);
  assert.equal(await page.locator('.winter-footer').count(), 1);
  await page.waitForFunction(() => document.querySelector('.winter-garland')?.naturalWidth === 2400);
  await page.waitForFunction(() => document.querySelector('.winter-footer')?.naturalWidth === 2400);
  assert.equal(await page.locator('.winter-garland').evaluate((element) => getComputedStyle(element).filter), 'none');
  assert.match(await page.locator('.winter-garland').evaluate((element) => getComputedStyle(element).maskImage), /linear-gradient/);
  assert.equal(await page.locator('.home-topbar').evaluate((element) => getComputedStyle(element).position), 'sticky');
  assert.equal(await page.locator('.winter-decorations').evaluate((element) => getComputedStyle(element).pointerEvents), 'none');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-home-desktop.png` });

  await page.goto(`${baseUrl}/editor`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'winter');
  await page.locator('.editor-shell').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'winter');
  assert.equal(await page.locator('.winter-decorations').count(), 1);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => {
    const header = document.querySelector('.editor-topbar');
    return header && Math.abs(header.getBoundingClientRect().top - 16) < 2;
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-editor-desktop.png` });

  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'winter');
  await page.locator('.hero').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator('.winter-snowflake:visible').count(), 7);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-home-mobile.png` });
  assert.deepEqual(errors, []);

  console.log(JSON.stringify({ classicAccent, winterAccent, buttonColor, errors, screenshots: process.env.CAPTURE === '0' ? 0 : 3 }, null, 2));
} finally {
  await browser.close();
}
