import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async req => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "OPTIONS, POST",
    "Cache-Control": "private, no-store",
    "Vary": "Origin"
  };
  if (!["https://www.place-local.fr","https://place-local.fr"].includes(origin))
    return new Response(null,{status:403});
  if (req.method==="OPTIONS") return new Response(null,{headers,status:204});
  const reject = (status:number) => new Response(null,{headers,status});
  if (req.method!=="POST") return reject(405);
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reject(401);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await db.auth.getUser(token);
    if(authError || !user?.id || !user.email_confirmed_at || user.is_anonymous) return reject(401);
    const {data,error}=await db.from("payments")
      .select("payment_type,amount_cents,currency,status,created_at")
      .eq("user_id",user.id).order("created_at",{ascending:false});
    if(error) return reject(503);
    return Response.json(data,{headers});
  } catch {return reject(503);}
});
