import { describe, expect, it } from "vitest";
import { LedgerService } from "@/lib/db/ledger-service";
import { DEMO_SHOP_ID, LocalEphemeralStore } from "@/lib/db/store";

describe("LedgerService end-to-end flows & edge cases", () => {
  const actor = { shopId: DEMO_SHOP_ID, actorType: "demo" as const, actorId: "test" };

  it("proposes, confirms once, prevents double-confirm, and supports idempotent undo", async () => {
    const store = new LocalEphemeralStore(DEMO_SHOP_ID);
    const service = new LedgerService(store);

    const prop = await service.proposeEntry(actor, {
      customer_ref: "Sunita",
      type: "credit",
      amount: "dedh sau",
      note: "chai, biscuit",
    });
    expect(prop.ok).toBe(true);
    if (!prop.ok) return;

    const conf1 = await service.confirmEntry(actor, {
      proposal_id: prop.proposal.id,
      source: "tap",
    });
    expect(conf1.ok).toBe(true);
    if (!conf1.ok) return;
    expect(conf1.alreadyConfirmed).toBe(false);

    // Double confirmation returns same entry idempotently without creating duplicate
    const conf2 = await service.confirmEntry(actor, {
      proposal_id: prop.proposal.id,
      source: "tap",
    });
    expect(conf2.ok).toBe(true);
    if (!conf2.ok) return;
    expect(conf2.alreadyConfirmed).toBe(true);
    expect(conf2.entry.id).toBe(conf1.entry.id);

    // Undo specific entry once, second undo on same entry id returns ALREADY_UNDONE
    const undo1 = await service.undoLastEntry(actor, {}, conf1.entry.id);
    expect(undo1.ok).toBe(true);
    const undo2 = await service.undoLastEntry(actor, {}, conf1.entry.id);
    expect(undo2.ok).toBe(false);
    expect(undo2).toMatchObject({ code: "ALREADY_UNDONE" });
  });

  it("triggers duplicate guard within 2 minutes and overpayment warning", async () => {
    const store = new LocalEphemeralStore(DEMO_SHOP_ID);
    const service = new LedgerService(store);

    // Seed has Mohan Tailor with 125 INR credit at t - 30 min; create a fresh credit now
    const p1 = await service.proposeEntry(actor, {
      customer_ref: "Mohan",
      type: "credit",
      amount: "100",
    });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    await service.confirmEntry(actor, { proposal_id: p1.proposal.id, source: "tap" });

    // Duplicate credit within 2 minutes
    const pDup = await service.proposeEntry(actor, {
      customer_ref: "Mohan",
      type: "credit",
      amount: "100",
    });
    expect(pDup.ok).toBe(true);
    if (pDup.ok) {
      expect(pDup.duplicateWarning).toBe(true);
    }

    // Payment greater than current balance (Mohan balance is 225)
    const pOver = await service.proposeEntry(actor, {
      customer_ref: "Mohan",
      type: "payment",
      amount: "500",
    });
    expect(pOver.ok).toBe(true);
    if (pOver.ok) {
      expect(pOver.overpaymentWarning).toBe(true);
      expect(pOver.spokenHint).toContain("advance hai ya galti");
    }
  });

  it("handles renamed customers and network retry idempotency", async () => {
    const store = new LocalEphemeralStore(DEMO_SHOP_ID);
    const service = new LedgerService(store);

    const customers = await store.listCustomers(DEMO_SHOP_ID);
    const mohan = customers.find((c) => c.name === "Mohan Tailor")!;
    await store.updateCustomer(DEMO_SHOP_ID, mohan.id, { name: "Mohan Masterji" });

    const bal = await service.getBalance(DEMO_SHOP_ID, { customer_ref: "Mohan Masterji" });
    expect(bal.ok).toBe(true);

    // Network drop mid-write retry with identical idempotency key
    const r1 = await service.createManualEntry(actor, {
      customer_id: mohan.id,
      type: "credit",
      amount_rupees: 75,
      idempotency_key: "retry-same-key-1234",
    });
    const r2 = await service.createManualEntry(actor, {
      customer_id: mohan.id,
      type: "credit",
      amount_rupees: 75,
      idempotency_key: "retry-same-key-1234",
    });
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.entry.id).toBe(r2.entry.id);
    }
  });
});

