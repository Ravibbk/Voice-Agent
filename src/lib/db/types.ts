export type PersistenceMode = "supabase_postgres" | "local_ephemeral";

export interface ShopRecord {
  id: string;
  ownerUserId: string | null;
  name: string;
  ownerPhone: string | null;
  languagePref: "hinglish" | "hi" | "en";
  transcriptOptIn: boolean;
  consentAcceptedAt: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface CustomerRecord {
  id: string;
  shopId: string;
  name: string;
  aliases: string[];
  phone: string | null;
  note: string | null;
  createdAt: string;
}

export interface EntryRecord {
  id: string;
  shopId: string;
  customerId: string;
  type: "credit" | "payment";
  amountPaise: number;
  note: string | null;
  source: "voice" | "manual";
  idempotencyKey: string;
  createdAt: string;
  voidedAt: string | null;
}

export interface ProposalRecord {
  id: string;
  shopId: string;
  customerId: string | null;
  proposedCustomerName: string | null;
  type: "credit" | "payment";
  amountPaise: number;
  note: string | null;
  requiresTap: boolean;
  status: "pending" | "confirmed" | "cancelled" | "expired";
  idempotencyKey: string;
  createdAt: string;
  expiresAt: string;
  confirmedAt: string | null;
}

export interface EntryEventRecord {
  id: string;
  shopId: string;
  entryId: string;
  eventType: "created" | "voided" | "undone";
  actorType: "owner" | "demo" | "system";
  actorId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ConversationEventRecord {
  id: string;
  shopId: string;
  sessionId: string;
  role: "user" | "assistant" | "tool" | "system";
  transcript: string | null;
  toolCalls: Record<string, unknown> | null;
  latencyMs: number | null;
  errorCode: string | null;
  createdAt: string;
}

export interface CustomerBalanceSummary {
  customer: CustomerRecord;
  creditPaise: number;
  paymentPaise: number;
  pendingPaise: number;
  lastEntryAt: string | null;
}

export interface DailySummaryResult {
  istDate: string;
  totalCreditPaise: number;
  totalPaymentPaise: number;
  netCreditPaise: number;
  entryCount: number;
  topPending: CustomerBalanceSummary[];
}

export interface LedgerSnapshot {
  shop: ShopRecord;
  persistenceMode: PersistenceMode;
  balances: CustomerBalanceSummary[];
  recentEntries: Array<EntryRecord & { customerName: string }>;
  dailySummary: DailySummaryResult;
}

