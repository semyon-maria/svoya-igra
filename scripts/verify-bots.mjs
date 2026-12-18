import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:7100';
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [];
const failedResponses = [];
const rejectedCommands = [];
const checks = [];

function watch(page) {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
  page.on('websocket', (socket) => {
    const actions = new Map();
    socket.on('framesent', (event) => {
      const data = JSON.parse(String(event.payload));
      if (data.actionId) actions.set(data.actionId, data.type);
    });
    socket.on('framereceived', (event) => {
      const data = JSON.parse(String(event.payload));
      if (data.type === 'error') rejectedCommands.push(`${actions.get(data.actionId) ?? data.code}: ${data.message}`);
    });
  });
}

async function layout(page, name, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  if (overflow) throw new Error(`Горизонтальный скролл: ${name}`);
  await page.screenshot({ path: `${artifacts}${name}.png`, fullPage: true, animations: 'disabled' });
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await page.goto(base, { waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: /Пробная игра с ботами/ })).toBeVisible();
  await layout(page, 'trial-home-desktop', 1440, 900);
  await layout(page, 'trial-home-mobile', 390, 800);
  await page.setViewportSize({ width: 1440, height: 900 });
  checks.push('Быстрый запуск виден на desktop и mobile');

  await page.getByRole('button', { name: /Пробная игра с ботами/ }).click();
  await expect(page).toHaveURL(/\/room\/[A-Z2-9]{6}/, { timeout: 15000 });
  await expect(page.locator('.player-card.is-bot')).toHaveCount(3);
  await expect(page.locator('.rules-count')).toHaveText('5 / 5');
  checks.push('Пробная комната: 3 бота и 5 механик');

  await page.getByRole('button', { name: 'Добавить бота' }).click();
  await expect(page.locator('.player-card.is-bot')).toHaveCount(4);
  await page.getByRole('button', { name: 'Удалить бота: Софи' }).click();
  await expect(page.locator('.player-card.is-bot')).toHaveCount(3);
  checks.push('Добавление и удаление бота');
  await layout(page, 'trial-lobby-desktop', 1440, 900);
  await layout(page, 'trial-lobby-mobile', 390, 800);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: /Начать игру/ }).click();
  await expect(page.locator('.game-board')).toBeVisible();
  await page.getByRole('button', { name: 'Особые правила, 100' }).click();
  await expect(page.getByRole('timer')).toContainText('Ведущий зачитывает вопрос');
  await expect(page.locator('.bot-answer strong')).toBeVisible({ timeout: 15000 });
  const reply = (await page.locator('.bot-answer strong').textContent())?.replaceAll('«', '').replaceAll('»', '').trim();
  checks.push(`Серверный сигнал и реплика бота: ${reply}`);
  await layout(page, 'trial-answer-desktop', 1440, 900);
  await page.getByRole('button', { name: 'Верно', exact: true }).click();
  await expect(page.locator('.answer-text')).toHaveText('Меркурий');
  await page.getByRole('button', { name: /К табло/ }).click();
  checks.push('Вердикт и раскрытие ответа');

  await page.getByRole('button', { name: 'Особые правила, 300' }).click();
  await page.waitForTimeout(3200);
  await page.getByRole('button', { name: /Открыть ответ/ }).click();
  await expect(page.locator('.bot-answer strong')).toBeVisible({ timeout: 5000 });
  checks.push('Бот сделал ставку и отвечает в аукционе');
  await layout(page, 'trial-auction-desktop', 1440, 900);
  await page.getByRole('button', { name: /Пропустить и показать ответ/ }).click();
  await expect(page.locator('.answer-text')).toHaveText('Триатлон');
  await page.getByRole('button', { name: /К табло/ }).click();

  for (const name of ['Медиа, 100', 'Медиа, 200', 'Медиа, 300', 'Особые правила, 200']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: /Пропустить и показать ответ/ }).click();
    await page.getByRole('button', { name: /К табло/ }).click();
  }
  await expect(page.locator('.question-stage.phase-blitz')).toBeVisible();
  await expect(page.locator('.host-written-controls')).toContainText('Ответили: 3 / 3', { timeout: 20000 });
  checks.push('Три бота отправили письменные ответы в блице');
  await layout(page, 'trial-blitz-desktop', 1440, 900);
  await layout(page, 'trial-blitz-mobile', 390, 800);
  await page.setViewportSize({ width: 1440, height: 900 });

  for (let index = 0; index < 5; index += 1) {
    await expect(page.locator('.host-written-controls')).toContainText('Ответили: 3 / 3', { timeout: 20000 });
    await page.getByRole('button', { name: /Следующий вопрос/ }).click();
  }
  await expect(page.locator('.game-board')).toBeVisible();
  await page.getByRole('button', { name: 'Вселенная, 100' }).click();
  await expect(page.locator('.question-stage.phase-final')).toBeVisible();
  await expect(page.getByLabel('Ваш письменный ответ')).toHaveCount(0);
  await expect(page.locator('.oral-final-player')).toHaveCount(3);
  await expect(page.locator('.host-written-controls')).toContainText('Ответили: 0 / 3');
  await page.waitForTimeout(3200);
  await page.locator('.oral-final-player').first().getByRole('button', { name: 'Верно', exact: true }).click();
  await expect(page.locator('.host-written-controls')).toContainText('Ответили: 1 / 3');
  checks.push('Устный финал: ставки ботов и вердикт ведущего без текстового ввода');
  await layout(page, 'trial-oral-final-desktop', 1440, 900);
  await layout(page, 'trial-oral-final-mobile', 390, 800);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (let index = 1; index < 3; index += 1) {
    await page.locator('.oral-final-player').nth(index).getByRole('button', { name: 'Неверно', exact: true }).click();
  }
  await expect(page.locator('.host-written-controls')).toContainText('Ответили: 3 / 3');
  await page.getByRole('button', { name: /Подвести итоги/ }).click();
  await expect(page.locator('.results-main')).toBeVisible();
  checks.push('Устный финал подводит итоги по вердиктам');

  console.log(JSON.stringify({ checks, errors, failedResponses, rejectedCommands }, null, 2));
  if (errors.length || failedResponses.length || rejectedCommands.length) throw new Error('Обнаружены ошибки браузера, HTTP или отклонённые команды');
} finally {
  await browser.close();
}
