import json,re,uuid,unicodedata

def slug(value):
 return re.sub('[^a-z0-9]+','-',unicodedata.normalize('NFKD',value.lower()).encode('ascii','ignore').decode()).strip('-')[:105].strip('-')
from pathlib import Path
from html import escape as E
from urllib.parse import quote

def publish(rows,head,base):
 f=Path('annuaire/index.html')
 template=f.read_text()
 template=re.sub(r'<div id="proList">.*?</div><!--/pros-->', '<div id="proList"></div>',template,flags=re.S)
 def fill(s,cards):
  return s.replace('<div id="proList"></div>','<div id="proList">'+cards+'</div><!--/pros-->')
 pages=['annuaire/'];cards=[];current={}
 trades={'debarras':'Débarras','depannage':'Dépannage électroménager','plomberie':'Plombier','electricite':'Électricien','magasin':'Magasin d’électroménager','ressourcerie':'Ressourcerie'}
 for p in rows:
  ident=str(uuid.UUID(p['id']))
  path='annuaire/'+slug(p['name']+'-'+p['town'])+'-'+ident[:8]+'/'
  if path in pages:raise ValueError('Deux fiches ont la même URL')
  current[ident]=path
  name=p['name'];trade=trades[p['trade']]
  title=name+' à '+p['town']+' · '+trade
  desc=title+' — '+p['bio'][:120]
  image='https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/annuaire/'+quote(p['avatar']) if p.get('avatar') else ''
  org={'@context':'https://schema.org','@type':'LocalBusiness','name':name,'address':{'@type':'PostalAddress','addressLocality':p['town'],'addressCountry':'FR'},'@id':base+path+'#entreprise','description':p['bio'],'areaServed':p['town'],'url':base+path,'identifier':{'@type':'PropertyValue','propertyID':'SIRET','value':p['siret']}}
  org['knowsAbout']=trade
  org['address']['addressRegion']='Auvergne-Rhône-Alpes'
  if image:org['image']=image
  if p['tel']:org['telephone']=p['tel']
  view='<article class="dir-card" data-trade="'+E(p['trade'])+'" data-code="'+E(p['code'])+'" data-id="'+ident+'" >'+('<img src="'+E(image)+'" alt="Logo de '+E(name)+'">' if image else '')+('<small>Sponsorisé</small>' if p.get('boosted') else '')+'<strong>'+E(trade)+'</strong><h2>'+E(name)+'</h2><b>'+E(p['town'])+'</b>'
  cards.append(view+'<p>'+E(p['bio'][:170])+'</p><a href="/'+path+'">Voir la fiche →</a></article>')
  gallery='<div class="dir-gallery">'+''.join('<img loading="lazy" src="https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/annuaire/'+quote(g)+'" alt="'+E(name)+' · photo '+str(i+1)+'">' for i,g in enumerate(p.get('gallery') or []))+'</div>'
  full=view+gallery+'<p>'+E(p['bio'])+'</p><p>SIRET · '+E(p['siret'])+'</p><p>'+E(p['tel'])+'</p><a href="/annuaire/">Retour à l’annuaire</a></article>'
  s=head(template.replace('<base href="/">',''),title,desc,path,None)
  s=s.replace('<main id="proPage"','<main data-profile="'+ident+'" id="proPage"').replace('<div id="proBrowse">','<div hidden id="proBrowse">').replace('<form id="proSearch"','<form hidden id="proSearch"').replace('<h1>L’Annuaire des pros</h1>','<h1>'+E(name)+' à '+E(p['town'])+'</h1>')
  s=s.replace('Un appareil à réparer, à remplacer ou à faire enlever ? Trouvez un professionnel près de chez vous.',E(trade)+' · Annuaire des professionnels Place Local')
  s=s.replace('</head>','<script type="application/ld+json">'+json.dumps(org,ensure_ascii=False).replace('<',r'\u003c')+'</script></head>')
  s=s.replace('</main>','<nav class="pl-foot" aria-label="Dans le secteur"><a href="/recherche.html?lieu='+quote(p['town'])+'&amp;tri=proximite">Électroménager près de '+E(p['town'])+'</a> · <a href="/journal/">Le Journal Place Local</a></nav></main>',1)
  target=Path(path+'index.html');target.parent.mkdir(parents=True,exist_ok=True)
  target.write_text(fill(s,full));pages.append(path)
 f.write_text(fill(template,''.join(cards)))
 for root in ('pros','annuaire'):
  for old in Path(root).glob('*/index.html'):
   if str(old.parent)+'/' in pages:continue
   match=re.search(r'data-profile="([a-f0-9-]+)"',old.read_text())
   if not match:continue
   dest=current.get(match[1])
   if not dest:old.unlink();continue
   old.write_text('<!doctype html><html lang="fr" data-profile="'+match[1]+'"><meta charset="utf-8"><title>Annuaire | Place Local</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="'+base+dest+'"><meta http-equiv="refresh" content="0;url=/'+dest+'"><a href="/'+dest+'">Voir la fiche</a></html>')
 return pages
