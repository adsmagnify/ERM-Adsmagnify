import { createClient as createVerifierClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireSupabaseEnv } from "@/lib/supabase/env";

export async function verifyAdminPassword(actorId: string, password: string) {
  if (!password) {
    return { error: "Enter your password to confirm this change." };
  }

  const admin = createAdminClient();
  const { data: actor } = await admin
    .from("profiles")
    .select("email")
    .eq("id", actorId)
    .maybeSingle();

  const email = actor?.email?.trim();
  if (!email) {
    return { error: "Could not verify this admin account." };
  }

  const { url, key } = requireSupabaseEnv();
  const verifier = createVerifierClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await verifier.auth.signInWithPassword({
    email,
    password,
  });

  if (error || data.user?.id !== actorId) {
    return { error: "Password is incorrect." };
  }

  await verifier.auth.signOut();
  return {};
}
