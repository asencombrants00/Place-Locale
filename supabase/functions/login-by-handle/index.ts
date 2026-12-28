import { createClient } from "npm:@supabase/supabase-js@2";

const origins = new Set(["https://place-local.fr", "https://www.place-local.fr"]);
const url = Deno.env.get("SUPABASE_URL")!;
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const directory = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, options);

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Access-Control-Allow-Origin": origins.has(origin) ? origin : "https://www.place-local.fr",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });
  if (!origins.has(origin)) return reply({}, 403);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({}, 405);

  try {
    const body = await req.json().catch(() => null);
    const handle = typeof body?.handle === "string" ? body.handle.trim().toLowerCase() : "";
    const reset = body?.action === "reset";
    if (!/^[a-z0-9._-]{3,24}$/.test(handle) ||
        (!reset && (body.action !== "login" || typeof body.password !== "string" || !body.password))) {
      return reply({}, 400);
    }
    const { data: email, error } = await directory.rpc("pl_auth_by_handle", { p_handle: handle });
    if (error) return reply({}, 503);
    // Client public isolé par requête. Ne jamais authentifier le client privilégié.
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, options);
    if (reset) {
      if (email) {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: origin + "/connexion.html?reset=1",
        });
        if (error && (error.status ?? 0) >= 500) return reply({}, 503);
      }
      return reply({ ok: true });
    }
    if (!email) return reply({ ok: false });
    const result = await client.auth.signInWithPassword({ email, password: body.password });
    if (result.error?.status === 429) return reply({}, 429);
    if (result.error && (result.error.status ?? 0) >= 500) return reply({}, 503);
    const session = result.data.session;
    if (result.error?.code === "email_not_confirmed" || (session && !session.user.email_confirmed_at))
      return reply({ ok: false, code: "email_not_confirmed" });
    if (!session) return reply({ ok: false });
    return reply({ ok: true, access_token: session.access_token, refresh_token: session.refresh_token });
  } catch {
    return reply({}, 503);
  }
});
