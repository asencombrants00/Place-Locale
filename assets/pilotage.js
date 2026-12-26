window.plPilotage=(client,root)=>{
 if(document.getElementById('pilotage'))return;
 const el=(p,t,v)=>{const a=document.createElement(t);if(v!=null)a.textContent=v;p.append(a);return a};
 const d=document.createElement('details');d.id='pilotage';d.className='g-box pl-member-tools';root.before(d);
 el(d,'summary','Activité commerciale et parrainages');
 const range=el(d,'select');range.setAttribute('aria-label','Période');
 for(const [v,t] of [[1,'24 heures'],[7,'7 jours'],[30,'30 jours'],[365,'12 mois'],[0,'Dates personnalisées']])el(range,'option',t).value=v;
 range.value='30';
 const fields=['Début','Fin incluse'].map(v=>{const i=el(d,'input');i.type='date';i.setAttribute('aria-label',v);i.hidden=true;return i});
 const refresh=el(d,'button','Actualiser');refresh.type='button';
 const out=el(d,'div');let seq=0;
 const display={valid:'Validé',hold:'Suspendu',waiting:'En attente',cancelled:'Annulé'};
 async function load(){
 const ver=++seq;out.textContent='Chargement…';
 fields.forEach(i=>i.hidden=range.value!=='0');
 const from=+range.value?new Date(Date.now()-86400000*range.value):new Date(fields[0].value+'T00:00:00');
 const to=+range.value?new Date():new Date(fields[1].value+'T00:00:00');
 if(!+range.value)to.setDate(to.getDate()+1);
 if(!(from<to)){out.textContent='Choisissez les deux dates.';return}
 const {data:x,error}=await client.rpc('pl_business',{p_from:from.toISOString(),p_to:to.toISOString()});
 if(ver!==seq)return;
 if(error||!x){out.textContent='Données indisponibles. Vérifiez la session administrateur et la période.';return}
 out.replaceChildren();
 el(out,'p',x.registrations+' inscriptions · '+x.pro+' accès pro payés · '+x.sales+' ventes déclarées via Place Local · '+x.elsewhere+' ailleurs');
 el(out,'p','Paiements confirmés en euros, hors déduction des frais et remboursements · '+(x.revenue==null?'aucun':(x.revenue/100).toFixed(2)+' €'));
 for(const r of x.payments||[])el(out,'p',r.payment_type+' · '+r.n);
 const daily=el(out,'details');el(daily,'summary','Inscriptions par jour');
 for(const r of x.daily||[])el(daily,'p',r.day+' · '+r.n);
 const geo=el(out,'details');el(geo,'summary','Communes recherchées et inscriptions');
 el(geo,'p','La commune est celle recherchée. Une mesure par navigateur, jour, commune, catégorie et résultat vide ou non.');
 for(const r of x.searches||[])el(geo,'p',[r.dept,r.city,r.category||'Toutes catégories',r.visitors+' visiteurs cumulés',r.searches+' recherches dont '+r.n_empty+' sans résultat'].join(' · '));
 for(const r of x.towns||[])el(geo,'p',[r.department,r.city,r.n+' inscriptions'].join(' · '));
 const areas=el(out,'details');el(areas,'summary','Annonces créées sur la période par secteur');
 for(const r of x.areas||[])el(areas,'p',[r.department,r.city,r.category,r.wanted+' recherches',r.available+' ventes disponibles sur '+r.sold].join(' · '));
 el(out,'h3','Parrainages inscrits sur la période');
 if(!x.refs?.length)el(out,'p','Aucun parrainage pour ces dates.');
 for(const r of x.refs||[]){
 const row=el(out,'details');el(row,'summary',(r.referrer||r.sponsor)+' → '+(r.invited||r.child)+' · '+display[r.stage]+(r.suspicious?' · Téléphone identique à vérifier':''));
 el(row,'p',r.total+'/5 attribués · '+r.spent+' utilisés · '+r.balance+' disponibles');
 el(row,'p','Parrain '+r.sponsor+' · Filleul '+r.child);
 if(r.first_sale){const a=el(row,'a','Contrôler la première vente');a.href='/annonce.html?id='+r.first_sale;a.target='_blank';a.rel='noopener'}
 if(r.used_at)el(row,'p','Crédit utilisé le '+new Date(r.used_at).toLocaleString('fr-FR')+'. Le boost appliqué est conservé.');
 if(r.stage==='cancelled')continue;
 for(const [op,title] of [['approve','Valider après contrôle'],['hold','Suspendre'],['cancel','Annuler définitivement']]){
 if(op==='approve'&&(!r.first_sale||r.stage==='valid')||op==='hold'&&r.stage==='hold')continue;
 const b=el(row,'button',title);b.type='button';
 b.onclick=async()=>{if(!confirm(op==='approve'?'Profil complet, vente conforme et absence de fraude vérifiés ?':title+' ce parrainage ?'))return;
 b.disabled=true;const res=await client.rpc('pl_review_ref',{p_child:r.child,p_action:op});if(res.error){el(row,'p','Action refusée. Vérifiez le profil, la première vente, la limite et vos droits.');b.disabled=false}else await load()}
 }
 }
 const log=el(out,'details');el(log,'summary','Historique des contrôles et crédits');
 for(const a of x.audit||[])el(log,'p',[new Date(a.at_time).toLocaleString('fr-FR'),a.action,a.actor,a.child,a.listing].filter(Boolean).join(' · '))
 }
 d.ontoggle=()=>{if(d.open)load()};range.onchange=refresh.onclick=load
};
