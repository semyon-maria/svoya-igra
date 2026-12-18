# Trial Pack and Bots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a one-click media-rich trial game with three server-validated bots and bot controls in ordinary lobbies.

**Architecture:** Bots are flagged `PlayerState` records without browser sessions. The host schedules permitted bot actions; the Durable Object validates the host, selects hidden answers, and invokes the existing game engine. A short `trialPack` exercises media, special questions, blitz, and the final.

**Tech Stack:** React 19, TypeScript, Vitest, Playwright, Cloudflare Durable Objects, existing CSS design system.

## Global Constraints

- Preserve server arbitration and never expose hidden pack answers to the browser.
- Keep host-controlled question selection, verdicts, pause, and progression.
- Limit rooms to eight participants including bots.
- No subagents, new runtime dependencies, git commits, or unrelated refactoring.
- Preserve the current editorial visual direction and responsive behavior.

---

### Task 1: Trial content and deterministic bot answers

**Files:**
- Create: `shared/trialPack.ts`
- Create: `shared/bots.ts`
- Create: `tests/bots.test.ts`
- Modify: `shared/types.ts`
- Modify: `shared/game.ts`

**Interfaces:**
- Produces: `trialPack: GamePack`, `botNames: string[]`, `chooseBotAnswer(question, skill, random?)`, `chooseBlitzAnswer(question, skill, random?)`.
- Extends: `PlayerState.isBot?: boolean`, `PlayerState.botSkill?: number`, and `GameState.buzz.answer?: string`.

- [ ] **Step 1: Write failing content and answer tests**

Test that `trialPack` validates, has six standard questions plus a final, includes all three media kinds and `cat`/`auction`. Test `chooseBotAnswer(question, 1, () => 0)` returns `question.answerText`, while skill `0` returns a non-empty wrong reply. Test `trialPack` does not mutate `demoPack`.

- [ ] **Step 2: Run the tests and confirm the missing-module failure**

Run: `npm test -- tests/bots.test.ts`
Expected: FAIL because `shared/trialPack` and `shared/bots` do not exist.

- [ ] **Step 3: Implement the short pack and pure bot helpers**

Create the six-question standard round with image/audio/video questions, one normal text question, one cat, one auction, and one final question. Use existing `/media/demo-visual.svg`, `/media/demo-tone.wav`, and the existing MDN flower video. Implement pure answer selection with injectable `random: () => number = Math.random`; skill `1` always selects the canonical answer, skill `0` selects a short wrong reply.

Add optional bot fields and optional buzz answer without changing human commands:

```ts
export interface PlayerState {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  isBot?: boolean;
  botSkill?: number;
}

// In GameState and VerdictSnapshot:
buzz: { playerId: string; receivedAt: number; answer?: string } | null;
```

- [ ] **Step 4: Run focused and existing game tests**

Run: `npm test -- tests/bots.test.ts tests/game.test.ts tests/pack.test.ts`
Expected: all PASS.

### Task 2: Authoritative room bot commands

**Files:**
- Modify: `shared/protocol.ts`
- Modify: `shared/commands.ts`
- Modify: `worker/room.ts`
- Modify: `worker/index.ts` only if route parsing needs a explicit bot route; prefer WebSocket commands and leave unchanged.
- Test: `tests/room.test.ts`

**Interfaces:**
- Consumes: bot metadata and answer helpers from Task 1.
- Produces: client commands `addBot`, `removeBot`, and `bot` with `{ playerId, action: 'buzz' | 'placeStake' | 'submitWritten' }`; room creation accepts optional `bots: number`.

- [ ] **Step 1: Write failing Worker tests**

Add tests proving: creation with `bots: 3` returns four players; a host can add/remove a bot in lobby; a non-host cannot; bots count toward eight participants; feature/pack reset preserves bot metadata; a host-issued bot buzz locks the same server path and includes a server-selected reply; bot written answers and stakes are accepted in their proper phases; a bot command cannot impersonate a human.

Use unique action IDs and wait for snapshots rather than arbitrary long sleeps.

- [ ] **Step 2: Run Worker tests and confirm protocol rejection**

Run: `npm run test:worker`
Expected: new cases FAIL because bot commands are rejected.

- [ ] **Step 3: Extend validation and game commands**

Add optional `bots: z.number().int().min(0).max(7).default(0)` to room creation. Add the three command types to protocol. Extend `GameCommand.buzz` with optional `answer` and pass it into the existing buzz state. Do not add bot answers to ordinary human `buzz` commands.

- [ ] **Step 4: Implement room lifecycle and privileged bot execution**

On creation add the requested bots after initializing the room. Add small room methods that create a bot with unique name, `connected: true`, `isBot: true`, and skill, initialize streak/mission, increment revision, save and broadcast. Use `game.players.length` for capacity and include bot names in duplicate-name checks. Preserve bot metadata in `resetLobby`.

For `bot`, require `session.playerId === game.hostId` and a target with `isBot`. Map the requested action to the existing engine. For buzz, select the current hidden question answer on the server and attach it only after a successful lock. For written phases, select the current blitz/final answer on the server. For stakes, clamp a skill-based value through the existing `placeStake` logic. Reject wrong phases and invalid actions through the existing error response.

- [ ] **Step 5: Run Worker regression**

Run: `npm run test:worker`
Expected: all existing and new Worker tests PASS, including the original buzz race.

### Task 3: Host-side bot scheduler

**Files:**
- Create: `src/client/useBots.ts`
- Create: `tests/useBots.test.tsx`
- Modify: `src/pages/RoomPage.tsx`
- Modify: `src/pages/GamePage.tsx`

**Interfaces:**
- Produces: `useBots(state: GameState | null, playerId: string, send: Send): void`.
- Consumes: the bot command protocol from Task 2.

- [ ] **Step 1: Write failing fake-timer hook tests**

Render a harness with an active host and two bots. Verify buzz-open schedules a bot command; changing phase clears timers; guests schedule nothing; auction/final schedule missing stakes; blitz/final schedule missing written answers; an already submitted bot is not scheduled again.

- [ ] **Step 2: Run the hook tests and confirm the missing-module failure**

Run: `npm test -- tests/useBots.test.tsx`
Expected: FAIL because `useBots` does not exist.

- [ ] **Step 3: Implement bounded scheduling**

For each current phase, schedule only missing eligible bot actions with delays between 900 and 2400 ms (plus a small per-bot offset). Clear every timeout on state change and unmount. Return immediately for guests, lobby, results, and pause. Let the server reject a late action rather than retrying in a loop. Call `useBots` from `RoomPage` for both lobby and game.

Render `state.buzz.answer` inside the answering panel as a labelled bot reply. Do not show hidden canonical answers or auto-submit verdicts.

- [ ] **Step 4: Run hook and game component tests**

Run: `npm test -- tests/useBots.test.tsx tests/gameScreen.test.tsx tests/roomClient.test.ts`
Expected: all PASS.

### Task 4: Quick start, lobby controls, and end-to-end verification

**Files:**
- Modify: `src/pages/HomePage.tsx`
- Modify: `src/pages/LobbyPage.tsx`
- Modify: `src/components/PlayerCard.tsx`
- Modify: `src/icons.ts`
- Modify: `src/index.css`
- Modify: `tests/home.test.tsx`
- Modify: `tests/lobby.test.tsx`
- Create: `scripts/verify-bots.mjs`

**Interfaces:**
- Consumes: `trialPack`, optional creation `bots`, lobby bot commands, and bot metadata.

- [ ] **Step 1: Write failing UI tests**

Test that the quick-start button creates a room with three bots, the trial pack, and all features without requiring a typed name. Test host-only add/remove controls, bot badges, participant counts, and the existing five feature toggles.

- [ ] **Step 2: Run UI tests and confirm missing controls**

Run: `npm test -- tests/home.test.tsx tests/lobby.test.tsx`
Expected: FAIL on absent quick-start and bot controls.

- [ ] **Step 3: Implement the interface in the existing visual system**

Add a secondary «Пробная игра с ботами» button with loading and error states. Share room-creation logic with the normal form but do not load the editor's local pack for a trial. Add host-only «Добавить бота» and per-bot remove buttons. Add a robot icon alias, accessible labels, bot badge, and responsive flat styles consistent with the editorial design.

- [ ] **Step 4: Run the full automated suite**

Run: `npm test && npm run test:worker && npm run build && npm run lint`
Expected: all tests PASS, production build succeeds, lint has no errors.

- [ ] **Step 5: Verify a real browser game**

Start the temporary development server on port 7100. In Playwright click «Пробная игра с ботами», assert three bot badges, start, open a normal question and signals, observe a bot reply, issue a verdict, and verify the score/reveal. Exercise auction stakes and a blitz/final written response through targeted state progression. Capture desktop/tablet/mobile screenshots, check horizontal overflow, console errors, and failed HTTP responses.

Run: `node scripts/verify-bots.mjs`
Expected: JSON with successful checks and empty `errors`/`failedResponses`.

- [ ] **Step 6: Stop the temporary server and perform final checks**

Stop the development task and verify port 7100 is free. Confirm all requested behavior is covered by actual observed tests and screenshots before reporting completion.
