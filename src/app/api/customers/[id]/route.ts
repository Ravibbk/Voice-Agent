import { NextResponse } from "next/server";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { sanitizeUntrustedText } from "@/lib/domain/safety";
import { UpdateCustomerSchema } from "@/lib/domain/schemas";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  try {
    const ctx = await resolveShopContext();
    const raw = await req.json().catch(() => null);
    const parsed = UpdateCustomerSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, message: "Sahi customer jaankari bharein." },
        { status: 400 }
      );
    }

    const patch: {
      name?: string;
      phone?: string | null;
      note?: string | null;
      aliases?: string[];
    } = {};

    if (parsed.data.name !== undefined) {
      patch.name = sanitizeUntrustedText(parsed.data.name, 100);
    }
    if (parsed.data.phone !== undefined) {
      patch.phone = parsed.data.phone;
    }
    if (parsed.data.note !== undefined) {
      patch.note = parsed.data.note ? sanitizeUntrustedText(parsed.data.note, 240) : null;
    }
    if (parsed.data.aliases !== undefined) {
      patch.aliases = parsed.data.aliases.map((a) => sanitizeUntrustedText(a, 100));
    }

    const updated = await ctx.store.updateCustomer(ctx.actor.shopId, id, patch);
    if (!updated) {
      return NextResponse.json({ ok: false, message: "Customer nahi mila." }, { status: 404 });
    }

    return NextResponse.json({ ok: true, customer: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update customer";
    console.error("PATCH /api/customers/[id] error:", msg);
    return NextResponse.json({ ok: false, message: "Update nahi ho paya." }, { status: 500 });
  }
}

