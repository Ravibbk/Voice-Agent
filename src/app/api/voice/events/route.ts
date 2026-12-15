import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { sanitizeUntrustedText } from "@/lib/domain/safety";

export const dynamic = "force-dynamic";

const VoiceEventSchema = z.object({
  sessionId: z.string().trim().min(1).max(100),
  role: z.enum(["user", "assistant", "system"]),
  transcript: z.string().max(1000).nullable().optional(),
  latencyMs: z.number().int().min(0).max(600000).nullable().optional(),
  errorCode: z.string().max(100).nullable().optional(),
});

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = VoiceEventSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    const ctx = await resolveShopContext();
    await ctx.store.logConversationEvent({
      shopId: ctx.actor.shopId,
      sessionId: parsed.data.sessionId,
      role: parsed.data.role,
      transcript: parsed.data.transcript
        ? sanitizeUntrustedText(parsed.data.transcript, 500)
        : null,
      latencyMs: parsed.data.latencyMs ?? null,
      errorCode: parsed.data.errorCode ?? null,
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

