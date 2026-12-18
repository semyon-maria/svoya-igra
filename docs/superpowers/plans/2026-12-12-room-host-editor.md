# Ведущий, настройки комнаты и редактор SIQuester — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Работа выполняется только основным агентом, без subagents и без git-коммитов.

**Goal:** Отделить ведущего от игроков, добавить настоящие настройки классической игры и фазы чтения/сигнала, ручной счёт и древовидный редактор пакетов.

**Architecture:** Правила и время проверяет общий игровой движок `shared/game.ts`, Durable Object преобразует клиентские команды и скрывает ответы. Клиент ведущего только планирует автоматические переходы; React-компоненты отображают состояние, не принимая игровых решений локально.

**Tech Stack:** React 19, TypeScript, Zod, Vitest, Testing Library, Playwright, Cloudflare Durable Objects, Wrangler.

## Global Constraints

- Сохранить бумажный фон, чёрные панели, терракотовый акцент и Manrope.
- Ведущий не участвует в ответах, ставках и письменных формах.
- Любые настройки, показанные в UI, должны влиять на серверную игру.
- Старые JSON/SIQ и сохранённые состояния получают безопасные значения по умолчанию.
- Не использовать subagents, git init/commit или файлы вне рабочей директории.

---

### Task 1: Модель настроек, метаданных и отдельная роль ведущего

**Files:**
- Modify: `shared/types.ts`, `shared/protocol.ts`, `shared/game.ts`, `worker/room.ts`
- Test: `tests/protocol.test.ts`, `tests/game.test.ts`, `tests/room.test.ts`

**Interfaces:**
- Produces: `RoomSettings`, `defaultRoomSettings`, `GamePack.metadata?`, `createGame(pack, playerIds, features, seed, hostId?, settings?)`.
- `GameState.settings: RoomSettings`; `hostId` не обязан присутствовать в `players`.

- [ ] Добавить failing-тесты: создание комнаты даёт пустое табло до входа игрока; `buzz` ведущего отклоняется; настройки по умолчанию валидируются; метаданные пакета сохраняются.
- [ ] Запустить `npm test -- --run tests/game.test.ts tests/protocol.test.ts` и `npm run test:worker`, подтвердить ожидаемые ошибки.
- [ ] Определить настройки со значениями по умолчанию:

```ts
export const defaultRoomSettings: RoomSettings = {
  allowPlayerSelection: true,
  manualAdvance: true,
  playAllFinal: false,
  readingSpeed: 20,
  buzzSeconds: 10,
  falseStarts: true,
  partialText: false,
  partialImages: false,
  buzzMode: 'first',
  normalPenalty: true,
  catPenalty: true,
  auctionPenalty: true,
  catMultiplier: 2,
  separateBlitzVerdicts: true,
  allPlayersFinal: true,
  showHostAnswers: true,
  appeals: true,
};
```

- [ ] Добавить Zod-схему с целыми диапазонами `readingSpeed: 5…60`, `buzzSeconds: 5…30`, `catMultiplier: 1…5`; команду `settings`; необязательные метаданные пакета.
- [ ] Изменить создание комнаты: `createGame(pack, [], features, now, playerId, settings)`; вход и боты добавляют игроков. `start` назначает `activePlayerId` первому игроку. `resetLobby` сохраняет отдельный `hostId` и настройки.
- [ ] Прогнать те же тесты до PASS.

### Task 2: Чтение, окно сигналов, штрафы и апелляции

**Files:**
- Modify: `shared/game.ts`, `shared/commands.ts`, `shared/protocol.ts`, `worker/room.ts`, `src/client/useBots.ts`
- Test: `tests/mechanics.test.ts`, `tests/room.test.ts`, `tests/useBots.test.tsx`

**Interfaces:**
- Produces: фаза `reading`, поля `readingEndsAt`, `buzzStartedAt`, `buzzEndsAt`, `earlyBuzzPlayerIds`, `appeals`, команды `resolveBuzz` и `appeal`.
- `openBuzz` открывает окно только в допустимое время; `buzz` использует те же правила для людей и ботов.

- [ ] Написать failing-тесты: обычный вопрос открывается в `reading`; запрещённый фальстарт отклоняется; разрешённый принимается; раннее `openBuzz` отклоняется; после `readingEndsAt` открывается окно с заданной длительностью; `randomEarly` выбирает только из ранних сигналов через `resolveBuzz`.
- [ ] Добавить вычисление длительности: `clamp(1500, questionText.length / readingSpeed * 1000, 30000)`. В `select` сохранять серверные метки, в `openBuzz` проверять `Date.now()`.
- [ ] Для `randomEarly` накапливать уникальные сигналы 300 мс и по хост-команде `resolveBuzz` выбирать одного через существующий seeded/криптографический источник на сервере. Для `first` сохранить текущую атомарную гонку.
- [ ] Добавить failing-тесты штрафов: независимые `normalPenalty`, `catPenalty`, `auctionPenalty`; множитель кота 1–5; одинаковые ответы блица при выключенной индивидуальной оценке получают одинаковый результат; `playAllFinal` возвращает на финальное табло до исчерпания вопросов.
- [ ] Реализовать штрафы без изменения наград; кот использует `price * catMultiplier`. Финал фильтрует участников по `allPlayersFinal`, но не создаёт письменную форму ведущему.
- [ ] Добавить `appeals` после вердикта и существующий `undoVerdict` для ведущего. Повторная апелляция того же игрока заменяет предыдущую.
- [ ] Обновить `selectPublicState`: ответ во время вопроса доступен только `hostId` при `showHostAnswers`; остальные правила скрытия не ослаблять.
- [ ] Запустить `npm test` и `npm run test:worker` до PASS.

### Task 3: Таймеры и ручной счёт в игровом UI

**Files:**
- Create: `src/components/ScoreValue.tsx`, `src/components/PhaseTimer.tsx`
- Modify: `src/components/Scoreboard.tsx`, `src/pages/GamePage.tsx`, `src/client/useBots.ts`, `src/index.css`
- Test: `tests/gameScreen.test.tsx`, новый `tests/scoreValue.test.tsx`

**Interfaces:**
- Consumes: `readingEndsAt`, `buzzEndsAt`, `settings`, `appeals`.
- Produces: `ScoreValue({ player, disabled, onCommit })`, `PhaseTimer({ phase, endsAt })`.

- [ ] Написать failing-компонентные тесты: Enter/blur отправляет разницу между введённым и текущим счётом; Escape не отправляет; ±100 продолжают работать; у ведущего нет «Я ЗНАЮ» и письменной формы; пробел ведущего игнорируется.
- [ ] Реализовать контролируемое локальное поле очков, синхронизацию при серверном изменении, `inputMode="numeric"`, целые значения и понятные `aria-label`.
- [ ] Добавить `PhaseTimer` с обратным отсчётом 4 Гц и текстами «Читаем вопрос» / «Время на сигнал». Не отправлять команды из таймера.
- [ ] В `GamePage` показывать ставки, ответы, миссии и дуэли только игрокам; ведущему — вердикт, ответ при разрешении, апелляции и переходы.
- [ ] В `useEffect` ведущего планировать `openBuzz` на чтение, `reveal` на окончание окна, `resolveBuzz` через 300 мс и `next` после ответа при `manualAdvance=false`; очищать все таймеры при смене revision/phase.
- [ ] Обновить ботов для фазы `reading` при разрешённых фальстартах и для ограничений финала.
- [ ] Запустить `npm test -- --run tests/gameScreen.test.tsx tests/scoreValue.test.tsx tests/useBots.test.tsx` до PASS.

### Task 4: Настройки лобби и создания комнаты

**Files:**
- Create: `src/components/RoomSettingsPanel.tsx`
- Modify: `src/pages/LobbyPage.tsx`, `src/pages/RoomPage.tsx`, `src/pages/HomePage.tsx`, `src/index.css`
- Test: `tests/lobby.test.tsx`, `tests/home.test.tsx`

**Interfaces:**
- Produces: `RoomSettingsPanel({ value, disabled, onChange })` и `onSettings(settings)` в лобби.

- [ ] Написать failing-тесты: число активных дополнительных механик считается только по пяти флагам; изменение скорости и времени отправляет настройки; игрок видит read-only; пробная игра создаёт трёх ботов без ведущего на табло.
- [ ] Реализовать раскрывающиеся группы «Ход игры», «Чтение и сигнал», «Штрафы и особые вопросы», «Ведущий» с `<input type="number">`, `<select>` и существующими переключателями.
- [ ] Не добавлять настройки вариантов ответов, которых нет в `Question`.
- [ ] Создание комнаты отправляет `settings: defaultRoomSettings`; пробная игра использует ускоренное чтение, но тот же серверный формат.
- [ ] Отобразить ведущего отдельной карточкой над списком игроков, а счётчик и кнопку старта считать по `players`.
- [ ] Запустить `npm test -- --run tests/lobby.test.tsx tests/home.test.tsx` до PASS.

### Task 5: Дерево редактора SIQuester

**Files:**
- Create: `src/components/editor/PackTree.tsx`, `src/components/editor/PackMetadataForm.tsx`
- Modify: `src/pages/PackEditorPage.tsx`, `src/index.css`
- Test: `tests/editor.test.tsx`

**Interfaces:**
- Produces: `PackTree({ pack, selection, collapsedRoundIds, onSelect, onToggleRound, onAddRound, onAddTheme, onDelete })`.
- Produces: `PackMetadataForm({ pack, onChange })`.

- [ ] Написать failing-тесты: одновременно видны вопросы разных тем раскрытого раунда; выбор вопроса открывает правильную карточку; добавление темы происходит в указанный раунд; финал отмечен; минимальные раунд/тема/вопрос нельзя удалить.
- [ ] Вынести дерево «раунд → темы → вопросы» с price/text/kind, раскрытием и выбором без скрытых вкладок тем. Действия иметь явные `aria-label`.
- [ ] Вынести метаданные в верхнюю карточку: название, описание, автор, дата, язык, сложность, ограничение, теги, проверка. Сохранять в `pack.metadata`.
- [ ] Оставить текущие `MediaPicker`, импорт SIQ, экспорт JSON, автосохранение и карточку вопроса.
- [ ] Стилизовать дерево в текущей системе; на ширине < 800 px разместить над формой с `max-height` и внутренней прокруткой, без горизонтального overflow.
- [ ] Запустить `npm test -- --run tests/editor.test.tsx` до PASS.

### Task 6: Полная проверка и облачное обновление

**Files:**
- Modify: `scripts/verify-e2e.mjs`, `scripts/verify-bots.mjs` при изменении селекторов и фаз
- Generated: `deploy/index.js`, `deploy/assets/*`

- [ ] Запустить `npm test`, `npm run test:worker`, `npm run build`, `npm run lint`; ожидание — все команды exit 0.
- [ ] Запустить локальный preview на 7100 и Playwright: ведущий + два игрока, чтение → пробел → вердикт → ручной счёт; боты; редактор; desktop/mobile. Проверить `errors: []`, `failedResponses: []` и отсутствие overflow.
- [ ] Остановить временный сервер и подтвердить свободный порт.
- [ ] Скопировать production bundle в `deploy`, выполнить `CLAUDECODE=1 node ../scripts/wrangler.cjs deploy` из `deploy`.
- [ ] Повторить оба Playwright-сценария с `BASE_URL=https://svoya-igra.svoya-igra-friends.workers.dev`, проверить `/api/health` и прямую ссылку-приглашение.
