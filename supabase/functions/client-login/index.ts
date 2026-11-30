// Creates or resets a client's app login. Caller must be the client's coach or an admin
// (checked by the database through client_app_access, which runs under the caller's own token).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

function tempPassword() {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint32Array(12));
  const s = Array.from(r, (n) => a[n % a.length]).join("");
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    const { client_id } = await req.json();
    if (!client_id) return json({ error: "client_id is required" }, 400);

    const acc = await asCaller.rpc("client_app_access", { cid: client_id });
    if (acc.error) return json({ error: "Not allowed" }, 403);

    const { data: cl, error: ce } = await admin.from("clients").select("id, email, auth_user_id, erased_at").eq("id", client_id).single();
    if (ce || !cl || cl.erased_at) return json({ error: "Client not found" }, 404);
    if (!cl.email) return json({ error: "Add the client's email first" }, 400);

    const pw = tempPassword();
    if (cl.auth_user_id) {
      const { data: p } = await admin.from("profiles").select("role").eq("id", cl.auth_user_id).single();
      if (p && p.role !== "client") return json({ error: "This login belongs to a staff account" }, 409);
      const up = await admin.auth.admin.updateUserById(cl.auth_user_id, { password: pw, user_metadata: { must_change_password: true } });
      if (up.error) return json({ error: up.error.message }, 400);
      return json({ email: up.data.user?.email, temp_password: pw, reset: true });
    }

    const cr = await admin.auth.admin.createUser({ email: cl.email, password: pw, email_confirm: true, user_metadata: { must_change_password: true } });
    if (cr.error) {
      return json({ error: /already/i.test(cr.error.message) ? "A login with this email already exists. Use a different email." : cr.error.message }, 409);
    }
    // the on_auth_user_created trigger links the login to the client by email; make sure it did
    await admin.from("clients").update({ auth_user_id: cr.data.user!.id }).eq("id", client_id).is("auth_user_id", null);
    return json({ email: cl.email, temp_password: pw, reset: false });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
