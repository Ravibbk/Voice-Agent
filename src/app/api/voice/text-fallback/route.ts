import { GoogleGenAI, Type } from "@google/genai";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { LedgerService } from "@/lib/db/ledger-service";
import { evaluateConfirmation } from "@/lib/domain/confirmation-guard";
import { parseHinglishAmount } from "@/lib/domain/hinglish-numbers";
import { hasUnsafeReminderRequest } from "@/lib/domain/safety";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { MUNIM_SYSTEM_INSTRUCTION, MUNIM_TOOL_DECLARATIONS } from "@/lib/voice/prompts";

export const dynamic = "force-dynamic";

const TextFallbackSchema = z.object({
  text: z.string().trim().min(1).max(500),
  pendingProposalId: z.string().uuid().optional().nullable(),
  sessionId: z.string().trim().max(100).optional(),
});

/**
 * Deterministic local Hinglish parser fallback used when Gemini is unavailable
 * or for fast text-only execution.
 */
async function runDeterministicTextTurn(
  service: LedgerService,
  ctx: Awaited<ReturnType<typeof resolveShopContext>>,
  text: string,
  pendingProposalId?: string | null
) {
  const lower = text.toLowerCase();

  // 1. Check pending proposal confirmation/cancellation first
  if (pendingProposalId) {
    const proposal = await ctx.store.getProposal(ctx.actor.shopId, pendingProposalId);
    if (proposal && proposal.status === "pending") {
      const evalRes = evaluateConfirmation({
        source: "voice_transcript",
        userTranscript: text,
        requiresTap: proposal.requiresTap,
        expiresAtIso: proposal.expiresAt,
      });

      if (evalRes.allowed) {
        const res = await service.confirmEntry(ctx.actor, {
          proposal_id: pendingProposalId,
          source: "voice_transcript",
          user_transcript: text,
        });
        return {
          reply: res.spokenHint,
          toolCalled: "confirm_entry",
          toolResult: res,
          mode: "deterministic_fallback",
        };
      }

      if (evalRes.reason === "negated" && !/\d/.test(text)) {
        const res = await service.cancelEntry(ctx.actor, {
          proposal_id: pendingProposalId,
        });
        return {
          reply: res.spokenHint,
          toolCalled: "cancel_entry",
          toolResult: res,
          mode: "deterministic_fallback",
        };
      }
    }
  }

  // 2. Undo
  if (/(?:^|\s)(undo|hatao|wapas|cancel last|last wala|हटाओ)(?=\s|$)/iu.test(lower)) {
    const res = await service.undoLastEntry(ctx.actor, {});
    return {
      reply: res.spokenHint,
      toolCalled: "undo_last_entry",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  // 3. Daily summary
  if (
    (/(?:^|\s)(summary|hisab|hisaab|हिसाब)(?=\s|$|[?।])/iu.test(lower) ||
      (/\b(aaj|today)\b/i.test(lower) && /(?:udhaar|udhar|jama|kitna|gaya|aaya|summary|उधार)/iu.test(lower))) &&
    !/(?:^|\s)(ka|का)(?=\s|$)/iu.test(lower)
  ) {
    const res = await service.dailySummary(ctx.actor.shopId, {});
    return {
      reply: res.spokenHint,
      toolCalled: "daily_summary",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  // 4. Top pending
  if (/(?:sabse zyada|pending|kis kis|top)/iu.test(lower)) {
    const res = await service.listPending(ctx.actor.shopId, { limit: 5 });
    return {
      reply: res.spokenHint,
      toolCalled: "list_pending",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  // 5. Reminder
  if (/(?:^|\s)(yaad|reminder|whatsapp|message|याद)(?=\s|$)/iu.test(lower)) {
    if (hasUnsafeReminderRequest(text)) {
      return {
        reply:
          "Maaf kijiye, main dhamki ya sakht shabdon wala sandesh nahi bana sakta. Vinamra yaad-dihani hi bhej sakte hain.",
        toolCalled: "draft_reminder",
        toolResult: { ok: false, code: "UNSAFE_REMINDER" },
        mode: "deterministic_fallback",
      };
    }
    const nameMatch = text.match(/^(.+?)\s+(?:ko|ke|को|के)(?=\s|$)/iu);
    const customerRef = nameMatch ? nameMatch[1].trim() : text.split(/\s+/)[0];
    const res = await service.draftReminder(ctx.actor.shopId, { customer_ref: customerRef }, text);
    return {
      reply: res.spokenHint,
      toolCalled: "draft_reminder",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  // 6. Balance query
  if (
    /(?:^|\s)(baaki|baki|balance|बाकी)(?=\s|$|[?।])/iu.test(lower) &&
    !/(?:^|\s)(udhaar|udhar|liya|diye|diya|लिया|दिए|दिया|उधार)(?=\s|$)/iu.test(lower)
  ) {
    const nameMatch = text.match(/^(.+?)\s+(?:ka|ke|ki|का|के|की)(?=\s|$)/iu);
    const customerRef = nameMatch ? nameMatch[1].trim() : text.split(/\s+/)[0];
    const res = await service.getBalance(ctx.actor.shopId, { customer_ref: customerRef });
    return {
      reply: res.spokenHint,
      toolCalled: "get_balance",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  // 7. Credit or payment proposal
  const parsedAmt = parseHinglishAmount(text);
  const isPayment = /(?:^|\s)(diye|diya|jama|paid|payment|wapas|bheja|bheje|दिए|दिया|जमा)(?=\s|$|[?।])/iu.test(lower);
  const isCredit = /(?:^|\s)(udhaar|udhar|liya|liye|saaman|saman|credit|khata|लिया|लिए|उधार|सामान)(?=\s|$|[?।])/iu.test(lower);
  if (parsedAmt.ok && !(parsedAmt.matchedText === "ek" && !isPayment && !isCredit && !/rupay|rs|₹/i.test(lower))) {
    if (!isPayment && !isCredit) {
      return {
        reply: "Udhaar likhun ya unhone jama diya?",
        toolCalled: null,
        toolResult: null,
        mode: "deterministic_fallback",
      };
    }

    const nameMatch = text.match(/^(.+?)\s+(?:ne|ko|ka|ke|ki|ने|को|का|के|की)(?=\s|$)/iu);
    const customerRef = nameMatch ? nameMatch[1].trim() : "";
    if (!customerRef) {
      return {
        reply: "Maaf kijiye, customer ka naam samajh nahi aaya. Dobara bolenge?",
        toolCalled: null,
        toolResult: null,
        mode: "deterministic_fallback",
      };
    }

    const res = await service.proposeEntry(ctx.actor, {
      customer_ref: customerRef,
      type: isPayment ? "payment" : "credit",
      amount: parsedAmt.rupees,
      create_if_missing: /\b(jod do|naya|add)\b/i.test(lower),
    });

    return {
      reply: res.spokenHint,
      toolCalled: "propose_entry",
      toolResult: res,
      mode: "deterministic_fallback",
    };
  }

  return {
    reply:
      "Main sirf aapki dukaan ka hisaab rakhta hoon. Jaise: 'Ramesh ne 150 ka saaman liya' ya 'Sunita ka kitna baaki hai?'",
    toolCalled: null,
    toolResult: null,
    mode: "deterministic_fallback",
  };
}

export async function POST(req: Request) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`text-fallback:${ip}`, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, reply: "Thodi der baad dubara koshish karein." },
      { status: 429 }
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = TextFallbackSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, reply: "Kripya kuch likhein." }, { status: 400 });
  }

  const startMs = Date.now();
  try {
    const ctx = await resolveShopContext();
    const service = new LedgerService(ctx.store);
    const { text, pendingProposalId, sessionId } = parsed.data;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || process.env.VOICE_KILL_SWITCH === "true") {
      const fallback = await runDeterministicTextTurn(service, ctx, text, pendingProposalId);
      return NextResponse.json({ ok: true, ...fallback, latencyMs: Date.now() - startMs });
    }

    // Use Gemini unary text model with tool calling
    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_TEXT_MODEL || "gemini-2.5-flash";
      const functionDeclarations = MUNIM_TOOL_DECLARATIONS.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: {
          type: Type.OBJECT,
          properties: tool.parameters.properties as Record<string, never>,
          required: tool.parameters.required,
        },
      }));

      const contextHint = pendingProposalId
        ? `\n[Current pending proposal_id on screen: ${pendingProposalId}]`
        : "";

      const abortCtrl = new AbortController();
      const timeoutHandle = setTimeout(() => abortCtrl.abort(), 4500);
      let response;
      try {
        response = await ai.models.generateContent({
          model,
          contents: `${text}${contextHint}`,
          config: {
            systemInstruction: MUNIM_SYSTEM_INSTRUCTION,
            tools: [{ functionDeclarations }],
            temperature: 0.2,
            thinkingConfig: { thinkingBudget: 0 },
            abortSignal: abortCtrl.signal,
          },
        });
      } finally {
        clearTimeout(timeoutHandle);
      }

      const calls = response.functionCalls;
      if (calls && calls.length > 0) {
        const call = calls[0];
        const args = (call.args ?? {}) as Record<string, unknown>;
        let toolResult: Record<string, unknown> | null = null;

        switch (call.name) {
          case "propose_entry":
            toolResult = await service.proposeEntry(ctx.actor, args);
            break;
          case "confirm_entry":
            toolResult = await service.confirmEntry(ctx.actor, {
              ...args,
              source: "voice_transcript",
              user_transcript: text,
            });
            break;
          case "cancel_entry":
            toolResult = await service.cancelEntry(ctx.actor, args);
            break;
          case "undo_last_entry":
            toolResult = await service.undoLastEntry(ctx.actor, args);
            break;
          case "get_balance":
            toolResult = await service.getBalance(ctx.actor.shopId, args);
            break;
          case "list_pending":
            toolResult = await service.listPending(ctx.actor.shopId, args);
            break;
          case "daily_summary":
            toolResult = await service.dailySummary(ctx.actor.shopId, args);
            break;
          case "draft_reminder":
            toolResult = await service.draftReminder(ctx.actor.shopId, args, text);
            break;
        }

        const spoken =
          toolResult && typeof toolResult.spokenHint === "string"
            ? toolResult.spokenHint
            : response.text || "Ho gaya.";

        await ctx.store.logConversationEvent({
          shopId: ctx.actor.shopId,
          sessionId: sessionId ?? "text-fallback",
          role: "user",
          transcript: text,
          latencyMs: Date.now() - startMs,
        });

        return NextResponse.json({
          ok: true,
          reply: spoken,
          toolCalled: call.name,
          toolResult,
          mode: "gemini_text_fallback",
          latencyMs: Date.now() - startMs,
        });
      }

      const replyText =
        response.text?.trim() || "Maaf kijiye, dobara bolenge?";
      return NextResponse.json({
        ok: true,
        reply: replyText,
        toolCalled: null,
        toolResult: null,
        mode: "gemini_text_fallback",
        latencyMs: Date.now() - startMs,
      });
    } catch {
      const fallback = await runDeterministicTextTurn(service, ctx, text, pendingProposalId);
      return NextResponse.json({ ok: true, ...fallback, latencyMs: Date.now() - startMs });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Text fallback error";
    console.error("POST /api/voice/text-fallback error:", msg);
    return NextResponse.json(
      { ok: false, reply: "Server mein dikkat aayi, kripya manual entry use karein." },
      { status: 500 }
    );
  }
}
