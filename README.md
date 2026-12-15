# Munim — Hinglish Voice Ledger

A mobile-first Hinglish voice ledger for Indian small shopkeepers. Speak naturally (*"Ramesh ne dedh sau ka saaman liya"*), confirm before saving, track pending balances, and send polite WhatsApp reminders manually.

> **Try it live (no login required):** Open the deployed Render URL — Demo Mode loads automatically with sample customers (`Ramesh Kumar - Gali wala`, `Ramesh Verma - Dukaan wala`, `Sunita Devi`, `Mohan Tailor`).

---

## Workflow

```mermaid
flowchart LR
    A["Shopkeeper Speaks / Types Hinglish"] --> B["Gemini Live API (Ephemeral Token)"]
    B -->|"Tool Call"| C["Server Validation (Zod + Hinglish Parser)"]
    C -->|"Read-Back Card"| D{"Explicit Confirm? (Tap Haan or Voice Affirmative)"}
    D -->|"Yes"| E[("Supabase Postgres (RLS by shop_id)")]
    D -->|"No / Timeout"| F["Cancelled (No Write)"]
    E --> G["Ledger Updated + Undo Toast / WhatsApp wa.me Draft"]
```

---

## Stack

- **App & API**: Next.js 16 (App Router, TypeScript), Tailwind CSS v4
- **Voice AI**: Google Gemini Live API (`@google/genai`, `gemini-3.1-flash-live-preview` via `v1alpha` ephemeral tokens) + `AudioWorklet` (16 kHz PCM capture, 24 kHz playback) + text/manual fallback
- **Database & Auth**: Supabase Postgres + Row Level Security (`shop_id` scoped) + Google / Magic Link Auth + Demo Mode
- **Hosting**: Render Node Web Service (`render.yaml`, Singapore region)

---

## Deploy (Supabase + Render)

### 1. Supabase Setup
1. Create a project on [supabase.com](https://supabase.com/) (Mumbai or Singapore region).
2. In **SQL Editor**, run [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql) and then [supabase/seed.sql](supabase/seed.sql).
3. Copy your **Project URL**, **anon / publishable key**, and **service_role / secret key** from **Project Settings → API Keys**.

### 2. Render Deployment
1. Push this repository to GitHub (`main` branch).
2. In [dashboard.render.com](https://dashboard.render.com/), click **New + → Blueprint** and connect the repository ([render.yaml](render.yaml)).
3. Add the required secrets (`sync: false`):
   - `GEMINI_API_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` and `ALLOWED_ORIGINS` (`https://<your-service>.onrender.com`)
4. In Supabase → **Authentication → URL Configuration**, add `https://<your-service>.onrender.com/auth/callback` to **Redirect URLs**.
5. *(Optional)* Add a free 10-minute ping to `/api/health` on UptimeRobot to prevent Render free-tier sleep.

---

## Local Quickstart

```bash
npm install
cp .env.example .env.local   # fill in GEMINI_API_KEY and Supabase keys
npm run dev                  # open http://localhost:3000
```

### Verification Commands

```bash
npm test                     # Vitest unit & safety suite
npm run typecheck            # TypeScript check
npm run lint                 # ESLint check
npm run test:e2e             # Playwright 360px + desktop + fake-mic AudioWorklet test
```

---

## Repository Structure

- `src/app/` — Next.js pages (`/`, `/eval`) and API routes (`/api/health`, `/api/live-token`, `/api/tools/[tool]`, `/api/ledger`, `/api/voice/text-fallback`, `/api/demo`, `/api/privacy`)
- `src/lib/domain/` — Deterministic Hinglish number parser, phonetic customer matcher, fake-confirmation guard, zod schemas, safety helpers
- `src/lib/voice/` — `GeminiLiveProvider`, 24 kHz PCM jitter-buffer player, system prompt & tools
- `PROMPTS/` — Versioned system prompt & tool specs
- `supabase/` — Postgres schema, RLS policies, and demo seed data
- `render.yaml` — Render Blueprint configuration
- `SUBMISSION_NOTE.md` & `FAILURES.md` — Project note and honest failure log
