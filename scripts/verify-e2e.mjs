import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:7100';
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
const failedResponses = [];
function watch(page, label) {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(`${label}: ${message.text()}`); });
  page.on('pageerror', (error) => errors.push(`${label}: ${error.message}`));
  page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
}

try {
  const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const friendContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const host = await hostContext.newPage();
  const friend = await friendContext.newPage();
  watch(host, 'host'); watch(friend, 'friend');

  await host.goto(base, { waitUntil: 'networkidle' });
  await expect(host.getByRole('heading', { name: /Сыграйте в свою викторину/ })).toBeVisible();
  await host.getByRole('button', { name: /Зимняя тема/ }).click();
  await expect(host.locator('html')).toHaveAttribute('data-theme', 'winter');
  await expect(host.locator('.winter-decorations')).toBeVisible();
  await host.reload({ waitUntil: 'networkidle' });
  await expect(host.locator('html')).toHaveAttribute('data-theme', 'winter');
  await expect(host.getByRole('button', { name: /Зимняя тема/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(host.getByRole('heading', { name: /Сыграйте в свою викторину/ })).toBeVisible();
  await host.screenshot({ path: `${artifacts}home-desktop.png`, fullPage: true });
  await host.getByLabel('Ваше имя').fill('Siemens');
  await host.getByRole('button', { name: 'Создать комнату' }).click();
  await expect(host).toHaveURL(/\/room\/[A-Z2-9]{6}/, { timeout: 15000 });
  await expect(host.getByText('Комната', { exact: false })).toBeVisible();
  const code = host.url().split('/').pop();

  await friend.goto(`${base}/room/${code}`);
  await friend.getByLabel('Ваше имя').fill('Алекс');
  await friend.getByRole('button', { name: 'Присоединиться' }).click();
  await expect(friend.getByText('Настройки задаёт ведущий', { exact: false })).toBeVisible({ timeout: 10000 });
  await expect(host.getByText('Алекс', { exact: true })).toBeVisible();
  await host.getByRole('button', { name: 'Добавить бота' }).click();
  await expect(host.locator('.player-card')).toHaveCount(2);
  const switches = host.locator('.feature-list').getByRole('switch');
  await expect(switches).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) {
    await switches.nth(i).click();
    await expect(host.locator('.rules-count')).toHaveText(`${i + 1} / 5`);
  }
  await expect(host.locator('.rules-count')).toHaveText('5 / 5');
  await expect(friend.locator('.rules-count')).toHaveText('5 / 5');
  await host.screenshot({ path: `${artifacts}lobby-desktop.png`, fullPage: true });
  await host.setViewportSize({ width: 375, height: 800 });
  await host.screenshot({ path: `${artifacts}lobby-mobile.png`, fullPage: true });
  await host.setViewportSize({ width: 1440, height: 900 });

  await host.getByRole('button', { name: /Начать игру/ }).click();
  await expect(friend.locator('.game-board')).toBeVisible();
  await host.getByRole('button', { name: 'Вокруг света, 100' }).click();
  await expect(host.getByRole('timer')).toContainText('Ведущий зачитывает вопрос');
  await expect(host.locator('.host-answer')).toContainText('Турция');
  await expect(friend.locator('.host-answer')).toHaveCount(0);
  await expect(friend.getByRole('button', { name: /Я ЗНАЮ/ })).toBeVisible({ timeout: 15000 });
  await friend.getByRole('button', { name: /Я ЗНАЮ/ }).click();
  await expect(host.locator('.answering-player h2')).toHaveText('Алекс');
  await host.screenshot({ path: `${artifacts}question-desktop.png`, fullPage: true });
  await host.getByRole('button', { name: 'Верно', exact: true }).click();
  await expect(host.locator('.answer-text')).toHaveText('Турция');
  await expect(friend.locator('.answer-text')).toHaveText('Турция');
  await host.getByRole('button', { name: /К табло/ }).click();
  await host.getByRole('textbox', { name: 'Счёт: Алекс' }).fill('250');
  await host.getByRole('textbox', { name: 'Счёт: Алекс' }).press('Enter');
  await expect(friend.locator('.scoreboard')).toContainText('250');
  await friend.reload();
  await expect(friend.locator('.game-board')).toBeVisible({ timeout: 10000 });
  await expect(friend.locator('.scoreboard')).toContainText('250');

  await host.goto(`${base}/editor`);
  await expect(host.getByLabel('Медиа вопроса')).toBeVisible();
  await host.getByLabel('Медиа вопроса').setInputFiles(fileURLToPath(new URL('../public/media/demo-visual.svg', import.meta.url)));
  await host.getByLabel('Медиа правильного ответа').setInputFiles(fileURLToPath(new URL('../public/media/demo-tone.wav', import.meta.url)));
  await expect(host.getByAltText('Медиа вопроса')).toBeVisible();
  await expect(host.getByText('demo-tone.wav')).toBeVisible();
  await host.locator('.tree-add-actions button').nth(1).click();
  await expect(host.locator('.tree-questions button')).toHaveCount(2);
  await host.screenshot({ path: `${artifacts}editor-desktop.png`, fullPage: true });
  await host.setViewportSize({ width: 375, height: 800 });
  await host.screenshot({ path: `${artifacts}editor-mobile.png`, fullPage: true });

  const mobile = await hostContext.newPage();
  watch(mobile, 'mobile');
  await mobile.setViewportSize({ width: 375, height: 800 });
  await mobile.goto(base, { waitUntil: 'networkidle' });
  await expect(mobile.getByRole('heading', { name: /Сыграйте в свою викторину/ })).toBeVisible();
  await mobile.screenshot({ path: `${artifacts}home-mobile.png`, fullPage: true });
  const horizontalOverflow = await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (horizontalOverflow) throw new Error('Горизонтальный скролл на мобильной главной');

  const video = await hostContext.request.get('https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', { headers: { Range: 'bytes=0-100' } });
  if (!video.ok() && video.status() !== 206) throw new Error(`Демо-видео недоступно: ${video.status()}`);

  console.log(JSON.stringify({ code, errors, failedResponses, videoStatus: video.status(), screenshots: 6 }, null, 2));
  if (errors.length || failedResponses.length) throw new Error('Обнаружены ошибки браузера или HTTP');
} finally {
  await browser.close();
}
