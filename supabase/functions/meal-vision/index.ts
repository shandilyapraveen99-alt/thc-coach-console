// Photo meal recognition. Returns food items with estimated grams. The image is not stored.
// Requires the ANTHROPIC_API_KEY secret. Calories are never taken from the model: the app
// matches each item to the food database (IFCT 2017 / USDA) and the database recomputes energy.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const PROMPT = `You identify foods in a meal photo for a diet log in India.
Return ONLY JSON: {"items":[{"name":"<plain food name, e.g. 'moong dal', 'chapati', 'jeera rice', 'paneer bhurji'>","search":"<1-2 word ingredient for a food-composition lookup, e.g. 'moong dal', 'wheat flour', 'rice', 'paneer'>","grams":<estimated edible grams as served>,"method":"<boiled|fried|roasted|raw|curry|baked|other>","confidence":<0-1>}],"note":"<short note if the photo is unclear, else empty>"}
Use typical Indian household portions (1 katori ≈ 150 g cooked dal/sabzi, 1 chapati ≈ 40 g, 1 cup cooked rice ≈ 150 g). List each distinct item once. If the image is not food, return {"items":[],"note":"No food found"}.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "Photo recognition is not switched on yet. Add the items yourself." }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await asCaller.auth.getUser();
    if (!u?.user) return json({ error: "Sign in first" }, 401);
    const me = await asCaller.rpc("my_client");
    if (me.error || !me.data?.length) return json({ error: "Not allowed" }, 403);

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const tag = "v:" + u.user.id;
    const day = new Date(Date.now() - 864e5).toISOString();
    const used = await admin.from("signup_attempts").select("ip_hash", { count: "exact", head: true }).eq("ip_hash", tag).gte("at", day);
    if ((used.count ?? 0) >= 40) return json({ error: "Daily photo limit reached. Add the items yourself." }, 429);
    await admin.from("signup_attempts").insert({ ip_hash: tag });

    const { image } = await req.json();
    const m = /^data:(image\/(jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(image ?? ""));
    if (!m) return json({ error: "Send a JPEG, PNG or WebP photo" }, 400);
    if (m[3].length > 2_800_000) return json({ error: "Photo is too large" }, 413);

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("VISION_MODEL") ?? "claude-sonnet-5-5",
        max_tokens: 800,
        messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: m[1], data: m[3] } }, { type: "text", text: PROMPT }] }],
      }),
    });
    if (!r.ok) return json({ error: "Recognition failed. Add the items yourself." }, 502);
    const out = await r.json();
    const text = (out.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
    const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const items = (Array.isArray(j.items) ? j.items : []).slice(0, 12).map((x: Record<string, unknown>) => ({
      name: String(x.name ?? "").slice(0, 80), search: String(x.search ?? x.name ?? "").slice(0, 40),
      grams: Math.max(1, Math.min(1500, Math.round(Number(x.grams) || 100))), method: String(x.method ?? ""), confidence: Math.max(0, Math.min(1, Number(x.confidence) || 0)),
    })).filter((x: { name: string }) => x.name);
    return json({ items, note: String(j.note ?? "").slice(0, 200) });
  } catch (e) {
    return json({ error: "Recognition failed. Add the items yourself." }, 500);
  }
});
