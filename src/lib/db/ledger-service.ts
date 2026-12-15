import { evaluateConfirmation } from "@/lib/domain/confirmation-guard";
import { resolveCustomer } from "@/lib/domain/customer-matcher";
import {
  formatRupeesFromPaise,
  parseHinglishAmount,
} from "@/lib/domain/hinglish-numbers";
import {
  buildPoliteWhatsAppReminder,
  hasUnsafeReminderRequest,
  sanitizeUntrustedText,
} from "@/lib/domain/safety";
import {
  CancelEntryArgsSchema,
  ConfirmEntryArgsSchema,
  DailySummaryArgsSchema,
  DraftReminderArgsSchema,
  GetBalanceArgsSchema,
  ListPendingArgsSchema,
  ManualEntryRequestSchema,
  ProposeEntryArgsSchema,
  UndoLastEntryArgsSchema,
  getISTDayBoundsUTC,
} from "@/lib/domain/schemas";
import type { LedgerStore } from "./store";
import type {
  CustomerBalanceSummary,
  CustomerRecord,
  DailySummaryResult,
  EntryRecord,
  LedgerSnapshot,
  ProposalRecord,
} from "./types";

export interface ActorContext {
  shopId: string;
  actorType: "owner" | "demo" | "system";
  actorId: string | null;
}

function getTapThresholdPaise(): number {
  const inr = Number(process.env.TAP_CONFIRM_THRESHOLD_INR ?? "5000");
  return (Number.isFinite(inr) && inr > 0 ? inr : 5000) * 100;
}

function getMaxEntryRupees(): number {
  const inr = Number(process.env.MAX_ENTRY_AMOUNT_INR ?? "500000");
  return Number.isFinite(inr) && inr > 0 ? inr : 500000;
}

export function computeBalances(
  customers: CustomerRecord[],
  entries: EntryRecord[]
): CustomerBalanceSummary[] {
  const map = new Map<string, CustomerBalanceSummary>();
  for (const c of customers) {
    map.set(c.id, {
      customer: c,
      creditPaise: 0,
      paymentPaise: 0,
      pendingPaise: 0,
      lastEntryAt: null,
    });
  }

  for (const e of entries) {
    if (e.voidedAt !== null) continue;
    const row = map.get(e.customerId);
    if (!row) continue;
    if (e.type === "credit") {
      row.creditPaise += e.amountPaise;
    } else {
      row.paymentPaise += e.amountPaise;
    }
    row.pendingPaise = row.creditPaise - row.paymentPaise;
    if (!row.lastEntryAt || e.createdAt > row.lastEntryAt) {
      row.lastEntryAt = e.createdAt;
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.pendingPaise !== a.pendingPaise) return b.pendingPaise - a.pendingPaise;
    return a.customer.name.localeCompare(b.customer.name);
  });
}

export function computeDailySummary(
  balances: CustomerBalanceSummary[],
  entries: EntryRecord[],
  istDate?: string
): DailySummaryResult {
  const bounds = getISTDayBoundsUTC(istDate);
  let totalCreditPaise = 0;
  let totalPaymentPaise = 0;
  let entryCount = 0;

  for (const e of entries) {
    if (e.voidedAt !== null) continue;
    if (e.createdAt >= bounds.startUtcIso && e.createdAt <= bounds.endUtcIso) {
      entryCount += 1;
      if (e.type === "credit") totalCreditPaise += e.amountPaise;
      else totalPaymentPaise += e.amountPaise;
    }
  }

  const topPending = balances.filter((b) => b.pendingPaise > 0).slice(0, 3);

  return {
    istDate: bounds.istDate,
    totalCreditPaise,
    totalPaymentPaise,
    netCreditPaise: totalCreditPaise - totalPaymentPaise,
    entryCount,
    topPending,
  };
}

export class LedgerService {
  constructor(private readonly store: LedgerStore) {}

  async getSnapshot(shopId: string): Promise<LedgerSnapshot | null> {
    const shop = await this.store.getShop(shopId);
    if (!shop) return null;

    const [customers, entries] = await Promise.all([
      this.store.listCustomers(shopId),
      this.store.listEntries(shopId, false),
    ]);

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const balances = computeBalances(customers, entries);
    const dailySummary = computeDailySummary(balances, entries);
    const recentEntries = entries.slice(0, 20).map((e) => ({
      ...e,
      customerName: customerMap.get(e.customerId)?.name ?? "Unknown",
    }));

    return {
      shop,
      persistenceMode: this.store.persistenceMode,
      balances,
      recentEntries,
      dailySummary,
    };
  }

  async proposeEntry(actor: ActorContext, rawArgs: unknown) {
    const parsedArgs = ProposeEntryArgsSchema.safeParse(rawArgs);
    if (!parsedArgs.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Maaf kijiye, naam ya rakam samajh nahi aayi. Dobara bolenge?",
        details: parsedArgs.error.flatten(),
      };
    }

    const { customer_ref, type, amount, note, create_if_missing, idempotency_key } =
      parsedArgs.data;

    const amountStr = typeof amount === "number" ? String(amount) : amount;
    const parsedAmount = parseHinglishAmount(amountStr, {
      maxRupees: getMaxEntryRupees(),
    });
    if (!parsedAmount.ok) {
      return {
        ok: false as const,
        code: "INVALID_AMOUNT",
        spokenHint: parsedAmount.message,
      };
    }

    const [customers, entries] = await Promise.all([
      this.store.listCustomers(actor.shopId),
      this.store.listEntries(actor.shopId, false),
    ]);

    const resolution = resolveCustomer(customer_ref, customers);

    if (resolution.status === "ambiguous") {
      return {
        ok: false as const,
        code: "NEEDS_DISAMBIGUATION",
        spokenHint: resolution.prompt,
        candidates: resolution.candidates.map((c) => ({
          id: c.id,
          name: c.name,
          note: c.note,
        })),
      };
    }

    let resolvedCustomer: CustomerRecord | null = null;
    let proposedCustomerName: string | null = null;

    if (resolution.status === "not_found") {
      if (!create_if_missing) {
        return {
          ok: false as const,
          code: "NEEDS_NEW_CUSTOMER",
          spokenHint: resolution.prompt,
          customerName: sanitizeUntrustedText(customer_ref, 100),
        };
      }
      proposedCustomerName = sanitizeUntrustedText(customer_ref, 100);
    } else {
      resolvedCustomer = resolution.customer;
    }

    const balances = computeBalances(customers, entries);
    const currentBalancePaise = resolvedCustomer
      ? balances.find((b) => b.customer.id === resolvedCustomer.id)?.pendingPaise ?? 0
      : 0;

    // Duplicate check within last 2 minutes
    const twoMinutesAgoIso = new Date(Date.now() - 120_000).toISOString();
    const duplicateWarning = resolvedCustomer
      ? entries.some(
          (e) =>
            e.customerId === resolvedCustomer.id &&
            e.type === type &&
            e.amountPaise === parsedAmount.paise &&
            e.createdAt >= twoMinutesAgoIso
        )
      : false;

    // Payment > balance check
    const overpaymentWarning =
      type === "payment" &&
      resolvedCustomer !== null &&
      parsedAmount.paise > Math.max(0, currentBalancePaise);

    const safeNote = note ? sanitizeUntrustedText(note, 240) : null;
    const requiresTap = parsedAmount.paise > getTapThresholdPaise();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const proposalKey = idempotency_key ?? `prop-${crypto.randomUUID()}`;

    const proposal: ProposalRecord = await this.store.createProposal({
      shopId: actor.shopId,
      customerId: resolvedCustomer ? resolvedCustomer.id : null,
      proposedCustomerName,
      type,
      amountPaise: parsedAmount.paise,
      note: safeNote,
      requiresTap,
      idempotencyKey: proposalKey,
      expiresAt,
    });

    const displayName = resolvedCustomer?.name ?? proposedCustomerName ?? customer_ref;
    const typeLabel = type === "credit" ? "udhaar" : "jama";
    const amountLabel = formatRupeesFromPaise(parsedAmount.paise);

    let spokenHint = `${displayName}, ${amountLabel} ${typeLabel}, theek hai?`;
    if (duplicateWarning) {
      spokenHint = `Abhi hi ${displayName} ka ${amountLabel} ${typeLabel} likha tha, dobara likhun?`;
    } else if (overpaymentWarning) {
      const baaki = formatRupeesFromPaise(Math.max(0, currentBalancePaise));
      spokenHint = `${displayName} ka baaki sirf ${baaki} hai, yeh ${amountLabel} advance hai ya galti?`;
    } else if (requiresTap) {
      spokenHint = `${displayName}, ${amountLabel} ${typeLabel}. Badi rakam hai, screen par Haan dabayein.`;
    }

    return {
      ok: true as const,
      proposal,
      customerName: displayName,
      currentBalancePaise,
      duplicateWarning,
      overpaymentWarning,
      spokenHint,
    };
  }

  async confirmEntry(actor: ActorContext, rawArgs: unknown) {
    const parsedArgs = ConfirmEntryArgsSchema.safeParse(rawArgs);
    if (!parsedArgs.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Proposal ID galat hai.",
      };
    }

    const { proposal_id, source, user_transcript } = parsedArgs.data;
    const proposal = await this.store.getProposal(actor.shopId, proposal_id);
    if (!proposal) {
      return {
        ok: false as const,
        code: "NOT_FOUND",
        spokenHint: "Yeh entry proposal nahi mila.",
      };
    }

    // Idempotent check if already confirmed
    if (proposal.status === "confirmed") {
      const existing = await this.store.findEntryByIdempotencyKey(
        actor.shopId,
        proposal.idempotencyKey
      );
      if (existing) {
        return {
          ok: true as const,
          entry: existing,
          alreadyConfirmed: true,
          spokenHint: "Yeh entry pehle hi save ho chuki hai.",
        };
      }
      return {
        ok: false as const,
        code: "ALREADY_USED",
        spokenHint: "Yeh proposal pehle hi use ho chuka hai.",
      };
    }

    if (proposal.status !== "pending") {
      return {
        ok: false as const,
        code: "NOT_PENDING",
        spokenHint: "Yeh proposal cancel ya expire ho chuka hai.",
      };
    }

    const guard = evaluateConfirmation({
      source,
      userTranscript: user_transcript,
      requiresTap: proposal.requiresTap,
      expiresAtIso: proposal.expiresAt,
    });

    if (!guard.allowed) {
      if (guard.reason === "expired") {
        await this.store.updateProposalStatus(actor.shopId, proposal.id, "expired");
        return {
          ok: false as const,
          code: "EXPIRED",
          spokenHint: "Samay poora ho gaya, kripya dobara bolein.",
        };
      }
      if (guard.reason === "requires_tap") {
        return {
          ok: false as const,
          code: "REQUIRES_TAP",
          spokenHint: "Badi rakam ke liye screen par Haan button dabayein.",
        };
      }
      if (guard.reason === "negated") {
        await this.store.updateProposalStatus(actor.shopId, proposal.id, "cancelled");
        return {
          ok: false as const,
          code: "NEGATED",
          spokenHint: "Theek hai, nahi likha. Naya amount batayein.",
        };
      }
      return {
        ok: false as const,
        code: "CONFIRMATION_REQUIRED",
        spokenHint: "Kripya Haan bolein ya Haan button dabayein.",
      };
    }

    let customerId = proposal.customerId;
    let customerName = proposal.proposedCustomerName ?? "Customer";

    if (!customerId) {
      const newCustomer = await this.store.createCustomer({
        shopId: actor.shopId,
        name: proposal.proposedCustomerName ?? "Naya Customer",
      });
      customerId = newCustomer.id;
      customerName = newCustomer.name;
    } else {
      const customers = await this.store.listCustomers(actor.shopId);
      customerName = customers.find((c) => c.id === customerId)?.name ?? customerName;
    }

    const entry = await this.store.createEntryWithEvent({
      shopId: actor.shopId,
      customerId,
      type: proposal.type,
      amountPaise: proposal.amountPaise,
      note: proposal.note,
      source: "voice",
      idempotencyKey: proposal.idempotencyKey,
      actorType: actor.actorType,
      actorId: actor.actorId,
      metadata: {
        proposal_id: proposal.id,
        confirmation_source: source,
      },
    });

    await this.store.updateProposalStatus(
      actor.shopId,
      proposal.id,
      "confirmed",
      new Date().toISOString()
    );

    const amountLabel = formatRupeesFromPaise(entry.amountPaise);
    const typeLabel = entry.type === "credit" ? "udhaar" : "jama";

    return {
      ok: true as const,
      entry,
      customerName,
      alreadyConfirmed: false,
      spokenHint: `Likh liya: ${customerName}, ${amountLabel} ${typeLabel}.`,
    };
  }

  async cancelEntry(actor: ActorContext, rawArgs: unknown) {
    const parsedArgs = CancelEntryArgsSchema.safeParse(rawArgs);
    if (!parsedArgs.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Cancel karne ke liye valid proposal nahi mila.",
      };
    }

    const proposal = await this.store.getProposal(actor.shopId, parsedArgs.data.proposal_id);
    if (!proposal || proposal.status !== "pending") {
      return {
        ok: false as const,
        code: "NOT_PENDING",
        spokenHint: "Koi pending entry nahi hai.",
      };
    }

    await this.store.updateProposalStatus(actor.shopId, proposal.id, "cancelled");
    return {
      ok: true as const,
      spokenHint: "Theek hai, entry radd kar di hai.",
    };
  }

  async createManualEntry(actor: ActorContext, rawBody: unknown) {
    const parsed = ManualEntryRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        message: "Sahi customer aur rakam bharein.",
        details: parsed.error.flatten(),
      };
    }

    const {
      customer_id,
      customer_name,
      customer_note,
      customer_phone,
      type,
      amount_rupees,
      note,
      idempotency_key,
    } = parsed.data;

    let targetCustomerId = customer_id ?? null;
    let resolvedName = customer_name ?? "Customer";

    if (!targetCustomerId) {
      if (!customer_name) {
        return {
          ok: false as const,
          code: "MISSING_CUSTOMER",
          message: "Customer chunein ya naya naam likhein.",
        };
      }
      const created = await this.store.createCustomer({
        shopId: actor.shopId,
        name: sanitizeUntrustedText(customer_name, 100),
        note: customer_note ? sanitizeUntrustedText(customer_note, 240) : null,
        phone: customer_phone ?? null,
      });
      targetCustomerId = created.id;
      resolvedName = created.name;
    } else {
      const customers = await this.store.listCustomers(actor.shopId);
      const found = customers.find((c) => c.id === targetCustomerId);
      if (!found) {
        return {
          ok: false as const,
          code: "CUSTOMER_NOT_FOUND",
          message: "Customer nahi mila.",
        };
      }
      resolvedName = found.name;
    }

    const amountPaise = Math.round(amount_rupees * 100);
    const entry = await this.store.createEntryWithEvent({
      shopId: actor.shopId,
      customerId: targetCustomerId,
      type,
      amountPaise,
      note: note ? sanitizeUntrustedText(note, 240) : null,
      source: "manual",
      idempotencyKey: idempotency_key,
      actorType: actor.actorType,
      actorId: actor.actorId,
      metadata: { manual: true },
    });

    return {
      ok: true as const,
      entry,
      customerName: resolvedName,
    };
  }

  async undoLastEntry(actor: ActorContext, rawArgs: unknown, specificEntryId?: string) {
    const parsedArgs = UndoLastEntryArgsSchema.safeParse(rawArgs ?? {});
    if (!parsedArgs.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Undo nahi ho paya.",
      };
    }

    const [entries, customers] = await Promise.all([
      this.store.listEntries(actor.shopId, Boolean(specificEntryId)),
      this.store.listCustomers(actor.shopId),
    ]);

    const target = specificEntryId
      ? entries.find((e) => e.id === specificEntryId)
      : entries[0];

    if (!target) {
      return {
        ok: false as const,
        code: "NOTHING_TO_UNDO",
        spokenHint: "Abhi hatane ke liye koi entry nahi hai.",
      };
    }

    if (target.voidedAt !== null) {
      return {
        ok: false as const,
        code: "ALREADY_UNDONE",
        spokenHint: "Yeh entry pehle hi hata di gayi hai.",
      };
    }

    const voided = await this.store.voidEntryWithEvent({
      shopId: actor.shopId,
      entryId: target.id,
      eventType: "undone",
      actorType: actor.actorType,
      actorId: actor.actorId,
    });

    if (!voided) {
      return {
        ok: false as const,
        code: "ALREADY_UNDONE",
        spokenHint: "Yeh entry pehle hi hata di gayi hai.",
      };
    }

    const customerName =
      customers.find((c) => c.id === voided.customerId)?.name ?? "Customer";
    const amountLabel = formatRupeesFromPaise(voided.amountPaise);

    return {
      ok: true as const,
      voidedEntry: voided,
      customerName,
      spokenHint: `${customerName} ki ${amountLabel} wali aakhri entry hata di hai.`,
    };
  }

  async getBalance(shopId: string, rawArgs: unknown) {
    const parsedArgs = GetBalanceArgsSchema.safeParse(rawArgs);
    if (!parsedArgs.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Kis customer ka hisaab dekhna hai?",
      };
    }

    const [customers, entries] = await Promise.all([
      this.store.listCustomers(shopId),
      this.store.listEntries(shopId, false),
    ]);

    const resolution = resolveCustomer(parsedArgs.data.customer_ref, customers);
    if (resolution.status === "ambiguous") {
      return {
        ok: false as const,
        code: "NEEDS_DISAMBIGUATION",
        spokenHint: resolution.prompt,
        candidates: resolution.candidates,
      };
    }
    if (resolution.status === "not_found") {
      return {
        ok: false as const,
        code: "NOT_FOUND",
        spokenHint: `${parsedArgs.data.customer_ref} naam ka customer abhi list mein nahi hai.`,
      };
    }

    const balances = computeBalances(customers, entries);
    const summary = balances.find((b) => b.customer.id === resolution.customer.id)!;
    const recent = entries
      .filter((e) => e.customerId === resolution.customer.id)
      .slice(0, 5);

    let spokenHint: string;
    if (summary.pendingPaise > 0) {
      spokenHint = `${summary.customer.name} ka ${formatRupeesFromPaise(summary.pendingPaise)} baaki hai.`;
    } else if (summary.pendingPaise < 0) {
      spokenHint = `${summary.customer.name} ka ${formatRupeesFromPaise(Math.abs(summary.pendingPaise))} advance jama hai.`;
    } else {
      spokenHint = `${summary.customer.name} ka hisaab bilkul barabar hai, koi baaki nahi.`;
    }

    return {
      ok: true as const,
      summary,
      recentEntries: recent,
      spokenHint,
    };
  }

  async listPending(shopId: string, rawArgs: unknown) {
    const parsed = ListPendingArgsSchema.safeParse(rawArgs ?? {});
    const limit = parsed.success ? parsed.data.limit : 10;

    const [customers, entries] = await Promise.all([
      this.store.listCustomers(shopId),
      this.store.listEntries(shopId, false),
    ]);

    const pending = computeBalances(customers, entries)
      .filter((b) => b.pendingPaise > 0)
      .slice(0, limit);

    if (pending.length === 0) {
      return {
        ok: true as const,
        pending: [],
        spokenHint: "Abhi kisi par koi udhaar baaki nahi hai.",
      };
    }

    const top = pending[0];
    return {
      ok: true as const,
      pending,
      spokenHint: `Sabse zyada ${top.customer.name} par ${formatRupeesFromPaise(top.pendingPaise)} baaki hai.`,
    };
  }

  async dailySummary(shopId: string, rawArgs: unknown) {
    const parsed = DailySummaryArgsSchema.safeParse(rawArgs ?? {});
    const istDate = parsed.success ? parsed.data.date : undefined;

    const [customers, entries] = await Promise.all([
      this.store.listCustomers(shopId),
      this.store.listEntries(shopId, false),
    ]);

    const balances = computeBalances(customers, entries);
    const summary = computeDailySummary(balances, entries, istDate);

    const creditLabel = formatRupeesFromPaise(summary.totalCreditPaise);
    const paymentLabel = formatRupeesFromPaise(summary.totalPaymentPaise);
    const topStr =
      summary.topPending.length > 0
        ? ` Sabse zyada baaki: ${summary.topPending
            .map((t) => `${t.customer.name} (${formatRupeesFromPaise(t.pendingPaise)})`)
            .join(", ")}.`
        : "";

    return {
      ok: true as const,
      summary,
      spokenHint: `Aaj ${creditLabel} udhaar gaya aur ${paymentLabel} jama aaya.${topStr}`,
    };
  }

  async draftReminder(shopId: string, rawArgs: unknown, rawUserContext?: string) {
    const parsed = DraftReminderArgsSchema.safeParse(rawArgs);
    if (!parsed.success) {
      return {
        ok: false as const,
        code: "INVALID_ARGS",
        spokenHint: "Kis customer ke liye reminder banana hai?",
      };
    }

    if (rawUserContext && hasUnsafeReminderRequest(rawUserContext)) {
      return {
        ok: false as const,
        code: "UNSAFE_REMINDER",
        spokenHint:
          "Maaf kijiye, main dhamki ya sakht shabdon wala sandesh nahi bana sakta. Vinamra yaad-dihani hi bhej sakte hain.",
      };
    }

    const [shop, customers, entries] = await Promise.all([
      this.store.getShop(shopId),
      this.store.listCustomers(shopId),
      this.store.listEntries(shopId, false),
    ]);

    const resolution = resolveCustomer(parsed.data.customer_ref, customers);
    if (resolution.status === "ambiguous") {
      return {
        ok: false as const,
        code: "NEEDS_DISAMBIGUATION",
        spokenHint: resolution.prompt,
        candidates: resolution.candidates,
      };
    }
    if (resolution.status === "not_found") {
      return {
        ok: false as const,
        code: "NOT_FOUND",
        spokenHint: `${parsed.data.customer_ref} naam ka customer nahi mila.`,
      };
    }

    const balances = computeBalances(customers, entries);
    const bal = balances.find((b) => b.customer.id === resolution.customer.id);
    const pendingPaise = bal?.pendingPaise ?? 0;

    if (pendingPaise <= 0) {
      return {
        ok: false as const,
        code: "NO_PENDING_BALANCE",
        spokenHint: `${resolution.customer.name} ka koi udhaar baaki nahi hai.`,
      };
    }

    const { message, waUrl } = buildPoliteWhatsAppReminder({
      customerName: resolution.customer.name,
      shopName: shop?.name ?? "Hamari Dukaan",
      pendingRupees: pendingPaise / 100,
      phone: resolution.customer.phone,
      tone: parsed.data.tone,
    });

    return {
      ok: true as const,
      customer: resolution.customer,
      pendingPaise,
      message,
      waUrl,
      spokenHint: waUrl
        ? `${resolution.customer.name} ke liye WhatsApp sandesh tayyar hai. Screen par bhejne ke liye dabayein.`
        : `${resolution.customer.name} ke liye sandesh tayyar hai. Unka phone number jodne par WhatsApp seedha khulega.`,
    };
  }
}
