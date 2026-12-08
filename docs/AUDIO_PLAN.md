# Decodify audio plan (separate work package, added after core gameplay)

Status: **waiting for the soundtrack files.** Fill the `File` column below as tracks are assigned.
Feeds R5 (polish) and the 20% Craft and Polish score. Starter guide: `docs/CHALLENGES.md` Challenge 11, `docs/EXTENDING.md` §8.

## Facts about the starter

- The game is **silent today**: no audio files, no loader, no mute. (The problem statement mentions a "sound synth"; the code has none.)
- Rule from the starter: **the game must still boot, play and finish if every audio file is missing.**
- Browsers block audio until the first key press or click.

## Rules for the files we receive

1. **License:** free for commercial use; record the source, author and license of each file in `README.md` → Asset credits (R6).
2. **Format:** `.ogg` plus an `.mp3` copy for Safari. SFX may be `.wav` if under 50 KB.
3. **Size:** SFX < 1 s and < 50 KB each; music loops 30–90 s, mono or 96–128 kbps, < 1.5 MB each. Total audio < 8 MB.
4. **Loops:** music must loop without a click (trim silence at both ends).
5. **Loudness:** normalize everything to roughly the same level before import, so code volumes stay simple.
6. **Names:** lowercase-kebab, matching the `Key` column: `public/audio/sfx/<key>.ogg`, `public/audio/music/<key>.ogg`.

## Architecture (one owner for sound)

| File | Role |
|---|---|
| `src/audio/manifest.ts` | The table below as data: `{ key, kind: 'sfx'|'music', files: [...], volume }`. The **only** place file names live. |
| `src/audio/AudioManager.ts` | `playSfx(key)`, `playMusic(key)` (crossfade 400 ms, no restart if already playing), `stopMusic()`, `duck(on)`, mute and volume. Every call is a no-op if the key did not load. |
| `src/scenes/BootScene.ts` (`PreloadScene`) | Loads every manifest entry; load errors are logged, never thrown. |
| `src/systems/SaveManager.ts` | Persists `muted`, `musicVolume`, `sfxVolume`. |
| Event sites | Prefer **EventBus listeners** inside AudioManager (`coins:changed`, `level:complete`, …) over sprinkling calls through entities. Direct calls only where no event exists (jump, land). |

Controls: **M** mute toggle (all scenes); Pause menu: music and SFX volume. Documented in README and the Level Select footer.

Rules for AudioManager:
- Throttle each SFX key (e.g. coin max one every 50 ms) to avoid stacking.
- Small random pitch variation (±5%) on jump, coin and stomp so repeats don't grate.
- Duck music to 40% while Mossy's voice line plays (TTS, Vapi or speechSynthesis), restore after.
- Unlock on the first key press (`this.sound.unlock()`), then start the scene's music.

## Sound slots (fill `File` when you assign tracks)

### Music

| Key | Plays in | Mood | File |
|---|---|---|---|
| `music-title` | Title + Level Select | inviting, jungle theme | _TBD_ |
| `music-meadow` | 1-1 Sunny Meadow | light, bouncy | _TBD_ |
| `music-jungle` | 1-2 Deep Jungle | percussive, mysterious | _TBD_ |
| `music-cliff` | 1-3 Cliff Climb | rising, airy | _TBD_ |
| `music-cave` | 1-4 Cave of Bones | dark, echoey | _TBD_ |
| `music-boss` | 1-5 Swamp Showdown (boss) | tense, fast | _TBD_ |
| `music-dream` | Dream Ruins (stretch) | dreamy | _TBD_ |
| `jingle-clear` | Result screen, level complete (one-shot) | triumphant, 2–4 s | _TBD_ |
| `jingle-gameover` | Game over (one-shot) | comic sad, 2–3 s | _TBD_ |

Fewer tracks are fine: one track can cover several keys (e.g. one level theme for 1-1 to 1-3). Map it in the manifest, not in code.

### Player and movement

| Key | Trigger | File |
|---|---|---|
| `jump` | jump starts | _TBD_ |
| `land` | landing after a fall (optional) | _TBD_ |
| `spring` | spring bounce | _TBD_ |
| `hurt` | player dies (any cause) | _TBD_ |
| `respawn` | level restart after death | _TBD_ |

### Pickups and world

| Key | Trigger | File |
|---|---|---|
| `crystal` | crystal (coin) collected | _TBD_ |
| `crystal-all` | last crystal in a level collected | _TBD_ |
| `key-get` | key picked up | _TBD_ |
| `gate-open` | locked gate opens | _TBD_ |
| `bomb-pickup` | bomb picked up | _TBD_ |
| `bomb-fuse` | bomb dropped (short hiss, loops until boom) | _TBD_ |
| `explosion` | bomb explodes | _TBD_ |
| `wall-break` | cracked wall destroyed | _TBD_ |
| `goal` | touching the level exit | _TBD_ |

### Enemies and boss

| Key | Trigger | File |
|---|---|---|
| `stomp` | enemy stomped | _TBD_ |
| `skeleton-rebuild` | skeleton reassembles | _TBD_ |
| `boss-roar` | boss wind-up tell | _TBD_ |
| `boss-hit` | boss takes bomb damage | _TBD_ |
| `boss-defeat` | boss explodes | _TBD_ |

### UI and Mossy

| Key | Trigger | File |
|---|---|---|
| `ui-move` | menu / level card selection moves | _TBD_ |
| `ui-confirm` | Enter / start level | _TBD_ |
| `ui-pause` | pause and resume | _TBD_ |
| `mossy-chirp` | Mossy shows a line (a short "blip" when voice is off or offline) | _TBD_ |
| `boon` | Mossy grants a boon | _TBD_ |

**Minimum set if short on time:** `music-title`, one level theme, `jump`, `crystal`, `stomp`, `hurt`, `explosion`, `jingle-clear`, `ui-confirm`.

## Implementation steps (about 45–60 min once files arrive)

1. Drop files into `public/audio/…`, fill the `File` column, write `manifest.ts`.
2. `AudioManager` + preload loop + mute/volume in SaveManager.
3. Hook EventBus events; add the few direct calls (jump, bomb, boss).
4. Per-scene music via `playMusic(levelMusicKey)`: add an optional `music` field to the level's theme in `src/config/theme.ts`, so levels don't hard-code track names.
5. Mute key, pause-menu sliders, README credits and controls.

## Tests and checks

- Unit tests (no Phaser): manifest keys are unique; every key used in code exists in the manifest; throttle logic.
- **Missing-files test:** rename `public/audio`, run `npm run build && npm run preview`, and play 1-1 → end with no errors.
- Fresh tab: no audio before the first key press, music starts after it, M mutes and the setting survives a reload.
- `npm run check` green.
