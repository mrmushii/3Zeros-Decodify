# Plan v2: unique Mossy lines, fast voice, Vercel deploy

Date: 2026-12-08. Revised after two egm reviews (design, scope).

**Status (built 2026-12-08):** C1, C3, C5 done: one guarded proxy shared by dev and Vercel; C2's firewall rule and the Groq spend limit are dashboard steps for the team; C4/C6 wait for the team's Vercel project. A1-A6 done. **B changed by the team: keep Vapi.** V now cycles off, Groq, Vapi. Vapi opens with a one-hour silence timeout and reconnects on drop. Groq voice is built and waits on the Orpheus terms being accepted. Order: **C (deploy) first** because it is the hard deliverable, then A, then B. Each step ends with `npm run check` green and a commit to `development`.

## Findings

### Why Mossy repeats (measured)

- The current prompt sent 3 times to Groq (`qwen/qwen3.8-27b`) returned "Oh, look who wandered/stumbled in. Try not to trip over your own feet before I get bored." all 3 times. Replies took 0.26-0.44 s, as clean JSON with no reasoning block.
- Code causes, in `src/ai/mossy.ts` and `src/ai/mossyPrompt.ts`:
  1. One cache slot per `trigger:heat`, kept 24 h. `say()` shows the same slot every time.
  2. The prompt never changes: no level, no counts, no history, the same 3 examples.
  3. `temperature: 0.5` and the copied examples make the wording converge.

### Why voice is slow (Vapi assistant config read from the Vapi API, plus `src/ai/voice.ts`)

- The assistant is a full two-way call: Soniox speech-to-text, `gpt-4.1`, voice "Elliot", `firstMessage: "Hello."`. The connection (WebRTC join, mic permission, warm-up) takes several seconds before the first line.
- `silenceTimeoutSeconds` is unset, so Vapi ends the call after silence. Mossy talks rarely, so the call drops. `speak()` then does nothing while the state is `off`, and it only reconnects on the next key press. Lines are lost, and each reconnect costs seconds.
- It bills call minutes for the whole session and asks for a microphone for a one-way feature.
- Voice mute is not wired: `isMuted: () => false` (voice.ts:234).

## C. Deploy to Vercel (first)

The AI only works through the Vite **dev** proxy, so a static Vercel build would always be offline.

| # | Change |
|---|---|
| C1 | `api/llm/[...path].ts` (Node function). It forwards to `AI_PROVIDER_URL` and adds `Authorization: Bearer AI_API_KEY`. It uses the same `/llm/v1/...` URLs, so `src/` is unchanged. `vercel.json` rewrites `/llm/(.*)` to `/api/llm/$1`, builds with `npm run build` and outputs `dist`. |
| C2 | **The endpoint is public, so it spends our Groq quota. Guard it:** <br>• Exact path allowlist: `GET v1/models`, `POST v1/chat/completions`, plus `POST v1/audio/speech` only if B2 ships. Reject `..` and encoded slashes. <br>• Rebuild the body from allowlisted fields only: `messages` (at most 2, each under 2000 characters), `temperature` clamped to 0-1.2, `response_format`. <br>• Force `model` from the server-only `AI_MODEL` and set `max_tokens` to 300. <br>• Never forward client headers or cookies. <br>• Set a Groq spend limit in the Groq console. Add a Vercel Firewall rate rule on `/llm/*` (for example 30 requests a minute per IP). No in-memory counters: they reset on cold starts. |
| C3 | Missing key or provider error: return 503 with a JSON error. `probeAi` then shows offline, and the game still finishes. |
| C4 | Vercel env vars: `AI_API_KEY`, `AI_PROVIDER_URL`, `AI_MODEL` (all server-only) and `VITE_AI_BASE_URL=/llm/v1`. Never `VAPI_PRIVATE_KEY`. |
| C5 | Add `api/` to the secret scan and the typecheck in `scripts/verify-submission.ts` and `tsconfig.json`. |
| C6 | Deploy a Preview from `development`. Check that Mossy shows `AI` and that the network tab shows no key. Then remove `AI_API_KEY`, **redeploy**, and check the badge says `offline` and 1-1 still finishes. Put the key back, promote, and add the URL to the README. |

## A. Unique lines

| # | Change |
|---|---|
| A1 | **Changing facts in the prompt:** level name, deaths and same-cause deaths in this level (in words), crystals collected out of total, seconds into the level, death cause. Facts the snapshot lacks are left out. |
| A2 | **No repeats:** the director keeps the last 8 lines shown (AI and authored). The prompt includes them with "do not reuse these jokes or this wording". |
| A3 | Raise `temperature` to 0.95. Replace the 3 copied examples with one sentence describing Mossy's voice. |
| A4 | **Small pool instead of one slot:** each `trigger:heat:levelId` key holds up to 4 lines, and each line is shown once, then dropped. Keying by level means level-specific lines never show in another level. One request asks for 3 lines (`{"lines": [...]}`) and runs when the pool has under 2. `isLineReply` accepts both shapes. Cache key `decodify.mossy.v2`. |
| A5 | Empty pool: the authored line shows instantly, as today. Offline behaviour is unchanged. |
| A6 | Log the filter reject rate in the console for tuning. Loosen the blocklist only if more than 30% of lines are rejected. |

Cut: the 1.5 s live swap (races with the voice reading the line twice) and the pool prefill (wrong heat). Random angles go in only if lines still feel samey after A1-A3.

Test: a unit test in `tests/unit/mossyDirector.test.ts`, with a fake `requestLine` that echoes the prompt. It checks:
- 6 repeated triggers give 6 different lines;
- the prompt contains the level name and the recent lines.

Live check: die 6 times in 1-2 and note the texts.

## B. Voice

| # | Change |
|---|---|
| B1 | **Default: browser `speechSynthesis`.** The fallback already exists in `voice.ts`, so this only makes it the first choice. A chosen voice with pitch about 1.3 and rate about 1.1 gives Mossy a character voice. It speaks instantly, is free, needs no key and no mic. Wire `isMuted` to `audio.muted` so **M** silences it. |
| B2 | Stretch goal: Groq TTS (`canopylabs/orpheus-v1-english`, about 0.15 s response). **It needs the Groq org admin to accept the model terms** at console.groq.com/playground?model=canopylabs%2Forpheus-v1-english. The proxy path is allowlisted in C2, and audio plays through Phaser so M mutes it. Only after C and A are done. |
| B3 | Remove Vapi (`@vapi-ai/web`, `pickVapiClass`, the `VITE_VAPI_*` variables). This saves 337 KB of bundle, the mic prompt and call billing. V still toggles voice. |

Test: update `tests/unit/voice.test.ts`: speaks through the synth, is silent when muted, V toggles.

## Time

| Step | Estimate |
|---|---|
| C1-C6 | 45 min |
| A1-A6 and test | 40 min |
| B1, B3 | 20 min |
| B2 (stretch) | 30 min |

## Decisions needed from the team

1. Drop Vapi (recommended), or keep it for real two-way talk later.
2. Accept the Groq TTS terms if you want B2.
3. Who owns the Vercel account. The env vars in C4 are set in its dashboard, and the Groq spend limit is set in the Groq console.
