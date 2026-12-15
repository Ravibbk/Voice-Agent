# Submission Note — Munim (In My Own Words)

- **Live Link (Try Without Login)**: `[TODO: me — paste your live https://...onrender.com URL here]`
- **GitHub Repo**: https://github.com/Ravibbk/Voice-Agent

Here are my honest answers to the five assignment questions, written plainly in my own voice:

### 1. Who is Munim for, and why did I build it this way?
Munim is for small Indian shopkeepers—like a local kirana uncle, a chai stall owner, or a tailor—who keep track of daily *udhaar* (credit) and cash payments on paper registers or in their head. When a customer buys biscuits or milk at the counter, the shopkeeper's hands are full and there is a line behind them. Stopping to unlock a phone, pick a keyboard, and type English names and amounts just doesn't happen in real life.

With Munim, they just speak the way they naturally talk—mixed Hindi and English like *"Ramesh ne dedh sau ka saaman liya"*—and Munim figures out which Ramesh it is, converts *"dedh sau"* to ₹150, reads it back to double-check, and saves it only when the owner says *"Haan"* or taps the green button.

### 2. What broke while building it, and what did I do?
A few real things broke along the way:
- **Hindi Devanagari regexes quietly failed**: In JavaScript, `\b` word boundaries don't work on Unicode Devanagari letters. So sentences like *"मोहन ने ढाई सौ रुपये दिए"* failed to match payment/credit keywords until I replaced `\b` with proper Unicode space/punctuation boundaries.
- **A customer named "Haan" caused a funny collision**: I added a test customer named `"Haan"` to test what happens when someone's name sounds like `"Yes"`. My fuzzy matcher originally used substring `.includes()`, so `"Mohan"` matched `"han"` inside `"moHAN"` and asked *"Kaun se Haan — Haan ya Mohan?"*. Switching to whole-token matching fixed it cleanly.
- **Double-undo and fake-confirm edge cases**: Clicking undo twice on the same entry ID returned `"nothing to undo"` instead of `"already undone"` because the query filtered out voided entries. And during a code audit I noticed `ConfirmEntryArgsSchema` defaulted `source` to `"tap"`, which could have let a model tool call skip the transcript check if `source` was omitted. I changed the default to `"voice_transcript"` and forced the voice callback to use only the real `inputTranscription` heard *after* the proposal was created.
- **Supabase PostgREST permissions & Gemini fallback latency**: Connecting via Supabase's newer publishable/secret keys initially hit `42501 permission denied` until explicit `GRANT` statements were added to `0001_init.sql`. On text fallback, `gemini-2.5-flash` thinking tokens pushed tool latency past 5 seconds, so I set `thinkingBudget: 0` with a 4.5-second `AbortController` fallback to the deterministic parser.
- **Render free-tier sleep & speaker echo**: Render free servers go to sleep after 15 minutes and take 20–50 seconds to wake up, so I built a friendly *"Munim ko jagaa rahe hain..."* retry screen and documented a free uptime ping. On phone speakers, I added browser echo cancellation plus a default-on *"Speaker echo rokein"* toggle so Munim doesn't hear its own voice.

### 3. What did the other person say or do when they tried it?
`[TODO: me — After someone else tries the live Render URL on their phone, write down what they actually did, where they paused, what they liked or got confused by, and 1–2 exact quotes from them.]`

### 4. If I had one more week, what would I build next?
First, I would add a proper offline queue using IndexedDB so if the shop's 4G drops mid-afternoon, confirmed entries still save locally with an idempotency key and sync automatically when internet comes back. Second, I would move the rate limiter to Upstash Redis and add a scheduled Postgres cleanup job for the 30-day transcript expiry. Third, I would add a simple push-to-talk button option alongside continuous mic listening after testing it inside 4–5 noisy real kirana shops.

### 5. What tools and AI systems did I use?
- **Coding & engineering assistant**: Antigravity (Gemini) for planning, writing TypeScript/Next.js code, writing tests, and inspecting the rendered UI at 360px and desktop.
- **Voice & text AI**: Google Gemini Live API (`@google/genai`, `gemini-3.1-flash-live-preview` with `v1alpha` ephemeral tokens) for real-time audio, and `gemini-2.5-flash` for the text fallback.
- **Core stack**: Next.js 16 (App Router, TypeScript), Tailwind CSS, Supabase (Postgres, Auth, Row Level Security), Render (Singapore Web Service), Vitest, and Playwright.
