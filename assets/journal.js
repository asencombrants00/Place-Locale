const topics=[
 ['achat','Achat','Conseils d’achat'],['marche-local','Marché local','Marché local'],
 ['securite','Sécurité','Conseils de sécurité'],['vente','Vente','Conseils de vente'],
 ['entretien','Entretien','Conseils d’entretien'],['budget','Budget','Conseils budget'],
 ['transport','Transport','Conseils de transport'],['professionnels','Besoin d’un professionnel ?','Besoin d’un professionnel ?']
];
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
    if(!items.length)html+='<p>Aucun article dans cette rubrique pour le moment. <a href="/journal/">Voir les articles à la une</a></p>';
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
    (missing||topic&&!items.length?'<meta name="robots" content="noindex,follow">':'')+
    Object.entries({title:label,description:desc,url,image,type:a?'article':'website',site_name:'Place Local',locale:'fr_FR'}).map(([k,v])=>'<meta property="og:'+k+'" content="'+esc(v)+'">').join('')+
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
