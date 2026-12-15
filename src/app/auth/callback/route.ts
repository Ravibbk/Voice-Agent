import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/db/supabase-server";
import { DEMO_MODE_COOKIE } from "@/lib/auth/shop-context";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const res = NextResponse.redirect(`${origin}${next}`);
        res.cookies.delete(DEMO_MODE_COOKIE);
        return res;
      }
    }
  }

  return NextResponse.redirect(`${origin}/?auth_error=1`);
}

