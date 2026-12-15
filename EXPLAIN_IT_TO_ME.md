# Explain It To Me — Plain Guide + 5 Live Exercises

If you are walking someone through this repo on a call or screen share, here is what every piece does in plain words, followed by 5 quick edits you can make live.

---

## 1. Where Everything Lives

- **Understanding Hinglish Numbers & Names (`src/lib/domain/`)**:
  - `hinglish-numbers.ts` — Turns spoken phrases like `"dedh sau"`, `"paune teen sau"`, `"do hazaar paanch sau"`, `"१५०"`, or self-corrections like `"150 nahi 300"` into exact rupees and paise.
  - `customer-matcher.ts` — Matches `"Rameshh"` or `"रमेश"` to `"Ramesh"`, asks `"Kaun se Ramesh — Gali wala ya Dukaan wala?"` when two customers share a name, and asks `"Naya customer hai? Jod doon?"` for new people.
  - `confirmation-guard.ts` — Stops the AI from saving anything by itself. Checks that you either tapped `Haan` or actually said `"haan"` / `"theek hai"` *after* the proposal without saying `"nahi"`.
  - `schemas.ts` & `safety.ts` — `zod` input validation, IST (`Asia/Kolkata`) day boundaries, prompt-injection stripping, phone redaction in logs, and polite `wa.me` WhatsApp reminder links with `"STOP"` opt-out.

- **Saving to Postgres Safely (`src/lib/db/` & `supabase/`)**:
  - `supabase/migrations/0001_init.sql` & `seed.sql` — Creates `shops`, `customers`, `entries`, `proposals`, `entry_events`, and `conversation_events` with Row Level Security (`shop_id`) so Shop A can never read Shop B.
  - `ledger-service.ts` — Runs all 8 Munim actions (`proposeEntry`, `confirmEntry`, `cancelEntry`, `undoLastEntry`, `getBalance`, `listPending`, `dailySummary`, `draftReminder`), plus duplicate (2-min) and overpayment warnings.
  - `store.ts` & `shop-context.ts` — Connects to Supabase Postgres (or local in-memory preview in dev when keys aren't set yet, with an honest banner).

- **Voice & Audio (`src/lib/voice/` & `public/worklets/`)**:
  - `prompts.ts` & `PROMPTS/v1_munim_system_prompt.md` — Munim-ji's personality and 8 tool definitions.
  - `public/worklets/pcm-capture-processor.js` — Captures mic audio in a background thread and downsamples it to 16 kHz mono PCM.
  - `audio-player.ts` — Plays 24 kHz PCM voice replies smoothly and stops instantly on barge-in.
  - `gemini-live-provider.ts` — Connects to Gemini Live via ephemeral token, handles reconnects/`GoAway`, >8s silence, tab backgrounding, echo protection, and latency tracking.

- **API Routes (`src/app/api/`)**:
  - `/api/health`, `/api/live-token`, `/api/tools/[tool]`, `/api/ledger`, `/api/customers/[id]`, `/api/demo`, `/api/privacy`, `/api/voice/text-fallback`, `/api/voice/events`, `/api/eval`.

- **UI & Evaluation (`src/components/` & `src/app/eval/`)**:
  - `MunimApp.tsx` — The 360px mobile screen: warm-up screen, centered Mic button, confirmation card, WhatsApp card, Ledger tab, Undo toast, and text/manual fallbacks.
  - `src/app/eval/page.tsx` & `scripts/run-eval.ts` — Runs the 44-utterance Hinglish evaluation and writes `REPORT.md`.

---

## 2. Five Quick "Change This Live" Screen-Share Exercises

1. **Add a new Hinglish number phrase (e.g., `"chauthai sau"` -> 25 or `"adhai sau"` -> 250)**
   - Open `src/lib/domain/hinglish-numbers.ts`.
   - Add `"adhai"` next to `"dhai"` in `FRACTION_PREFIXES` and `evaluateNumberTokens`.
   - Run `npm test` to prove it works in 2 seconds.

2. **Change what Munim says when reading back an entry**
   - Open `src/lib/db/ledger-service.ts` and find `let spokenHint =` inside `proposeEntry`.
   - Change `` `${displayName}, ${amountLabel} ${typeLabel}, theek hai?` `` to `` `${displayName} ke khate mein ${amountLabel} ${typeLabel} likh doon?` ``.
   - Type a test phrase in the app and see the updated read-back immediately.

3. **Change the high-amount tap-only limit (default ₹5,000)**
   - Change `TAP_CONFIRM_THRESHOLD_INR=2000` in `.env.local` (or the default in `getTapThresholdPaise()` in `src/lib/db/ledger-service.ts`).
   - Try proposing ₹2,500 and show the red *"Badi rakam: Haan button dabana zaroori hai"* guard.

4. **Add a new confirmation word (like `"bilkul sahi"`)**
   - Open `src/lib/domain/confirmation-guard.ts`.
   - Add `"bilkul sahi"` to `AFFIRMATIVE_PHRASES`.
   - Add a quick assertion in `tests/unit/confirmation-guard.test.ts` and run `npm test`.

5. **Tweak the WhatsApp reminder message**
   - Open `src/lib/domain/safety.ts` -> `buildPoliteWhatsAppReminder`.
   - Adjust the polite Hinglish wording while keeping the `"STOP"` opt-out line at the end.
