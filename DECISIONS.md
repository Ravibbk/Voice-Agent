# Engineering Decisions — Munim

## 1. Verified Stack & API Choices

| Area | Choice | Why & Verification Notes |
|---|---|---|
| **Web Framework** | Next.js 16 (App Router, TypeScript) + Tailwind CSS v4 | Single full-stack deployable on Render Node Web Service (`NODE_VERSION=22.13.1`). App Router gives SSR + Route Handlers in one repo without a separate backend server. |
| **Voice AI** | `@google/genai` Gemini Live API (`gemini-3.1-flash-live-preview`, configurable via `GEMINI_LIVE_MODEL`) | Direct browser-to-Gemini WebSocket using short-lived **ephemeral tokens** minted by `/api/live-token` via `ai.authTokens.create()` with `httpOptions: { apiVersion: 'v1alpha' }` and `liveConnectConstraints`. Verified directly against installed `@google/genai` `genai.d.ts` (`LiveConnectConfig`, `CreateAuthTokenParameters`, `LiveServerMessage`). |
| **Audio Pipeline** | `AudioWorklet` (16 kHz mono Int16 PCM capture) + `PcmAudioPlayer` (24 kHz PCM jitter-buffered playback) | Off-main-thread capture prevents UI jank on low-end Android phones; `echoCancellation`, `noiseSuppression`, `autoGainControl`, plus a mute-while-speaking toggle prevents speaker-echo self-triggering. |
| **Database & Auth** | Supabase Postgres + `@supabase/ssr` + Row Level Security | Scoped by `shop_id` on every table (`shops`, `customers`, `entries`, `proposals`, `entry_events`, `conversation_events`). Google OAuth & Email Magic Link chosen over SMS OTP because SMS OTP in India requires paid DLT/Twilio/MSG91 setup, whereas Magic Link + Google OAuth are free. |
| **Validation & Money** | `zod` on every route/tool + integer paise (`amount_paise`) + UTC stored / IST displayed | Avoids floating-point rounding drift and midnight UTC-vs-IST day boundary bugs in daily summaries. |
| **Confirm-Before-Write** | Server-side `proposals` (60s TTL, single-use) + `evaluateConfirmation` guard | Native-audio models can hallucinate tool calls. The model **cannot** confirm a mutation on its own; `confirm_entry` requires either a tap (`Haan`) or a server-checked user transcript containing an affirmative and zero negations. High-value entries (`> ₹5,000`) require a physical tap. |

## 2. Voice Provider Abstraction

Voice logic sits behind `VoiceProvider` (`src/lib/voice/types.ts`). Currently `GeminiLiveProvider` implements it, and `/api/voice/text-fallback` provides a working Gemini text + deterministic Hinglish parser fallback whenever mic permissions, browser `AudioWorklet`, or Live API quota are unavailable.

## 3. What I Deliberately Did Not Build (4–6 Hour Scope Protection)

1. **Paid SMS Phone OTP**: Avoided Twilio/MSG91 DLT registration overhead; used free Supabase Email Magic Link + Google OAuth + zero-login Demo Mode instead.
2. **Automated WhatsApp Sending (WhatsApp Business API)**: Kept `wa.me` deep links where the shopkeeper explicitly reviews and taps Send. Auto-sending financial reminders without human tap creates spam and liability risk.
3. **Separate STT → LLM → TTS Fallback Pipeline**: Built Gemini Live native audio + text/manual fallback rather than maintaining a second paid Deepgram/Whisper + ElevenLabs stack, because Gemini Live already handles Hinglish code-switching natively.
4. **Offline IndexedDB Sync Queue**: Flagged offline status clearly in the UI (`navigator.onLine`) and documented offline write queuing in `SCALING.md`, rather than introducing conflict-resolution complexity in v1.
5. **Multi-staff RBAC**: Scoped v1 to one shop owner (`owner_user_id`) per shop to keep RLS simple and verifiable.

