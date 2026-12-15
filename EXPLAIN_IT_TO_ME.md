# Explain It To Me — Munim Codebase Walkthrough & Live Exercises

Plain-language tour of every file in Munim, plus 5 quick live-edit exercises for a screen share.

---

## 1. File-by-File Map

### Core Domain Logic (`src/lib/domain/`)
- **`hinglish-numbers.ts`**: Pure TypeScript number parser. Normalizes Devanagari digits (`१५०` -> `150`), converts Hindi idioms (`dedh sau` -> 150, `dhai sau` -> 250, `sawa` -> +0.25, `saadhe` -> +0.5, `paune` -> -0.25), handles mid-sentence corrections (`"150 nahi 300"` -> 300), and returns integer `paise`.
- **`customer-matcher.ts`**: Transliterates Devanagari names to phonetic Roman form, collapses spelling variants (`Rameshh` / `रमेश`), detects ambiguity when two customers share a first name (`Gali wala` vs `Dukaan wala`), and asks `"Naya customer hai? Jod doon?"` when missing.
- **`confirmation-guard.ts`**: The fake-confirmation security gate. Rejects confirmations unless the user tapped `Haan` OR spoke a verified affirmative with zero negation words. Also enforces tap-only confirmation above `TAP_CONFIRM_THRESHOLD_INR` and 60-second proposal expiry.
- **`schemas.ts`**: `zod` validation schemas for every tool and API route, plus UTC <-> IST (`Asia/Kolkata`) date boundary helpers.
- **`safety.ts`**: Strips prompt-injection phrases from notes, redacts phone numbers in logs, refuses threatening WhatsApp reminders, and generates polite `wa.me` links with opt-out wording.

### Database & Business Rules (`src/lib/db/` & `supabase/`)
- **`supabase/migrations/0001_init.sql`**: Postgres schema for `shops`, `customers`, `entries`, `proposals`, `entry_events`, `conversation_events`, constraints, indexes, and strict `shop_id` Row Level Security (RLS) policies.
- **`supabase/seed.sql`**: Demo Kirana shop seed data (two Rameshs, Sunita, Mohan, and `"Haan"` edge-case customer).
- **`src/lib/db/store.ts`**: `LedgerStore` interface with `SupabaseLedgerStore` (Postgres) and `LocalEphemeralStore` (local dev preview only when Supabase env vars are missing).
- **`src/lib/db/ledger-service.ts`**: Implements all 8 Munim tools (`proposeEntry`, `confirmEntry`, `cancelEntry`, `undoLastEntry`, `getBalance`, `listPending`, `dailySummary`, `draftReminder`) with duplicate-entry and overpayment warnings.
- **`src/lib/auth/shop-context.ts`**: Resolves the signed-in user's shop via Supabase Auth cookies, or scopes Demo Mode to the isolated demo shop.

### Voice Engine (`src/lib/voice/` & `public/worklets/`)
- **`src/lib/voice/prompts.ts`** (+ **`PROMPTS/v1_munim_system_prompt.md`**): System prompt and 8 function declarations.
- **`public/worklets/pcm-capture-processor.js`**: Browser `AudioWorklet` downsampling mic input to 16 kHz mono Int16 PCM off the main thread.
- **`src/lib/voice/audio-player.ts`**: 24 kHz PCM jitter-buffered playback queue with immediate barge-in `interrupt()`.
- **`src/lib/voice/gemini-live-provider.ts`**: Connects directly to Gemini Live API via `@google/genai` using ephemeral tokens, handles `GoAway` reconnection with `sessionResumption`, silence prompts (>8s), echo mute-while-speaking, and p50/p95 latency tracking.

### API Routes (`src/app/api/`)
- **`/api/health`**: Checks app liveness and Supabase Postgres connectivity.
- **`/api/live-token`**: Rate-limited ephemeral token minter (`ai.authTokens.create` on `v1alpha`, `VOICE_KILL_SWITCH` support).
- **`/api/tools/[tool]`**: Executes validated tools inside the user's server session.
- **`/api/ledger`**, **`/api/customers/[id]`**, **`/api/demo`**, **`/api/privacy`**, **`/api/voice/text-fallback`**, **`/api/voice/events`**.

### UI & Eval (`src/components/`, `src/app/eval/`)
- **`src/components/MunimApp.tsx`**: Mobile-first 360px workspace (warm-up screen, centered mic button, confirmation card, WhatsApp card, ledger tab, undo toast, text/manual fallbacks).
- **`src/app/eval/page.tsx`** & **`scripts/run-eval.ts`**: 44-case Hinglish eval runner generating `REPORT.md`.

---

## 2. Five "Change This Live" Screen-Share Exercises

1. **Add a new Hinglish number phrase (e.g., `"adhai sau"` -> 250 or `"chauthai"` -> 0.25)**
   - Open `src/lib/domain/hinglish-numbers.ts`.
   - Add `"adhai"` alongside `"dhai"` in `FRACTION_PREFIXES` and inside `evaluateNumberTokens`.
   - Run `npm test` (`tests/unit/hinglish-numbers.test.ts`) to verify in 2 seconds.

2. **Change the read-back confirmation sentence**
   - Open `src/lib/db/ledger-service.ts` (search for `spokenHint =` in `proposeEntry`).
   - Change `` `${displayName}, ${amountLabel} ${typeLabel}, theek hai?` `` to `` `${displayName} ke naam ${amountLabel} ${typeLabel} likh doon?` ``.
   - Test live in the text fallback input or voice session.

3. **Lower or raise the tap-required safety threshold (default ₹5,000)**
   - Update `TAP_CONFIRM_THRESHOLD_INR=2000` in `.env.local` (or `render.yaml`) — or edit the default in `getTapThresholdPaise()` in `src/lib/db/ledger-service.ts`.
   - Propose `₹2500` and watch the card enforce tap-only confirmation.

4. **Add a new affirmative phrase (e.g., `"bilkul sahi"`) to the confirmation guard**
   - Open `src/lib/domain/confirmation-guard.ts`.
   - Add `"bilkul sahi"` to `AFFIRMATIVE_PHRASES`.
   - Add a unit test in `tests/unit/confirmation-guard.test.ts` and run `npm test`.

5. **Customize the polite WhatsApp reminder wording**
   - Open `src/lib/domain/safety.ts` -> `buildPoliteWhatsAppReminder`.
   - Edit the template string while keeping the `"STOP"` opt-out suffix intact.

