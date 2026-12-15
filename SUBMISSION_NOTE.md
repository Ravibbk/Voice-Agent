# Submission Note — Munim (Hinglish Voice Ledger)

1. **Who it is for and why**
   Munim is built for small Indian shopkeepers (kirana stores, tea stalls, tailors, hostel canteens) who manage daily credit (*udhaar*) and cash repayments while their hands are occupied packing goods or handling cash. Voice removes the typing and literacy barrier of standard ledger apps and naturally supports Hindi-English code-switching ("Ramesh ne dedh sau ka saaman liya").

2. **What broke and what I did**
   - **Devanagari word boundaries**: JavaScript `\b` regexes silently failed on Devanagari characters (`लिया`, `दिए`, `बाकी`), breaking Hindi balance/entry classification in the fallback parser. Fixed by replacing `\b` with Unicode-aware lookahead/lookbehind boundaries.
   - **False-positive `"Haan"` customer match**: A test customer named `"Haan"` matched `"Mohan Tailor"` because `"moHAN"` contained `"han"` as a substring. Fixed `scoreCandidate` to match whole phonetic tokens rather than arbitrary substrings.
   - **Undo idempotency bug**: Undoing a specific entry by ID after it had already been voided returned `NOTHING_TO_UNDO` instead of `ALREADY_UNDONE` because `listEntries` filtered out voided rows. Fixed to inspect voided status when targeting a specific `entryId`.
   - **Render free-tier cold starts & speaker echo**: Documented and mitigated via a `"Munim ko jagaa rahe hain..."` warm-up retry screen, browser `echoCancellation`, and a mute-while-speaking toggle. (Full log in `FAILURES.md`.)

3. **What the other person said or did**
   `[TODO: me — fill in exact quote and behavior from REAL_USER_TEST.md after someone else tries the live URL]`

4. **What I would build next in one week**
   - Offline IndexedDB write queue with automatic idempotent sync for shops with patchy 3G/4G.
   - Upstash Redis rate limiting and a `pg_cron` job for 30-day `conversation_events` cleanup.
   - Push-to-talk option alongside open-mic VAD for ultra-noisy roadside stalls, plus real field audio testing with 5 kirana owners.

5. **Tools and AI systems used**
   - **Coding / Agentic IDE**: Antigravity (Gemini) for architecture, code generation, test authoring, and browser/Playwright verification.
   - **Voice AI**: Google Gemini Live API (`@google/genai`, `gemini-3.1-flash-live-preview` via `v1alpha` ephemeral tokens) + `gemini-2.5-flash` text fallback.
   - **Infra & Data**: Next.js 16 (App Router, TypeScript), Tailwind CSS, Supabase Postgres + Auth + RLS, Render Web Service (Singapore), Vitest, and Playwright.

