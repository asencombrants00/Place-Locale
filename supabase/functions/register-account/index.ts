
import { createClient } from "npm:@supabase/supabase-js@2";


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

  let slot:string|null=null;
  let outcome="error";

  try {
    const body = await req.json();

    // Les anciens formulaires envoyaient automatiquement le premier avatar.
    const kind = body?.avatar?.kind;
    if (kind !== "photo" && kind !== "avatar") {
      return send({ok:false, error:"Actualisez la page, puis choisissez votre nom d’utilisateur et un avatar ou une photo de profil."}, 400);
    }
    const jpeg = body.avatar.jpeg ?? null;
    if ((kind === "photo") !== (jpeg !== null)) {
      return send({ok:false, error:"Choisissez un avatar ou ajoutez une photo de profil."}, 400);
    }
    // Un avatar de remplacement est nécessaire pendant la modération d’une photo.
    const preset = body?.avatar?.preset ?? (jpeg !== null ? 0 : null);
    if (preset === null) {
      return send({ok:false, error:"Choisissez un avatar ou ajoutez une photo de profil."}, 400);
    }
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
    const company = typeof body.name==="string" ? body.name.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
      return send({ok:false, error:"Choisissez un nom d’utilisateur de 3 à 24 caractères (lettres, chiffres, point, tiret ou tiret bas)."}, 400);
    }
    const name=accountType==="professionnel"?company:username;
    const first_name=typeof body.first_name==="string"?body.first_name.trim():"";
    const last_name=typeof body.last_name==="string"?body.last_name.trim():"";
    const validName=(v:string)=>/^[\p{L}][\p{L}\p{M} ’'‐‑.\-]{0,79}$/u.test(v);
    if(!validName(first_name)||(last_name&&!validName(last_name)))
      return send({ok:false,error:"Vérifiez votre prénom et votre nom de famille. Si le prénom ne s’affiche pas, actualisez la page."},400);
    const phone=typeof body.phone==="string"?body.phone.replace(/[\s().-]/g,'').replace(/^00/,'+').replace(/^\+330/,'+33'):"";
    if(!/^(?:0[1-9]\d{8}|\+33[1-9]\d{8}|\+(?!33)[1-9]\d{7,14})$/.test(phone))
      return send({ok:false,error:"Indiquez un numéro de téléphone complet."},400);
    const city=typeof body.city==="string"?body.city.trim():"";
    const postalCode=typeof body.postal_code==="string"?body.postal_code.trim():"";
    const department=typeof body.department==="string"?body.department.trim():"";
    if(!city||city.length>90||!department||department.length>60||!/^\d{5}$/.test(postalCode)||! /^(01|03|07|15|26|38|42|43|63|69|73|74)\d{3}$/.test(String(body.insee||'')))
      return send({ok:false,error:"Sélectionnez une commune dans les suggestions."},400);
    if(body.terms_accepted!==true||body.information_accuracy_confirmed!==true)
      return send({ok:false,error:"Les deux cases obligatoires doivent être cochées."},400);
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

    const trade=String(body.trade||''),code=String(body.insee||'');
    const directory=accountType==='professionnel'?{trade,code,name,town:city,bio:String(body.presentation||'').trim()}:null;
    if(directory && (!['debarras','depannage','plomberie','electricite','magasin','ressourcerie'].includes(trade) ||
      !/^(01|03|07|15|26|38|42|43|63|69|73|74)[0-9]{3}$/.test(code) ||
      !city || city.length>90 || name.length<2 || name.length>100 || directory.bio.length<15 || directory.bio.length>3000 || body.publish_directory!==true))
      return send({ok:false,error:'Vérifiez votre métier, commune, présentation et accord de publication. Actualisez le formulaire si nécessaire.'},400);

    // Activer après installation et test du SMTP et des modèles d’authentification.
    const invite = typeof body.ref === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.ref) ? body.ref : null;
    const needsConfirmation = !!invite || accountType === 'professionnel' || Deno.env.get('PL_CONFIRM_EMAIL') === 'enabled';
    if(body.ticket!=null && !/^[0-9a-f-]{36}$/.test(String(body.ticket)))return send({ok:false,error:"Réservation incorrecte."},400);
    const {data:gate,error:gateError}=await supabase.rpc("pl_admit",{p_ticket:body.ticket??null,p_outcome:null});
    if(gateError||!gate)return send({ok:false,error:"Service momentanément indisponible. Réessayez dans quelques minutes."},503);
    if(gate.status==="wait")return send({ok:false,queue:gate,error:"Affluence élevée. Patientez avant de réessayer."});
    if(gate.status!=="go"||!gate.ticket)return send({ok:false,error:gate.status==="paused"?"Inscriptions en maintenance. Réessayez dans dix minutes.":gate.status==="expired"?"Délai dépassé. Relancez votre inscription.":"Beaucoup de demandes en cours. Réessayez dans quelques minutes."},429);
    slot=gate.ticket;
    const { data: created, error: createError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: !needsConfirmation,
        app_metadata:{...(invite?{place_invite:invite}:{}),...(directory?{directory}:{})},
        user_metadata: {
          name,
          username,
          first_name,
          last_name,
          phone,
          city,
          postal_code: postalCode,
          department,
          account_type: accountType,
          siret: accountType === "professionnel" ? siret : null,
        },
      });

    if (createError || !created?.user) {
      outcome=(createError?.status===429||(createError?.status??500)>=500)?"auth":"invalid";
      return send({
        ok: false,
        error: outcome==="auth"?"Service de création temporairement indisponible. Réessayez plus tard.":/already|exists/i.test(createError?.message||"")?"Si vous avez déjà un compte, connectez-vous ou utilisez « Mot de passe oublié ».":"Vérifiez votre adresse e-mail et votre mot de passe.",
      }, 400);
    }

    const createdUserId=created.user.id;
    outcome="partial";
    // Ne pas finaliser une inscription dont l’image n’a pas été enregistrée.
    try {
      const {error} = await supabase.rpc("pl_set_picture", {
        p_preset:preset, p_jpeg:jpeg, p_signup:createdUserId
      });
      if (error) throw error;
    } catch {
      const {error} = await supabase.auth.admin.deleteUser(created.user.id);
      if (error) {
        console.error("Inscription incomplète");
        return send({ok:false, error:"Inscription incomplète. Contactez l’assistance."}, 500);
      }
      outcome="image";
      return send({ok:false, error:"Image non enregistrée. Veuillez réessayer."}, 503);
    }
    if (needsConfirmation && (body.first_mail === true || body.return_mail === true)) {
      try {
        const {error} = await supabase.rpc("pl_mail_choices", {
          p_first:body.first_mail===true,p_back:body.return_mail===true,p_signup:createdUserId
        });
        if(error)console.warn("Préférences de rappel indisponibles",error.code);
      } catch {console.warn("Préférences de rappel indisponibles");}
    }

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

    outcome=needsConfirmation&&!confirmationSent?"mail":"ok";
    // Compte particulier : pas de paiement demandé.
    if (accountType === "particulier") {
      return send({
        ok: true,
        success: true,
        message: "Compte particulier créé.",
        avatarSaved:true, needsConfirmation, confirmationSent,
      });
    }

    // L’attribution intervient uniquement après confirmation par e-mail.
    return send({
      ok: true, success: true, avatarSaved: true,
      needsConfirmation, confirmationSent, checkoutAfterConfirmation: true,
    });

  } catch {
    return send({ok:false,error:"Impossible de vérifier la création du compte. Vérifiez vos e-mails avant de réessayer."},500);
  } finally {
    if(slot)try{
      const {error}=await supabase.rpc("pl_admit",{p_ticket:slot,p_outcome:outcome});
      if(error)console.warn("Suivi d’inscription indisponible");
    }catch{console.warn("Suivi d’inscription indisponible");}
  }
});
