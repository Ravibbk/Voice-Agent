# Submission Note — Munim (Voice Ledger for Shopkeepers)

- **Live Link (Try Without Login)**: `[TODO: me — paste your live https://...onrender.com URL here]`
- **GitHub Repo**: `[TODO: me — paste your GitHub repo URL here]`

### 1. Who it is for and why I picked this use case
Munim is built for small Indian shopkeepers—kirana stores, tea stalls, and tailors—who track daily credit (*udhaar*) and cash payments while their hands are busy packing goods or handling cash. Typing English names and numbers on a phone keyboard slows them down, while speaking mixed Hindi and English (*"Ramesh ne dedh sau ka saaman liya"*) is natural. Munim turns speech into a confirmed ledger entry, answers balance and daily summary questions, and drafts polite `wa.me` WhatsApp reminders that the owner sends manually.

### 2. What broke, and what I did about it
- **Devanagari word boundaries failed in regexes**: JavaScript's `\b` only works on ASCII letters, so Hindi phrases like `"मोहन ने ढाई सौ रुपये दिए"` failed intent matching. Replaced `\b` with Unicode space/punctuation boundary assertions.
- **Customer named `"Haan"` collided with `"Mohan"`**: Substring `.includes()` matched `"han"` inside `"moHAN"`, triggering false disambiguation. Switched customer matching to whole phonetic tokens.
- **Fake-confirmation guard loophole caught during audit**: `ConfirmEntryArgsSchema` originally defaulted `source` to `"tap"`, which would let an omitted argument bypass transcript verification. Changed the default to `"voice_transcript"` and forced the voice client to validate only real user speech observed *after* the proposal was created.
- **Supabase PostgREST `42501 permission denied`**: Newer Supabase projects did not auto-grant table privileges to `authenticated` / `service_role` on custom SQL tables. Added explicit `GRANT` statements to [0001_init.sql](supabase/migrations/0001_init.sql) and verified Row Level Security isolation with `scripts/test-rls.ts`.
- **Render free-tier sleep & speaker echo**: Added a `"Munim ko jagaa rahe hain..."` auto-retry warm-up screen for cold starts and enabled `echoCancellation` plus a default-on *"Speaker echo rokein"* mute-while-speaking guard.

*(More details in [FAILURES.md](FAILURES.md).)*

### 3. What the other person said or did when they tried it
`[TODO: me — Have one other person try your live Render URL on their phone (without coaching), and write 2–3 honest lines on what they did, where they hesitated, and an exact quote from them.]`

### 4. What I would build next if I had one more week
- Offline IndexedDB write queue with idempotency keys so entries still save during patchy 3G/4G drops and sync automatically.
- Upstash Redis rate limiting and a scheduled `pg_cron` cleanup job for 30-day transcript expiry.
- Push-to-talk option alongside open-mic VAD after field-testing in 4–5 noisy roadside shops.

### 5. Tools and AI systems used
- **AI Coding Assistant**: Antigravity (Gemini) for planning, implementation, tests, and browser UI verification.
- **Voice & Text AI**: Google Gemini Live API (`@google/genai`, `gemini-3.1-flash-live-preview` with `v1alpha` ephemeral tokens) and `gemini-2.5-flash` for text fallback.
- **Stack**: Next.js 16 (App Router, TypeScript), Tailwind CSS, Supabase (Postgres, Auth, RLS), Render (Singapore), Vitest, and Playwright.
