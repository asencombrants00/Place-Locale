(()=>{
 const form=document.querySelector('#estimate'),out=form.querySelector('output'),sell=document.querySelector('#sellEstimate');
 form.elements.year.max=new Date().getFullYear();
 form.oninput=()=>{sell.hidden=true;out.textContent=''};
 const norm=s=>s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
 form.onsubmit=async e=>{
  e.preventDefault();
  const x=Object.fromEntries(new FormData(form)),type=norm(x.type),brand=norm(x.brand),model=norm(x.model);
  if(!type||!brand){out.textContent='Précisez le type et la marque.';return}
  const manual=x.prices.trim().split(/[ ;]+/).filter(Boolean).map(s=>Number(s.replace(',','.')));
  if(manual.some(v=>!Number.isFinite(v)||v<=0)){out.textContent='Vérifiez vos prix comparables.';return}
  const ads=(window.placeLocaleListings||[]).filter(a=>!a.wanted&&a.price>0&&norm(a.title).includes(type)&&norm(a.brand)===brand&&a.state===x.state&&model&&norm(a.title+' '+a.model).includes(model));
  const values=(manual.length?manual:ads.map(a=>a.price)).sort((a,b)=>a-b);
  let price='';
  if(values.length>=3){
   const q=p=>{const i=(values.length-1)*p;return Math.round(values[Math.floor(i)]+(i%1)*(values[Math.ceil(i)]-values[Math.floor(i)]))};
   price=String(q(.5));out.textContent='Entre '+q(.25)+' € et '+q(.75)+' € · médiane '+price+' €. Fourchette centrale des '+values.length+(manual.length?' prix fournis.':' prix affichés sur Place Local.')+' Prix demandés, ventes non vérifiées. Vérifiez la comparabilité de l’âge et des caractéristiques. Prix d’achat en '+x.year+' : '+x.cost+' €.'
  }else{
   form.querySelector('details').open=true;out.textContent='Moins de trois prix comparables. Ajoutez vos relevés ci-dessus pour obtenir une fourchette, ou continuez sans prix prérempli.'
  }
  const category=[[/lavelinge|machinealaver|sechelinge/,'Lavage'],[/frigo|refrigerateur|congelateur/,'Froid'],[/lavevaisselle/,'Lave-vaisselle'],[/four|plaque|gaziniere|microonde/,'Cuisson'],[/piece/,'Pièces détachées']].find(([r])=>r.test(type))?.[1]||'Petit électroménager';
  const c={category,brand:x.brand,state:x.state,title:[x.type,x.brand,x.model].join(' ').trim(),description:'Achat en '+x.year+'. '+x.spec,price};
  sell.hidden=false;sell.onclick=async()=>{await window.placeLocaleReady;if(!(await window.placeLocaleClient?.auth.getSession())?.data?.session)return window.plAsk('sale',null,c);window.plSaveAction({kind:'sale',criteria:c});location.assign(window.plResume())}
 }
})();
