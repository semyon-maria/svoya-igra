import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { unzipSync } from 'fflate';

const baseUrl = process.env.BASE_URL || 'http://127.0.0.1:7100';
const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
const downloadPath = `${artifacts}polnyy-pak.siq`;
await mkdir(artifacts, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));

try {
  await page.goto(`${baseUrl}/editor`, { waitUntil: 'networkidle' });
  await page.locator('.editor-shell').waitFor();
  await page.getByText('Параметры пакета', { exact: true }).click();
  await page.getByLabel('Название пакета').fill('Полный пак для файла');
  await page.locator('.question-form textarea').nth(0).fill('Вопрос для сохранения');
  await page.locator('.question-form textarea').nth(1).fill('Ответ из файла');
  await page.getByLabel(/Допустимые варианты/).fill('Первый вариант, Второй вариант');
  await page.getByLabel('Тип вопроса').selectOption('auction');
  await page.getByLabel('Медиа вопроса').setInputFiles({ name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await page.getByLabel('Медиа правильного ответа').setInputFiles({ name: 'answer.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from([1, 2, 3]) });

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать .siq' }).click();
  const download = await downloadPromise;
  assert.match(download.suggestedFilename(), /\.siq$/);
  await download.saveAs(downloadPath);

  const files = unzipSync(await readFile(downloadPath));
  assert.ok(files['content.xml']);
  assert.ok(files['svoya-igra.json']);
  assert.ok(Object.keys(files).some((name) => name.startsWith('Images/')));
  assert.ok(Object.keys(files).some((name) => name.startsWith('Audio/')));
  const manifest = JSON.parse(new TextDecoder().decode(files['svoya-igra.json']));
  assert.equal(manifest.title, 'Полный пак для файла');
  assert.deepEqual(manifest.rounds[0].themes[0].questions[0].acceptedAnswers, ['Первый вариант', 'Второй вариант']);

  await page.locator('.question-form textarea').nth(0).fill('Изменено после скачивания');
  await page.getByLabel('Импорт пака').setInputFiles(downloadPath);
  await page.getByText('Импортировано: Полный пак для файла').waitFor();
  assert.equal(await page.locator('.question-form textarea').nth(0).inputValue(), 'Вопрос для сохранения');
  assert.equal(await page.locator('.question-form textarea').nth(1).inputValue(), 'Ответ из файла');
  assert.equal(await page.getByLabel(/Допустимые варианты/).inputValue(), 'Первый вариант, Второй вариант');
  assert.equal(await page.getByLabel('Тип вопроса').inputValue(), 'auction');
  await page.getByAltText('Медиа вопроса').waitFor();
  await page.getByRole('button', { name: 'Скачать .siq' }).waitFor();
  assert.deepEqual(errors, []);

  console.log(JSON.stringify({ filename: download.suggestedFilename(), zipEntries: Object.keys(files).length, restored: true, errors }, null, 2));
} finally {
  await browser.close();
}
