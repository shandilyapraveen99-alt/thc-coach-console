// Self sign-up: creates the login only. The questionnaire is completed by the signed-in user
// through public.complete_signup(), which links the client to a coach.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const { email, password, website } = await req.json();
    if (website) return json({ ok: true });
    const em = String(email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(em) || em.length > 120) return json({ error: "Enter a valid email" }, 400);
    const pw = String(password ?? "");
    if (pw.length < 10 || pw.length > 72) return json({ error: "Password must be 10 to 72 characters" }, 400);

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const ipHash = await sha(ip + (Deno.env.get("SUPABASE_URL") ?? ""));
    const since = new Date(Date.now() - 3600e3).toISOString();
    const per = await admin.from("signup_attempts").select("ip_hash", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("at", since);
    const all = await admin.from("signup_attempts").select("ip_hash", { count: "exact", head: true }).not("ip_hash", "like", "v:%").gte("at", since);
    if ((per.count ?? 0) >= 5 || (all.count ?? 0) >= 200) return json({ error: "Too many attempts. Try again in an hour." }, 429);
    await admin.from("signup_attempts").insert({ ip_hash: ipHash });

    const cr = await admin.auth.admin.createUser({ email: em, password: pw, email_confirm: true, user_metadata: { self_signup: true } });
    if (cr.error) {
      if (/already|registered|exists/i.test(cr.error.message)) return json({ error: "An account with this email already exists. Sign in instead." }, 409);
      return json({ error: cr.error.message }, 400);
    }
    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
