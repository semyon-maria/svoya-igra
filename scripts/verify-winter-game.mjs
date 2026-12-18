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
  await page.getByRole('button', { name: /Зимняя тема/ }).click();
  await page.getByRole('button', { name: /Пробная игра с ботами/ }).click();
  await page.locator('.lobby-shell').waitFor();
  await page.locator('.winter-garland').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.equal(await page.evaluate(() => {
    const actions = document.querySelector('.lobby-primary-actions')?.getBoundingClientRect();
    const players = document.querySelector('.lobby-players-heading')?.getBoundingClientRect();
    return Boolean(actions && players && actions.bottom <= players.top);
  }), true);
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-lobby-desktop.png` });

  await page.getByRole('button', { name: /Начать игру/ }).click();
  await page.locator('.game-shell .board-questions').first().waitFor();
  assert.equal(await page.locator('.game-topbar').evaluate((element) => getComputedStyle(element).position), 'sticky');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-game-desktop.png` });

  await page.locator('.board-questions button').first().click();
  await page.locator('.question-stage').waitFor();
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-question-desktop.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  if (process.env.CAPTURE !== '0') await page.screenshot({ path: `${artifacts}winter-question-mobile.png` });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ errors, screenshots: process.env.CAPTURE === '0' ? 0 : 4 }, null, 2));
} finally {
  await browser.close();
}
