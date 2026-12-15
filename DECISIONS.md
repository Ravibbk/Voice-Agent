# Decisions & What I Deliberately Did Not Build

## Why I Chose Each Piece

- **Next.js 16 (App Router, TypeScript) + Tailwind CSS**: Lets me ship the mobile UI, PWA manifest, and backend API routes as one single Render Node service (`NODE_VERSION=22.13.1`), instead of juggling a separate frontend and backend server.
- **Gemini Live API with Ephemeral Tokens (`@google/genai`)**: Verified directly in the installed SDK types (`genai.d.ts`) that `ai.authTokens.create()` on `v1alpha` generates single-use short-lived tokens constrained by `liveConnectConstraints`. That means the browser streams 16 kHz PCM audio directly to Gemini (`gemini-3.1-flash-live-preview`, configurable via `GEMINI_LIVE_MODEL`) and my master `GEMINI_API_KEY` never leaves the server.
- **AudioWorklet + Jitter Buffer**: `public/worklets/pcm-capture-processor.js` resamples mic audio down to 16 kHz mono Int16 PCM off the main thread so low-end Android phones don't stutter, and `PcmAudioPlayer` plays back 24 kHz audio cleanly with instant barge-in cancellation.
- **Deterministic Parser + Fake-Confirmation Guard on the Server**: Native-audio models are great at natural Hinglish conversation, but they can still misread a number or call tools too eagerly. So I never let the AI decide money or confirm entries by itself. `parseHinglishAmount` handles Indian fractions (`dedh sau`, `saadhe teen sau`, `paune teen sau`), and `evaluateConfirmation` only lets an entry save if the user tapped `Haan` or spoke an affirmative word *after* the read-back with zero negations.
- **Supabase Postgres + Row Level Security (Free Auth)**: Every table (`shops`, `customers`, `entries`, `proposals`, `entry_events`, `conversation_events`) is scoped by `shop_id`. I chose Google OAuth + Email Magic Link + Demo Mode instead of Phone SMS OTP because Indian SMS OTP requires paid DLT registration and Twilio/MSG91 credits, whereas Magic Link and Google OAuth are completely free.
- **Money in Paise, Timestamps in UTC (Displayed in IST)**: Storing integer paise prevents floating-point bugs, and `getISTDayBoundsUTC` handles the UTC+05:30 midnight boundary so `"Aaj kitna udhaar gaya?"` never mixes up yesterday and today.

---

## What I Deliberately Did Not Build (To Stay Within 4–6 Hours)

1. **Paid Phone SMS OTP**: Skipped Twilio/MSG91 DLT setup in favor of free Email Magic Link, Google login, and an instant Demo Mode.
2. **Auto-Sending WhatsApp Business API**: Munim generates a polite message and a `wa.me` button that opens WhatsApp on the owner's phone. Auto-sending money reminders without the shopkeeper tapping Send is risky and requires paid WhatsApp Business approval.
3. **A Second Paid Speech Pipeline (Whisper/Deepgram + ElevenLabs)**: Instead of maintaining two voice providers, I kept Gemini Live behind a clean `VoiceProvider` interface and paired it with a text/deterministic fallback (`/api/voice/text-fallback`) + manual tap form so the app always works even without a mic.
4. **Offline IndexedDB Sync Queue**: The app warns clearly when internet is down; full offline conflict resolution was out of scope for v1 and is planned in `SCALING.md`.
5. **Multi-Staff Accounts / Permissions**: Scoped v1 to one owner per shop so RLS policies stay tight and easy to verify.
