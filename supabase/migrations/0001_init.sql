-- Munim Voice Ledger - Initial Postgres Schema & Row Level Security
-- All timestamps are stored in UTC (timestamptz) and formatted in Asia/Kolkata (IST) in the UI/API.
-- All monetary amounts are stored as positive integer paise (1 INR = 100 paise).

create extension if not exists "pgcrypto";

-- 1. SHOPS
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  owner_phone text,
  language_pref text not null default 'hinglish' check (language_pref in ('hinglish', 'hi', 'en')),
  transcript_opt_in boolean not null default true,
  consent_accepted_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shops_owner_user_id on public.shops(owner_user_id);

-- 2. CUSTOMERS
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 100),
  aliases text[] not null default '{}',
  phone text check (phone is null or char_length(phone) between 7 and 20),
  note text check (note is null or char_length(note) <= 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_shop_id on public.customers(shop_id);
create index if not exists idx_customers_shop_name on public.customers(shop_id, lower(name));

-- 3. ENTRIES (Immutable ledger rows; undone/voided via voided_at + entry_events, never hard-deleted during ledger ops)
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  type text not null check (type in ('credit', 'payment')),
  amount_paise integer not null check (amount_paise > 0 and amount_paise <= 100000000),
  note text check (note is null or char_length(note) <= 240),
  source text not null default 'voice' check (source in ('voice', 'manual')),
  idempotency_key text not null check (char_length(trim(idempotency_key)) between 8 and 128),
  created_at timestamptz not null default now(),
  voided_at timestamptz
);

create unique index if not exists uq_entries_shop_idempotency on public.entries(shop_id, idempotency_key);
create index if not exists idx_entries_shop_created on public.entries(shop_id, created_at desc);
create index if not exists idx_entries_customer_created on public.entries(customer_id, created_at desc);

-- 4. PROPOSALS (Short-lived, single-use confirmation proposals; 60s expiry)
create table if not exists public.proposals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  proposed_customer_name text,
  type text not null check (type in ('credit', 'payment')),
  amount_paise integer not null check (amount_paise > 0 and amount_paise <= 100000000),
  note text check (note is null or char_length(note) <= 240),
  requires_tap boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'expired')),
  idempotency_key text not null check (char_length(trim(idempotency_key)) between 8 and 128),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 seconds'),
  confirmed_at timestamptz
);

create index if not exists idx_proposals_shop_status on public.proposals(shop_id, status, expires_at);

-- 5. ENTRY_EVENTS (Audit trail for created, voided, undone)
create table if not exists public.entry_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  entry_id uuid not null references public.entries(id) on delete cascade,
  event_type text not null check (event_type in ('created', 'voided', 'undone')),
  actor_type text not null check (actor_type in ('owner', 'demo', 'system')),
  actor_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_entry_events_shop_created on public.entry_events(shop_id, created_at desc);
create index if not exists idx_entry_events_entry on public.entry_events(entry_id);

-- 6. CONVERSATION_EVENTS (Optional transcripts, tool calls, latency, errors; 30-day retention)
create table if not exists public.conversation_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id text not null,
  role text not null check (role in ('user', 'assistant', 'tool', 'system')),
  transcript text,
  tool_calls jsonb,
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  error_code text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists idx_conversation_events_shop_created on public.conversation_events(shop_id, created_at desc);
create index if not exists idx_conversation_events_expires_at on public.conversation_events(expires_at);

-- Helper to purge expired conversation events (can be scheduled via pg_cron or API cron)
create or replace function public.purge_expired_conversation_events()
returns integer
language plpgsql
security definer
as $$
declare
  deleted_count integer;
begin
  delete from public.conversation_events where expires_at < now();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

-- ============================================
-- ROW LEVEL SECURITY (RLS)
-- Every table is strictly scoped by shop_id -> shops.owner_user_id = auth.uid()
-- ============================================

alter table public.shops enable row level security;
alter table public.customers enable row level security;
alter table public.entries enable row level security;
alter table public.proposals enable row level security;
alter table public.entry_events enable row level security;
alter table public.conversation_events enable row level security;

-- SHOPS policies
create policy "shops_select_own" on public.shops
  for select using (owner_user_id = auth.uid());

create policy "shops_insert_own" on public.shops
  for insert with check (owner_user_id = auth.uid() and is_demo = false);

create policy "shops_update_own" on public.shops
  for update using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid() and is_demo = false);

create policy "shops_delete_own" on public.shops
  for delete using (owner_user_id = auth.uid());

-- Helper ownership predicate via EXISTS on shops
create policy "customers_own_shop_all" on public.customers
  for all
  using (exists (
    select 1 from public.shops s where s.id = customers.shop_id and s.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.shops s where s.id = customers.shop_id and s.owner_user_id = auth.uid()
  ));

create policy "entries_own_shop_all" on public.entries
  for all
  using (exists (
    select 1 from public.shops s where s.id = entries.shop_id and s.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.shops s where s.id = entries.shop_id and s.owner_user_id = auth.uid()
  ));

create policy "proposals_own_shop_all" on public.proposals
  for all
  using (exists (
    select 1 from public.shops s where s.id = proposals.shop_id and s.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.shops s where s.id = proposals.shop_id and s.owner_user_id = auth.uid()
  ));

create policy "entry_events_own_shop_all" on public.entry_events
  for all
  using (exists (
    select 1 from public.shops s where s.id = entry_events.shop_id and s.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.shops s where s.id = entry_events.shop_id and s.owner_user_id = auth.uid()
  ));

create policy "conversation_events_own_shop_all" on public.conversation_events
  for all
  using (exists (
    select 1 from public.shops s where s.id = conversation_events.shop_id and s.owner_user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.shops s where s.id = conversation_events.shop_id and s.owner_user_id = auth.uid()
  ));

-- Explicit schema & table grants for Supabase PostgREST roles
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to authenticated, service_role;



