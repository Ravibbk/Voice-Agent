# Trade-offs I Made (And Why)

1. **Direct Browser WebSocket vs. Proxying Audio Through My Server**
   - *What I did*: The server mints a single-use ephemeral token (`/api/live-token`), and the browser connects straight to Gemini Live.
   - *Why*: Audio feels much snappier and Render's free CPU isn't choked by audio streams. The trade-off is that tool calls bounce through the browser to `/api/tools/[tool]`, so I put strict `zod` validation, idempotency keys, and the fake-confirmation guard on the server where the browser can't bypass them.

2. **One Native-Audio Model vs. Separate STT → LLM → TTS**
   - *What I did*: Used Gemini Live native audio (`gemini-3.1-flash-live-preview`) plus a text fallback.
   - *Why*: Native audio hears Hindi-English tone, interruptions, and pauses naturally with lower latency. The trade-off is that native audio models can occasionally pass messy tool arguments—which is why `parseHinglishAmount` and `resolveCustomer` run deterministically on the server.

3. **Render Free Tier + Supabase vs. Always-On Paid Hosting**
   - *What I did*: Put the Next.js server on Render Free (`singapore` region) and the database on Supabase.
   - *Why*: Zero hosting cost for an internship project. The honest downside is Render's 15-minute sleep rule (20–50s cold start), which I handled with the `"Munim ko jagaa rahe hain..."` warm-up retry screen and a free uptime-ping guide in `README.md`.

4. **Muting the Mic While Munim Speaks vs. Always-Open Mic**
   - *What I did*: Enabled browser `echoCancellation` AND defaulted *"Speaker echo rokein"* (`muteWhileSpeaking`) to ON with a 280ms tail.
   - *Why*: On cheap Android phones without earphones, speaker output feeds straight back into the mic and makes the AI talk to itself. The small trade-off is that if you want to interrupt mid-sentence while on speakerphone, you either tap `"Chup karein"` or uncheck that box when using earphones.

5. **In-Memory Rate Limiter vs. Redis**
   - *What I did*: Used a simple sliding-window Map in `src/lib/security/rate-limit.ts` to protect `/api/live-token` and `/api/demo`.
   - *Why*: Works out of the box on a single Render instance with zero extra setup. The trade-off is counters reset if the server restarts, which is why `SCALING.md` switches this to Upstash Redis before scaling out.
