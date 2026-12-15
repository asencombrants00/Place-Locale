
import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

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
    "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);

function respond(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeadersFor(origin),
      "Content-Type": "application/json",
    },
  });
}

Deno.serve(async (req) => {
  const requestOrigin = req.headers.get("Origin");
  const siteOrigin = requestOrigin && allowedOrigins.has(requestOrigin) ? requestOrigin : "https://place-local.fr";
  const send = (data: unknown, status = 200) => respond(data, status, requestOrigin);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeadersFor(requestOrigin) });
  }

  if (req.method !== "POST") {
    return send(
      { ok: false, error: "Méthode non autorisée." },
      405,
    );
  }

  let createdUserId: string | null = null;

  try {
    const body = await req.json();

    const preset=body.avatar?.preset??0, jpeg=body.avatar?.jpeg??null;
    if(!Number.isInteger(preset)||preset<0||preset>5|| (jpeg!==null&&(typeof jpeg!=="string"||jpeg.length>110000||jpeg.length<100||!jpeg.startsWith("/9j/")||!/^[a-zA-Z0-9+/]+={0,2}$/.test(jpeg))))
      return send({ok:false,error:"Image de profil invalide."},400);
    if(jpeg){
      try{if(!atob(jpeg).endsWith("\xff\xd9"))throw Error()}
      catch{return send({ok:false,error:"Photo illisible."},400)}
    }
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const accountType = String(
      body.account_type ?? body.type ?? "",
    );
    const name = String(body.name ?? "").trim();
    const username = String(body.username ?? "").trim().toLowerCase();
    const phone = String(body.phone ?? "").trim();
    const city = String(body.city ?? "").trim();
    const postalCode = String(body.postal_code ?? "").trim();
    const department = String(body.department ?? "").trim();
    const siret = String(body.siret ?? "").replace(/\s/g, "");

    if (email === "placelocal@proton.me") {
      return send({
        ok: false,
        error: "Cette adresse est réservée à l’accès propriétaire. Utilisez la page d’administration."
      }, 403);
    }

    if (
      !email ||
      !password ||
      !["particulier", "professionnel"].includes(accountType)
    ) {
      return send({
        ok: false,
        error: "Informations d'inscription invalides.",
      }, 400);
    }

    if (Array.from(password).length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[!@#$%^&*]/.test(password)) {
      return send({
        ok: false,
        error: "Utilisez au moins 12 caractères avec une majuscule, une minuscule, un chiffre et un symbole parmi !@#$%^&*.",
      }, 400);
    }

    if (
      accountType === "professionnel" &&
      !/^\d{14}$/.test(siret)
    ) {
      return send({
        ok: false,
        error: "Le SIRET doit contenir 14 chiffres.",
      }, 400);
    }

    // Activer après installation et test du SMTP et des modèles d’authentification.
    const needsConfirmation = Deno.env.get('PL_CONFIRM_EMAIL') === 'enabled';
    const { data: created, error: createError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: !needsConfirmation,
        user_metadata: {
          name,
          username,
          phone,
          city,
          postal_code: postalCode,
          department,
          account_type: accountType,
          siret: accountType === "professionnel" ? siret : null,
        },
      });

    if (createError || !created.user) {
      return send({
        ok: false,
        error: createError?.message ??
          "Impossible de créer le compte.",
      }, 400);
    }

    createdUserId = created.user.id;

    const {error:portraitError}=await supabase.rpc("pl_set_picture",{p_preset:preset,p_jpeg:jpeg,p_signup:createdUserId});
    if(portraitError)console.warn("Avatar non enregistré",portraitError.code);
    let confirmationSent = false;
    if (needsConfirmation) {
      try {
        const {error} = await supabase.auth.resend({
          type: 'signup', email,
          options: {emailRedirectTo: siteOrigin + '/mon-compte.html'}
        });
        confirmationSent = !error;
      } catch { console.warn('Confirmation indisponible'); }
    }

    // Compte particulier : pas de paiement demandé.
    if (accountType === "particulier") {
      return send({
        ok: true,
        success: true,
        message: "Compte particulier créé.",
        avatarSaved:!portraitError, needsConfirmation, confirmationSent,
      });
    }

    // Vérification du tarif Stripe.
    const priceId = Deno.env.get("STRIPE_PRICE_ID");

    if (!priceId) {
      throw new Error("Le secret STRIPE_PRICE_ID est manquant.");
    }

    const price = await stripe.prices.retrieve(priceId);

    if (
      !price.active ||
      price.unit_amount !== 699 ||
      price.currency !== "eur"
    ) {
      throw new Error(
        "Le tarif Stripe doit être actif et fixé à 6,99 €.",
      );
    }

    // Création de la session de paiement.
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      customer_email: email,
      client_reference_id: created.user.id,
      metadata: {
        user_id: created.user.id,
        payment_type: "professional_lifetime",
      },
      success_url: `${siteOrigin}/?paiement=succes`,
      cancel_url: `${siteOrigin}/?paiement=annule`,
    });

    if (!session.url) {
      throw new Error(
        "Stripe n'a pas fourni de lien de paiement.",
      );
    }

    // Enregistrement du paiement.
    // Une erreur ici ne bloque plus l'accès à Stripe.
    const { error: paymentError } = await supabase
      .from("payments")
      .insert({
        user_id: created.user.id,
        provider_reference: session.id,
        payment_type: "professional_lifetime",
        amount_cents: 699,
        currency: "eur",
        status: "pending",
      });

    if (paymentError) {
      console.error(
        "ERREUR TABLE PAYMENTS :",
        paymentError.message,
        paymentError.details,
        paymentError.hint,
      );
    }

    // Redirection immédiate vers Stripe.
    return send({
      ok: true,
      success: true,
      avatarSaved:!portraitError, needsConfirmation, confirmationSent,
      url: session.url,
      checkout_url: session.url,
      user_id: created.user.id,
    });

  } catch (error) {
    console.error("Erreur register-account :", error);

    return send({
      ok: false,
      error: error instanceof Error
        ? error.message
        : "Erreur serveur.",
    }, 500);
  }
});

