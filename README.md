# Decodify: Decode December Online Preliminary Starter

Decodify is a 2D Phaser 3 + TypeScript platformer for the **Decode December: Online Preliminary Hackathon**. You climb out of the Meadow World through five levels, using a key, bombs and a boss fight, while **Mossy**, an AI sidekick, watches your run and roasts you for it.

## What we built (change summary)

| Area | What was added |
| :--- | :--- |
| Levels | 1-1 First Steps, 1-2 The Toolkit (key and gate), 1-3 Cave of Bones (bombs and cracked walls), 1-4 Cliff Climb (springs, lift, spikes), 1-5 Swamp Showdown (boss) |
| Key and gate | Pick up the key, walk into the gate to open it. Touching the gate without a key nags you |
| Bombs | `X` drops a bomb at your feet, or tosses it if you are moving. Blasts break cracked walls, hurt the boss, and launch you (bomb-jump) to reach high ledges |
| Boss | The Swamp Behemoth sleeps, patrols, winds up with a visible tell, then charges. Stomps do nothing. Three bomb hits kill it and it drops the key to the exit |
| Mossy (AI NPC) | Tracks your progress and talks: see below |
| Voice | Groq neural TTS by default (when configured) with optional Vapi call (`V` or click the HUD voice pill to cycle Groq, Vapi, off); browser `speechSynthesis` fallback |
| Audio | Music per scene, death, explosion and clear sounds, `M` to mute both game audio and voice |
| Lives | 3 hearts per level (refilled when entering a new level) |
| UI & Polish | Clickable HUD voice/pause controls, pause menu depth/input fix, patrol edge/wall fixes, and toast positioning around the boss HP bar |

## Mossy, the AI NPC

Mossy reacts to what you actually do. The game decides **when** Mossy speaks and what happens; the AI only writes the words.

- **Repeated deaths:** from the second death, Mossy roasts you. The roast gets harder the more you die to the same cause (heat 1 to 3).
- **Collecting every crystal:** congratulations, with banter.
- **Fast clear:** reacts if you beat the level's par time.
- **Entering a level:** a short greeting.

### Offline fallback (AI is never required)

- Every trigger has hand-written lines in `src/content/mossyLines.ts`, filled with your real numbers (deaths, crystals, time).
- AI lines are fetched in the background and cached in `localStorage`. Gameplay never waits on a network call. If a cached AI line exists it is shown, otherwise the authored line is.
- Every AI line passes a filter (`src/ai/lineFilter.ts`): length limits, no links or markdown, no digits, no blocked words. A rejected line is dropped.
- The HUD badge shows **AI**, **Off**, or **...** alongside the voice/mute status (e.g., `AI · Voice: Groq`, `Off · V: Voice`, `Off · Muted (M)`). After two failed replies it switches to `Off`.
- With no `.env.local` at all, the game boots and finishes with the authored lines.

### Turning the AI on (optional)

Copy `.env.example` to `.env.local` and fill in:

```text
AI_PROVIDER_URL=https://api.groq.com/openai    # any OpenAI-compatible root, without /v1
AI_API_KEY=your-key
VITE_AI_MODEL=your-model-name
```

The key is added on the server by one guarded proxy (`api/_lib/llmProxy.ts`), used by both the dev server (`npm run dev`) and the Vercel function (`api/llm.ts`). It never reaches the browser or `src/`. The proxy forwards only three routes (models, chat, speech), forces the model, caps the reply size and drops every other field. `npm run check` fails if a key ends up in `src/`, `api/`, a `VITE_` variable or `dist/`.

**Why lines differ every time:** each request carries the level, death count and cause, crystals and time, plus the last eight lines Mossy said with "do not repeat these". Each request returns three lines into a small pool per situation and level, and each line is used once.

### Deploying to Vercel

Import the repo in Vercel (framework preset: Other; `vercel.json` sets the build to `npm run build` and the output to `dist`). Set these environment variables in the Vercel project:

| Variable | Value |
| :--- | :--- |
| `AI_API_KEY` | your Groq key (server only) |
| `AI_PROVIDER_URL` | `https://api.groq.com/openai` |
| `AI_MODEL` | e.g. `qwen/qwen3.8-27b` |
| `AI_TTS_MODEL` | `canopylabs/orpheus-v1-english` (optional) |
| `VITE_VAPI_PUBLIC_KEY`, `VITE_VAPI_ASSISTANT_ID` | optional, for the Vapi voice |

Never add `VAPI_PRIVATE_KEY`. Without `AI_API_KEY` the proxy answers 503, the badge shows **Off**, and the game still plays to the end. Set a spend limit in the Groq console, since the endpoint is public.

### Voice (optional)

Groq neural TTS is enabled by default when configured; `V` (or clicking the top-right HUD voice pill) cycles Mossy's voice: **Groq, Vapi, off**, and remembers the choice. Modes that are not configured are skipped.

- **Groq:** a neural voice (Orpheus) through the same proxy. No microphone. `M` mutes both game audio and voice. Needs `AI_TTS_MODEL` and accepted model terms in the Groq console.
- **Vapi:** a call using a silent synthetic input track (no microphone prompt required, works even without a mic), with `VITE_VAPI_PUBLIC_KEY` and `VITE_VAPI_ASSISTANT_ID`. It opens with a one-hour silence timeout so it does not hang up between lines, and reconnects if it drops.
- If the chosen voice fails, the browser's built-in speech reads the line. The text always stays on screen.

## Prerequisites and quickstart

Install **Node 22.12+ LTS** before the hackathon starts (`node -v` to verify).

```bash
npm install
npm run dev
```

On Windows PowerShell, if `npm` fails with a script execution policy error, run `npm.cmd` (or use Command Prompt or Git Bash). Open the printed URL, press Enter twice, and play. `npm run check` must pass before you submit.

## Keep the name

The game must remain named **Decodify** across the title screen, browser tab (`index.html`), this README heading, and `package.json`. Change the levels, hero, story, mechanics, art, and audio, but keep the name so judging compares every team against the same baseline.

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or Left / Right |
| Jump | `Space`, `W`, `Z`, or Up |
| Pause / Resume | `Esc`, `P`, or click `❚❚` |
| Quit to level select (Pause) | `Q` |
| Restart level | `R` |
| Unlock all levels (Level Select) | `U` |
| Move between level cards | Left / Right, `Enter` to start (or `1`–`9` quick play) |
| Tuning panel | `~` (backtick) |
| Erase saved progress | `R` twice on the title screen |
| Drop or toss a bomb | `X` |
| Mute / unmute sound (remembered) | `M` |
| Cycle Mossy voice (Groq / Vapi / off) | `V` or click the HUD voice pill |

Touch devices get the base on-screen controls; the bomb button is keyboard only (`X`).

## Asset credits

**Art:** the dinosaur (walkers and the red boss) and the skeleton (level 1-3) come from the `cartoon-dinosaur` (sheet 335) and `animation-skeleton` (sheet 458) asset packs. `tools/cut_sprites.py` cuts the sheets into the transparent strips in `public/assets/` (`dino-green.png`, `dino-red.png`, `skeleton.png`). All other art is generated in code (`src/core/textures.ts`).

Sound files live in `public/audio/` and are listed in `src/audio/manifest.ts`. The game runs silent if any are missing.

| File | Used for | Source | License |
| :--- | :--- | :--- | :--- |
| `music/boss.mp3` | Boss level 1-5 | "Enemy Detected" by freesound_community (Pixabay, id 103347) | Pixabay Content License |
| `music/title.mp3` | Title, Level Select, Result | myinstants.com "1 entire hook bg sound" | Source unverified (user upload) |
| `music/level.mp3` | Levels 1-1 to 1-4 | myinstants.com "background song vibes" | Source unverified (user upload) |
| `sfx/hurt.mp3` | Player death | myinstants.com "faaah" | Source unverified (user upload) |
| `sfx/explosion.mp3` | Bomb blast | myinstants.com "capcut explosion sound" | Source unverified (user upload) |
| `sfx/jingle-clear.mp3` | Level complete | myinstants.com "tadaaa" | Source unverified (user upload) |
| `sfx/ui-click.wav`, `sfx/mossy-chirp.wav` | Menu clicks, Mossy blip | Generated by the team (Python synth) | Own work |

## Hackathon rules and judging

- **Time and cutoff:** 5 hours. The top 50 teams qualify for the Onsite Final.
- **AI coding assistants:** Cursor, Copilot, Claude, Codex, and similar tools are allowed. Test and understand every change you submit.
- **Originality rule:** Copying tutorial examples from [docs/CHALLENGES.md](docs/CHALLENGES.md) (`Bouncer`, `Gem`, `npc.keeper`) unchanged only meets the minimum `R3`/`R4` baseline. High Creativity scores require original mechanics, enemies, level design, or visual identity.
- **Deliverables:** Your GitHub repository (or project folder), a **2 to 5 minute demo or explanatory video** showing your changes and gameplay, and a short change summary in your README (plus offline AI proof if you implement the AI track; a live URL is optional).

### Scoring rubric (100% Base + Up to 15% Bonus)

| Criterion | Weight | What judges look for |
| :--- | :---: | :--- |
| Gameplay and Fun | 30% | Playable, readable, fair progression, enjoyable for a first-time player |
| Technical Execution | 25% | Clean data-driven code, zero console errors, passes `npm run check` |
| Creativity and Identity | 25% | Original mechanics, enemies, level ideas, art, or theme |
| Craft and Polish | 20% | Controls, visual readability, juice, feedback, audio |
| AI Integration (Optional Bonus) | Up to +15% | Runtime AI feature (dialogue, levels, cast) with graceful offline fallback |

A strong non-AI game competes at full 100% weight. If you add AI, the game must still boot and finish with the AI gateway switched off.

## What is in the box

- Five levels in `src/levels/world1/` (all in `WORLDS`, so `U` unlocks them), plus `_template.json` for new levels.
- **Procedural canvas art** in `src/core/textures.ts`, plus ready-to-load PNG examples in `public/assets/`.
- **Live tuning panel** (`~`) to adjust gravity, jump height, and acceleration during play.
- **Level validator** (`npm run validate`) checking ragged maps, unknown legend characters, spawns inside walls, and missing goals.
- **Unit and E2E tests** via Vitest and Playwright (`tests/`).
- **Optional AI seam** in `src/ai/client.ts` (`ask`, `askJson`, `askLines`, `25 s` timeout) wired through Vite's `/llm` dev proxy for FreeLLMAPI or any OpenAI-compatible `/v1` endpoint. Read [docs/AI.md](docs/AI.md) before using it.

## Project map

```text
src/
  main.ts                 Phaser config + scene list
  types.ts                shared, Phaser-free data types
  ai/                     Mossy: progress tracker, director, prompt, line filter, voice, client
  audio/                  manifest (all file names) and AudioManager
  config/                 game size, depth, physics tuning, themes
  core/                   event bus, entity registry, procedural art, animations
  content/                hero spec + custom entity registrations
  data/legend.ts          map character -> tile kind rules
  entities/               Player, Enemy, Walker, Coin, Npc, Goal, MovingPlatform, Key, Gate, Bomb, CrackedWall, Boss
  levels/                 worlds.ts + world1/*.json
  scenes/                 Boot (Boot, Preload, Title), LevelSelect, Game, HUD, Pause, Result
  systems/                input, save, run state, level builder
  ui/                     Button, TuningPanel, TouchControls
  utils/                  math, level validation
public/
  assets/                 custom character PNGs
  audio/                  music and sound effects (credited above)
scripts/
  validate-levels.ts      level JSON validator
  verify-submission.ts    one-command pre-submission check (npm run check)
docs/                     CHALLENGES.md, CHARACTERS.md, AI.md, EXTENDING.md, LEVEL_FORMAT.md, TUNING.md, ASSETS.md, Decodify_Problem_Statement.pdf
```

## Common tasks

| I want to... | Do this |
| :--- | :--- |
| Draw a character | Put art in `public/assets/`, load in `PreloadScene`, point a texture key at it |
| Change the hero's look | Draw a 256x32 sheet and point `PLAYER_SPEC.texture` at it |
| Change how the hero moves | Subclass `Player` and return it from `createPlayer` |
| Add an NPC | Add `"type": "npc.keeper"` in level JSON, or register a type in `src/content/index.ts` |
| Add an enemy | Copy `Walker`, change `tick()`, register in `src/content/index.ts` |
| Add a level | Copy `_template.json`, import and add it in `src/levels/worlds.ts` |
| Change physics feel | Press `~` and tune live, then copy values into `src/config/physics.ts` |
| Add sound | Add the file and one line to `src/audio/manifest.ts`, then `bus.emit('sfx', { key })` where it happens |
| Add runtime AI (Bonus) | Follow [docs/AI.md](docs/AI.md) |

## Scripts and submission check

Run `npm run check` before submitting. It verifies that the `Decodify` name is intact, checks `src/` for hardcoded API keys, and runs `validate`, `typecheck`, `test`, and `build`.

| Command | What it does |
| :--- | :--- |
| `npm run dev` | Start Vite dev server with hot reload |
| `npm run check` | Run Decodify identity check, secret scan, `validate`, `typecheck`, `test`, and `build` |
| `npm run build` | Type-check and build static files into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run Vitest unit tests |
| `npm run test:e2e` | Run Playwright smoke test (`npx playwright install chromium` once) |
| `npm run validate` | Validate every level JSON |
| `npm run format` | Run Prettier across the project |

## Deploying (optional)

`vite.config.ts` sets `base: './'`, so `dist/` works on Vercel, Netlify, or GitHub Pages. Never commit `.env.local` or put real provider keys in `VITE_` variables.

## Note for organizers and judges

Read [docs/Decodify_Problem_Statement.pdf](docs/Decodify_Problem_Statement.pdf) and [docs/CHALLENGES.md](docs/CHALLENGES.md) before kickoff. On Level Select, press **`U`** to unlock every level in a team's build immediately so you can reach custom levels in seconds.
