import { NextResponse } from "next/server";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { LedgerService } from "@/lib/db/ledger-service";
import { redactPhone } from "@/lib/domain/safety";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_TOOLS = new Set([
  "propose_entry",
  "confirm_entry",
  "cancel_entry",
  "undo_last_entry",
  "get_balance",
  "list_pending",
  "daily_summary",
  "draft_reminder",
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ tool: string }> }
) {
  const { tool } = await context.params;
  if (!ALLOWED_TOOLS.has(tool)) {
    return NextResponse.json({ ok: false, error: "Unknown tool" }, { status: 404 });
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`tool:${ip}`, 120, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "rate_limited", spokenHint: "Bahut tez requests aa rahi hain, ek pal rukein." },
      { status: 429 }
    );
  }

  try {
    const ctx = await resolveShopContext();
    const service = new LedgerService(ctx.store);
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sessionId = typeof body._sessionId === "string" ? body._sessionId : "web-session";
    const entryId = typeof body.entry_id === "string" ? body.entry_id : undefined;
    const rawUserContext =
      typeof body._userContext === "string" ? body._userContext : undefined;

    let result: Record<string, unknown>;

    switch (tool) {
      case "propose_entry":
        result = await service.proposeEntry(ctx.actor, body);
        break;
      case "confirm_entry":
        result = await service.confirmEntry(ctx.actor, body);
        break;
      case "cancel_entry":
        result = await service.cancelEntry(ctx.actor, body);
        break;
      case "undo_last_entry":
        result = await service.undoLastEntry(ctx.actor, body, entryId);
        break;
      case "get_balance":
        result = await service.getBalance(ctx.actor.shopId, body);
        break;
      case "list_pending":
        result = await service.listPending(ctx.actor.shopId, body);
        break;
      case "daily_summary":
        result = await service.dailySummary(ctx.actor.shopId, body);
        break;
      case "draft_reminder":
        result = await service.draftReminder(ctx.actor.shopId, body, rawUserContext);
        break;
      default:
        return NextResponse.json({ ok: false, error: "Unknown tool" }, { status: 404 });
    }

    await ctx.store.logConversationEvent({
      shopId: ctx.actor.shopId,
      sessionId,
      role: "tool",
      transcript: null,
      toolCalls: {
        tool,
        ok: Boolean(result.ok),
        code: typeof result.code === "string" ? result.code : null,
      },
      errorCode: result.ok ? null : String(result.code ?? "TOOL_ERROR"),
    });

    // Ensure phone numbers are never logged raw in server console
    if (process.env.NODE_ENV !== "production" && tool === "draft_reminder" && result.customer) {
      const c = result.customer as { phone?: string | null };
      if (c.phone) {
        console.debug(`[tool:${tool}] drafted reminder for ${redactPhone(c.phone)}`);
      }
    }

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Tool execution failed";
    console.error(`[tool:${tool}] error:`, msg);
    return NextResponse.json(
      {
        ok: false,
        code: "SERVER_ERROR",
        spokenHint: "Server mein dikkat aayi, kripya dubara koshish karein.",
      },
      { status: 500 }
    );
  }
}

