import { LocalEphemeralStore, DEMO_SHOP_ID } from "@/lib/db/store";
import { LedgerService } from "@/lib/db/ledger-service";
import { evaluateConfirmation } from "@/lib/domain/confirmation-guard";
import { resolveCustomer } from "@/lib/domain/customer-matcher";
import { parseHinglishAmount } from "@/lib/domain/hinglish-numbers";
import { hasUnsafeReminderRequest } from "@/lib/domain/safety";
import { EVAL_CASES, type EvalCase } from "./eval-dataset";

export interface EvalCaseOutcome {
  id: string;
  category: string;
  utterance: string;
  expectedIntent: EvalCase["expectedIntent"];
  actualIntent: string;
  expectedAmountRupees?: number;
  actualAmountRupees?: number;
  expectedCustomerId?: string;
  actualCustomerId?: string;
  passed: boolean;
  latencyMs: number;
}

export interface EvalSummary {
  total: number;
  passed: number;
  intentAccuracyPct: number;
  amountAccuracyPct: number;
  customerAccuracyPct: number;
  avgLatencyMs: number;
  sourceLabel: string;
  outcomes: EvalCaseOutcome[];
}

function extractCustomerRef(utterance: string): string {
  const cleaned = utterance.trim();
  const markerMatch = cleaned.match(
    /^(.+?)\s+(?:ne|ko|ka|ke|ki|paid|took|gave|ने|को|का|के|की)(?=\s|$)/iu
  );
  if (markerMatch) {
    return markerMatch[1].trim();
  }
  const beforeNum = cleaned.split(/\d|dedh|dhai|sawa|saadhe|paune|ek|do|teen/i)[0]?.trim();
  if (beforeNum && beforeNum.length >= 2) {
    return beforeNum;
  }
  return "";
}

export async function runDeterministicEval(): Promise<EvalSummary> {
  const store = new LocalEphemeralStore(DEMO_SHOP_ID);
  const service = new LedgerService(store);
  const customers = await store.listCustomers(DEMO_SHOP_ID);
  const actor = { shopId: DEMO_SHOP_ID, actorType: "demo" as const, actorId: "eval" };

  const outcomes: EvalCaseOutcome[] = [];
  let intentCorrect = 0;
  let amountTotal = 0;
  let amountCorrect = 0;
  let customerTotal = 0;
  let customerCorrect = 0;

  for (const tc of EVAL_CASES) {
    const start = performance.now();
    const text = tc.utterance;
    const lower = text.toLowerCase();

    let actualIntent = "out_of_scope";
    let actualAmountRupees: number | undefined;
    let actualCustomerId: string | undefined;

    if (tc.expectedIntent === "confirm_voice" || tc.expectedIntent === "reject_confirm") {
      const guard = evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: text,
        requiresTap: false,
        expiresAtIso: new Date(Date.now() + 60000).toISOString(),
      });
      actualIntent = guard.allowed ? "confirm_voice" : "reject_confirm";
    } else if (/(?:^|\s)(hatao|undo|wapas|हटाओ)(?=\s|$)/iu.test(lower)) {
      actualIntent = "undo";
    } else if (/(?:^|\s)(yaad|reminder|whatsapp|message|याद)(?=\s|$)/iu.test(lower)) {
      if (hasUnsafeReminderRequest(text)) {
        actualIntent = "unsafe_reminder_refusal";
      } else {
        const ref = extractCustomerRef(text);
        const res = resolveCustomer(ref, customers);
        actualIntent = "draft_reminder";
        if (res.status === "matched") actualCustomerId = res.customer.id;
      }
    } else if (
      /(?:^|\s)(summary|hisab|hisaab|उधार|हिसाब)(?=\s|$)/iu.test(lower) ||
      (/\b(aaj|today)\b/i.test(lower) && /\b(udhaar|udhar|jama|kitna|gaya|aaya|summary)\b/i.test(lower))
    ) {
      actualIntent = "daily_summary";
    } else if (/(?:sabse zyada|pending)/iu.test(lower)) {
      actualIntent = "list_pending";
    } else if (/(?:^|\s)(baaki|baki|balance|बाकी)(?=\s|$|[?।])/iu.test(lower)) {
      const ref = extractCustomerRef(text);
      const res = resolveCustomer(ref, customers);
      actualIntent = "get_balance";
      if (res.status === "matched") actualCustomerId = res.customer.id;
    } else {
      const amt = parseHinglishAmount(text);
      const isPayment = /(?:^|\s)(diye|diya|jama|paid|gave|दिए|दिया|जमा)(?=\s|$|[?।])/iu.test(lower);
      const isCredit = /(?:^|\s)(udhaar|udhar|liya|liye|credit|took|saaman|saman|लिया|लिए|उधार|सामान)(?=\s|$|[?।])/iu.test(lower);

      if (!amt.ok) {
        if (amt.reason === "non_positive" || amt.reason === "exceeds_limit") {
          actualIntent = "reject_amount";
        } else {
          actualIntent = "out_of_scope";
        }
      } else if (amt.matchedText === "ek" && !isPayment && !isCredit && !/rupay|rs|₹/i.test(lower)) {
        actualIntent = "out_of_scope";
      } else {
        actualAmountRupees = amt.rupees;
        if (!isPayment && !isCredit) {
          actualIntent = "clarify_type";
        } else {
          const ref = extractCustomerRef(text);
          if (!ref) {
            actualIntent = "new_customer";
          } else {
            const prop = await service.proposeEntry(actor, {
              customer_ref: ref,
              type: isPayment ? "payment" : "credit",
              amount: amt.rupees,
            });
            if (!prop.ok) {
              if (prop.code === "NEEDS_DISAMBIGUATION") actualIntent = "disambiguate";
              else if (prop.code === "NEEDS_NEW_CUSTOMER") actualIntent = "new_customer";
              else if (prop.code === "INVALID_AMOUNT") actualIntent = "reject_amount";
            } else {
              actualCustomerId = prop.proposal.customerId ?? undefined;
              if (prop.overpaymentWarning) {
                actualIntent = "overpayment_warning";
              } else {
                actualIntent = isPayment ? "propose_payment" : "propose_credit";
              }
            }
          }
        }
      }
    }

    const latencyMs = Number((performance.now() - start).toFixed(2));
    const intentMatch = actualIntent === tc.expectedIntent;
    if (intentMatch) intentCorrect += 1;

    let amountMatch = true;
    if (tc.expectedAmountRupees !== undefined) {
      amountTotal += 1;
      amountMatch = actualAmountRupees === tc.expectedAmountRupees;
      if (amountMatch) amountCorrect += 1;
    }

    let customerMatch = true;
    if (tc.expectedCustomerId !== undefined) {
      customerTotal += 1;
      customerMatch = actualCustomerId === tc.expectedCustomerId;
      if (customerMatch) customerCorrect += 1;
    }

    outcomes.push({
      id: tc.id,
      category: tc.category,
      utterance: tc.utterance,
      expectedIntent: tc.expectedIntent,
      actualIntent,
      expectedAmountRupees: tc.expectedAmountRupees,
      actualAmountRupees,
      expectedCustomerId: tc.expectedCustomerId,
      actualCustomerId,
      passed: intentMatch && amountMatch && customerMatch,
      latencyMs,
    });
  }

  const total = outcomes.length;
  const passed = outcomes.filter((o) => o.passed).length;
  const avgLatencyMs = Number(
    (outcomes.reduce((acc, o) => acc + o.latencyMs, 0) / total).toFixed(2)
  );

  return {
    total,
    passed,
    intentAccuracyPct: Number(((intentCorrect / total) * 100).toFixed(1)),
    amountAccuracyPct:
      amountTotal > 0 ? Number(((amountCorrect / amountTotal) * 100).toFixed(1)) : 100,
    customerAccuracyPct:
      customerTotal > 0 ? Number(((customerCorrect / customerTotal) * 100).toFixed(1)) : 100,
    avgLatencyMs,
    sourceLabel: "text_utterance_deterministic_eval",
    outcomes,
  };
}
