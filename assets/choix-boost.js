(()=>{
'use strict';
const prices={week:'2,99 €',month:'8,99 €',urgent:'1,99 €'};
async function credits(client){
 let timer;
 try{
  const result=await Promise.race([client.rpc('pl_plus_gift'),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),4000)})]);
  if(!result||result.error)return undefined;
  return result.data===null?0:Number.isInteger(result.data)?result.data:undefined;
 }catch{return undefined}finally{clearTimeout(timer)}
}
async function choose(client,data,image){
 const wanted=data.listing_kind==='wanted';
 const dlg=document.createElement('dialog');
 if(!dlg.showModal)return 'free';
 dlg.id='plBoostChoice';
 dlg.setAttribute('aria-labelledby','plBoostTitle');
 dlg.innerHTML=`<header><button type="button" aria-label="Retour au dépôt" data-back>←</button><h2 id="plBoostTitle">Booster mon annonce</h2><button type="button" aria-label="Fermer et modifier" data-back>×</button></header>
 <div class="boostBody">
 <div class="boostSummary"><div class="boostThumb" aria-hidden="true">⌂</div><div><strong></strong><span></span></div></div>
 <p>Le dépôt est gratuit. Choisissez une option si vous souhaitez donner plus de visibilité à votre annonce.</p>
 <div id="boostPlans" role="group" aria-label="Options facultatives"></div>
 <p id="boostBalance" role="status">Vérification de vos boosts offerts…</p>
 <p class="boostTerms">Paiement unique, sans abonnement. Votre annonce est publiée avant le paiement. Le boost démarre après confirmation de Stripe. En cas d’annulation, votre annonce reste publiée sans cette option.</p>
 </div>
 <footer><button type="button" id="boostNext">Déposer sans booster mon annonce</button><button type="button" id="boostSkip" hidden>Déposer sans booster mon annonce</button></footer>`;
 const $=s=>dlg.querySelector(s),plans=$('#boostPlans'),next=$('#boostNext'),skip=$('#boostSkip'),status=$('#boostBalance');
 $('.boostSummary strong').textContent=data.title.trim();
 $('.boostSummary span').textContent=[data.city,wanted?'Recherche':Number(data.price)===0?'Don':Number(data.price).toLocaleString('fr-FR')+' €'].join(' · ');
 let source;
 if(image){const img=new Image();img.alt='';source=URL.createObjectURL(image);img.src=source;$('.boostThumb').replaceChildren(img)}
 let choice='free';
 function option(key,title,copy,tag){
  const button=document.createElement('button');button.type='button';button.className='boostPlan '+key;
  button.dataset.plan=key;button.setAttribute('aria-pressed','false');
  if(tag){const ribbon=document.createElement('span');ribbon.className='boostTag';ribbon.textContent=tag;button.append(ribbon)}
  const head=document.createElement('span');head.className='boostLine';
  const name=document.createElement('strong');name.textContent=title;
  const price=document.createElement('b');price.textContent=prices[key]||'Offert';head.append(name,price);
  const detail=document.createElement('span');detail.className='boostText';detail.textContent=copy;
  button.append(head,detail);
  button.onclick=()=>{
   choice=choice===key?'free':key;
   for(const b of plans.children)b.setAttribute('aria-pressed',String(b.dataset.plan===choice));
   skip.hidden=choice==='free';
   next.textContent=skip.hidden?skip.textContent:choice==='gift'?'Publier avec mon boost offert':'Publier et payer '+prices[choice];
  };
  plans.append(button)
 }
 document.body.append(dlg);
 const answer=new Promise(resolve=>{
  for(const b of dlg.querySelectorAll('[data-back]'))b.onclick=()=>dlg.close('edit');
  next.onclick=()=>dlg.close(choice);skip.onclick=()=>dlg.close('free');
  dlg.onclose=()=>{if(source)URL.revokeObjectURL(source);dlg.remove();resolve(dlg.returnValue||'edit')};
 });
 dlg.showModal();
 credits(client).then(balance=>{
  if(!dlg.open)return;
  status.hidden=true;
  if(balance===undefined){
   status.hidden=false;status.textContent='Vos avantages sont momentanément indisponibles. Déposez gratuitement et retrouvez les boosts dans Mon compte.';
  }else if(balance>0){
   option('gift','7 jours','Votre annonce remonte dans les résultats pendant une semaine. Un seul crédit sera utilisé.',balance+' boost'+(balance>1?'s offerts':' offert')+' à utiliser');
   status.hidden=false;status.textContent='Les boosts payants seront disponibles après vos crédits offerts. Seule la formule 30 jours épingle votre annonce dans « Nos offres du moment ».';
  }else{
   option('month','30 jours','Votre annonce remonte dans les résultats et reste épinglée pendant 30 jours dans « Nos offres du moment », sur la page d’accueil.','Recommandé · Épinglage exclusif');
   option('week','7 jours','Votre annonce remonte dans les résultats pendant une semaine, sans épinglage sur l’accueil.');
  }
  if(wanted)option('urgent','Urgent · 7 jours','Un badge rouge et une place prioritaire parmi les recherches, sans épinglage sur l’accueil.');
  $('.boostTerms').hidden=balance!==0&&!wanted;
 });
 return answer;
}
async function activate(client,id,choice){
 if(choice==='free')return null;
 if(choice==='gift'){
  const r=await client.rpc('pl_plus_gift',{p_ad:id});
  if(r.error||!Number.isInteger(r.data))throw Error('gift');
  return 'mon-compte.html#annonces';
 }
 if(!Object.hasOwn(prices,choice))throw Error('option');
 if(choice!=='urgent'&&await credits(client)!==0)throw Error('balance');
 const {data,error}=await client.functions.invoke('create-checkout-session',{body:{listing_id:id,payment_type:choice==='urgent'?'urgent':'boost',duration_days:choice==='month'?30:7}});
 if(error||!data?.url||new URL(data.url).origin!=='https://checkout.stripe.com')throw Error('checkout');
 return data.url;
}
window.plBoostStep={choose,activate};
})();
