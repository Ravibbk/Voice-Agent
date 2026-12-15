# Munim — Bolkar Dukaan Ka Hisaab Likhein

**Munim** (*मुनीम*) is a simple voice ledger made for small Indian shopkeepers—kirana stores, tea stalls, tailors, hostel canteens, and tuition teachers.

Instead of stopping work, wiping their hands, opening an app, and typing English names and numbers, the shopkeeper just talks naturally while serving customers:

> *"Ramesh ne dedh sau ka saaman liya, udhaar."*

Munim understands mixed Hindi and English, figures out which Ramesh you mean (*Gali wala* or *Dukaan wala*), turns *"dedh sau"* into **₹150**, reads it back to make sure it heard right (*"Ramesh Kumar, ₹150 udhaar, theek hai?"*), and saves it to the database **only after** you say *"Haan"* or tap the big green **Haan** button.

---

## Why Voice? (In Plain Words)

If you have ever stood at a busy kirana counter, you know why typing fails:
- **Hands are busy**: The shopkeeper is weighing rice, pouring oil, or handing over change.
- **Typing is slow**: A 45-year-old shopkeeper may not feel comfortable typing English spellings on a small phone keyboard.
- **Language is mixed**: Nobody speaks pure textbook Hindi or pure English at a shop—people say *"Sunita ne saadhe teen sau diye"* or *"Mohan ka kitna baaki hai?"*.
- **Trust matters more than speed**: One wrong zero turns ₹150 into ₹1,500. That is why Munim **never** writes money to the ledger quietly—it always asks you first.

---

## How Munim Is Structured (System Graph)

```mermaid
flowchart TD
    User["Shopkeeper (Android Phone / Browser, 360px+)"] -->|"Speaks Hinglish (16kHz PCM AudioWorklet)"| Mic["Munim PWA UI (Next.js App Router)"]
    User -->|"Or types / taps Manual Entry"| Fallback["Text & Tap Fallback"]

    Mic -->|"1. Request short-lived token"| TokenAPI["/api/live-token (Rate Limit + Kill Switch)"]
    TokenAPI -->|"v1alpha authTokens.create"| Gemini["Gemini Live API (gemini-3.1-flash-live-preview)"]
    Mic <-->|"2. Direct WebSocket (Audio + Transcripts + Tool Calls)"| Gemini

    Mic -->|"3. Tool call (propose / confirm / balance / reminder)"| ToolAPI["/api/tools/[tool] (Zod + Hinglish Parser + Guard)"]
    Fallback -->|"/api/voice/text-fallback"| ToolAPI

    ToolAPI -->|"Confirm-before-write + RLS (shop_id)"| DB[("Supabase Postgres + Auth")]
    ToolAPI -->|"Polite wa.me draft (Owner taps Send)"| WhatsApp["WhatsApp App"]
```

### How Confirmation Safety Works (So AI Never Saves Wrong Money)

```mermaid
sequenceDiagram
    participant Owner as Shopkeeper
    participant App as Munim Browser
    participant Live as Gemini Live AI
    participant Server as Next.js Server + DB

    Owner->>Live: "Ramesh Gali wala ne dedh sau ka saaman liya"
    Live->>App: toolCall: propose_entry("Ramesh Gali wala", "credit", "dedh sau")
    App->>Server: POST /api/tools/propose_entry
    Server->>Server: parseHinglishAmount("dedh sau") -> 15000 paise
    Server->>Server: resolveCustomer -> Ramesh Kumar (Gali wala)
    Server-->>App: Pending Proposal (expires in 60s)
    App-->>Owner: Card: "Ramesh Kumar · ₹150 · Udhaar" + [Haan] [Nahi]
    Live-->>Owner: "Ramesh Kumar, ₹150 udhaar, theek hai?"
    Owner->>App: Taps [Haan] OR speaks "Haan theek hai"
    App->>Server: POST /api/tools/confirm_entry (fake-confirmation guard checks tap or user transcript)
    Server-->>App: Confirmed & saved in Postgres + Undo toast
```

---

## 60-Second Quickstart (Run Locally)

1. **Install packages** (Node `22.13.1` is pinned in `.node-version`):
   ```bash
   npm install
   ```
2. **Add your keys**:
   ```bash
   cp .env.example .env.local
   ```
   Put your `GEMINI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` into `.env.local`.
3. **Create tables & demo data in Supabase**:
   Copy and run `supabase/migrations/0001_init.sql` and then `supabase/seed.sql` inside your Supabase **SQL Editor**.
4. **Start the app**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
5. **Run all tests & eval**:
   ```bash
   npm test          # Unit tests (numbers, matcher, guard, safety, IST)
   npm run eval      # 44-case Hinglish eval -> generates REPORT.md
   npm run typecheck # TypeScript verification
   npm run lint      # ESLint check
   npm run test:e2e  # Playwright 360px + desktop + fake-mic WAV audio test
   ```

---

## Screenshots (Captured at 360px Phone & Desktop)

| 360px Mobile Voice + Confirmation | 360px Mobile Ledger | Desktop Workspace |
|---|---|---|
| ![Mobile Voice](docs/screenshots/mobile-voice-confirm.png) | ![Mobile Ledger](docs/screenshots/mobile-ledger.png) | ![Desktop Voice](docs/screenshots/desktop-voice-confirm.png) |

---

## Deploying to Render (`render.yaml` Blueprint)

1. Push the repo to GitHub (`main` branch).
2. In Render -> **New +** -> **Blueprint**, select your GitHub repo. `render.yaml` sets up:
   - **Region**: `singapore` (closest to India)
   - **Runtime**: `node` (`NODE_VERSION=22.13.1`)
   - **Health Check**: `/api/health`
3. Fill in the secret environment variables marked `sync: false` in Render:
   - `GEMINI_API_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` and `ALLOWED_ORIGINS` (your `https://<service>.onrender.com` URL)
4. **Dealing with Render Free-Tier Sleep (Cold Starts)**:
   - Render's free plan sleeps after 15 minutes with no traffic and takes ~20–50 seconds to wake up.
   - While waking up, Munim shows a friendly **"मुनीम को जगा रहे हैं..."** screen and automatically retries every 3 seconds.
   - **Keep-alive setup (takes 2 minutes)**: Create a free monitor on [UptimeRobot](https://uptimerobot.com/) or [cron-job.org](https://cron-job.org/) that pings `https://<your-service>.onrender.com/api/health` every **10 minutes**. If you have a live demo interview coming up, upgrading Render to Starter (\$7/mo) removes cold starts completely.

---

## Project Docs (All Written in Plain Language)

- [DECISIONS.md](DECISIONS.md) — Why I picked this stack and what I intentionally skipped
- [FAILURES.md](FAILURES.md) — Real bugs and issues I ran into and how I fixed them
- [TRADEOFFS.md](TRADEOFFS.md) — Honest trade-offs I made for a 4–6 hour build
- [SCALING.md](SCALING.md) — What changes for 1,000+ shops (plus note that load testing isn't done yet)
- [REPORT.md](REPORT.md) — Real numbers from the 44-case Hinglish eval
- [PROMPTS/v1_munim_system_prompt.md](PROMPTS/v1_munim_system_prompt.md) — System prompt and tool specs
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — 4-minute demo script with one deliberate failure & recovery
- [REAL_USER_TEST.md](REAL_USER_TEST.md) — Template for recording what another real person did and said
- [SUBMISSION_NOTE.md](SUBMISSION_NOTE.md) — The 5 assignment questions answered in my own words
- [EXPLAIN_IT_TO_ME.md](EXPLAIN_IT_TO_ME.md) — Plain tour of every file + 5 live screen-share exercises

---

## Safety & Honesty Note
- *"Munim galti kar sakta hai. Har entry aap confirm karte hain."*
- This app is a **record-keeping helper only** — it is not legal proof or financial advice.
- Audio is **never saved**. Text transcripts are optional, toggleable in Settings, and auto-deleted after 30 days.
