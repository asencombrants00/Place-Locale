function journal(rows,slug,known){
  const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
  const origin='https://www.place-local.fr';
  const picture=p=>p&&/^[a-f0-9-]{36}\.webp$/.test(p.file)?
    'https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/journal/'+p.file:'';
  const path=r=>'/conseils/'+encodeURIComponent(r.slug)+'.html';
  const link=r=>known&&!known.has(r.slug)?'/conseils.html?article='+encodeURIComponent(r.slug):path(r);
  const a=rows.find(r=>r.slug===slug);
  const root='/conseils.html', missing=slug&&!a;
  const title=a?a.title:missing?'Article retiré':'Le Journal de Place Local';
  const desc=a?a.description:missing?'Retrouvez nos conseils dans le Journal.':'Acheter, vendre et faire durer son électroménager en Auvergne-Rhône-Alpes.';
  const url=origin+(a?path(a):root);
  const image=a&&picture(a.photos[0])||origin+'/assets/seconde-vie-appareils.png';
  const date=r=>r.published_at?new Date(r.published_at).toLocaleDateString('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}):'';
  const tag=r=>'<small>'+esc(r.category)+(date(r)?' · '+date(r):'')+'</small>';
  const photo=(p,lazy)=>'<img '+(lazy?'loading="lazy" ':'')+'src="'+picture(p)+'" alt="'+esc(p.alt)+'">';
  const card=(r,i)=>'<a class="jr-card" href="'+link(r)+'">'+
    (picture(r.photos[0])?photo(r.photos[0],i>0):i===0?'<img alt="" src="/assets/atelier-local.svg">':'')+
    '<div>'+tag(r)+'<h2>'+esc(r.title)+'</h2><p>'+esc(r.description)+'</p><b>Lire l’article →</b></div></a>';
  const back='<a class="jr-back" href="'+root+'">← Le Journal de Place Local</a>';
  let html;
  if(missing)html=back+'<h1>Article retiré</h1>';
  else if(!a)html='<header class="jr-top"><small>AUVERGNE-RHÔNE-ALPES &nbsp; / &nbsp; SECONDE MAIN</small><h1>Le Journal <em>de Place Local</em></h1><p>'+desc+'</p></header><div class="jr-grid">'+(rows.map(card).join('')||'<p>La prochaine édition arrive bientôt.</p>')+'</div>';
  else {
    const paragraphs=a.body.split(/\n+/).map(s=>s.trim()).filter(Boolean).map(s=>s.startsWith('## ')?'<h2>'+esc(s.slice(3))+'</h2>':'<p>'+esc(s)+'</p>');
    const photos=a.photos.filter(picture);
    html=back+'<article>'+tag(a)+'<h1>'+esc(title)+'</h1><p class="jr-intro">'+esc(desc)+'</p>'+
      (photos.length?photo(photos[0],false):'')+paragraphs.join('')+photos.slice(1).map(p=>photo(p,true)).join('')+
      '<nav><a href="/estimation.html">Estimer mon appareil</a> · <a href="/recherche.html">Voir les annonces</a> · <a href="/deposer-une-annonce.html">Vendre</a></nav></article>'+back;
  }
  const ld=a?{'@type':'Article',headline:title,mainEntityOfPage:url,articleSection:a.category,
    author:{'@type':'Organization',name:'Place Local'},datePublished:a.published_at||undefined,dateModified:a.updated_at||undefined}:
    {'@type':'CollectionPage',name:title};
  Object.assign(ld,{'@context':'https://schema.org',url,description:desc,image,inLanguage:'fr-FR',publisher:{'@type':'Organization',name:'Place Local'}});
  const label=title+(a?' | Place Local':'');
  const head='<title>'+esc(label)+'</title><link rel="canonical" href="'+esc(url)+'"><meta name="description" content="'+esc(desc)+'">'+
    (missing?'<meta name="robots" content="noindex,follow">':'')+
    Object.entries({title:label,description:desc,url,image,type:a?'article':'website',site_name:'Place Local',locale:'fr_FR'}).map(([k,v])=>'<meta property="og:'+k+'" content="'+esc(v)+'">').join('')+
    (missing?'':'<script type="application/ld+json">'+JSON.stringify(ld).replace(/</g,'\\u003c')+'</script>');
  return {html,head,label};
}
if(typeof module!=='undefined')module.exports=journal;
else (async()=>{
  const main=document.querySelector('#jr');
  const slug=main.dataset.slug||new URLSearchParams(location.search).get('article');
  const known=new Set(main.dataset.known.split(','));
  try{
    await window.placeLocaleReady;
    const rows=[];
    for(;;){
      const table=window.placeLocaleClient.from('pl_journal');
      const query=slug?table.select('*').eq('slug',slug):
        table.select('slug,title,category,description,photos,published_at').order('published_at',{ascending:false,nullsFirst:false}).order('slug');
      const {data,error}=await query.range(rows.length,rows.length+99);
      if(error)throw error;
      rows.push(...data);
      if(data.length<100)break;
    }
    const result=journal(rows,slug,known);
    if(main.innerHTML!==result.html)main.innerHTML=result.html;
    document.title=result.label;
  }catch(e){console.warn('Journal : édition statique conservée',e)}
})();