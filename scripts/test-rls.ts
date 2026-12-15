/**
 * Real Supabase Row Level Security (RLS) isolation verification script.
 * Creates two temporary auth users (Shop A and Shop B), inserts data in each using
 * their own user JWTs (anon key + user session, NOT service role), and proves
 * Shop A cannot read or mutate Shop B's rows.
 */
import { createClient } from "@supabase/supabase-js";

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey || !serviceKey) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const suffix = Date.now();
  const emailA = `rls-shop-a-${suffix}@example.com`;
  const emailB = `rls-shop-b-${suffix}@example.com`;
  const password = `MunimRlsTest!${suffix}`;

  const { data: userA, error: errA } = await admin.auth.admin.createUser({
    email: emailA,
    password,
    email_confirm: true,
  });
  const { data: userB, error: errB } = await admin.auth.admin.createUser({
    email: emailB,
    password,
    email_confirm: true,
  });

  if (errA || errB || !userA.user || !userB.user) {
    throw new Error(`Failed creating test users: ${errA?.message || errB?.message}`);
  }

  try {
    const clientA = createClient(url, anonKey);
    const clientB = createClient(url, anonKey);

    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    const { data: shopA, error: sErrA } = await clientA
      .from("shops")
      .insert({ owner_user_id: userA.user.id, name: "Shop A RLS Test", is_demo: false })
      .select("id")
      .single();
    if (sErrA || !shopA) throw new Error(`Shop A insert failed: ${sErrA?.message}`);

    const { data: shopB, error: sErrB } = await clientB
      .from("shops")
      .insert({ owner_user_id: userB.user.id, name: "Shop B RLS Test", is_demo: false })
      .select("id")
      .single();
    if (sErrB || !shopB) throw new Error(`Shop B insert failed: ${sErrB?.message}`);

    await clientB.from("customers").insert({
      shop_id: shopB.id,
      name: "Secret Customer B",
      aliases: ["SecretB"],
    });

    // Shop A queries Shop B's shop & customers via anon+JWT (must return 0 rows!)
    const { data: leakedShops } = await clientA.from("shops").select("*").eq("id", shopB.id);
    const { data: leakedCustomers } = await clientA
      .from("customers")
      .select("*")
      .eq("shop_id", shopB.id);

    if ((leakedShops?.length ?? 0) !== 0 || (leakedCustomers?.length ?? 0) !== 0) {
      throw new Error("RLS FAILURE: Shop A was able to read Shop B rows!");
    }

    // Shop A attempts to insert a customer into Shop B (must fail RLS!)
    const { error: crossInsertErr } = await clientA.from("customers").insert({
      shop_id: shopB.id,
      name: "Injected By A",
    });
    if (!crossInsertErr) {
      throw new Error("RLS FAILURE: Shop A was able to insert into Shop B!");
    }

    console.log("RLS VERIFICATION PASSED: Shop A got 0 rows from Shop B and cross-shop insert was blocked.");
  } finally {
    await admin.auth.admin.deleteUser(userA.user.id);
    await admin.auth.admin.deleteUser(userB.user.id);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

