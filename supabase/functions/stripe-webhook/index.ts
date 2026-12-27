import { createClient } from "npm:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";
const supabase = createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!);
const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return new Response("Method not allowed",{status:405});
  const signature=req.headers.get("stripe-signature");
  if(!signature)return new Response("Missing Stripe signature",{status:400});
  try{
    const event=await stripe.webhooks.constructEventAsync(await req.text(),signature,webhookSecret);
    if(event.type!=="checkout.session.completed"&&event.type!=="checkout.session.async_payment_succeeded")return reply({received:true});
    const session=event.data.object as Stripe.Checkout.Session;
    // Directory payments are reconciled independently against the stored Stripe session.
    if(session.metadata?.directory && session.metadata?.plan)return reply({received:true});
    if(session.payment_status!=="paid"||session.mode!=="payment"||session.currency!=="eur")return new Response("Payment not valid",{status:400});
    const userId=session.metadata?.user_id,paymentType=session.metadata?.payment_type;
    if(!userId||!paymentType)return new Response("Payment metadata missing",{status:400});
    const {data:payment,error:paymentError}=await supabase.from("payments").select("id,user_id,status,payment_type,listing_id,amount_cents,provider_reference")
      .eq("provider_reference",session.id).eq("user_id",userId).maybeSingle();
    if(paymentError||!payment)return new Response("Payment record not found",{status:404});
    if(payment.status==="paid")return reply({received:true,duplicate:true});
    if(payment.payment_type!==paymentType||payment.amount_cents!==session.amount_total)return new Response("Payment record mismatch",{status:400});

    if(paymentType==="member_badge"){
      if(session.amount_total!==199||session.client_reference_id!==userId||payment.status!=="pending"||payment.listing_id!=null)return new Response("Badge payment invalid",{status:400});
      const {data:member,error:lookup}=await supabase.from("profiles").select("account_type").eq("id",userId).maybeSingle();
      if(lookup||member?.account_type!=="particulier")return new Response("Badge unavailable",{status:409});
      const {error}=await supabase.from("payments").update({status:"paid"}).eq("id",payment.id).eq("payment_type","member_badge").eq("currency","eur").eq("status","pending");
      return error?new Response("Badge confirmation failed",{status:500}):reply({received:true});
    }

    if(paymentType==="urgent"){
      const id=session.metadata?.listing_id;
      if(!id||id!==payment.listing_id||session.amount_total!==199||session.metadata?.duration_days!=="7"||session.metadata?.boost_option_id!=="urgent7"||session.client_reference_id!==userId)
        return new Response("Urgent metadata invalid",{status:400});
      const {error}=await supabase.rpc("pl_paid_urgent",{p_ref:session.id,p_listing:id,p_owner:userId});
      if(error)return new Response("Urgent activation failed",{status:500});
      return reply({received:true});
    }
    if(paymentType==="professional_lifetime"){
      if(![799,899].includes(session.amount_total)||payment.status!=="pending"||session.client_reference_id!==userId)return new Response("Payment amount invalid",{status:400});
      const {data:profile,error}=await supabase.from("profiles").update({professional_paid_at:new Date().toISOString(),approval_status:"approved"})
        .eq("id",userId).eq("account_type","professionnel").eq("is_ambassador",false).in("approval_status",["pending","approved"]).select("id").maybeSingle();
      if(error||!profile)return new Response("Professional profile update failed",{status:500});
    }else if(paymentType==="boost"){
      const listingId=session.metadata?.listing_id,optionId=session.metadata?.boost_option_id;
      const days=Number(session.metadata?.duration_days);
      if(!listingId||!optionId||!payment.listing_id||payment.listing_id!==listingId||![7,30].includes(days))return new Response("Boost metadata invalid",{status:400});
      const {data:option,error:optionError}=await supabase.from("boost_options").select("id,price_cents,duration_days,active")
        .eq("id",optionId).maybeSingle();
      if(optionError||!option||!option.active||option.duration_days!==days||option.price_cents!==session.amount_total)return new Response("Boost option invalid",{status:400});
      const {data:listing,error:listingError}=await supabase.from("listings").select("id,seller_id,status,boosted_until").eq("id",listingId).maybeSingle();
      if(listingError||!listing||listing.seller_id!==userId||listing.status!=="published")return new Response("Listing unavailable for boost",{status:409});
      const now=Date.now(),existing=listing.boosted_until?new Date(listing.boosted_until).getTime():0;
      const start=Math.max(now,Number.isFinite(existing)?existing:0),expires=new Date(start+days*24*60*60*1000).toISOString();
      const {error:updateError}=await supabase.from("listings").update({boosted_until:expires}).eq("id",listingId).eq("seller_id",userId);
      if(updateError)return new Response("Boost activation failed",{status:500});
    }else return new Response("Unsupported payment type",{status:400});

    const {error:updatePaymentError}=await supabase.from("payments").update({status:"paid"}).eq("id",payment.id).eq("status","pending");
    if(updatePaymentError)return new Response("Payment update failed",{status:500});
    return reply({received:true});
  }catch(error){console.error("Webhook error:",error);return new Response("Webhook signature or processing error",{status:400});}
});
