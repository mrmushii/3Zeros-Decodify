# Decodify — rules for AI assistants working in this repo

This is a hackathon entry. Full rules: `docs/RULES.md`. Final checklist: `docs/SUBMISSION_CHECKLIST.md`.

Never do these:
- Rename the game. "Decodify" must stay in `package.json` `name`, `index.html` `<title>`, the first `#` heading of `README.md`, and `DECODIFY` in `src/scenes/BootScene.ts`.
- Remove or break the U shortcut in `src/scenes/LevelSelectScene.ts` (`save.unlockAll(...)`).
- Put API keys anywhere in `src/`, or commit `.env.local`, `.env`, `node_modules/` or `dist/`.
- Make gameplay wait on an AI/network call. Every AI call needs a fallback (cached lines, presets, templates); the game must work with no `.env.local`.
- Add a level only via `registerLevel()`: playable levels must be in `WORLDS` in `src/levels/worlds.ts` so U unlocks them.
- Copy `Bouncer`/`Gem` from `docs/CHALLENGES.md` unchanged as the only custom mechanic.

Always:
- Run `npm run validate` after editing level JSON; keep `npm run check` green (exit 0) after each feature.
- Validate AI-generated levels with `validateLevel()` before `registerLevel()`.
- Record new controls, levels, mechanics and asset credits in `README.md` as you add them.
- Only use self-made or open-licensed assets, and credit them in `README.md`.
