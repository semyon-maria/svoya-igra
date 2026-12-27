import { strToU8, unzipSync, zipSync } from 'fflate';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describePackError, isOnlyEmptyTextIssues, validatePack } from '../../shared/pack';
import type { GamePack, MediaKind, MediaRef, QuestionKind } from '../../shared/types';

type XmlNode = Record<string, unknown> | string | number;

const manifestName = 'svoya-igra.json';

function allMedia(pack: GamePack): MediaRef[] {
  return pack.rounds.flatMap((round) => round.themes).flatMap((theme) => theme.questions)
    .flatMap((question) => [question.questionMedia, question.answerMedia].filter((media): media is MediaRef => Boolean(media)));
}

function xml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!);
}

function mediaExtension(media: MediaRef): string {
  const fromTitle = media.title?.match(/\.([a-z0-9]{1,5})$/i)?.[1]?.toLowerCase();
  if (fromTitle) return `.${fromTitle}`;
  const extensions: Record<string, string> = {
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/svg+xml': '.svg',
    'audio/mpeg': '.mp3', 'audio/wav': '.wav', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a',
    'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov',
  };
  return extensions[media.mime] ?? (media.kind === 'image' ? '.jpg' : media.kind === 'audio' ? '.mp3' : '.mp4');
}

async function readMedia(media: MediaRef): Promise<Uint8Array> {
  try {
    if (media.src.startsWith('indexeddb:')) throw new Error('Медиа ещё не загружено');
    const response = await fetch(media.src);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new Error(`Не удалось добавить в пакет медиа «${media.title ?? media.kind}»`);
  }
}

function mediaAtom(media: MediaRef | undefined): string {
  if (!media) return '';
  const type = media.kind === 'audio' ? 'voice' : media.kind;
  return `<atom type="${type}">${xml(media.src)}</atom>`;
}

export async function createSiqPackage(pack: GamePack): Promise<Uint8Array> {
  validateWithMessage(pack);
  const manifest = structuredClone(pack);
  const sourceMedia = allMedia(pack);
  const manifestMedia = allMedia(manifest);
  const files: Record<string, Uint8Array> = {};

  for (let index = 0; index < sourceMedia.length; index += 1) {
    const media = sourceMedia[index]!;
    const directory = media.kind === 'image' ? 'Images' : media.kind === 'audio' ? 'Audio' : 'Video';
    const safeId = media.id.replace(/[^a-z0-9_-]/gi, '') || `media-${index + 1}`;
    const path = `${directory}/${safeId}-${index + 1}${mediaExtension(media)}`;
    files[path] = await readMedia(media);
    manifestMedia[index]!.src = path;
  }

  const rounds = manifest.rounds.map((round) => `  <round name="${xml(round.title)}"><themes>${round.themes.map((theme) => `<theme name="${xml(theme.title)}"><questions>${theme.questions.map((question) => {
    const type = question.kind === 'normal' ? '' : ` type="${question.kind}"`;
    const answers = [question.answerText, ...question.acceptedAnswers].map((answer) => `<answer>${xml(answer)}</answer>`).join('');
    const answerMedia = question.answerMedia ? `<answerMedia>${mediaAtom(question.answerMedia)}</answerMedia>` : '';
    const timer = question.timerSeconds !== undefined ? ` timerSeconds="${question.timerSeconds}"` : '';
    return `<question price="${question.price}"${type}${timer}><scenario><atom type="text">${xml(question.questionText)}</atom>${mediaAtom(question.questionMedia)}</scenario><right>${answers}</right>${answerMedia}</question>`;
  }).join('')}</questions></theme>`).join('')}</themes></round>`).join('');
  files['content.xml'] = strToU8(`<?xml version="1.0" encoding="utf-8"?>\n<package name="${xml(manifest.title)}" xmlns="http://vladimirkhil.com/ygpackage3.0.xsd"><rounds>${rounds}</rounds></package>`);
  files[manifestName] = strToU8(JSON.stringify(manifest));
  return zipSync(files, { level: 0 });
}

function validateWithMessage(candidate: unknown): GamePack {
  try {
    return validatePack(candidate);
  } catch (reason) {
    throw new Error(describePackError(candidate as GamePack, reason).message);
  }
}

// Если ошибки только в пустых текстах вопросов/ответов, проверяем структуру на копии с заглушками,
// а автору возвращаем оригинал — чтобы он увидел пустые поля в редакторе и заполнил их.
function validateAllowingBlankText(candidate: unknown): GamePack {
  try {
    return validatePack(candidate);
  } catch (reason) {
    if (!isOnlyEmptyTextIssues(reason) || !candidate || typeof candidate !== 'object') throw reason;
    const patched = structuredClone(candidate) as GamePack;
    for (const round of patched.rounds ?? []) {
      for (const theme of round.themes ?? []) {
        for (const question of theme.questions ?? []) {
          if (!question.questionText?.trim()) question.questionText = 'Вопрос';
          if (!question.answerText?.trim()) {
            const fallback = question.kind === 'choice' && Array.isArray(question.options)
              ? question.options.find((item) => item.trim())
              : undefined;
            question.answerText = fallback ?? 'Ответ';
          }
        }
      }
    }
    validatePack(patched);
    return candidate as GamePack;
  }
}

async function restoreMedia(pack: GamePack, files?: Record<string, Uint8Array>, allowIncomplete = false): Promise<GamePack> {
  for (const media of allMedia(pack)) {
    const filename = media.src.replace(/^\\|^\//, '').replaceAll('\\', '/');
    const key = files ? Object.keys(files).find((path) => path === filename || path.endsWith(`/${filename}`)) : undefined;
    if (key && files) {
      const bytes = files[key]!;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      media.src = URL.createObjectURL(new Blob([copy.buffer], { type: media.mime }));
    } else if (media.src.startsWith('data:')) {
      const blob = await (await fetch(media.src)).blob();
      media.src = URL.createObjectURL(blob);
    } else if (files) {
      throw new Error(`В пакете не найден файл медиа «${media.title ?? filename}»`);
    } else if (!/^(blob:|indexeddb:|https?:\/\/)/i.test(media.src)) {
      throw new Error(`Медиафайл «${media.title ?? filename}» лежит отдельно от JSON — скачайте в редакторе архив .siq и импортируйте его целиком`);
    }
  }
  return allowIncomplete ? validateAllowingBlankText(pack) : validateWithMessage(pack);
}

async function restoreSerializedPack(source: string, files?: Record<string, Uint8Array>, allowIncomplete = false): Promise<GamePack> {
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    throw new Error('Не удалось прочитать сохранённые данные пакета');
  }
  let pack: GamePack;
  try {
    pack = allowIncomplete ? validateAllowingBlankText(value) : validateWithMessage(value);
  } catch (reason) {
    if (reason instanceof Error && reason.message && !reason.message.trim().startsWith('[')) throw reason;
    throw new Error(describePackError(value as GamePack, reason).message);
  }
  return restoreMedia(pack, files, allowIncomplete);
}

function list<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function text(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  const node = object(value);
  return String(node['#text'] ?? node.text ?? '').trim();
}

function mimeFor(filename: string, kind: MediaKind): string {
  const extension = filename.split('.').pop()?.toLowerCase();
  const mimes: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
    mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  };
  return mimes[extension ?? ''] ?? `${kind}/${kind === 'image' ? 'jpeg' : kind === 'audio' ? 'mpeg' : 'mp4'}`;
}

function atomKind(type: unknown): MediaKind | null {
  const normalized = String(type ?? '').toLowerCase();
  if (normalized === 'image') return 'image';
  if (normalized === 'voice' || normalized === 'audio') return 'audio';
  if (normalized === 'video') return 'video';
  return null;
}

function makeMedia(atom: unknown, files: Record<string, Uint8Array>, fallbackKind?: MediaKind): MediaRef | undefined {
  const node = object(atom);
  const kind = atomKind(node.type) ?? fallbackKind;
  const filename = text(atom).replace(/^\\|^\//, '').replaceAll('\\', '/');
  if (!kind || !filename) return undefined;
  const key = Object.keys(files).find((path) => path.toLowerCase() === filename.toLowerCase() || path.toLowerCase().endsWith(`/${filename.toLowerCase()}`));
  if (!key) return undefined;
  const mime = mimeFor(filename, kind);
  const bytes = files[key]!;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return { id: crypto.randomUUID(), kind, src: URL.createObjectURL(new Blob([copy.buffer], { type: mime })), mime, title: filename.split('/').pop() };
}

function answerText(right: unknown): string {
  const answers = list(object(right).answer as XmlNode | XmlNode[] | undefined);
  return answers.map(text).filter(Boolean).join(' / ') || 'Ответ не указан';
}

export async function importSiq(data: Uint8Array, allowIncomplete = false): Promise<GamePack> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error('Не удалось распаковать SIQ-архив');
  }
  const manifestKey = Object.keys(files).find((name) => name.toLowerCase().endsWith(manifestName));
  if (manifestKey) return restoreSerializedPack(new TextDecoder().decode(files[manifestKey]), files, allowIncomplete);
  const contentKey = Object.keys(files).find((name) => name.toLowerCase().endsWith('content.xml'));
  if (!contentKey) throw new Error('В SIQ не найден content.xml');
  const xml = new TextDecoder().decode(files[contentKey]);
  const valid = XMLValidator.validate(xml);
  if (valid !== true) throw new Error('Повреждённый XML в SIQ-пакете');
  const document = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', removeNSPrefix: true, parseTagValue: false }).parse(xml) as Record<string, unknown>;
  const source = object(document.package);
  if (!Object.keys(source).length) throw new Error('В SIQ не найдено описание пакета');
  const rounds = list(object(source.rounds).round as XmlNode | XmlNode[] | undefined);
  if (!rounds.length) throw new Error('В SIQ-пакете нет раундов');

  const pack: GamePack = {
    id: crypto.randomUUID(),
    title: String(source.name ?? 'Импортированный пакет'),
    description: 'Импортировано из SIGame',
    rounds: rounds.map((roundValue, roundIndex) => {
      const round = object(roundValue);
      const roundName = String(round.name ?? `Раунд ${roundIndex + 1}`);
      const themes = list(object(round.themes).theme as XmlNode | XmlNode[] | undefined);
      const isFinalRound = /финал/i.test(roundName);
      return {
        id: crypto.randomUUID(),
        title: roundName,
        kind: isFinalRound ? 'final' as const : 'standard' as const,
        themes: themes.map((themeValue, themeIndex) => {
          const theme = object(themeValue);
          const questions = list(object(theme.questions).question as XmlNode | XmlNode[] | undefined);
          return {
            id: crypto.randomUUID(),
            title: String(theme.name ?? `Тема ${themeIndex + 1}`),
            questions: questions.map((questionValue, questionIndex) => {
              const question = object(questionValue);
              const atoms = list(object(question.scenario).atom as XmlNode | XmlNode[] | undefined);
              const questionText = atoms.filter((atom) => !atomKind(object(atom).type)).map(text).filter(Boolean).join('\n');
              const mediaAtom = atoms.find((atom) => atomKind(object(atom).type));
              const answerMediaNode = object(question.answerMedia).atom ?? object(question.answerMedia);
              const rawKind = String(question.type ?? question.typeName ?? '').toLowerCase();
              const parsedKind: QuestionKind = rawKind.includes('auction') || rawKind.includes('аукцион') ? 'auction' : rawKind.includes('cat') || rawKind.includes('кот') ? 'cat' : rawKind === 'all' || rawKind.includes('для всех') ? 'all' : 'normal';
              const kind: QuestionKind = isFinalRound ? 'normal' : parsedKind;
              return {
                id: crypto.randomUUID(), kind,
                price: Math.max(1, Math.round(Number(question.price) || (questionIndex + 1) * 100)),
                ...(question.timerSeconds !== undefined ? { timerSeconds: Math.round(Number(question.timerSeconds)) } : {}),
                questionText: questionText || (mediaAtom ? 'Медиавопрос' : 'Вопрос без текста'),
                questionMedia: makeMedia(mediaAtom, files),
                answerText: answerText(question.right),
                answerMedia: makeMedia(answerMediaNode, files),
                acceptedAnswers: [], played: false,
              };
            }),
          };
        }),
      };
    }),
  };
  return validateWithMessage(pack);
}


export async function importPackFile(data: Uint8Array, opts?: { allowIncomplete?: boolean }): Promise<GamePack> {
  const allowIncomplete = Boolean(opts?.allowIncomplete);
  const source = new TextDecoder().decode(data).trimStart();
  if (source.startsWith('{')) return restoreSerializedPack(source, undefined, allowIncomplete);
  return importSiq(data, allowIncomplete);
}
