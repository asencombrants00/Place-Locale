const topics=[
 ['achat','Achat','Conseils d’achat'],['marche-local','Marché local','Marché local'],
 ['securite','Sécurité','Conseils de sécurité'],['vente','Vente','Conseils de vente'],
 ['entretien','Entretien','Conseils d’entretien'],['budget','Budget','Conseils budget'],
 ['transport','Transport','Conseils de transport'],['professionnels','Besoin d’un professionnel ?','Besoin d’un professionnel ?']
];
const topicGuides={
  "achat": [
    [
      "Avant de vous déplacer",
      "Relevez la référence exacte de l’appareil, ses dimensions et les accessoires inclus. Comparez-les à votre emplacement, à votre installation et à la place nécessaire pour ouvrir les portes. Demandez au vendeur des photos de la plaque signalétique et des défauts signalés."
    ],
    [
      "Lors de la remise en main propre",
      "Convenez à l’avance des vérifications possibles. Si un essai peut se faire sans risque, demandez au vendeur de montrer un fonctionnement normal. Ne branchez pas un appareil dont le câble ou la prise est endommagé. Comparez plusieurs annonces avant de vous décider."
    ],
    [
      "Voir les annonces",
      "/recherche.html"
    ]
  ],
  "marche-local": [
    [
      "Chercher près de chez soi",
      "Commencez par votre commune et élargissez progressivement le rayon si vous ne trouvez pas le modèle voulu. Les annonces de Place Local sont destinées à la remise en main propre en Auvergne-Rhône-Alpes. Les distances et l’offre disponible évoluent selon les publications."
    ],
    [
      "Donner une seconde vie à un appareil",
      "Un appareil encore fonctionnel peut répondre à la recherche d’un voisin. Si une vente ne convient pas, envisagez un don ou une ressourcerie. Pour un équipement inutilisable, renseignez-vous auprès de votre déchèterie ou d’un point de collecte agréé."
    ],
    [
      "Explorer les annonces locales",
      "/recherche.html"
    ]
  ],
  "securite": [
    [
      "Avant un rendez-vous",
      "Privilégiez les échanges dans la messagerie Place Local et convenez du prix, de l’état déclaré et des modalités de remise avant de vous déplacer. Ne communiquez jamais vos identifiants, codes de connexion ou informations bancaires à un autre membre."
    ],
    [
      "Au moment de la remise",
      "Vérifiez que l’appareil correspond à l’annonce. Méfiez-vous des demandes de paiement inattendues, des liens reçus et des pressions pour agir vite. Organisez un retrait dans des conditions sûres et signalez une annonce ou un échange suspect avec les outils prévus sur le site."
    ],
    [
      "Comprendre le fonctionnement",
      "/fonctionnement.html"
    ]
  ],
  "vente": [
    [
      "Une annonce qui inspire confiance",
      "Indiquez la marque, le modèle, les dimensions, l’âge approximatif si vous le connaissez et les accessoires disponibles. Décrivez précisément l’état et les défauts, y compris les pannes. Utilisez des photos récentes et nettes, sans documents personnels visibles."
    ],
    [
      "Fixer un prix et organiser le retrait",
      "Comparez des appareils similaires, en tenant compte de leur état et de leur équipement. Précisez la commune et les conditions pratiques de retrait, sans publier votre adresse personnelle. Une fois l’appareil vendu ou donné, pensez à retirer l’annonce."
    ],
    [
      "Déposer une annonce",
      "/deposer-une-annonce.html"
    ]
  ],
  "entretien": [
    [
      "Entretenir sans risque",
      "Suivez la notice de votre modèle pour le nettoyage des filtres, joints et accessoires prévus par le fabricant. Avant tout entretien, coupez l’alimentation si la notice le demande. N’ouvrez pas le carter et ne mélangez pas de produits d’entretien."
    ],
    [
      "Quand demander de l’aide",
      "Une fuite, une odeur de brûlé, un câble abîmé ou un bruit inhabituel justifient d’arrêter l’utilisation et de demander conseil à un professionnel. Relevez le modèle et décrivez les symptômes, sans tenter une intervention électrique vous-même."
    ],
    [
      "Trouver un professionnel",
      "/annuaire/"
    ]
  ],
  "budget": [
    [
      "Comparer des appareils comparables",
      "Le prix d’occasion dépend du modèle, de l’état, de l’âge et des accessoires. Un appareil nécessitant une réparation ne se compare pas directement à un modèle prêt à fonctionner. Consultez plusieurs offres et demandez ce qui a été vérifié."
    ],
    [
      "Penser au coût total",
      "Ajoutez au prix le trajet, les éventuels accessoires manquants et, selon l’appareil, la consommation d’eau ou d’électricité. L’outil d’estimation de Place Local donne un repère : il ne remplace pas l’examen de l’appareil ni une expertise."
    ],
    [
      "Estimer mon appareil",
      "/estimation.html"
    ]
  ],
  "transport": [
    [
      "Mesurer avant de partir",
      "Vérifiez les dimensions de l’appareil et des passages, escaliers, ascenseurs et coffre du véhicule. Prévoyez une aide adaptée au poids, des protections et un moyen d’arrimer correctement l’appareil pour le trajet."
    ],
    [
      "Respecter les consignes du fabricant",
      "Consultez la notice pour préparer le transport et la remise en service. Les consignes varient selon les réfrigérateurs, les lave-linge et les autres appareils. Si le déplacement ou le raccordement semble difficile, demandez l’aide d’un professionnel."
    ],
    [
      "Consulter l’annuaire",
      "/annuaire/"
    ]
  ],
  "professionnels": [
    [
      "Choisir la bonne activité",
      "Pour une panne, recherchez un dépannage électroménager ; pour enlever un appareil encombrant, un service de débarras ; pour un don, une ressourcerie. Vérifiez la zone d’intervention et la spécialité sur chaque fiche de l’annuaire."
    ],
    [
      "Préparer votre demande",
      "Notez le modèle, l’âge approximatif, les symptômes et les conditions d’accès. Demandez au professionnel ses modalités d’intervention, un devis si nécessaire et le prix du déplacement. Vérifiez ses coordonnées et ses conditions avant de vous engager."
    ],
    [
      "Voir les professionnels près de chez vous",
      "/annuaire/"
    ]
  ]
};
const sectionFor=r=>topics.find(t=>t.includes(r.category))||topics[1];
const categoryUrl=t=>'/journal/'+t[0]+'/';
function journal(rows,slug,known,category){
  const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
  const origin='https://www.place-local.fr';
  const picture=p=>p&&/^[a-f0-9-]{36}\.webp$/.test(p.file)?
    'https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/journal/'+p.file:'';
  const path=r=>'/conseils/'+encodeURIComponent(r.slug)+'.html';
  const link=r=>known&&!known.has(r.slug)?'/journal/?article='+encodeURIComponent(r.slug):path(r);
  const a=rows.find(r=>r.slug===slug);
  const root='/journal/', missing=slug&&!a;
  const topic=topics.find(t=>t[0]===category);
  const title=a?a.title:missing?'Article retiré':topic?topic[2]:'Le Journal Place Local';
  const desc=a?a.description:missing?'Retrouvez nos conseils dans le Journal.':topic?[
    'Dimensions, état et essais sur place. Les points à vérifier avant de choisir un appareil d’occasion.',
    'Offre locale, réemploi et points de collecte en Auvergne-Rhône-Alpes.',
    'Les bons réflexes pour échanger avec un vendeur ou un acheteur et organiser une remise en main propre.',
    'Préparer une annonce, photographier les défauts et trouver un acheteur près de chez vous.',
    'Nettoyage, entretien courant et gestes utiles pour prolonger la vie de vos appareils.',
    'Comparer les prix et estimer la valeur d’un appareil en tenant compte de son âge et de son état.',
    'Anticiper les dimensions, le trajet et le retrait de votre électroménager.',
    'Trouvez un artisan, un magasin ou une ressourcerie près de chez vous et préparez votre première demande.'
  ][topics.indexOf(topic)]:'Le journal de l’électroménager d’occasion en Auvergne-Rhône-Alpes. Conseils, budget et initiatives locales.';
  const url=origin+(a?path(a):topic?categoryUrl(topic):root);
  const cover=r=>picture(r.photos[0])||(r.slug==='tester-lave-linge-occasion'?'/assets/une-lavage.webp':'');
  const image=a&&cover(a)?new URL(cover(a),origin).href:origin+'/assets/seconde-vie-appareils.png';
  const date=r=>r.published_at?new Date(r.published_at).toLocaleDateString('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}):'';
  const tag=r=>'<small>'+esc(sectionFor(r)[2])+(date(r)?' · '+date(r):'')+'</small>';
  const photo=(p,lazy)=>'<img '+(lazy?'loading="lazy" ':'')+'src="'+picture(p)+'" alt="'+esc(p.alt)+'">';
  const icon=i=>'<i aria-hidden="true" style="background-position:'+((i%4)*100/3)+'% '+(i<4?0:100)+'%"></i>';
  const bar='<nav class="jr-topics" aria-label="Rubriques">'+topics.map((t,i)=>'<a href="'+categoryUrl(t)+'" '+(topic===t?'aria-current="page"':'')+'>'+icon(i)+t[2]+'</a>').join('')+'</nav>';
  const back='<a class="jr-back" href="'+root+'">← La une du Journal</a>';
  const pro='<a class="jr-probox" href="/annuaire/">'+icon(7)+'<b>L’Annuaire des pros</b><span>Un dépannage, un débarras ou une seconde vie pour vos appareils ?</span><strong>Rechercher à proximité →</strong></a>';
  const card=(r,lead=false)=>'<a class="jr-card" href="'+link(r)+'">'+tag(r)+'<h2>'+esc(r.title)+'</h2>'+
    (cover(r)||lead?'<img '+(lead?'fetchpriority="high"':'loading="lazy"')+' src="'+(cover(r)||'/assets/atelier-local.svg')+'" alt="'+esc(r.photos[0]?.alt||'')+'">':'')+
    '<p>'+esc(r.description)+'</p><b>Lire l’article →</b></a>';
  const loose=rows.filter(r=>!r.front_slot);
  const items=topic?rows.filter(r=>sectionFor(r)===topic):
    Array.from({length:5},(_,i)=>rows.find(r=>r.front_slot===i+1)||loose.shift()).filter(Boolean).concat(loose);
  let html;
  if(missing)html=back+'<h1>Article retiré</h1>';
  else if(!a){
    const feed=items.slice(1,5);
    html=bar+(topic?back+'<h1>'+esc(title)+'</h1><p class="jr-intro">'+desc+'</p>':'<h1 class="jr-section">À la une</h1>');
    if(topic===topics[7])html+='<div class="jr-trades">'+['Débarras','Dépannage électroménager','Plombier','Électricien','Magasins d’électroménager','Ressourceries'].map((name,i)=>'<a href="/annuaire/?metier='+['debarras','depannage','plomberie','electricite','magasin','ressourcerie'][i]+'">'+name+' →</a>').join('')+'</div>';
    if(!topic&&items.length){
      html+='<div class="jr-front"><aside><h2 class="jr-section">Le fil des conseils</h2>'+feed.map(r=>'<a href="'+link(r)+'">'+tag(r)+esc(r.title)+'</a>').join('')+'</aside>'+
       card(items[0],true)+'<div>'+pro+'<a class="jr-tool" href="/estimation.html">Combien vaut mon appareil ?<b>Faire une estimation →</b></a></div></div>';
    }
    html+='<div class="jr-grid">'+(topic?items:items.slice(5)).map(r=>card(r)).join('')+'</div>';
    if(topic){const guide=topicGuides[topic[0]];html+='<section class="jr-topic-help" aria-label="Conseils pratiques">'+guide.slice(0,2).map(([h,p])=>'<div><h2>'+esc(h)+'</h2><p>'+esc(p)+'</p></div>').join('')+'<a href="'+esc(guide[2][1])+'">'+esc(guide[2][0])+' →</a></section>';}else if(!items.length)html+='<p>La prochaine édition arrive bientôt.</p>';
  }
  else {
    const paragraphs=a.body.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(s=>s.startsWith('## ')?'<h2>'+esc(s.slice(3))+'</h2>':'<p>'+esc(s)+'</p>');
    const photos=a.photos.filter(picture);
    html=back+' · <a href="'+categoryUrl(sectionFor(a))+'">'+esc(sectionFor(a)[2])+'</a><article>'+tag(a)+'<h1>'+esc(title)+'</h1><p class="jr-intro">'+esc(desc)+'</p>'+
      (photos.length?photo(photos[0],false):cover(a)?'<img src="'+cover(a)+'" alt="Examen du joint d’un lave-linge à hublot">':'')+paragraphs.join('')+photos.slice(1).map(p=>photo(p,true)).join('')+
      (a.slug==='frigo-hors-service-isere'?'<p><a href="https://quefairedemesdechets.ademe.fr/categories/electromenager-refrigerant/">Trouver un point de collecte avec l’ADEME ↗</a></p>':'')+
      (sectionFor(a)===topics[7]?pro:'')+
      '<nav><a href="/estimation.html">Estimer mon appareil</a> · <a href="/recherche.html">Voir les annonces</a> · <a href="/deposer-une-annonce.html">Vendre</a></nav></article>'+back;
  }
  const ld=a?{'@type':'Article',headline:title,mainEntityOfPage:url,articleSection:sectionFor(a)[2],
    author:{'@type':'Organization',name:'Place Local'},datePublished:a.published_at||undefined,dateModified:a.updated_at?new Date(a.updated_at).toISOString():undefined}:
    {'@type':'CollectionPage',name:title,hasPart:items.map(r=>({'@type':'Article',headline:r.title,url:origin+path(r)}))};
  Object.assign(ld,{'@context':'https://schema.org',url,description:desc,image,inLanguage:'fr-FR',publisher:{'@type':'Organization',name:'Place Local'}});
  const label=title+(a?' | Place Local':topic?' · Le Journal Place Local':' | Électroménager d’occasion');
  const trail=[['Le Journal Place Local',origin+root]];
  if(a||topic){const t=a?sectionFor(a):topic;trail.push([t[2],origin+categoryUrl(t)])}
  if(a)trail.push([title,url]);
  const breadcrumb=trail.length>1?{'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:trail.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))}:null;
  const head='<title>'+esc(label)+'</title><link rel="canonical" href="'+esc(url)+'"><meta name="description" content="'+esc(desc)+'">'+
    (missing?'<meta name="robots" content="noindex,follow">':'')+
    Object.entries({title:label,description:desc,url,image,type:a?'article':'website',site_name:'Place Local',locale:'fr_FR','image:alt':a&&a.photos[0]?.alt?a.photos[0].alt:title}).map(([k,v])=>'<meta property="og:'+k+'" content="'+esc(v)+'">').join('')+
    (missing?'':Object.entries({card:'summary_large_image',title:label,description:desc,image}).map(([k,v])=>'<meta name="twitter:'+k+'" content="'+esc(v)+'">').join(''))+
    (missing?'':'<script type="application/ld+json">'+JSON.stringify(ld).replace(/</g,'\\u003c')+'</script>');
  const extra=breadcrumb?'<script type="application/ld+json">'+JSON.stringify(breadcrumb).replace(/</g,'\\u003c')+'</script>':'';
  return {html,head:head+extra,label};
}
if(typeof module!=='undefined')module.exports=Object.assign(journal,{topics});
else (async()=>{
  const main=document.querySelector('#jr');
  const legacy=topics.find(t=>t[0]===new URLSearchParams(location.search).get('rubrique'));
  if(legacy){location.replace(categoryUrl(legacy));return}
  const slug=main.dataset.slug||!main.dataset.topic&&new URLSearchParams(location.search).get('article');
  const known=new Set(main.dataset.known.split(','));
  try{
    await window.placeLocaleReady;
    const rows=[];
    for(;;){
      const table=window.placeLocaleClient.from('pl_journal');
      const query=slug?table.select('*').eq('slug',slug):
        table.select('slug,title,category,description,photos,front_slot,published_at').order('published_at',{ascending:false,nullsFirst:false}).order('slug');
      const {data,error}=await query.range(rows.length,rows.length+99);
      if(error)throw error;
      rows.push(...data);
      if(data.length<100)break;
    }
    const result=journal(rows,slug,known,main.dataset.topic);
    if(main.innerHTML!==result.html)main.innerHTML=result.html;
    document.title=result.label;
  }catch(e){console.warn('Journal : édition statique conservée',e)}
})();
