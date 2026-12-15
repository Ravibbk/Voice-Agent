# Observed Failures, Root Causes & Fixes — Munim

This file records real bugs, environment constraints, and failure modes observed while building and testing Munim.

---

## 1. Devanagari Word-Boundary Regex Failure (`\b`)
- **What happened**: In the Hinglish evaluation (`npm run eval`), Devanagari utterances like `"सुनीता ने १५० का सामान लिया"` (`E09`), `"मोहन ने ढाई सौ रुपये दिए"` (`E10`), and `"मोहन का कितना बाकी है?"` (`E38`) failed intent classification (`clarify_type` / `out_of_scope` instead of `propose_credit` / `propose_payment` / `get_balance`).
- **Root cause**: JavaScript's `\b` word boundary only matches transitions between ASCII `[a-zA-Z0-9_]` and non-word characters. Devanagari Unicode characters are treated as non-word characters by `\b`, so `\b(लिया|दिए|बाकी)\b` never matched.
- **Fix**: Replaced `\b` around Hindi/Devanagari tokens in `src/app/api/voice/text-fallback/route.ts` and `src/lib/eval/eval-runner.ts` with space/start/end boundary assertions `(?:^|\s)...(?=\s|$|[?।])`.

## 2. False-Positive Disambiguation for Customer Named `"Haan"`
- **What happened**: Edge-case test `E31` (`"Haan ne 100 ka saaman liya"`) triggered `NEEDS_DISAMBIGUATION` between `"Haan"` and `"Mohan Tailor"`.
- **Root cause**: `scoreCandidate` in `src/lib/domain/customer-matcher.ts` checked `fullWithNote.includes(token)`. Because `"mohan"` contains `"han"` as a substring, `"Mohan Tailor"` scored `0.97` against query `"Haan"` (`1.0`), falling within the `0.08` ambiguity window.
- **Fix**: Updated `scoreCandidate` to check whole tokenized words (`fullTokens.has(t)` with `qTokens.length >= 2`) instead of substring `.includes()`. Customer resolution accuracy on the 44-case eval moved from `84.6%` to `100.0%`.

## 3. Specific-Entry Undo Returned `NOTHING_TO_UNDO` on Repeat Tap
- **What happened**: `tests/unit/ledger-service.test.ts` failed on double-undo of a specific entry ID: `undoLastEntry` returned `NOTHING_TO_UNDO` instead of `ALREADY_UNDONE`.
- **Root cause**: `undoLastEntry` queried `listEntries(shopId, false)` (which excludes voided rows), so a previously voided entry ID was invisible.
- **Fix**: Passed `includeVoided = Boolean(specificEntryId)` and explicitly checked `target.voidedAt !== null` to return `ALREADY_UNDONE` idempotently.

## 4. `next/font/google` Offline Build Failure
- **What happened**: `next build` failed when building without outbound internet to `fonts.googleapis.com` for `Noto Sans Devanagari` and `Plus Jakarta Sans`.
- **Root cause**: `next/font/google` fetches font stylesheets from Google Fonts at build time.
- **Fix**: Bundled `@fontsource/noto-sans-devanagari` and `@fontsource/plus-jakarta-sans` directly in the app (`src/app/layout.tsx`) so Devanagari rendering works reliably offline and in restricted build environments.

## 5. `next start` Production Guard Blocking Local Playwright Preview
- **What happened**: Running `npm run start` locally without Supabase keys caused `/api/ledger` to return HTTP 503 (`Supabase environment variables are required in production`), leaving Playwright stuck on the `"Munim ko jagaa rahe hain..."` warm-up screen.
- **Root cause**: `next start` sets `NODE_ENV=production`, triggering the strict Supabase production guard.
- **Fix**: Added an explicit opt-in `ALLOW_LOCAL_EPHEMERAL_STORE=true` flag used **only** inside `playwright.config.ts` (`webServer.env`), never in `render.yaml`. When active, the UI displays a clear warning banner that Postgres is not connected.

## 6. 360px Header Truncation & Double-Plus Icon
- **What happened**: Visual inspection of `docs/screenshots/mobile-voice-confirm.png` at 360px mobile width showed `"मुनी..."` truncated in the header, `"लॉगिन करें"` wrapping onto two lines, and `"+ + हाथ से लिखें"` showing two `+` symbols.
- **Root cause**: Long header title + missing `whitespace-nowrap` on the login button, and `Plus` icon paired with a string containing `+ `.
- **Fix**: Shortened the mobile title to `"मुनीम"`, added `shrink-0 whitespace-nowrap`, and removed the redundant `+ ` prefix in `src/lib/i18n/strings.ts`.

## 7. Render Free-Tier Cold Starts (Expected Operational Behaviour)
- **What happens**: Render Free web services spin down after 15 minutes of inactivity; the first request takes ~20–50 seconds to cold-start.
- **Mitigation**: `MunimApp.tsx` detects failed/slow `/api/health` + `/api/ledger` startup and shows `"Munim ko jagaa rahe hain..."` with automatic 3-second retries. `README.md` documents how to configure a free external uptime ping (UptimeRobot / cron-job.org hitting `/api/health` every 10 minutes).

## 8. Speaker Echo & Noisy Kirana Environments
- **What happens**: On speakerphone Android devices, the 24 kHz model voice output can bleed back into the phone mic and trigger false barge-ins or self-hearing.
- **Mitigation**: Enabled WebRTC `echoCancellation`, `noiseSuppression`, and `autoGainControl`, plus a default-on `Speaker echo rokein` (`muteWhileSpeaking`) toggle with a 280ms post-playback tail and an explicit earphone/volume hint in the UI. Real-world noisy-shop testing with a physical Android phone is tracked in `REAL_USER_TEST.md`.

## 9. Remaining Eval Observations (Honest Reporting)
- On the 44-case Hinglish text eval (`REPORT.md`), **Amount Accuracy = 100%**, **Customer Resolution = 100%**, and **Intent Accuracy = 79.5% (35/44)**.
- All 9 mismatches (`E05, E07, E10, E11, E13, E15, E33, E39, E44`) occurred because the test payment utterances exceeded the seed customers' pending balances (e.g., Mohan owes ₹125 and the utterance said `"Mohan ne saadhe teen sau diye"`), triggering our real `overpayment_warning` guard (`"advance hai ya galti?"`) instead of silent `propose_payment`.

## 10. Live Integration Findings (Supabase PostgREST Grants & Text Fallback Latency)
- **Supabase `42501 permission denied`**: Connecting via `sb_publishable_...` / `service_role` failed initially until explicit `GRANT` statements were added to `supabase/migrations/0001_init.sql` for `authenticated` and `service_role`.
- **`gemini-2.5-flash` thinking latency**: Text fallback tool calls initially exceeded Playwright's 5s timeout due to default thinking tokens; setting `thinkingConfig: { thinkingBudget: 0 }` and a 4.5s `AbortController` timeout fallback in `src/app/api/voice/text-fallback/route.ts` resolved the delay.
