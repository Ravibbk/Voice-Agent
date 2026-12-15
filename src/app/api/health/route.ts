import { NextResponse } from "next/server";
import { createSupabaseAdminClient, isSupabaseConfigured } from "@/lib/db/supabase-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_EPHEMERAL_STORE !== "true") {
      return NextResponse.json(
        {
          ok: false,
          persistenceMode: "unavailable",
          timestamp,
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        persistenceMode: "local_ephemeral",
        voiceConfigured: Boolean(process.env.GEMINI_API_KEY),
        timestamp,
      },
      { status: 200 }
    );
  }

  try {
    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json(
        { ok: false, persistenceMode: "unavailable", timestamp },
        { status: 503 }
      );
    }

    const { error } = await admin.from("shops").select("id").limit(1);
    if (error) {
      return NextResponse.json(
        {
          ok: false,
          persistenceMode: "supabase_postgres",
          error: "database_check_failed",
          timestamp,
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        persistenceMode: "supabase_postgres",
        voiceConfigured: Boolean(process.env.GEMINI_API_KEY),
        timestamp,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, persistenceMode: "unavailable", timestamp },
      { status: 503 }
    );
  }
}

