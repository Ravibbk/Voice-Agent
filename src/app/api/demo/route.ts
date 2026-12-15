import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { DEMO_MODE_COOKIE, resolveShopContext } from "@/lib/auth/shop-context";
import { DEMO_SHOP_ID } from "@/lib/db/store";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const DemoActionSchema = z.object({
  action: z.enum(["enter", "exit", "reset"]),
});

export async function POST(req: Request) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`demo-action:${ip}`, 30, 60 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, message: "Demo reset limit poori ho gayi, thodi der baad try karein." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = DemoActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Invalid demo action" }, { status: 400 });
  }

  const cookieStore = await cookies();
  const { action } = parsed.data;

  if (action === "enter") {
    cookieStore.set(DEMO_MODE_COOKIE, "demo", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return NextResponse.json({ ok: true, mode: "demo" });
  }

  if (action === "exit") {
    cookieStore.delete(DEMO_MODE_COOKIE);
    return NextResponse.json({ ok: true, mode: "auth" });
  }

  // reset
  try {
    const ctx = await resolveShopContext({ preferDemo: true });
    if (!ctx.isDemo) {
      return NextResponse.json({ ok: false, message: "Only demo shop can be reset" }, { status: 403 });
    }
    await ctx.store.resetDemoShop(DEMO_SHOP_ID);
    return NextResponse.json({ ok: true, reset: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Demo reset failed";
    console.error("POST /api/demo error:", msg);
    return NextResponse.json({ ok: false, message: "Demo reset nahi ho paya." }, { status: 500 });
  }
}

