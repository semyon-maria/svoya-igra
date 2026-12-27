import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { GamePack } from '../shared/types';
import * as siq from '../src/lib/siq';

const xml = `<?xml version="1.0" encoding="utf-8"?>
<package name="Тестовый пакет" xmlns="http://vladimirkhil.com/ygpackage3.0.xsd">
<rounds><round name="Раунд 1"><themes><theme name="Медиа"><questions>
<question price="100" timerSeconds="12"><scenario><atom type="text">Что на экране?</atom><atom type="image">Images/picture.png</atom></scenario><right><answer>Ответ</answer></right></question>
<question price="200" type="auction"><scenario><atom type="voice">Audio/sound.mp3</atom></scenario><right><answer>Звук</answer></right><answerMedia><atom type="video">Video/answer.mp4</atom></answerMedia></question>
</questions></theme></themes></round></rounds></package>`;

function fixture() {
  return zipSync({
    'content.xml': strToU8(xml),
    'Images/picture.png': new Uint8Array([137, 80, 78, 71]),
    'Audio/sound.mp3': new Uint8Array([1, 2, 3]),
    'Video/answer.mp4': new Uint8Array([4, 5, 6]),
  });
}

function fullPack(): GamePack {
  return {
    id: 'pack-full', title: 'Полный пак & <друзья>', description: 'Все данные для игры',
    metadata: { author: 'Siemens', createdAt: '2026-12-13', language: 'Русский', difficulty: 7, restriction: '12+', tags: ['друзья', 'медиа'], reviewed: true },
    rounds: [{ id: 'round-1', title: 'Первый раунд', kind: 'standard', themes: [{ id: 'theme-1', title: 'Разное', questions: [
      { id: 'question-1', kind: 'auction', price: 300, questionText: 'Что на экране?', questionMedia: { id: 'image-1', kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=', mime: 'image/png', title: 'picture.png' }, answerText: 'Основной ответ', answerMedia: { id: 'audio-1', kind: 'audio', src: 'data:audio/mpeg;base64,AQID', mime: 'audio/mpeg', title: 'answer.mp3' }, acceptedAnswers: ['Вариант один', 'Вариант два'], played: false },
      { id: 'question-2', kind: 'cat', price: 400, timerSeconds: 37, questionText: 'Видеовопрос', questionMedia: { id: 'video-1', kind: 'video', src: 'data:video/mp4;base64,BAUG', mime: 'video/mp4', title: 'clip.mp4' }, answerText: 'Видеоответ', acceptedAnswers: [], played: false },
      { id: 'question-3', kind: 'choice', price: 500, questionText: 'Столица Франции?', options: ['Лион', 'Париж', 'Марсель', 'Лилль', 'Ницца'], answerText: 'Париж', acceptedAnswers: [], played: false },
    ] }] }],
  };
}

describe('Импорт SIQ', () => {
  it('читает вопросы, спецвопросы и отдельные медиа ответа', async () => {
    const pack = await siq.importSiq(fixture());
    expect(pack.title).toBe('Тестовый пакет');
    expect(pack.rounds[0]?.themes[0]?.questions).toHaveLength(2);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.timerSeconds).toBe(12);
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.questionMedia?.kind).toBe('image');
    expect(pack.rounds[0]?.themes[0]?.questions[0]?.questionMedia?.src).toMatch(/^blob:/);
    expect(pack.rounds[0]?.themes[0]?.questions[1]?.kind).toBe('auction');
    expect(pack.rounds[0]?.themes[0]?.questions[1]?.questionMedia?.kind).toBe('audio');
    expect(pack.rounds[0]?.themes[0]?.questions[1]?.answerMedia?.kind).toBe('video');
    expect(pack.rounds[0]?.themes[0]?.questions[1]?.answerText).toBe('Звук');
  });

  it('отклоняет архив без корректного content.xml', async () => {
    await expect(siq.importSiq(zipSync({ 'content.xml': strToU8('<broken>') }))).rejects.toThrow(/SIQ|XML|content/);
    await expect(siq.importSiq(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});

describe('Полноценное сохранение пакета', () => {
  it('сохраняет SIQ с медиа и восстанавливает все данные без потерь', async () => {
    const source = fullPack();
    const archive = await siq.createSiqPackage(source);
    const files = unzipSync(archive);
    const content = new TextDecoder().decode(files['content.xml']);
    expect(content).toContain('Полный пак &amp; &lt;друзья&gt;');
    expect(files['svoya-igra.json']).toBeDefined();
    expect(Object.keys(files).some((name) => name.startsWith('Images/') && name.endsWith('.png'))).toBe(true);
    expect(Object.keys(files).some((name) => name.startsWith('Audio/') && name.endsWith('.mp3'))).toBe(true);
    expect(Object.keys(files).some((name) => name.startsWith('Video/') && name.endsWith('.mp4'))).toBe(true);

    const restored = await siq.importPackFile(archive);
    expect(restored.title).toBe(source.title);
    expect(restored.description).toBe(source.description);
    expect(restored.metadata).toEqual(source.metadata);
    const questions = restored.rounds[0]!.themes[0]!.questions;
    expect(questions[0]).toMatchObject({ kind: 'auction', price: 300, answerText: 'Основной ответ', acceptedAnswers: ['Вариант один', 'Вариант два'] });
    expect(questions[0]?.questionMedia?.src).toMatch(/^blob:/);
    expect(questions[0]?.answerMedia?.src).toMatch(/^blob:/);
    expect(questions[1]?.kind).toBe('cat');
    expect(questions[1]?.timerSeconds).toBe(37);
    expect(questions[2]).toMatchObject({ kind: 'choice', options: ['Лион', 'Париж', 'Марсель', 'Лилль', 'Ницца'], answerText: 'Париж' });
    const bytes = new Uint8Array(await (await fetch(questions[0]!.questionMedia!.src)).arrayBuffer());
    expect([...bytes]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it('открывает старый JSON-экспорт со встроенными медиа', async () => {
    const source = fullPack();
    const restored = await siq.importPackFile(new TextEncoder().encode(JSON.stringify(source)));
    expect(restored.title).toBe(source.title);
    expect(restored.rounds[0]?.themes[0]?.questions[0]?.acceptedAnswers).toEqual(['Вариант один', 'Вариант два']);
    expect(restored.rounds[0]?.themes[0]?.questions[0]?.questionMedia?.src).toMatch(/^blob:/);
  });
});
