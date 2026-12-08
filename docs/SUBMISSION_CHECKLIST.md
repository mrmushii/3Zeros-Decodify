# Decodify Submission Checklist (last 45 minutes)

Tick every box before the deadline.

- [ ] **Name kept:** "Decodify" on the Title screen, browser tab (`index.html` `<title>`), `package.json` `name`, and the first heading of `README.md`.
- [ ] **Check gate:** `npm run check` exits `0` (Windows: `npm.cmd run check`).
- [ ] **Full playthrough in a fresh tab:** Level 1 → final level; test jumps, checkpoints, restart (R) and pause (Esc/P, Q).
- [ ] **Judge shortcut:** U on Level Select unlocks **every** added level (each one is in `WORLDS` in `src/levels/worlds.ts`).
- [ ] **Clean repo:** no keys in `src/`; `git status` shows no `.env.local`, `node_modules/` or `dist/`.
- [ ] **Offline AI (if Track E):** stop the AI server / remove `.env.local`, reload, play: no crash, hang or softlock.
- [ ] **README.md updated:** added levels, custom mechanics, new controls, asset credits (with licenses), offline AI behavior.
- [ ] **Video 2–5 min**, with voiceover or captions, link permissions open:
  - 0:00–2:00 gameplay of new levels and mechanics
  - 2:00–3:30 key TypeScript files, entities, level data, tests
  - 3:30–4:30 AI live, then disconnect to show the fallback (if Track E)
  - 4:30–5:00 what makes the entry distinct
- [ ] **Optional:** live static build on Vercel, Netlify or GitHub Pages.
