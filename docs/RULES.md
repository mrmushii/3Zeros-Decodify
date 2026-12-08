# Decodify Hackathon Rules (stay in bounds)

Taken from `Decodify_Problem_Statement.pdf` (Decode December: Online Preliminary).
Time: **5 hours**. Top 50 teams go to the onsite final. Stack: Phaser 3 + TypeScript + Vite, Node 22.12+.

## Hard rules (breaking one can disqualify you)

| # | Rule | How it is checked here |
|---|------|------------------------|
| H1 | Keep the name **Decodify** on the Title screen, the browser tab, `README.md` and `package.json` | `npm run check` checks: `package.json` `name` contains "decodify"; `index.html` `<title>` contains "Decodify"; the **first `#` heading** of `README.md` contains "Decodify"; `src/scenes/BootScene.ts` contains `DECODIFY` |
| H2 | Keep the **U judge shortcut** on Level Select (`SaveManager.unlockAll(...)`) | `src/scenes/LevelSelectScene.ts:84`. It only unlocks levels inside `WORLDS`, so every new level **must** go in `WORLDS` in `src/levels/worlds.ts` (not only `registerLevel()`) |
| H3 | No API keys in `src/`. Never commit `.env.local` or `node_modules` | `npm run check` scans `src/` for `sk-…`, `gsk_…`, `AIza…`. `.gitignore` already ignores `*.local`, `.env.*`, `node_modules/` |
| H4 | The game must not crash, hang or softlock when the AI server is offline | Judges play **without** `.env.local`. Every AI call needs a timeout/error fallback |
| H5 | Don't copy another team's work. Don't submit the starter levels unchanged as new work | — |
| H6 | `npm run check` must exit `0` | identity → secret scan → validate → typecheck → test → build |

## Core requirements R1–R7 (all needed)

- **R1** Keep the name (see H1).
- **R2** Playable build: boots cleanly, Level 1 → last new level, zero crashes.
- **R3** At least **two new playable levels**, or starter levels substantially reworked (new layouts and pacing).
- **R4** At least **one custom entity, hazard or mechanic**. Copying `Bouncer`/`Gem` from `docs/CHALLENGES.md` unchanged counts only as the minimum and scores low on creativity.
- **R5** Polish: game feel, sound, visual clarity, HUD feedback, dialogue or progression flow.
- **R6** `README.md` lists: added levels, custom mechanics, new controls, asset credits, offline AI behavior.
- **R7** Clean repo passing `npm run check` + a **2–5 minute video** (gameplay + key code changes).

## Allowed

- AI coding assistants for code, tests and assets.
- Changing any starter module, physics, scenes, shaders, audio or UI.
- Self-made, free or open-licensed assets **with attribution in `README.md`**.
- Local or remote LLMs for the AI track, as long as there is a working offline fallback.

## Scoring

| Weight | Criterion | What wins points |
|---|---|---|
| 30% | Gameplay and fun | Responsive controls, fair pacing, clear difficulty curve, fun custom mechanics |
| 25% | Technical execution | Clean TypeScript, reliable collisions and restarts, green `npm run check`, unit tests |
| 25% | Creativity and identity | Original mechanics and level ideas, not just `docs/CHALLENGES.md` copies |
| 20% | Craft and polish | Visual cohesion, audio feedback, readable UI, clear video and README |
| +15% | AI bonus (optional) | Useful AI feature over an OpenAI-compatible `/v1` endpoint **with verified offline fallback** |

## AI track rules (optional, +15%)

- Use `src/ai/client.ts` (`ask`, `askJson`, `askLines`; 25 s timeout).
- Config only in `.env.local` (never committed): `VITE_AI_BASE_URL`, `VITE_AI_API_KEY`, `VITE_AI_MODEL`, `FREELLMAPI_URL`.
- AI-generated levels must pass `validateLevel()` before `registerLevel()`.
- Fallback to cached lines, fixed presets or templates. Gameplay must never wait on the network.

## Default controls (don't break; document any new keys in README)

Move: ←/→ or A/D · Jump: Space/Z/W/↑ · Duck/drop: ↓/S · Start/confirm: Enter ·
Restart: R (on Title: resets save) · Pause: Esc or P, then Q to quit · Tuning panel: ~ or ` ·
Unlock all: U on Level Select.

## Where things live

- Levels: `src/levels/world1/*.json`, registered in `src/levels/worlds.ts` (the PDF says `src/config/worlds.ts`; the real file is `src/levels/worlds.ts`). Format: `docs/LEVEL_FORMAT.md`.
- Entities: `src/entities/`; systems: `src/systems/`; scenes: `src/scenes/`; UI: `src/ui/`; theme: `src/config/theme.ts`.
- Guides: `docs/CHALLENGES.md`, `docs/EXTENDING.md`, `docs/AI.md`, `docs/TUNING.md`, `docs/ASSETS.md`, `docs/CHARACTERS.md`.

## Time plan

- **Hour 1:** play both levels, try `~`, read CHALLENGES/EXTENDING, pick 2–3 tracks (A levels, B mechanics, C juice, D UI, E AI). Ship one small change.
- **Hours 2–4:** build. Run `npm run validate` after every level JSON edit and keep `npm run check` green at each milestone.
- **Last 45 min: feature freeze.** README, video, final `npm run check`. See `docs/SUBMISSION_CHECKLIST.md`.
