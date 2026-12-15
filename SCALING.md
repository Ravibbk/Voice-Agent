# Scaling Munim to 1,000+ Active Shops

> **Honest Note:** Load testing has **NOT yet been performed**. Numbers below are capacity models based on architecture and published service limits, not observed load-test benchmarks.

## 1. Ephemeral Tokens & Rate Limiting
- **Current**: `/api/live-token` uses an in-memory sliding window (`src/lib/security/rate-limit.ts`), which only protects a single Node process and resets on Render restarts.
- **At 1,000 shops**: Move rate limiting and daily spend caps to **Upstash Redis** (atomic `INCR` + `EXPIRE` per `shop_id` and per IP) so horizontal replicas share exact quotas.

## 2. Voice Provider Connections & Quota
- A single shopkeeper typically records 15–30 entries/day (~2–5 minutes of active voice session per day).
- **At 1,000 daily active shops**: ~3,000–5,000 voice minutes/day, peaking during morning (8–11 AM) and evening (6–9 PM) rush hours (~80–150 concurrent WebSocket sessions).
- Because audio streams **directly** from the browser to Gemini via ephemeral tokens, Render only handles lightweight JSON tool calls (`/api/tools/*`), keeping Node server CPU low.
- However, a single Gemini API project key can hit concurrent session or RPM limits at peak rush; at scale, request quota increases on Google AI Studio / Vertex AI and shard across projects or regions (`asia-south1` Mumbai for lowest RTT to Indian shops).

## 3. Per-Minute Cost Model (Estimated)
- Assuming ~₹2.50/min blended native-audio input/output estimate:
  - 3 minutes/shop/day × ₹2.50 = **₹7.50/shop/day** (~₹225/shop/month).
- **Cost controls to add before scaling**:
  - Auto-pause mic after 20s silence (already implemented in `GeminiLiveProvider`!).
  - Switch routine queries (`get_balance`, `daily_summary`) to push-to-talk or text+TTS rather than continuous open-mic streaming.
  - Enforce `DAILY_TOKEN_CAP_PER_SHOP` in Redis.

## 4. Database Indexes & RLS Cost
- Every table has `shop_id` indexed (`idx_customers_shop_id`, `idx_entries_shop_created`, `idx_proposals_shop_status`).
- RLS predicates (`EXISTS (SELECT 1 FROM public.shops s WHERE s.id = table.shop_id AND s.owner_user_id = auth.uid())`) stay fast with `idx_shops_owner_user_id` up to millions of rows, provided queries always filter by `shop_id`.
- Schedule `purge_expired_conversation_events()` daily via `pg_cron` so `conversation_events` stays bounded to 30 days.
- At >100k entries per shop, replace full-table balance summation in `computeBalances()` with a Postgres SQL `GROUP BY customer_id` RPC or materialized `customer_balances` view.

## 5. Observability, Queues, WhatsApp API & Offline Resilience
- **Observability**: Export structured JSON logs + OpenTelemetry traces (`session_id`, `tool`, `latency_ms`, `error_code`, never raw audio or unredacted phone numbers) to Axiom/Datadog, with alerts on token-mint 5xx spikes and p95 latency > 2.5s.
- **WhatsApp Business API (WABA)**: Replace `wa.me` links with an asynchronous BullMQ / Supabase Edge Function reminder queue using Meta-approved Hindi/English template messages—still requiring explicit owner tap ("Send batch") before enqueueing.
- **Offline Queue**: Store pending confirmed/manual entries in IndexedDB with `idempotency_key` when `navigator.onLine === false`, flushing automatically on reconnect.
- **Human / Manual Fallback**: Keep `/api/voice/text-fallback` and `ManualEntryModal` permanently decoupled from the Live API so a Gemini outage never blocks a shopkeeper from recording cash/udhaar.

