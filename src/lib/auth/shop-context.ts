import { cookies } from "next/headers";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
  isSupabaseConfigured,
} from "@/lib/db/supabase-server";
import {
  DEMO_SHOP_ID,
  getLocalEphemeralStore,
  SupabaseLedgerStore,
  type LedgerStore,
} from "@/lib/db/store";
import type { ActorContext } from "@/lib/db/ledger-service";

export const DEMO_MODE_COOKIE = "munim_mode";

export interface ResolvedShopContext {
  store: LedgerStore;
  actor: ActorContext;
  isDemo: boolean;
}

/**
 * Resolves the authenticated shop (via Supabase Auth) or isolated Demo shop.
 * Never trusts client-supplied shop_id.
 */
export async function resolveShopContext(options?: {
  preferDemo?: boolean;
}): Promise<ResolvedShopContext> {
  const cookieStore = await cookies();
  const modeCookie = cookieStore.get(DEMO_MODE_COOKIE)?.value;
  const forceDemo = options?.preferDemo || modeCookie === "demo";

  if (!isSupabaseConfigured()) {
    // Local development / local E2E preview only (honestly flagged as persistenceMode: "local_ephemeral")
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_EPHEMERAL_STORE !== "true") {
      throw new Error("Supabase environment variables are required in production.");
    }
    return {
      store: getLocalEphemeralStore(),
      actor: {
        shopId: DEMO_SHOP_ID,
        actorType: "demo",
        actorId: "local-demo",
      },
      isDemo: true,
    };
  }

  if (!forceDemo) {
    const serverClient = await createSupabaseServerClient();
    if (serverClient) {
      const {
        data: { user },
      } = await serverClient.auth.getUser();

      if (user) {
        const store = new SupabaseLedgerStore(serverClient);
        // Look up or auto-provision the user's own shop (scoped by RLS owner_user_id = auth.uid())
        const { data: existingShop } = await serverClient
          .from("shops")
          .select("id")
          .eq("owner_user_id", user.id)
          .eq("is_demo", false)
          .limit(1)
          .maybeSingle();

        let shopId = existingShop?.id ? String(existingShop.id) : null;
        if (!shopId) {
          const defaultShopName =
            (user.user_metadata?.full_name as string | undefined) ||
            user.email?.split("@")[0] ||
            "Meri Dukaan";
          const { data: created, error } = await serverClient
            .from("shops")
            .insert({
              owner_user_id: user.id,
              name: `${defaultShopName} Kirana`,
              language_pref: "hinglish",
              transcript_opt_in: true,
              is_demo: false,
            })
            .select("id")
            .single();
          if (error) {
            throw new Error(`Could not initialize shop for user: ${error.message}`);
          }
          shopId = String(created.id);
        }

        return {
          store,
          actor: {
            shopId,
            actorType: "owner",
            actorId: user.id,
          },
          isDemo: false,
        };
      }
    }
  }

  // Isolated Demo Shop (uses service role strictly scoped to DEMO_SHOP_ID where is_demo = true)
  const adminClient = createSupabaseAdminClient();
  if (!adminClient) {
    throw new Error("Supabase admin client unavailable for demo mode.");
  }
  const store = new SupabaseLedgerStore(adminClient);
  const demoShop = await store.getShop(DEMO_SHOP_ID);
  if (!demoShop) {
    await adminClient.from("shops").insert({
      id: DEMO_SHOP_ID,
      owner_user_id: null,
      name: "Sharma Kirana Store (Demo)",
      language_pref: "hinglish",
      transcript_opt_in: true,
      is_demo: true,
    });
    await store.resetDemoShop(DEMO_SHOP_ID);
  }

  return {
    store,
    actor: {
      shopId: DEMO_SHOP_ID,
      actorType: "demo",
      actorId: "demo-visitor",
    },
    isDemo: true,
  };
}

