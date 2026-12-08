# Decodify: "Lost Jungle" build plan v2 (5 hours)

Rules: `docs/RULES.md`. Final gate: `docs/SUBMISSION_CHECKLIST.md`.
v2 = v1 after an egm multi-reviewer pass (blockers verified against the code).

## Status (updated as we build)

| Done | Notes |
|---|---|
| Mossy core slice | triggers, authored lines, filtered AI lines + cache, pity heart, badge. Live on Groq `qwen/qwen3.8-27b` |
| Key + gate | `key`, `gate` entities; key lost on restart; used in 1-2 |
| Bomb + cracked wall + bomb-jump | `bomb.pickup` (respawns after 5 s, no softlocks), `wall.cracked`, **X** to drop or toss; new level **1-3 Cave of Bones** |
| **Next** | skeleton + dino art, boss + 1-4/1-5, Level Select layout, audio, README, par-time playtest |

Level order is now 1-1, 1-2 (key/gate), 1-3 Cave of Bones (bombs). The planned "Cliff Climb" becomes 1-4.

## Principles

- **Placeholder art first.** Tinted starter textures until 3:30; the EPS→PNG cut is polish, not critical path. Assets are free for commercial use; still record each source + license in README (R6).
- **Develop with no `.env.local` from minute 0.** Offline is the default path, AI is the add-on.
- **Every exit gate = `npm run check` green.**
- **Creativity from interactions, not more systems:** few mechanics that combine.

## Tracks

| Track | Scope |
|---|---|
| A Levels | 1-3 and 1-4 new (satisfy R3); 1-5 if on time; reskin 1-1/1-2 themes |
| B Mechanics | Key + Locked Gate, Bomb + Cracked Wall, Dino/Skeleton enemies, Boss |
| C Juice + **Audio** | `playSfx` helper: jump, coin, stomp, boom, gate, boss hit; music; **M** mute (persisted) |
| E AI | Mossy heckler NPC: progress tracking, roasts/praise, game-decided boons; voice later |

## Levels (all in `WORLDS`, `src/levels/worlds.ts`, so **U** unlocks them)

| Id | Name | Teaches | Entities |
|---|---|---|---|
| 1-1 | Sunny Meadow (rework) | move, jump, coins | dino walker |
| 1-2 | Deep Jungle (rework) | key opens gate; meet Mossy | `key`, `gate`, `npc.mossy` |
| 1-3 | Cliff Climb (new) | vertical climb via moving platforms + springs | `platform.moving`, dino |
| 1-4 | Cave of Bones (new) | bombs break walls | `bomb.pickup`, `wall.cracked`, skeleton |
| 1-5 | Swamp Showdown (new, cuttable) | combine all | boss dino, checkpoint before boss |

**Level Select fix:** 5 cards × 230 px overflow the 960 px screen (`LevelSelectScene.ts:101`). Split into two worlds ("Jungle" 1-1..1-3, "Depths" 1-4..1-5) or shrink cards to ~160 px.

**Fairness:** refill lives at each level start, or add a checkpoint before the boss.

## Mechanics: all as entities, not tiles

`TileKind` is closed (`src/types.ts:9`) and solid tiles merge into bodies (`LevelManager.ts:89-153`), so every new thing is an **entity** registered with `registerEntity` in `src/content/index.ts`. `validateLevel` already accepts any object `type`, so the legend and validator stay untouched.

1. **Key + Gate:** key pickup sets `gameState.hasKey` (reset on level restart); gate is an immovable body with a collider vs player and enemies, opens with tween + sfx. HUD key icon.
2. **Bomb + Cracked Wall:** bombs come from `bomb.pickup` (carry max 1). **X** drops it; 1.2 s fuse; blast radius destroys `wall.cracked`, kills enemies, hits the boss, and **launches the player** (bomb-jump: a hazard becomes a tool). Explosion = 9-frame sheet + hitstop + shake.
3. **Enemies:** add a texture param to `enemies/Walker.ts` (currently hard-coded, line 15). Skeleton **reassembles 3 s after a stomp** unless bombed.
4. **Boss (1-5):** HP 3, immune to stomp (exception in `GameScene.ts:200-218`), wind-up tell → charge; drop a bomb in its path. HP bar in HUD.

Wiring: new groups in `WorldGroups` (`GameScene.ts:23-30`) and colliders in `setupCollisions`. New input in `InputManager.ts`: `KeyX` → `consumeBomb()`, add to `CAPTURED` and to touch.
**Ladder cut:** it conflicts with Up = jump and needs a Player climb state; moving platforms cover verticality.

Pure logic lives in Phaser-free modules with unit tests: `inBlastRadius`, `bombLaunchVelocity`, boss HP, Mossy triggers + fallback lookup.

## AI (Track E): "Mossy", the heckling jungle spirit (v3, after egm review)

Mossy watches the run and reacts: roasts repeated deaths, roasts harder at the obstacle you keep failing, praises and teases full crystal clears, reacts to fast clears.

Contract: *the game decides **when** Mossy speaks and **what it does** (boons, hints); the model only writes **the words**. Every moment has an authored line, so online and offline play the same.*

### Core slice (~75 min, never cut)

**1. State survives restarts: `src/ai/mossy.ts` (create, module singleton like `gameState`)**
- Every death and R press calls `scene.restart` (`GameScene.ts:184, 240`) and `startLevel` resets per-level counters (`GameState.ts:25-28`), so **nothing Mossy needs may live in a scene.**
- The singleton subscribes to EventBus **once at module load**, uses `Date.now()`, and resets counters only on a new `levelId` or `startRun`.
- Holds: deaths per level, deaths per cause, crystals this life, level timer (whole level including deaths), current line, cooldown, one in-flight request, and a **run/level token**. A late reply is applied only if its token still matches (not `scene.isActive()`, which passes after a restart).
- `HudScene.create()` re-shows the current line after each restart.
- Pure TS, no Phaser import → unit-testable.

**2. Events to add (modify `src/types.ts` `GameEvents`, `src/scenes/GameScene.ts`)**
- `killPlayer(cause)`: causes `fall` (line 130), `spike` (162), `enemy` (route `handleEnemy` line 215-217 through `killPlayer`), later `bomb`, `boss`.
- `player:died { levelId, cause, x, y }`, `crystal:collected { collected, total }` (total = coin objects in `def.objects`), `level:complete` gains `{ timeMs, deaths }`.
- Crystals = coin **texture swap only** (`textures.ts`); keep `"type": "coin"`. "All crystals" counts `levelCoins` within one life.

**3. Triggers, ranked (high wins; cooldown 8 s, but rank 1-2 bypass it)**

| Rank | Trigger | Condition | Line |
|---|---|---|---|
| 1 | `all_crystals` | `levelCoins == total` | praise + banter |
| 2 | `death_repeat` | death 2+ in level; heat = deaths of same cause (1-3) | roast, harder per heat |
| 3 | `fast_clear` | `timeMs < meta.parTimeMs` (skip if no par) | hype |
| 4 | `enter` | level start | greeting |

"Struggles with one obstacle" in v1 = **same death cause repeated** (heat rises). True obstacle rectangles (`meta.obstacles`) are a stretch.

**4. Lines: no mid-read swaps**
- `src/content/mossyLines.ts` (create): authored lines per `(trigger, heat)` with `{deaths}`, `{time}` filled at display time.
- Shown via a public `say(text)` on Npc (wraps `showBubble`, `Npc.ts:78`) when Mossy is in the level, else the HUD `toast` event.
- Display rule: **cached AI line for that `(trigger, heat)` if present, else authored.** Each trigger fires a background request whose reply fills the cache for next time. No 3 s race, no swap.
- Heat 3 stays **authored-only**.

**5. Request and filter**
- Modify `src/ai/client.ts`: add optional `timeoutMs` to `AskOptions` (4 s triggers, 2 s probe); `temperature` 0.5.
- `askJson` → `{ line: string }` only. Prompt: persona + few-shot examples per heat + snapshot (numbers, cause enum).
- **Reject, don't trim:** > 90 chars, newline, URL, markdown, numbers not in the snapshot, blocklist hit. Rule: roast the jumping, never the person (no body, intelligence, identity, real-world topics). Filter runs **before** caching. Cache key `decodify.mossy.v1:<trigger>:<heat>`, own localStorage key (SaveManager drops unknown fields, `SaveManager.ts:63-73`).
- Badge `Mossy: AI / offline`, set by the boot probe on `/llm/v1/models` (an HTML or 404 reply = offline) **and** flipped to offline after 2 null replies in a row.

**6. Boons are game-decided**
- The game grants at most one boon per level, by rule: 3+ deaths in the level → `extraHeart` pity. The same rule applies offline, and Mossy's line announces it.

**7. API key: dev proxy injects it**
- `vite.config.ts` `/llm` entry: `headers: { Authorization: \`Bearer ${env.AI_API_KEY}\` }` only when the key is non-empty. `loadEnv(mode, cwd, '')` at line 5 already reads non-`VITE_` vars.
- Target: keep `FREELLMAPI_URL` (and accept `AI_PROVIDER_URL` as an alias). The target is the provider root **without** `/v1`, because the browser already calls `/llm/v1/...`.
- `VITE_AI_API_KEY` stays **empty**. Remove the browser `Authorization` header (`client.ts:71`). Update `.env.example`, `docs/AI.md`, README.
- Harden the check: `scripts/verify-submission.ts` also scans `dist/` after the build and fails if any `VITE_*KEY` is non-empty (today it scans only `src/`).
- The production build has no `/llm`, so `dist/` plays offline by design. Say so in the README.

**8. Tests (`tests/unit/`)**
Counters survive a simulated restart; trigger ranking and cooldown; heat escalation; filter rejects bad lines; null reply → authored line; stale token is ignored.

### Stretch, in order (only when the core is green)
1. **Dare** (~25 min): after 2 deaths Mossy offers pity low-gravity; refuse it and clear without dying → double crystals + a "humbled" line.
2. **Hint that changes the level** (~25 min): on heat 3 Mossy reveals an authored hidden spring or ghost path (`meta.hints`). The game places it; the model only words it.
3. **Par bet** (~20 min): Mossy bets on `parTimeMs` at `enter` (adds `meta.parTimeMs` to `LevelDef` + `validateLevel`).
4. **Mossy's Revenge remix** (~30 min): the model returns a whitelisted patch (≤ 3 spikes, move 1 crystal, enemy speed 0.8-1.2) applied to a level copy, kept away from start and goal, `validateLevel` → `registerLevel`; preset patch fallback.
5. **Voice** (see below).

### Voice (later)
The review found **Vapi is a poor fit** for one-way NPC lines: it runs real-time voice-agent calls (WebRTC session, microphone permission prompt, its own LLM that can reword the line past our filter, per-minute billing). It is worth it only if the player **talks back** to Mossy.
- Recommended: a TTS endpoint (OpenAI `/v1/audio/speech` or ElevenLabs) through the same key-injecting proxy. Play the MP3 through Phaser sound so **M** mutes it and music ducks (`docs/AUDIO_PLAN.md`). Cache by a hash of the text.
- Pre-generate audio for the authored lines at build time → voice works offline. Fallback `speechSynthesis` → silent.
- One `speak(text)` in `src/ai/voice.ts`, so the backend (TTS or Vapi) is swappable.

### Demo video beat
Die twice on spikes → roast, third time harder plus the pity heart → collect all crystals → banter → kill the gateway → badge flips to offline → authored roast still appears.

## Timeline

| Time | Work | Gate |
|---|---|---|
| 0:00 | Credits list, placeholder art, key/gate entities, input X, progress tracker + Mossy offline lines | check |
| 0:45 | Bomb + cracked wall + bomb-jump + tests | check |
| 1:45 | Levels 1-3, 1-4; Level Select layout | validate + play 1-1→1-4 |
| 2:30 | Mossy core slice (proxy key, triggers, filter, badge) | gateway-off play |
| 3:30 | Audio package (`docs/AUDIO_PLAN.md`) **or** boss + 1-5 | check |
| 4:00 | 15-min cold playtest by someone new | — |
| 4:15 | **Freeze.** README (X, M, controls, credits, offline AI), video, checklist | all ticked |

## Cut order

Mossy stretch items → boss charge → painted art / EPS pipeline → skeleton reassemble → level 1-5.
**Never cut:** Mossy core slice with offline lines, minimum audio set, `npm run check`.

## Freeze checklist additions

- Fresh save → press **U** → every `WORLDS` level unlocks and plays.
- `npm run build && npm run preview` with network off; play 1-1 → last level.
- Level Select footer lists the new keys (`LevelSelectScene.ts:72`).
- Demo video: see "Demo video beat" in the AI section.
