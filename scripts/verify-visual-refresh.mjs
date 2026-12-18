import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = 'http://127.0.0.1:7100';
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
const image = fileURLToPath(new URL('../public/media/demo-visual.svg', import.meta.url));
const audio = fileURLToPath(new URL('../public/media/demo-tone.wav', import.meta.url));
await mkdir(artifacts, { recursive: true });

const browser = await chromium.launch({ headless: true });
const errors = [];
const failedResponses = [];
const checked = [];

function watch(page) {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`); });
}

async function checkLayout(page, name, width, height, screenshot = false) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth || document.body.scrollWidth > document.documentElement.clientWidth);
  if (overflow) throw new Error(`Горизонтальный скролл: ${name}, ${width}px`);
  checked.push(`${name} ${width}×${height}`);
  if (screenshot) await page.screenshot({ path: `${artifacts}${name}-${width}.png`, fullPage: true, animations: 'disabled' });
}

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  watch(page);
  await page.goto(base, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /Сыграйте в свою викторину/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Создать комнату' })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.faq-list details')).toHaveCount(6);
  await expect(page.locator('.ambient-effects')).toHaveCount(0);
  const font = await page.locator('body').evaluate((element) => getComputedStyle(element).fontFamily);
  if (!font.includes('Manrope')) throw new Error(`Неверный основной шрифт: ${font}`);

  for (const selector of ['.possibilities', '.how-to-play', '.faq-section']) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    await expect(page.locator(selector)).toHaveClass(/is-visible/);
  }
  await page.locator('.tagline-section').scrollIntoViewIfNeeded();
  await expect(page.locator('.tagline-reveal')).toHaveClass(/is-visible/);
  await expect(page.locator('.tagline-word').last()).toHaveCSS('opacity', '1');
  await page.locator('.faq-list details').first().locator('summary').click();
  await expect(page.locator('.faq-list details').first()).toHaveAttribute('open', '');
  await page.evaluate(() => window.scrollTo(0, 0));
  await checkLayout(page, 'ai-home-desktop', 1440, 900, true);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.tagline-word').first()).toHaveCSS('opacity', '1');
  const reducedTransform = await page.locator('.tagline-word').first().evaluate((element) => getComputedStyle(element).transform);
  if (!['none', 'matrix(1, 0, 0, 1, 0, 0)'].includes(reducedTransform)) throw new Error(`Движение не отключено: ${reducedTransform}`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await checkLayout(page, 'ai-home', 1024, 800);
  await checkLayout(page, 'ai-home-tablet', 768, 900, true);
  await checkLayout(page, 'ai-home-mobile', 390, 800, true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole('button', { name: 'Создать комнату' })).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${base}/editor`, { waitUntil: 'networkidle' });
  await expect(page.getByText(/Выберите вопрос слева/)).toBeVisible();
  await page.getByText('Настройки пакета', { exact: true }).click();
  await expect(page.getByLabel('Название пакета')).toBeVisible();
  await page.getByText('Настройки пакета', { exact: true }).click();
  await page.getByLabel('Медиа вопроса').setInputFiles(image);
  await page.getByLabel('Медиа правильного ответа').setInputFiles(audio);
  await expect(page.getByAltText('Медиа вопроса')).toBeVisible();
  await expect(page.locator('audio[aria-label="Медиа правильного ответа"]')).toBeVisible();
  await checkLayout(page, 'ai-editor-desktop', 1440, 900, true);
  await checkLayout(page, 'ai-editor', 1024, 800);
  await checkLayout(page, 'ai-editor-tablet', 768, 900, true);
  await checkLayout(page, 'ai-editor-mobile', 390, 800, true);
  await expect(page.locator('.editor-hint-mobile')).toBeVisible();

  console.log(JSON.stringify({ checked, typography: font, reveals: 'ok', reducedMotion: 'ok', media: 'image + audio', errors, failedResponses }, null, 2));
  if (errors.length || failedResponses.length) throw new Error('Обнаружены ошибки браузера или HTTP');
} finally {
  await browser.close();
}
