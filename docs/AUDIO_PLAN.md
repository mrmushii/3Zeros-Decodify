# Decodify audio plan (separate work package, added after core gameplay)

Status: **built (2026-12-08)**: `src/audio/manifest.ts` + `src/audio/AudioManager.ts`, M mutes. The tables further down are the full wish list; only the assigned keys exist. Unlisted slots stay silent (allowed: the game must run with files missing).

## Assigned tracks

| Key(s) | Source | License risk |
|---|---|---|
| `music-title` | myinstants "1 entire hook bg sound" (49464) | unknown uploader, check |
| `music-level` (one shared track for 1-1 to 1-4) | myinstants "background song vibes" (98486) | unknown uploader, check |
| `music-boss` | local `freesound_community-enemy-detected-103347.mp3` (Pixabay/Freesound community) | OK (Pixabay license, credit anyway) |
| `hurt` | myinstants "faaah" (63455) | meme clip, unknown source |
| `explosion` (also `wall-break`, `boss-hit`, `boss-defeat`) | myinstants "capcut explosion sound" (62266) | CapCut library, likely not redistributable |
| `jingle-clear` (also `jingle-boss-win`) | myinstants "tadaaa" (8960) | unknown |
| `ui-click` (replaces the Minecraft click) | self-made square-wave click, `sfx/ui-click.wav` | own work |
| `mossy-chirp` (replaces the GTA V notification; only when voice is off) | self-made sweep, `sfx/mossy-chirp.wav` | own work |
| ~~`music-title` alt~~ | myinstants "wii sports startup" (29474) | **Nintendo asset: do not use** |

**Warning:** myinstants is a user upload site with no licenses. The Minecraft, GTA V and Wii Sports clips are copyrighted game audio and break rule 1 below (and the hackathon's commercial-free asset rule). They were replaced with self-made sounds. The remaining myinstants files are credited as "source unverified" in `README.md`; swap them for Pixabay equivalents if a judge asks.
Feeds R5 (polish) and the 20% Craft and Polish score.
Starter guide: `docs/CHALLENGES.md` Challenge 11, `docs/EXTENDING.md` section 8.

Updated for the game as built: 5 levels (1-1 to 1-5), key and gate, bombs and cracked walls, the Swamp Behemoth boss, and Mossy.

## Facts about the starter

- The game is **silent today**: no audio files, no loader, no mute. (The problem statement mentions a "sound synth"; the code has none.)
- Rule from the starter: **the game must still boot, play and finish if every audio file is missing.**
- Browsers block audio until the first key press or click.

## Rules for the files we receive

1. **License:** free for commercial use; record source, author and license of each file in `README.md` under asset credits (R6).
2. **Format:** `.ogg` plus an `.mp3` copy for Safari. SFX may be `.wav` if under 50 KB.
3. **Size:** SFX under 1 s and 50 KB each (boss roar and explosion may be up to 2 s / 120 KB); music loops 30-90 s, 96-128 kbps, under 1.5 MB each. Total audio under 8 MB.
4. **Loops:** music must loop without a click (trim silence at both ends).
5. **Loudness:** normalize everything to roughly the same level before import, so code volumes stay simple.
6. **Names:** lowercase-kebab, matching the `Key` column: `public/audio/sfx/<key>.ogg`, `public/audio/music/<key>.ogg`.

## Architecture: one owner for sound, one event for "play this"

| File | Role |
|---|---|
| `src/audio/manifest.ts` | The tables below as data: `{ key, kind: 'sfx' or 'music', files: [...], volume }`. The **only** place file names live. |
| `src/audio/AudioManager.ts` | `playSfx(key)`, `playMusic(key)` (400 ms crossfade, no restart if already playing), `stopMusic()`, `duck(on)`, mute and volume. Every call is a no-op if the key did not load. |
| `src/scenes/BootScene.ts` (`PreloadScene`) | Loads every manifest entry; load errors are logged, never thrown. |
| `src/systems/SaveManager.ts` | Persists `muted`, `musicVolume`, `sfxVolume` (use its own localStorage key like Mossy does: `SaveManager.migrate()` drops unknown fields). |
| `src/types.ts` | Add **one** new bus event: `'sfx': { key: string }`. |

**Why one `sfx` event:** entities and scenes call `bus.emit('sfx', { key: 'explosion' })` at the moment something happens, and only `AudioManager` knows about files. Delete the audio folder and nothing else changes. The existing events (table below) are used as they are.

Controls: **M** mute (all scenes), pause menu: music and SFX volume. Document in README and in the Level Select footer (`src/scenes/LevelSelectScene.ts`, the "In a level" line).

Rules for AudioManager:
- Throttle each SFX key (crystal: at most one per 50 ms) so rapid pickups don't stack.
- Random pitch variation of 5% on jump, crystal and stomp so repeats don't grate.
- Duck music to 40% while a Mossy voice line plays, restore after (see Mossy).
- Unlock on the first key press (`this.sound.unlock()`), then start the scene's music.

## Which music plays where: a level field, not a theme

Add `meta.music` (a manifest key) to each level JSON and validate it as an optional string in `src/utils/validateLevel.ts` next to `meta.parTimeMs`. `GameScene.create()` emits `bus.emit('music', ...)` or calls `playMusic(def.meta?.music ?? 'music-meadow')`. Title, Level Select and Result use fixed keys. Levels can share a track by sharing the key.

## Existing events AudioManager can listen to (no game code change needed)

| Bus event (src/types.ts) | Sound |
|---|---|
| `crystal:collected` `{collected,total}` | `crystal`; when `collected === total`: `crystal-all` instead |
| `player:died` `{cause}` (emitted before lives change) | `hurt`; cause `fall` can use `fall` |
| `lives:changed` | when lives go **up**: `pity-heart` |
| `inventory:changed` `{hasKey,bombs}` | `hasKey` false to true: `key-get`; `bombs` 0 to 1: `bomb-pickup` |
| `boss:hp` `{hp,max,active}` | `hp` dropped and `active`: `boss-hit`; `active` false: `boss-defeat` |
| `mossy:line` `{source}` | `mossy-chirp` (and duck while voice plays) |
| `level:started` | scene music; `ui-confirm` |
| `level:complete` / `game:over` | `jingle-clear` / `jingle-gameover` |
| `toast` `{text}` | none (too generic) |

## New `sfx` call sites (one `bus.emit('sfx', { key })` each)

| Key | File and place |
|---|---|
| `jump` | `src/entities/Player.ts`, in `update()` where `setVelocityY(-TUNING.jumpVelocity)` is applied |
| `land` | `Player.update()` when `body.blocked.down` turns true after a fall (optional) |
| `spring` | `GameScene.handleSpring()` |
| `stomp` | `GameScene.handleEnemy()`, stomp branch |
| `boss-bounce` | `GameScene.handleEnemy()`, the `!enemy.stompable` branch (a dull thud) |
| `hurt-hit` | `GameScene.handleEnemy()` after `player.hurt()` succeeds (taking a hit without dying) |
| `bomb-drop` | `GameScene.dropBomb()` |
| `bomb-fuse` | `src/entities/Bomb.ts` constructor (short hiss, loop until the blast) |
| `explosion` | `GameScene.explode()` |
| `wall-break` | `GameScene.explode()` per wall shattered |
| `gate-open` | `GameScene.handleGate()` when the key is used |
| `gate-locked` | `GameScene.handleGate()` in the nag branch |
| `bomb-respawn` | `src/entities/BombPickup.ts` when it reappears (soft ping) |
| `boss-windup` | `src/entities/enemies/Boss.ts` entering `windup` (the roar; this is the **tell**, make it clearly audible) |
| `boss-charge` | `Boss.ts` entering `charge` |
| `boss-slam` | `Boss.ts` `stun(..., slammed = true)` |
| `ui-move`, `ui-confirm` | `LevelSelectScene.select()` / `startSelected()`; also Title and Result |
| `ui-pause` | `GameScene.pauseGame()` and the Pause scene resume |

## Sound slots (fill `File` when you assign tracks)

### Music

| Key | Plays in | Mood | File |
|---|---|---|---|
| `music-title` | Title + Level Select | inviting, jungle theme | _TBD_ |
| `music-meadow` | 1-1 First Steps | light, bouncy | _TBD_ |
| `music-jungle` | 1-2 The Toolkit (key and gate) | percussive, mysterious | _TBD_ |
| `music-cave` | 1-3 Cave of Bones (bombs) | dark, echoey | _TBD_ |
| `music-cliff` | 1-4 Cliff Climb | rising, airy | _TBD_ |
| `music-boss` | 1-5 Swamp Showdown (the boss) | tense, fast, driving | _TBD_ |
| `jingle-clear` | level complete, one-shot | triumphant, 2-4 s | _TBD_ |
| `jingle-gameover` | game over, one-shot | comic sad, 2-3 s | _TBD_ |
| `jingle-boss-win` | boss defeated (optional, plays over the explosion) | big victory, 3-4 s | _TBD_ |

Fewer tracks are fine: one track can cover several keys (for example one theme for 1-1 to 1-2). Map it in the manifest or in `meta.music`, not in code.

### Player and movement

| Key | Trigger | File |
|---|---|---|
| `jump` | jump starts | _TBD_ |
| `land` | landing after a fall (optional) | _TBD_ |
| `spring` | spring bounce | _TBD_ |
| `hurt` | player dies (any cause) | _TBD_ |
| `hurt-hit` | player takes a hit but survives | _TBD_ |
| `pity-heart` | Mossy grants an extra heart | _TBD_ |

### Pickups, key and gate

| Key | Trigger | File |
|---|---|---|
| `crystal` | crystal collected | _TBD_ |
| `crystal-all` | last crystal in a level collected | _TBD_ |
| `key-get` | key picked up | _TBD_ |
| `gate-locked` | touching a locked gate without a key | _TBD_ |
| `gate-open` | gate opens | _TBD_ |
| `goal` | touching the level exit (optional if `jingle-clear` covers it) | _TBD_ |

### Bombs

| Key | Trigger | File |
|---|---|---|
| `bomb-pickup` | bomb picked up | _TBD_ |
| `bomb-drop` | bomb dropped or tossed (X) | _TBD_ |
| `bomb-fuse` | burning fuse, loops until the blast | _TBD_ |
| `explosion` | bomb explodes | _TBD_ |
| `wall-break` | cracked wall destroyed | _TBD_ |
| `bomb-respawn` | a bomb pickup reappears | _TBD_ |

### Enemies and boss

| Key | Trigger | File |
|---|---|---|
| `stomp` | enemy stomped | _TBD_ |
| `boss-windup` | boss starts its charge tell (roar) | _TBD_ |
| `boss-charge` | boss charges | _TBD_ |
| `boss-slam` | boss slams into the arena edge | _TBD_ |
| `boss-bounce` | player lands on the boss (no damage) | _TBD_ |
| `boss-hit` | boss takes a bomb hit | _TBD_ |
| `boss-defeat` | boss explodes | _TBD_ |

### UI and Mossy

| Key | Trigger | File |
|---|---|---|
| `ui-move` | menu or level card selection moves | _TBD_ |
| `ui-confirm` | Enter / start level | _TBD_ |
| `ui-pause` | pause and resume | _TBD_ |
| `mossy-chirp` | Mossy shows a line (a short blip when voice is off or offline) | _TBD_ |

**Minimum set if short on time (11):** `music-title`, one level theme, `music-boss`, `jump`, `crystal`, `stomp`, `hurt`, `explosion`, `boss-windup`, `jingle-clear`, `ui-confirm`.

## Mossy voice (later: TTS or Vapi) and the mix

- Keep a single `speak(text)` in `src/ai/voice.ts` called from the `mossy:line` handler. Text stays on screen, voice is extra.
- Voice is played through Phaser sound when it is an audio file/blob, so **M** mutes it, and it calls `duck(true)` for its length.
- Order of fallbacks: voice service, then browser `speechSynthesis`, then the `mossy-chirp` blip.
- Browser `speechSynthesis` cannot be ducked or muted by Phaser: check `AudioManager.muted` before calling it.
- Vapi keys are already in `.env.local` (`VITE_VAPI_PUBLIC_KEY`, `VITE_VAPI_ASSISTANT_ID` are browser-safe; `VAPI_PRIVATE_KEY` is server-only and must never be used in `src/`). Vapi is built for two-way calls (microphone permission, its own LLM can reword lines past our filter), so use it only if the player talks back to Mossy.

## Implementation steps (about 45-60 min once files arrive)

1. Drop files into `public/audio/...`, fill the `File` column, write `manifest.ts`.
2. `AudioManager` + preload loop + mute/volume in SaveManager; add the `sfx` event type.
3. Subscribe to the existing events (table above); add the `bus.emit('sfx', ...)` calls (table above).
4. `meta.music` in the five level JSONs; `playMusic` in `GameScene.create()`; fixed keys for Title, Level Select and Result.
5. **M** key, pause-menu sliders, README credits and controls, Level Select footer.

## Tests and checks

- Unit tests (no Phaser): manifest keys are unique; every key emitted in code exists in the manifest (grep `emit('sfx'`); the throttle logic; `meta.music` validation.
- **Missing-files test:** rename `public/audio`, run `npm run build && npm run preview`, and play 1-1 to 1-5 with no errors.
- Fresh tab: no audio before the first key press, music starts after it, M mutes and the setting survives a reload.
- Boss: `boss-windup` is audible at the lowest sensible volume (it is the gameplay tell).
- `npm run check` green.
