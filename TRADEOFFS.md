# Trade-offs — Munim

1. **Direct Browser WebSocket (Ephemeral Token) vs. Server Audio Proxy**
   - *Chosen*: Browser connects directly to Gemini Live API via single-use ephemeral token minted by `/api/live-token`.
   - *Trade-off*: Eliminates double-hop audio latency and keeps Render free-tier bandwidth/CPU minimal, at the cost of requiring `v1alpha` token minting and trusting the browser client to forward `toolCall` payloads to `/api/tools/[tool]` (which still validates every argument with `zod` and enforces the confirmation guard server-side).

2. **Native Audio Model vs. Whisper/STT → LLM → TTS Pipeline**
   - *Chosen*: Gemini Live native audio (`gemini-3.1-flash-live-preview`) + text/deterministic fallback.
   - *Trade-off*: Lower turn latency (~500–900ms vs 2–3s stitched pipeline) and natural Hinglish prosody, at the cost of less predictable function-calling arguments on noisy audio—mitigated by deterministic server-side `parseHinglishAmount` and `resolveCustomer`.

3. **Render Free Web Service + External Supabase Postgres vs. Paid Always-On Server**
   - *Chosen*: Render Free tier in `singapore` + Supabase Postgres.
   - *Trade-off*: Zero hosting cost, but Render free instances spin down after 15 minutes of inactivity (causing 20–50s cold starts). Mitigated via a friendly `"Munim ko jagaa rahe hain..."` warm-up screen + external uptime ping instructions in `README.md`.

4. **Mute-While-Speaking Echo Guard vs. Full-Duplex Always-On Mic**
   - *Chosen*: Browser `echoCancellation: true` + default-on `muteWhileSpeaking` toggle with a 280ms tail.
   - *Trade-off*: Prevents loud Android phone speakers from triggering self-hearing loops, while slightly reducing mid-sentence voice barge-in sensitivity (the user can still tap `"Chup karein"` or uncheck the toggle when using earphones).

5. **In-Memory Rate Limiter vs. Redis/Upstash**
   - *Chosen*: Lightweight per-process sliding window (`src/lib/security/rate-limit.ts`) for single-instance Render deployment.
   - *Trade-off*: Zero external Redis dependency for v1, but counters reset on cold start/redeploy and do not share state across multiple instances (addressed in `SCALING.md`).

