# Munim — Hinglish Voice Ledger for Small Shopkeepers

**Munim** (*मुनीम*) is a mobile-first Hinglish voice ledger PWA built for Indian kirana stores, tea stalls, tailors, and small businesses. While working with busy hands, the shopkeeper simply speaks:

> *"Ramesh ne dedh sau ka saaman liya, udhaar"*

Munim resolves the customer (disambiguating `"Gali wala"` vs `"Dukaan wala"`), parses Indian fractional amounts (`dedh sau` = ₹150, `saadhe teen sau` = ₹350, `paune teen sau` = ₹275), reads back for explicit confirmation, saves to Postgres, answers balance & daily summary questions, and drafts polite `wa.me` WhatsApp reminders that the owner sends manually.

---

## Why Voice?
1. **Hands are busy**: Kirana owners weigh grain, pack goods, and handle cash simultaneously—opening a form and typing `"150"` breaks flow.
2. **Typing & language barrier**: Standard accounting apps expect English keyboards and exact spelling; shopkeepers naturally speak mixed Hindi-English (`"Sunita ne dhai sau diye"`).
3. **Human-in-the-loop trust**: Money mistakes break trust. Munim **never** writes to the ledger without reading back and receiving an explicit `Haan` (tap or verified voice affirmative).

---

## Architecture

```text
+-------------------------------------------------------------------+
|  Mobile Browser / PWA (Next.js App Router + Tailwind, 360px+)     |
|  - AudioWorklet (16kHz mono PCM) + 24kHz Jitter-Buffer Playback   |
|  - Confirmation Card (Haan/Nahi), Ledger, WhatsApp wa.me Drafts   |
|  - Text & Manual Tap Fallbacks                                    |
+---------------------+-------------------------------+-------------+
                      | WebSocket (Ephemeral Token)   | HTTPS REST
                      v                               v
+----------------------------------+    +---------------------------+
| Gemini Live API (v1alpha)        |    | Next.js Server Routes     |
| - gemini-3.1-flash-live-preview  |    | - /api/live-token (mint)  |
| - Native audio + tool calling    |    | - /api/tools/* (zod +     |
+----------------------------------+    |   Hinglish parser +       |
                                        |   fake-confirm guard)     |
                                        | - /api/ledger, /api/health|
                                        +-------------+-------------+
                                                      | RLS (shop_id)
                                                      v
                                        +---------------------------+
                                        | Supabase Postgres + Auth  |
                                        | - shops, customers,       |
                                        |   entries, proposals,     |
                                        |   entry_events,           |
                                        |   conversation_events     |
                                        +---------------------------+
```

---

## 60-Second Quickstart (Local Development)

1. **Install dependencies** (Node `22.13.1` pinned in `.node-version`):
   ```bash
   npm install
   ```
2. **Configure environment**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
3. **Apply Supabase SQL migrations & seed data**:
   Run `supabase/migrations/0001_init.sql` and `supabase/seed.sql` in the Supabase SQL Editor (or via `supabase db push`).
4. **Run locally**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
5. **Run tests & evaluation**:
   ```bash
   npm test          # Vitest unit & safety suite
   npm run eval      # 44-case Hinglish eval -> writes REPORT.md
   npm run typecheck # TypeScript check
   npm run lint      # ESLint check
   npm run test:e2e  # Playwright 360px + desktop + fake-mic WAV AudioWorklet test
   ```

---

## Screenshots (Local Playwright Capture)

| Mobile Voice + Confirmation (360px) | Mobile Ledger Tab (360px) | Desktop Workspace |
|---|---|---|
| ![Mobile Voice](docs/screenshots/mobile-voice-confirm.png) | ![Mobile Ledger](docs/screenshots/mobile-ledger.png) | ![Desktop Voice](docs/screenshots/desktop-voice-confirm.png) |

---

## Deploying to Render (`render.yaml` Blueprint)

1. Push this repo to GitHub (`main` branch).
2. In Render Dashboard -> **New +** -> **Blueprint**, select the repo. `render.yaml` configures:
   - **Region**: `singapore` (closest to India)
   - **Runtime**: `node` (`NODE_VERSION=22.13.1`)
   - **Health Check**: `/api/health`
3. Set the secret environment variables marked `sync: false` in Render:
   - `GEMINI_API_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` & `ALLOWED_ORIGINS` (your `https://<app>.onrender.com` URL)
4. **Handling Render Free-Tier Cold Starts (Important!)**:
   - Render free instances sleep after 15 minutes of inactivity and take ~20–50 seconds to wake.
   - Munim displays a friendly `"Munim ko jagaa rahe hain..."` warm-up screen that automatically retries every 3 seconds.
   - **Keep-alive recommendation**: Add a free monitor on [UptimeRobot](https://uptimerobot.com/) or [cron-job.org](https://cron-job.org/) pinging `https://<your-service>.onrender.com/api/health` every **10 minutes** (`GET`, timeout 30s). For an important live demo window, consider upgrading to Render Starter (\$7/mo) to eliminate spin-downs completely.

---

## Documentation Index
- [DECISIONS.md](DECISIONS.md) — Verified API choices, voice provider interface, and deliberate scope cuts
- [FAILURES.md](FAILURES.md) — Real observed failures, root causes, and fixes
- [TRADEOFFS.md](TRADEOFFS.md) — Architectural trade-offs
- [SCALING.md](SCALING.md) — Capacity model for 1,000+ shops (load testing not yet done)
- [REPORT.md](REPORT.md) — Automated Hinglish evaluation numbers
- [PROMPTS/v1_munim_system_prompt.md](PROMPTS/v1_munim_system_prompt.md) — Versioned system prompt & tool contracts
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — 4-minute demo walkthrough
- [REAL_USER_TEST.md](REAL_USER_TEST.md) — Real user test observation template
- [SUBMISSION_NOTE.md](SUBMISSION_NOTE.md) — Five required hiring submission answers
- [EXPLAIN_IT_TO_ME.md](EXPLAIN_IT_TO_ME.md) — Plain-English codebase tour + 5 live-edit exercises

---

## Honesty & Safety Notice
- *"Munim galti kar sakta hai. Har entry aap confirm karte hain."*
- This app is a **record-keeping aid only** — not legal evidence or financial advice.
- Audio is **never stored**; transcripts are optional, toggleable in Settings, and auto-expire after 30 days.
