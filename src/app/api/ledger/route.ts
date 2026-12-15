import { NextResponse } from "next/server";
import { resolveShopContext } from "@/lib/auth/shop-context";
import { LedgerService } from "@/lib/db/ledger-service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const ctx = await resolveShopContext();
    const service = new LedgerService(ctx.store);
    const snapshot = await service.getSnapshot(ctx.actor.shopId);

    if (!snapshot) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    return NextResponse.json(snapshot);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load ledger";
    console.error("GET /api/ledger error:", msg);
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await resolveShopContext();
    const service = new LedgerService(ctx.store);
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON" }, { status: 400 });
    }

    const result = await service.createManualEntry(ctx.actor, body);
    if (!result.ok) {
      return NextResponse.json(result, { status: 400 });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to create entry";
    console.error("POST /api/ledger error:", msg);
    return NextResponse.json(
      { ok: false, message: "Entry save nahi ho payi." },
      { status: 500 }
    );
  }
}

