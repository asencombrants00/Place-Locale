import Stripe from "https://esm.sh/stripe@22.6.2?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY")!;

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const stripe = new Stripe(stripeSecretKey, { httpClient: Stripe.createFetchHttpClient() });
const allowedOrigins = new Set([
  "https://place-local.fr",
  "https://www.place-local.fr",
]);

function corsHeadersFor(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && allowedOrigins.has(origin)
      ? origin
      : "https://place-local.fr",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };
}
function jsonResponse(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeadersFor(origin), "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  const requestOrigin = req.headers.get("Origin");
  const siteOrigin = requestOrigin && allowedOrigins.has(requestOrigin) ? requestOrigin : "https://place-local.fr";
  const send = (data: unknown, status = 200) => jsonResponse(data, status, requestOrigin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(requestOrigin) });
  if (req.method !== "POST") return send({ error: "Méthode non autorisée." }, 405);
  try {
    if (!stripeSecretKey || !supabaseUrl || !anonKey || !serviceRoleKey) {
      return send({ error: "Configuration serveur incomplète." }, 500);
    }
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) return send({ error: "Connexion nécessaire." }, 401);
    const token = authorization.replace("Bearer ", "");
    const supabaseAuth = createClient(supabaseUrl, anonKey);
    const { data: authData, error: authError } = await supabaseAuth.auth.getUser(token);
    if (authError || !authData.user) return send({ error: "Session utilisateur invalide." }, 401);
    const authUser = authData.user;
    if (!authUser.email || !authUser.email_confirmed_at) return send({ error: "Confirmez votre adresse e-mail avant de payer." }, 403);

    const body = await req.json();
    const paymentType = String(body.payment_type || "professional_lifetime");
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const supabaseUser = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    if (paymentType === "member_badge") {
      const {data:flags,error:checkError}=await supabaseUser.rpc("pl_badges",{p_ids:[authUser.id]});
      if(checkError || flags?.[authUser.id]!=="eligible")return send({error:"Badge réservé aux particuliers éligibles sans badge."},403);
      const {data:recent,error:recentError}=await supabaseAdmin.from("payments").select("provider_reference,status").eq("user_id",authUser.id).eq("payment_type","member_badge").order("created_at",{ascending:false}).limit(1).maybeSingle();
      if(recentError || recent?.status==="paid")return send({error:"Vérifiez votre badge dans Mon compte."},409);
      if(recent?.status==="pending"){
        const previous=await stripe.checkout.sessions.retrieve(recent.provider_reference);
        if(previous.status==="open" && previous.url && previous.client_reference_id===authUser.id && previous.amount_total===199 && previous.currency==="eur")return send({url:previous.url});
        if(previous.status!=="expired")return send({error:"Paiement en cours de vérification."},409);
      }
      const metadata={user_id:authUser.id,payment_type:"member_badge"};
      const session=await stripe.checkout.sessions.create({
        mode:"payment",line_items:[{price_data:{currency:"eur",unit_amount:199,product_data:{name:"Place Local • Particulier vérifié",description:"Badge après contrôle en personne. Paiement unique, sans abonnement."}},quantity:1}],
        customer_email:authUser.email,client_reference_id:authUser.id,metadata,payment_intent_data:{metadata},
        success_url:"https://www.place-local.fr/mon-compte.html?badge=succes#parametres",
        cancel_url:"https://www.place-local.fr/mon-compte.html?badge=annule#parametres"
      },{idempotencyKey:"pl-member-199-"+authUser.id+"-"+(recent?.provider_reference||"initial")});
      const {error}=await supabaseAdmin.from("payments").upsert({user_id:authUser.id,payment_type:"member_badge",amount_cents:199,currency:"eur",status:"pending",provider_reference:session.id},{onConflict:"provider_reference",ignoreDuplicates:true});
      if(error||!session.url){
        if(session.status==="open")await stripe.checkout.sessions.expire(session.id);
        return send({error:"Paiement indisponible."},503);
      }
      return send({url:session.url});
    }

    if (paymentType === "boost" || paymentType === "urgent") {
      const urgent=paymentType==="urgent";
      const listingId = String(body.listing_id || "");
      const days = Number(body.duration_days);
      if (!listingId || ![7, 30].includes(days) || (urgent && days!==7)) return send({ error: "Offre de boost invalide." }, 400);
      const { data: listing, error: listingError } = await supabaseUser
        .from("listings").select("id,seller_id,status,title,listing_kind,urgent_until").eq("id", listingId).maybeSingle();
      if (listingError) {
        console.error("Boost listing lookup failed:", listingError);
        return send({ error: "Impossible de vérifier cette annonce. Rechargez la page puis réessayez." }, 500);
      }
      if (!listing) return send({ error: "Annonce introuvable. Vérifiez qu’elle est toujours publiée." }, 404);
      if (listing.seller_id !== authUser.id) return send({ error: "Vous pouvez uniquement booster vos propres annonces." }, 403);
      if (listing.status !== "published") return send({ error: "Seules les annonces publiées peuvent être boostées." }, 409);
      if(urgent && listing.listing_kind!=="wanted")return send({error:"Option réservée aux recherches."},400);
      if(urgent && Date.parse(listing.urgent_until)>Date.now())return send({error:"Cette recherche est déjà urgente."},409);
      const { data: option, error: optionError } = urgent
        ? {data:{id:"urgent7",name:"Place Local • Recherche URGENT – 7 jours",price_cents:199},error:null}
        : await supabaseUser
        .from("boost_options").select("id,name,price_cents,duration_days,active")
        .eq("duration_days", days).eq("active", true).limit(1).maybeSingle();
      if (optionError) {
        console.error("Boost option lookup failed:", optionError);
        return send({ error: "Impossible de vérifier l’offre de boost. Réessayez dans quelques instants." }, 500);
      }
      if (!option || Number(option.price_cents) !== (urgent ? 199 : days === 7 ? 299 : 899)) {
        return send({ error: "Cette offre de boost n’est pas disponible." }, 409);
      }
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: option.price_cents,
            product_data: { name: option.name, description: urgent ? "Badge URGENT et priorité parmi les recherches pendant 7 jours. Paiement unique." : "Remontée de votre annonce pendant " + days + " jours." },
          },
        }],
        customer_email: authUser.email,
        client_reference_id: authUser.id,
        metadata: { user_id: authUser.id, payment_type: paymentType, listing_id: listing.id, boost_option_id: option.id, duration_days: String(days) },
        payment_intent_data: { metadata: { user_id: authUser.id, payment_type: paymentType, listing_id: listing.id, boost_option_id: option.id, duration_days: String(days) } },
        success_url: `${siteOrigin}/mon-compte.html?${paymentType}=succes`,
        cancel_url: `${siteOrigin}/mon-compte.html?${paymentType}=annule#annonces`,
      });
      if (!session.url) throw new Error("URL Stripe manquante.");
      const { error: insertError } = await supabaseAdmin.from("payments").insert({
        user_id: authUser.id, listing_id: listing.id, payment_type: paymentType,
        amount_cents: option.price_cents, currency: "eur", provider_reference: session.id, status: "pending",
      });
      if (insertError) {
        try { await stripe.checkout.sessions.expire(session.id); } catch (expireError) { console.error("Erreur expiration Stripe:", expireError); }
        console.error("Erreur enregistrement boost:", insertError);
        return send({ error: "Impossible d'enregistrer le paiement." }, 500);
      }
      return send({ url: session.url });
    }

    if (paymentType !== "professional_lifetime") return send({ error: "Type de paiement invalide." }, 400);

    const metadata = authUser.user_metadata || {};
    const declaredType = String(metadata.account_type || metadata.type || "").toLowerCase();
    if (!declaredType.includes("professionnel")) return send({ error: "Ce paiement est réservé aux comptes professionnels." }, 403);
    const { data: profile, error: profileError } = await supabaseAdmin.from("profiles")
      .select("id,email,account_type,siret,approval_status,is_ambassador,professional_paid_at").eq("id", authUser.id).maybeSingle();
    if (profileError) return send({ error: "Impossible de vérifier le profil." }, 500);
    if (!profile || profile.account_type !== "professionnel") return send({ error: "Profil professionnel introuvable." }, 409);
    if (!profile.siret || !/^[0-9]{14}$/.test(profile.siret)) return send({ error: "Numéro SIRET invalide." }, 400);
    if (profile.approval_status === "rejected" || profile.approval_status === "suspended") return send({ error: "Ce compte ne peut pas effectuer de paiement." }, 403);
    if (profile.is_ambassador) return send({error:"Votre accès Ambassadeur est gratuit à vie."},409);
    if (profile.professional_paid_at) return send({ error: "Ce compte professionnel a déjà été payé." }, 409);
    const { data: previousPayment, error: previousPaymentError } = await supabaseAdmin.from("payments")
      .select("id").eq("user_id", authUser.id).eq("payment_type", "professional_lifetime").eq("status", "paid").limit(1).maybeSingle();
    if (previousPaymentError) return send({ error: "Impossible de vérifier les paiements." }, 500);
    if (previousPayment) return send({ error: "Un paiement existe déjà pour ce compte." }, 409);
    const amount=799;
    const { data: pending, error: lookupError } = await supabaseAdmin.from("payments")
      .select("provider_reference").eq("user_id",authUser.id).eq("payment_type","professional_lifetime")
      .eq("status","pending").eq("amount_cents",amount).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(lookupError) return send({error:"Vérification du paiement indisponible."},503);
    if(pending){
      const prior=await stripe.checkout.sessions.retrieve(pending.provider_reference);
      if(prior.status==="complete")return send({error:"Paiement en cours de validation."},409);
      if(prior.status==="open" && prior.url && prior.client_reference_id===authUser.id && prior.amount_total===amount && prior.currency==="eur")return send({url:prior.url});
    }
    const session = await stripe.checkout.sessions.create({
      mode: "payment", line_items: [{ price_data:{currency:"eur",unit_amount:amount,product_data:{name:"Place Local • Compte pro à vie et annuaire inclus"}}, quantity: 1 }], customer_email: authUser.email,
      client_reference_id: authUser.id, metadata: { user_id: authUser.id, payment_type: "professional_lifetime" },
      payment_intent_data: { metadata: { user_id: authUser.id, payment_type: "professional_lifetime" } },
      success_url: `${siteOrigin}/mon-compte.html?paiement=succes&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteOrigin}/mon-compte.html?paiement=annule`,
    },{idempotencyKey:"pl-pro-799-"+authUser.id+"-"+(pending?.provider_reference||"first")});
    if (!session.url) throw new Error("URL Stripe manquante.");
    const { error: insertError } = await supabaseAdmin.from("payments").upsert({
      user_id: authUser.id, listing_id: null, payment_type: "professional_lifetime",
      amount_cents: amount, currency: "eur", provider_reference: session.id, status: "pending",
    },{onConflict:"provider_reference",ignoreDuplicates:true});
    if (insertError) {
      try { await stripe.checkout.sessions.expire(session.id); } catch (expireError) { console.error("Erreur expiration Stripe:", expireError); }
      console.error("Erreur enregistrement paiement:", insertError);
      return send({ error: "Impossible d'enregistrer le paiement." }, 500);
    }
    return send({ url: session.url });
  } catch (error) {
    console.error("Erreur create-checkout-session:", error);
    return send({ error: "Impossible de créer le paiement. Vérifiez la configuration Stripe." }, 500);
  }
});
