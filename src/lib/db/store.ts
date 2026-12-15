import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  ConversationEventRecord,
  CustomerRecord,
  EntryEventRecord,
  EntryRecord,
  PersistenceMode,
  ProposalRecord,
  ShopRecord,
} from "./types";

export const DEMO_SHOP_ID = "00000000-0000-4000-8000-000000000001";

export interface LedgerStore {
  readonly persistenceMode: PersistenceMode;
  getShop(shopId: string): Promise<ShopRecord | null>;
  updateShop(
    shopId: string,
    patch: Partial<Pick<ShopRecord, "name" | "languagePref" | "transcriptOptIn" | "consentAcceptedAt">>
  ): Promise<ShopRecord | null>;
  listCustomers(shopId: string): Promise<CustomerRecord[]>;
  createCustomer(input: {
    shopId: string;
    name: string;
    aliases?: string[];
    phone?: string | null;
    note?: string | null;
  }): Promise<CustomerRecord>;
  updateCustomer(
    shopId: string,
    customerId: string,
    patch: Partial<Pick<CustomerRecord, "name" | "aliases" | "phone" | "note">>
  ): Promise<CustomerRecord | null>;
  listEntries(shopId: string, includeVoided?: boolean): Promise<EntryRecord[]>;
  findEntryByIdempotencyKey(shopId: string, idempotencyKey: string): Promise<EntryRecord | null>;
  createEntryWithEvent(input: {
    shopId: string;
    customerId: string;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    source: "voice" | "manual";
    idempotencyKey: string;
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<EntryRecord>;
  voidEntryWithEvent(input: {
    shopId: string;
    entryId: string;
    eventType: "voided" | "undone";
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
  }): Promise<EntryRecord | null>;
  createProposal(input: {
    shopId: string;
    customerId: string | null;
    proposedCustomerName: string | null;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    requiresTap: boolean;
    idempotencyKey: string;
    expiresAt: string;
  }): Promise<ProposalRecord>;
  getProposal(shopId: string, proposalId: string): Promise<ProposalRecord | null>;
  updateProposalStatus(
    shopId: string,
    proposalId: string,
    status: ProposalRecord["status"],
    confirmedAt?: string | null
  ): Promise<ProposalRecord | null>;
  listEntryEvents(shopId: string, limit?: number): Promise<EntryEventRecord[]>;
  logConversationEvent(input: {
    shopId: string;
    sessionId: string;
    role: "user" | "assistant" | "tool" | "system";
    transcript: string | null;
    toolCalls?: Record<string, unknown> | null;
    latencyMs?: number | null;
    errorCode?: string | null;
  }): Promise<void>;
  listConversationEvents(shopId: string, limit?: number): Promise<ConversationEventRecord[]>;
  resetDemoShop(shopId: string): Promise<void>;
  deleteAllShopData(shopId: string): Promise<void>;
}

function mapShop(row: Record<string, unknown>): ShopRecord {
  return {
    id: String(row.id),
    ownerUserId: row.owner_user_id ? String(row.owner_user_id) : null,
    name: String(row.name),
    ownerPhone: row.owner_phone ? String(row.owner_phone) : null,
    languagePref: (row.language_pref as ShopRecord["languagePref"]) ?? "hinglish",
    transcriptOptIn: Boolean(row.transcript_opt_in),
    consentAcceptedAt: row.consent_accepted_at ? String(row.consent_accepted_at) : null,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

function mapCustomer(row: Record<string, unknown>): CustomerRecord {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    name: String(row.name),
    aliases: Array.isArray(row.aliases) ? row.aliases.map(String) : [],
    phone: row.phone ? String(row.phone) : null,
    note: row.note ? String(row.note) : null,
    createdAt: String(row.created_at),
  };
}

function mapEntry(row: Record<string, unknown>): EntryRecord {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    customerId: String(row.customer_id),
    type: row.type as EntryRecord["type"],
    amountPaise: Number(row.amount_paise),
    note: row.note ? String(row.note) : null,
    source: row.source as EntryRecord["source"],
    idempotencyKey: String(row.idempotency_key),
    createdAt: String(row.created_at),
    voidedAt: row.voided_at ? String(row.voided_at) : null,
  };
}

function mapProposal(row: Record<string, unknown>): ProposalRecord {
  return {
    id: String(row.id),
    shopId: String(row.shop_id),
    customerId: row.customer_id ? String(row.customer_id) : null,
    proposedCustomerName: row.proposed_customer_name ? String(row.proposed_customer_name) : null,
    type: row.type as ProposalRecord["type"],
    amountPaise: Number(row.amount_paise),
    note: row.note ? String(row.note) : null,
    requiresTap: Boolean(row.requires_tap),
    status: row.status as ProposalRecord["status"],
    idempotencyKey: String(row.idempotency_key),
    createdAt: String(row.created_at),
    expiresAt: String(row.expires_at),
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
  };
}

export class SupabaseLedgerStore implements LedgerStore {
  readonly persistenceMode: PersistenceMode = "supabase_postgres";

  constructor(private readonly client: SupabaseClient) {}

  async getShop(shopId: string): Promise<ShopRecord | null> {
    const { data, error } = await this.client
      .from("shops")
      .select("*")
      .eq("id", shopId)
      .maybeSingle();
    if (error) throw new Error(`DB error reading shop: ${error.message}`);
    return data ? mapShop(data) : null;
  }

  async updateShop(
    shopId: string,
    patch: Partial<Pick<ShopRecord, "name" | "languagePref" | "transcriptOptIn" | "consentAcceptedAt">>
  ): Promise<ShopRecord | null> {
    const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) updatePayload.name = patch.name;
    if (patch.languagePref !== undefined) updatePayload.language_pref = patch.languagePref;
    if (patch.transcriptOptIn !== undefined) updatePayload.transcript_opt_in = patch.transcriptOptIn;
    if (patch.consentAcceptedAt !== undefined)
      updatePayload.consent_accepted_at = patch.consentAcceptedAt;

    const { data, error } = await this.client
      .from("shops")
      .update(updatePayload)
      .eq("id", shopId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`DB error updating shop: ${error.message}`);
    return data ? mapShop(data) : null;
  }

  async listCustomers(shopId: string): Promise<CustomerRecord[]> {
    const { data, error } = await this.client
      .from("customers")
      .select("*")
      .eq("shop_id", shopId)
      .order("name", { ascending: true });
    if (error) throw new Error(`DB error listing customers: ${error.message}`);
    return (data ?? []).map(mapCustomer);
  }

  async createCustomer(input: {
    shopId: string;
    name: string;
    aliases?: string[];
    phone?: string | null;
    note?: string | null;
  }): Promise<CustomerRecord> {
    const { data, error } = await this.client
      .from("customers")
      .insert({
        shop_id: input.shopId,
        name: input.name,
        aliases: input.aliases ?? [input.name],
        phone: input.phone ?? null,
        note: input.note ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(`DB error creating customer: ${error.message}`);
    return mapCustomer(data);
  }

  async updateCustomer(
    shopId: string,
    customerId: string,
    patch: Partial<Pick<CustomerRecord, "name" | "aliases" | "phone" | "note">>
  ): Promise<CustomerRecord | null> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) payload.name = patch.name;
    if (patch.aliases !== undefined) payload.aliases = patch.aliases;
    if (patch.phone !== undefined) payload.phone = patch.phone;
    if (patch.note !== undefined) payload.note = patch.note;

    const { data, error } = await this.client
      .from("customers")
      .update(payload)
      .eq("id", customerId)
      .eq("shop_id", shopId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`DB error updating customer: ${error.message}`);
    return data ? mapCustomer(data) : null;
  }

  async listEntries(shopId: string, includeVoided = false): Promise<EntryRecord[]> {
    let query = this.client
      .from("entries")
      .select("*")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false });
    if (!includeVoided) {
      query = query.is("voided_at", null);
    }
    const { data, error } = await query;
    if (error) throw new Error(`DB error listing entries: ${error.message}`);
    return (data ?? []).map(mapEntry);
  }

  async findEntryByIdempotencyKey(
    shopId: string,
    idempotencyKey: string
  ): Promise<EntryRecord | null> {
    const { data, error } = await this.client
      .from("entries")
      .select("*")
      .eq("shop_id", shopId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();
    if (error) throw new Error(`DB error checking idempotency: ${error.message}`);
    return data ? mapEntry(data) : null;
  }

  async createEntryWithEvent(input: {
    shopId: string;
    customerId: string;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    source: "voice" | "manual";
    idempotencyKey: string;
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<EntryRecord> {
    const existing = await this.findEntryByIdempotencyKey(input.shopId, input.idempotencyKey);
    if (existing) return existing;

    const { data, error } = await this.client
      .from("entries")
      .insert({
        shop_id: input.shopId,
        customer_id: input.customerId,
        type: input.type,
        amount_paise: input.amountPaise,
        note: input.note,
        source: input.source,
        idempotency_key: input.idempotencyKey,
      })
      .select("*")
      .single();

    if (error) {
      // Handle race-condition unique violation gracefully via idempotent read
      if (error.code === "23505") {
        const raced = await this.findEntryByIdempotencyKey(input.shopId, input.idempotencyKey);
        if (raced) return raced;
      }
      throw new Error(`DB error saving entry: ${error.message}`);
    }

    const entry = mapEntry(data);

    await this.client.from("entry_events").insert({
      shop_id: input.shopId,
      entry_id: entry.id,
      event_type: "created",
      actor_type: input.actorType,
      actor_id: input.actorId,
      metadata: input.metadata ?? {},
    });

    return entry;
  }

  async voidEntryWithEvent(input: {
    shopId: string;
    entryId: string;
    eventType: "voided" | "undone";
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
  }): Promise<EntryRecord | null> {
    const voidedAt = new Date().toISOString();
    const { data, error } = await this.client
      .from("entries")
      .update({ voided_at: voidedAt })
      .eq("id", input.entryId)
      .eq("shop_id", input.shopId)
      .is("voided_at", null)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(`DB error voiding entry: ${error.message}`);
    if (!data) return null;

    await this.client.from("entry_events").insert({
      shop_id: input.shopId,
      entry_id: input.entryId,
      event_type: input.eventType,
      actor_type: input.actorType,
      actor_id: input.actorId,
      metadata: { voided_at: voidedAt },
    });

    return mapEntry(data);
  }

  async createProposal(input: {
    shopId: string;
    customerId: string | null;
    proposedCustomerName: string | null;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    requiresTap: boolean;
    idempotencyKey: string;
    expiresAt: string;
  }): Promise<ProposalRecord> {
    const { data, error } = await this.client
      .from("proposals")
      .insert({
        shop_id: input.shopId,
        customer_id: input.customerId,
        proposed_customer_name: input.proposedCustomerName,
        type: input.type,
        amount_paise: input.amountPaise,
        note: input.note,
        requires_tap: input.requiresTap,
        status: "pending",
        idempotency_key: input.idempotencyKey,
        expires_at: input.expiresAt,
      })
      .select("*")
      .single();
    if (error) throw new Error(`DB error creating proposal: ${error.message}`);
    return mapProposal(data);
  }

  async getProposal(shopId: string, proposalId: string): Promise<ProposalRecord | null> {
    const { data, error } = await this.client
      .from("proposals")
      .select("*")
      .eq("id", proposalId)
      .eq("shop_id", shopId)
      .maybeSingle();
    if (error) throw new Error(`DB error loading proposal: ${error.message}`);
    return data ? mapProposal(data) : null;
  }

  async updateProposalStatus(
    shopId: string,
    proposalId: string,
    status: ProposalRecord["status"],
    confirmedAt?: string | null
  ): Promise<ProposalRecord | null> {
    const payload: Record<string, unknown> = { status };
    if (confirmedAt !== undefined) payload.confirmed_at = confirmedAt;
    const { data, error } = await this.client
      .from("proposals")
      .update(payload)
      .eq("id", proposalId)
      .eq("shop_id", shopId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(`DB error updating proposal: ${error.message}`);
    return data ? mapProposal(data) : null;
  }

  async listEntryEvents(shopId: string, limit = 50): Promise<EntryEventRecord[]> {
    const { data, error } = await this.client
      .from("entry_events")
      .select("*")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`DB error reading entry_events: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      shopId: String(row.shop_id),
      entryId: String(row.entry_id),
      eventType: row.event_type as EntryEventRecord["eventType"],
      actorType: row.actor_type as EntryEventRecord["actorType"],
      actorId: row.actor_id ? String(row.actor_id) : null,
      metadata: (row.metadata as Record<string, unknown>) ?? {},
      createdAt: String(row.created_at),
    }));
  }

  async logConversationEvent(input: {
    shopId: string;
    sessionId: string;
    role: "user" | "assistant" | "tool" | "system";
    transcript: string | null;
    toolCalls?: Record<string, unknown> | null;
    latencyMs?: number | null;
    errorCode?: string | null;
  }): Promise<void> {
    const shop = await this.getShop(input.shopId);
    const safeTranscript = shop?.transcriptOptIn ? input.transcript : null;
    await this.client.from("conversation_events").insert({
      shop_id: input.shopId,
      session_id: input.sessionId,
      role: input.role,
      transcript: safeTranscript,
      tool_calls: input.toolCalls ?? null,
      latency_ms: input.latencyMs ?? null,
      error_code: input.errorCode ?? null,
    });
  }

  async listConversationEvents(shopId: string, limit = 50): Promise<ConversationEventRecord[]> {
    const { data, error } = await this.client
      .from("conversation_events")
      .select("*")
      .eq("shop_id", shopId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(`DB error reading conversation_events: ${error.message}`);
    return (data ?? []).map((row) => ({
      id: String(row.id),
      shopId: String(row.shop_id),
      sessionId: String(row.session_id),
      role: row.role as ConversationEventRecord["role"],
      transcript: row.transcript ? String(row.transcript) : null,
      toolCalls: (row.tool_calls as Record<string, unknown>) ?? null,
      latencyMs: row.latency_ms !== null ? Number(row.latency_ms) : null,
      errorCode: row.error_code ? String(row.error_code) : null,
      createdAt: String(row.created_at),
    }));
  }

  async resetDemoShop(shopId: string): Promise<void> {
    // Only reset if explicitly demo
    const shop = await this.getShop(shopId);
    if (!shop?.isDemo) {
      throw new Error("Cannot reset a non-demo shop.");
    }
    await this.client.from("proposals").delete().eq("shop_id", shopId);
    await this.client.from("entry_events").delete().eq("shop_id", shopId);
    await this.client.from("entries").delete().eq("shop_id", shopId);
    await this.client.from("customers").delete().eq("shop_id", shopId);
    await this.client.from("conversation_events").delete().eq("shop_id", shopId);

    // Re-insert baseline demo customers & entries
    const seed = buildSeedDataset(shopId);
    await this.client.from("customers").insert(
      seed.customers.map((c) => ({
        id: c.id,
        shop_id: c.shopId,
        name: c.name,
        aliases: c.aliases,
        phone: c.phone,
        note: c.note,
      }))
    );
    await this.client.from("entries").insert(
      seed.entries.map((e) => ({
        id: e.id,
        shop_id: e.shopId,
        customer_id: e.customerId,
        type: e.type,
        amount_paise: e.amountPaise,
        note: e.note,
        source: e.source,
        idempotency_key: e.idempotencyKey,
        created_at: e.createdAt,
      }))
    );
  }

  async deleteAllShopData(shopId: string): Promise<void> {
    await this.client.from("conversation_events").delete().eq("shop_id", shopId);
    await this.client.from("proposals").delete().eq("shop_id", shopId);
    await this.client.from("entry_events").delete().eq("shop_id", shopId);
    await this.client.from("entries").delete().eq("shop_id", shopId);
    await this.client.from("customers").delete().eq("shop_id", shopId);
  }
}

function buildSeedDataset(shopId: string) {
  const now = Date.now();
  const customers: CustomerRecord[] = [
    {
      id: "00000000-0000-4000-8000-000000000101",
      shopId,
      name: "Ramesh Kumar",
      aliases: ["Ramesh", "रमेश", "Rameshh", "Gali wala Ramesh"],
      phone: "+919800000001",
      note: "Gali wala",
      createdAt: new Date(now - 7 * 86400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000102",
      shopId,
      name: "Ramesh Verma",
      aliases: ["Ramesh", "रमेश", "Dukaan wala Ramesh"],
      phone: "+919800000002",
      note: "Dukaan wala",
      createdAt: new Date(now - 6 * 86400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000103",
      shopId,
      name: "Sunita Devi",
      aliases: ["Sunita", "सुनीता", "Sunita ji"],
      phone: "+919800000003",
      note: "Pass wali colony",
      createdAt: new Date(now - 5 * 86400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000104",
      shopId,
      name: "Mohan Tailor",
      aliases: ["Mohan", "मोहन", "Tailor"],
      phone: "+919800000004",
      note: "Chai aur biscuit",
      createdAt: new Date(now - 4 * 86400_000).toISOString(),
    },
    {
      id: "00000000-0000-4000-8000-000000000105",
      shopId,
      name: "Haan",
      aliases: ["Haan ji", "हां"],
      phone: null,
      note: "Auto stand",
      createdAt: new Date(now - 3 * 86400_000).toISOString(),
    },
  ];

  const entries: EntryRecord[] = [
    {
      id: "00000000-0000-4000-8000-000000000201",
      shopId,
      customerId: "00000000-0000-4000-8000-000000000101",
      type: "credit",
      amountPaise: 45000,
      note: "Aata, cheeni",
      source: "manual",
      idempotencyKey: "seed-entry-ramesh-gali-1",
      createdAt: new Date(now - 2 * 86400_000).toISOString(),
      voidedAt: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000202",
      shopId,
      customerId: "00000000-0000-4000-8000-000000000102",
      type: "credit",
      amountPaise: 82000,
      note: "Tel aur sabzi masala",
      source: "manual",
      idempotencyKey: "seed-entry-ramesh-dukaan-1",
      createdAt: new Date(now - 1 * 86400_000).toISOString(),
      voidedAt: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000203",
      shopId,
      customerId: "00000000-0000-4000-8000-000000000103",
      type: "credit",
      amountPaise: 35000,
      note: "Doodh aur bread",
      source: "manual",
      idempotencyKey: "seed-entry-sunita-1",
      createdAt: new Date(now - 3 * 3600_000).toISOString(),
      voidedAt: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000204",
      shopId,
      customerId: "00000000-0000-4000-8000-000000000103",
      type: "payment",
      amountPaise: 20000,
      note: "Cash diya",
      source: "manual",
      idempotencyKey: "seed-entry-sunita-2",
      createdAt: new Date(now - 1 * 3600_000).toISOString(),
      voidedAt: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000205",
      shopId,
      customerId: "00000000-0000-4000-8000-000000000104",
      type: "credit",
      amountPaise: 12500,
      note: "Chai, biscuit",
      source: "manual",
      idempotencyKey: "seed-entry-mohan-1",
      createdAt: new Date(now - 30 * 60_000).toISOString(),
      voidedAt: null,
    },
  ];

  return { customers, entries };
}

/**
 * Local in-memory store ONLY used in development when Supabase keys are not yet configured,
 * or inside isolated unit tests. Never claims to be Postgres.
 */
export class LocalEphemeralStore implements LedgerStore {
  readonly persistenceMode: PersistenceMode = "local_ephemeral";

  private shops = new Map<string, ShopRecord>();
  private customers = new Map<string, CustomerRecord>();
  private entries = new Map<string, EntryRecord>();
  private proposals = new Map<string, ProposalRecord>();
  private entryEvents: EntryEventRecord[] = [];
  private conversationEvents: ConversationEventRecord[] = [];

  constructor(initialShopId = DEMO_SHOP_ID) {
    this.seedShop(initialShopId);
  }

  private seedShop(shopId: string) {
    this.shops.set(shopId, {
      id: shopId,
      ownerUserId: null,
      name: "Sharma Kirana Store (Local Preview)",
      ownerPhone: null,
      languagePref: "hinglish",
      transcriptOptIn: true,
      consentAcceptedAt: null,
      isDemo: true,
      createdAt: new Date().toISOString(),
    });
    const seed = buildSeedDataset(shopId);
    for (const c of seed.customers) this.customers.set(c.id, c);
    for (const e of seed.entries) this.entries.set(e.id, e);
  }

  async getShop(shopId: string): Promise<ShopRecord | null> {
    return this.shops.get(shopId) ?? null;
  }

  async updateShop(
    shopId: string,
    patch: Partial<Pick<ShopRecord, "name" | "languagePref" | "transcriptOptIn" | "consentAcceptedAt">>
  ): Promise<ShopRecord | null> {
    const existing = this.shops.get(shopId);
    if (!existing) return null;
    const updated: ShopRecord = { ...existing, ...patch };
    this.shops.set(shopId, updated);
    return updated;
  }

  async listCustomers(shopId: string): Promise<CustomerRecord[]> {
    return Array.from(this.customers.values())
      .filter((c) => c.shopId === shopId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createCustomer(input: {
    shopId: string;
    name: string;
    aliases?: string[];
    phone?: string | null;
    note?: string | null;
  }): Promise<CustomerRecord> {
    const rec: CustomerRecord = {
      id: crypto.randomUUID(),
      shopId: input.shopId,
      name: input.name,
      aliases: input.aliases ?? [input.name],
      phone: input.phone ?? null,
      note: input.note ?? null,
      createdAt: new Date().toISOString(),
    };
    this.customers.set(rec.id, rec);
    return rec;
  }

  async updateCustomer(
    shopId: string,
    customerId: string,
    patch: Partial<Pick<CustomerRecord, "name" | "aliases" | "phone" | "note">>
  ): Promise<CustomerRecord | null> {
    const existing = this.customers.get(customerId);
    if (!existing || existing.shopId !== shopId) return null;
    const updated = { ...existing, ...patch };
    this.customers.set(customerId, updated);
    return updated;
  }

  async listEntries(shopId: string, includeVoided = false): Promise<EntryRecord[]> {
    return Array.from(this.entries.values())
      .filter((e) => e.shopId === shopId && (includeVoided || e.voidedAt === null))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async findEntryByIdempotencyKey(
    shopId: string,
    idempotencyKey: string
  ): Promise<EntryRecord | null> {
    for (const e of this.entries.values()) {
      if (e.shopId === shopId && e.idempotencyKey === idempotencyKey) return e;
    }
    return null;
  }

  async createEntryWithEvent(input: {
    shopId: string;
    customerId: string;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    source: "voice" | "manual";
    idempotencyKey: string;
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<EntryRecord> {
    const existing = await this.findEntryByIdempotencyKey(input.shopId, input.idempotencyKey);
    if (existing) return existing;

    const entry: EntryRecord = {
      id: crypto.randomUUID(),
      shopId: input.shopId,
      customerId: input.customerId,
      type: input.type,
      amountPaise: input.amountPaise,
      note: input.note,
      source: input.source,
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date().toISOString(),
      voidedAt: null,
    };
    this.entries.set(entry.id, entry);
    this.entryEvents.unshift({
      id: crypto.randomUUID(),
      shopId: input.shopId,
      entryId: entry.id,
      eventType: "created",
      actorType: input.actorType,
      actorId: input.actorId,
      metadata: input.metadata ?? {},
      createdAt: new Date().toISOString(),
    });
    return entry;
  }

  async voidEntryWithEvent(input: {
    shopId: string;
    entryId: string;
    eventType: "voided" | "undone";
    actorType: "owner" | "demo" | "system";
    actorId: string | null;
  }): Promise<EntryRecord | null> {
    const existing = this.entries.get(input.entryId);
    if (!existing || existing.shopId !== input.shopId || existing.voidedAt !== null) {
      return null;
    }
    const voidedAt = new Date().toISOString();
    const updated = { ...existing, voidedAt };
    this.entries.set(existing.id, updated);
    this.entryEvents.unshift({
      id: crypto.randomUUID(),
      shopId: input.shopId,
      entryId: existing.id,
      eventType: input.eventType,
      actorType: input.actorType,
      actorId: input.actorId,
      metadata: { voided_at: voidedAt },
      createdAt: voidedAt,
    });
    return updated;
  }

  async createProposal(input: {
    shopId: string;
    customerId: string | null;
    proposedCustomerName: string | null;
    type: "credit" | "payment";
    amountPaise: number;
    note: string | null;
    requiresTap: boolean;
    idempotencyKey: string;
    expiresAt: string;
  }): Promise<ProposalRecord> {
    const prop: ProposalRecord = {
      id: crypto.randomUUID(),
      shopId: input.shopId,
      customerId: input.customerId,
      proposedCustomerName: input.proposedCustomerName,
      type: input.type,
      amountPaise: input.amountPaise,
      note: input.note,
      requiresTap: input.requiresTap,
      status: "pending",
      idempotencyKey: input.idempotencyKey,
      createdAt: new Date().toISOString(),
      expiresAt: input.expiresAt,
      confirmedAt: null,
    };
    this.proposals.set(prop.id, prop);
    return prop;
  }

  async getProposal(shopId: string, proposalId: string): Promise<ProposalRecord | null> {
    const p = this.proposals.get(proposalId);
    return p && p.shopId === shopId ? p : null;
  }

  async updateProposalStatus(
    shopId: string,
    proposalId: string,
    status: ProposalRecord["status"],
    confirmedAt?: string | null
  ): Promise<ProposalRecord | null> {
    const p = this.proposals.get(proposalId);
    if (!p || p.shopId !== shopId) return null;
    const updated: ProposalRecord = {
      ...p,
      status,
      confirmedAt: confirmedAt !== undefined ? confirmedAt : p.confirmedAt,
    };
    this.proposals.set(proposalId, updated);
    return updated;
  }

  async listEntryEvents(shopId: string, limit = 50): Promise<EntryEventRecord[]> {
    return this.entryEvents.filter((e) => e.shopId === shopId).slice(0, limit);
  }

  async logConversationEvent(input: {
    shopId: string;
    sessionId: string;
    role: "user" | "assistant" | "tool" | "system";
    transcript: string | null;
    toolCalls?: Record<string, unknown> | null;
    latencyMs?: number | null;
    errorCode?: string | null;
  }): Promise<void> {
    const shop = await this.getShop(input.shopId);
    this.conversationEvents.unshift({
      id: crypto.randomUUID(),
      shopId: input.shopId,
      sessionId: input.sessionId,
      role: input.role,
      transcript: shop?.transcriptOptIn ? input.transcript : null,
      toolCalls: input.toolCalls ?? null,
      latencyMs: input.latencyMs ?? null,
      errorCode: input.errorCode ?? null,
      createdAt: new Date().toISOString(),
    });
  }

  async listConversationEvents(shopId: string, limit = 50): Promise<ConversationEventRecord[]> {
    return this.conversationEvents.filter((e) => e.shopId === shopId).slice(0, limit);
  }

  async resetDemoShop(shopId: string): Promise<void> {
    for (const [id, c] of this.customers.entries()) {
      if (c.shopId === shopId) this.customers.delete(id);
    }
    for (const [id, e] of this.entries.entries()) {
      if (e.shopId === shopId) this.entries.delete(id);
    }
    for (const [id, p] of this.proposals.entries()) {
      if (p.shopId === shopId) this.proposals.delete(id);
    }
    this.entryEvents = this.entryEvents.filter((e) => e.shopId !== shopId);
    this.conversationEvents = this.conversationEvents.filter((e) => e.shopId !== shopId);
    this.seedShop(shopId);
  }

  async deleteAllShopData(shopId: string): Promise<void> {
    for (const [id, c] of this.customers.entries()) {
      if (c.shopId === shopId) this.customers.delete(id);
    }
    for (const [id, e] of this.entries.entries()) {
      if (e.shopId === shopId) this.entries.delete(id);
    }
    for (const [id, p] of this.proposals.entries()) {
      if (p.shopId === shopId) this.proposals.delete(id);
    }
    this.entryEvents = this.entryEvents.filter((e) => e.shopId !== shopId);
    this.conversationEvents = this.conversationEvents.filter((e) => e.shopId !== shopId);
  }
}

const globalForStore = globalThis as unknown as {
  __munimLocalStore?: LocalEphemeralStore;
};

export function getLocalEphemeralStore(): LocalEphemeralStore {
  if (!globalForStore.__munimLocalStore) {
    globalForStore.__munimLocalStore = new LocalEphemeralStore(DEMO_SHOP_ID);
  }
  return globalForStore.__munimLocalStore;
}

