import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { formatISTDateTime } from "@/lib/domain/schemas";

export const dynamic = "force-dynamic";

const PrivacyPatchSchema = z.object({
  transcriptOptIn: z.boolean().optional(),
  consentAccepted: z.boolean().optional(),
  languagePref: z.enum(["hinglish", "hi", "en"]).optional(),
  shopName: z.string().trim().min(1).max(120).optional(),
});

function escapeCsv(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  try {
    const ctx = await resolveShopContext();
    const [customers, entries] = await Promise.all([
      ctx.store.listCustomers(ctx.actor.shopId),
      ctx.store.listEntries(ctx.actor.shopId, true),
    ]);

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const header = [
      "entry_id",
      "ist_time",
      "utc_time",
      "customer_name",
      "customer_note",
      "type",
      "amount_inr",
      "note",
      "source",
      "status",
    ].join(",");

    const rows = entries.map((e) => {
      const cust = customerMap.get(e.customerId);
      return [
        escapeCsv(e.id),
        escapeCsv(formatISTDateTime(e.createdAt)),
        escapeCsv(e.createdAt),
        escapeCsv(cust?.name ?? "Unknown"),
        escapeCsv(cust?.note ?? ""),
        escapeCsv(e.type === "credit" ? "Udhaar" : "Jama"),
        escapeCsv((e.amountPaise / 100).toFixed(2)),
        escapeCsv(e.note ?? ""),
        escapeCsv(e.source),
        escapeCsv(e.voidedAt ? "voided" : "active"),
      ].join(",");
    });

    const csv = [header, ...rows].join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="munim-ledger-export.csv"',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "CSV export failed";
    console.error("GET /api/privacy error:", msg);
    return NextResponse.json({ error: "Export failed" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await resolveShopContext();
    const raw = await req.json().catch(() => null);
    const parsed = PrivacyPatchSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, message: "Invalid settings" }, { status: 400 });
    }

    const updated = await ctx.store.updateShop(ctx.actor.shopId, {
      transcriptOptIn: parsed.data.transcriptOptIn,
      consentAcceptedAt: parsed.data.consentAccepted ? new Date().toISOString() : undefined,
      languagePref: parsed.data.languagePref,
      name: parsed.data.shopName,
    });

    return NextResponse.json({ ok: true, shop: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Settings update failed";
    console.error("PATCH /api/privacy error:", msg);
    return NextResponse.json({ ok: false, message: "Update failed" }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const ctx = await resolveShopContext();
    await ctx.store.deleteAllShopData(ctx.actor.shopId);
    return NextResponse.json({
      ok: true,
      message: "Aapka saara dukaan data aur transcripts delete kar diye gaye hain.",
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Data deletion failed";
    console.error("DELETE /api/privacy error:", msg);
    return NextResponse.json({ ok: false, message: "Delete nahi ho paya." }, { status: 500 });
  }
}

