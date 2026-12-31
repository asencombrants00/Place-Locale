"""Public-only catalogue expansion. Never fetch private profiles or log seller data."""
from pathlib import Path
from collections import defaultdict
from xml.etree import ElementTree as ET
from html import escape as E
from urllib.parse import quote,urlsplit
from urllib.request import Request,urlopen
import json,re,uuid
def enrich(rows,host,key):
 def api(url,payload=None):
  req=Request(host+'/rest/v1/'+url,headers={'apikey':key,'Content-Type':'application/json'},data=None if payload is None else json.dumps(payload).encode())
  with urlopen(req,timeout=30) as resp:return json.load(resp)
 for i in range(0,len(rows),80):
  chunk=rows[i:i+80]
  ids=','.join(str(uuid.UUID(x['id'])) for x in chunk)
  photos=api('listing_photos?select=listing_id,storage_path,sort_order&listing_id=in.('+ids+')&order=sort_order.asc')
  sellers=list({str(uuid.UUID(x['seller_id'])) for x in chunk if x.get('is_pro') and x.get('seller_id')})
  badges=api('rpc/pl_badges',{'p_ids':sellers}) if sellers else {}
  stores={seller:api('rpc/pl_store',{'p_seller':seller}) for seller in sellers if badges.get(seller)=='pro'}
  for row in chunk:
   row['store']=stores.get(row.get('seller_id')) or {}
   row['photos']=[p['storage_path'] for p in photos if p['listing_id']==row['id'] and p.get('storage_path')][:4]
   row['shop']=row.get('seller_id') if badges.get(row.get('seller_id'))=='pro' else None
 return rows
def dump(d):return json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
def ld(d):return '<script type="application/ld+json">'+dump(d)+'</script>'
def items(pairs):
 return {'@context':'https://schema.org','@type':'ItemList','itemListElement':[{'@type':'ListItem','position':i,'name':n,'url':u} for i,(n,u) in enumerate(pairs,1)]}
def nav(pairs):
 return '<nav class="pl-foot" aria-label="Explorer les annonces et conseils">'+''.join('<a href="'+E(u)+'">'+E(t)+'</a>' for t,u in pairs)+'</nav>' if pairs else ''
def images(r):
 return ['https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/listing-photos/'+quote(p,safe='/') for p in r.get('photos',[]) if '..' not in p and not p.startswith('/') and p.lower().endswith(('.png','.jpeg','.jpg','.webp','.avif'))]
def extend(rows,urls,old,devices,head,fits,slug,base,pages,locs,examples=()):
 from accueil import amount_label
 def local(url):return Path(url.removeprefix(base)+'index.html')
 from intitules import label as public_name
 def listinglinks(group):return [(public_name(r['title'])+' · '+r['city'],urls[r['id']]) for r in group[:16]]
 def xml(name,paths,photos=False):
  root=ET.Element('urlset',xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
  if photos:root.set('xmlns:image','http://www.google.com/schemas/sitemap-image/1.1')
  for url in sorted(set(paths)):
   el=ET.SubElement(root,'url');ET.SubElement(el,'loc').text=url
   if url in modified:ET.SubElement(el,'lastmod').text=modified[url]
   if photos:
    for src in pics.get(url,[]):ET.SubElement(ET.SubElement(el,'image:image'),'image:loc').text=src
  if len(root)>50000:raise ValueError('Sitemap limit reached')
  ET.indent(root);Path(name).write_text('<?xml version="1.0" encoding="UTF-8"?>\n'+ET.tostring(root,encoding='unicode')+'\n')
 pics={urls[x['id']]:images(x) for x in rows}
 modified={}
 journal=[]
 for path in pages:
  if path.startswith(('conseils/','journal/','annuaire/')) or path in ('journal/','annuaire/'):
   url=base+path
   if not path.startswith('annuaire/') and path!='annuaire/':journal.append(url)
   raw=Path(path+('index.html' if path.endswith('/') else '')).read_text()
   if path.startswith(('conseils/','annuaire/')):
    pics[url]=list(dict.fromkeys(re.findall(r'<img [^>]*src="(https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/(?:journal|annuaire)/[a-z0-9/.-]+)"',raw)))
    if '/assets/une-lavage.webp' in raw:pics[url].append(base+'assets/une-lavage.webp')
    if m:=re.search(r'"dateModified":"([0-9T:Z.-]+)"',raw):modified[url]=m[1]
 xml('sitemap-journal.xml',journal,True)
 xml('sitemap-annuaire.xml',[base+p for p in pages if p.startswith('annuaire/')],True)
 sections=defaultdict(list);back=defaultdict(list);catalog=[];groups=defaultdict(list);pro=[];seen=set()
 sales=[r for r in rows if r['listing_kind']=='sale']
 depts=dict(x.split(':') for x in '01:Ain|03:Allier|07:Ardèche|15:Cantal|26:Drôme|38:Isère|42:Loire|43:Haute-Loire|63:Puy-de-Dôme|69:Rhône|73:Savoie|74:Haute-Savoie'.split('|'))
 for row in sales:
  cp=(row.get('postal_code') or '')[:2];city=(row.get('city') or '').strip()
  if cp in depts and re.fullmatch(r"[A-Za-zÀ-ÿ ’'-]{2,65}",city):
   for loc in (city+' ('+cp+')',depts[cp]+' ('+cp+')'):
    for cat in (row['category'],'Électroménager'):
     if cat:groups[('secteur',loc,cat)].append(row)
  if row.get('shop'):groups[('pro',str(uuid.UUID(row['shop'])),'')].append(row)
 for line in devices.splitlines():
  folder,name,key,_=line.split('|');url=base+folder+'/'
  group=[r for r in sales if fits(key,r)]
  if group:
   seen.add(frozenset(r['id'] for r in group))
   sections[url]=listinglinks(group)
   for r in group:back[r['id']].append((name,url))
   catalog.append(url)
 for (kind,loc,cat),group in sorted(groups.items(),key=lambda g:(g[0][0],len(g[1]),g[0])):
  department=kind=='secteur' and loc=='Isère (38)' and cat=='Électroménager'
  if department:
   group=group+[r for r in rows if r['listing_kind']=='wanted' and (r.get('postal_code') or '').startswith('38')]
  ids=frozenset(r['id'] for r in group)
  if kind=='secteur':
   if len(ids)<3 or (ids in seen and not department):continue
   seen.add(ids);name=cat+' d’occasion · '+loc;path='secteur/'+slug(loc)+'/'+slug(cat)+'/'
   desc=name+'. Comparez les annonces disponibles dans ce secteur, les prix et les possibilités de retrait sur place.'
   catalog.append(base+path)
  else:
   path='vitrines/'+loc+'/';name='Vitrine professionnelle · '+group[0]['city']
   desc=name+'. Appareils proposés par ce professionnel. Consultez chaque fiche pour connaître les modalités de remise en main propre.'
   store=group[0].get('store') or {}
   if store.get('name'):
    name=store['name']+' · '+(store.get('city') or group[0]['city'])
    desc=(name+' · '+(store.get('intro') or desc))[:165]
   pro.append(base+path)
  if department:
   name='Électroménager d’occasion en Isère (38)'
   desc='Ventes, dons et recherches entre particuliers en Isère. Consultez les prix, les communes de retrait et les demandes près de chez vous.'
  url=base+path
  sections[url]=listinglinks(group)
  for r in group:back[r['id']].append((name,url))
  s=head(Path('recherche.html').read_text(),name,desc,path,'CollectionPage')
  s=s.replace('<body class="page-search"', '<body data-scope="secteur" data-ids="'+','.join(sorted(ids))+'" class="page-search"')
  s=re.sub(r'(<div class="search-hero-copy">.*?)<h1>.*?</p>',lambda m:m[1]+'<h1>'+E(name)+'</h1><p>'+E(desc)+'</p>',s,count=1,flags=re.S)
  if department:
   extra='<section class="pl-box pl-v2"><h2>Où récupérer un appareil en Isère ?</h2>'
   for kind_id,label in [('sale','Appareils proposés'),('wanted','Appareils recherchés')]:
    entries=sorted((r for r in group if r['listing_kind']==kind_id),key=lambda r:r['city'])
    if entries:extra+='<h3>'+label+'</h3>'+nav([(r['city']+' · '+public_name(r['title'])+' · '+amount_label(r),urls[r['id']]) for r in entries[:24]])
   extra+='<p>Avant de vous déplacer, confirmez la commune de retrait, les dimensions et la possibilité de tester l’appareil sur place. Pour un lave-linge, pensez aussi à demander les brides de transport.</p>'
   extra+=nav([('Trouver un réparateur','/annuaire/'),('Conseils pour vendre','/journal/vente/'),('Déposer une annonce','/deposer-une-annonce.html')])+'</section>'
   s=s.replace('</main>',extra+'</main>',1)
  if kind=='pro':s=s.replace('<body data-scope=', '<body data-shop="'+loc+'" data-scope=',1)
  local(url).parent.mkdir(parents=True,exist_ok=True);local(url).write_text(s)
 from territoires import build as cities
 geo,localities=cities(rows,urls,devices,head,fits,slug,base,back,sections,xml)
 directory=Path('categories.html')
 content=re.sub(r'<!--start-areas-->.*?<!--end-areas-->','',directory.read_text(),flags=re.S)
 active=[(re.search('<h1>(.*?)</h1>',local(u).read_text())[1],u) for u in sections if '/secteur/' in u or '/vitrines/' in u]
 active+=localities
 if active:
  content=content.replace('</main>','<!--start-areas--><details class="pl-box pl-v2"><summary>Secteurs et professionnels</summary>'+nav(active)+'</details><!--end-areas--></main>')
 directory.write_text(content)
 for url,pairs in sections.items():
  f=local(url);s=f.read_text().replace('</head>',ld(items(pairs))+'</head>')
  s=re.sub('<noscript>.*?</noscript>','',s,flags=re.S)
  s=s.replace('id="listingGrid" role="tabpanel" aria-labelledby="plSale"></div>', 'id="listingGrid" role="tabpanel" aria-labelledby="plSale">'+nav(pairs)+'</div>')
  f.write_text(s)
 guide={'Lavage':'acheter-lave-linge','Froid':'prix-refrigerateur','Lave-vaisselle':'verifier-lave-vaisselle','Cuisson':'fixer-prix','Petit électroménager':'nettoyer-appareil'}
 for r in rows:
  if r['id'] in examples:continue
  ident=r['id'];url=urls[ident];f=local(url);s=f.read_text()
  obj=json.loads(re.search(r'<script id="prerender-schema"[^>]*>(.*?)</script>',s,re.S)[1])
  product=obj.get('mainEntity')
  if product:
   state=r.get('state')
   product['offers']['availableAtOrFrom']={'@type':'Place','address':{'@type':'PostalAddress','addressLocality':r['city'],'postalCode':r['postal_code'],'addressCountry':'FR'}}
   product['category']=r.get('category')
   if state:product['additionalProperty']={'@type':'PropertyValue','name':'État déclaré','value':state}
   cond={'Fonctionnel':'UsedCondition','Fonctionnel avec défaut':'UsedCondition','Reconditionné':'RefurbishedCondition','À réparer':'DamagedCondition','Pour pièces détachées':'DamagedCondition'}.get(state)
   if cond:product['offers']['itemCondition']='https://schema.org/'+cond
   if r.get('brand') and slug(r['brand']) not in ('peu-importe','sans-marque','toutes-marques','autre'):product['brand']={'@type':'Brand','name':r['brand'].strip()}
  photos=pics[url]
  if photos:
   obj['image']=photos
   if product:product['image']=photos
   alt=E(obj['name'])
   s=s.replace(base+'assets/seconde-vie-appareils.png',E(photos[0]))
   s=s.replace('</head>','<meta property="og:image:alt" content="'+alt+'"></head>')
   gallery='<div class="detail-gallery">'+''.join('<img src="'+E(src)+'" alt="'+alt+' · photo '+str(i+1)+'" style="max-width:100%;height:auto" decoding="async" '+('loading="lazy"' if i else 'fetchpriority="high"')+'>' for i,src in enumerate(photos))+'</div>'
   s=s.replace('<div id="listingDetail">','<div id="listingDetail">'+gallery,1)
  s=re.sub(r'(<script id="prerender-schema"[^>]*>).*?</script>',lambda m:m[1]+dump(obj)+'</script>',s,flags=re.S)
  def score(x):
   return (x['city']==r['city'])*4+int(bool(x.get('brand')) and x.get('brand')==r.get('brand'))*3+int((x['postal_code'] or '')[:2]==(r['postal_code'] or '')[:2])
  peers=sorted([x for x in sales if x['id']!=ident and x['category']==r['category']],key=score,reverse=True)
  advice='conseils/'+guide.get(r['category'],'eviter-arnaques')+'.html'
  routes=list(dict.fromkeys(back[ident]))[:4]+[('Professionnels et dépannage local',base+'annuaire/'),('Conseils pratiques',base+(advice if advice in pages else 'journal/'))]
  s=s.replace('</main>',nav(listinglinks(peers[:3]))+nav(routes)+'</main>',1)
  s=s.replace('</div>'+nav(listinglinks(peers[:3]))+nav(routes)+'</main>',nav(listinglinks(peers[:3]))+nav(routes)+'</div></main><template id="pl-route-links">'+nav(routes)+'</template>',1)
  f.write_text(s)
 for ident,url in old.items():
  if ident not in urls and re.fullmatch(re.escape(base)+r'annonce/[a-z0-9-]+/',url):local(url).unlink(missing_ok=True)
 for root in ('secteur','vitrines'):
  for f in Path(root).glob('**/index.html'):
   if base+str(f.parent)+'/' not in sections and 'data-scope="secteur"' in f.read_text():f.unlink()
 for f in Path('conseils').glob('*.html'):
  s=f.read_text()
  if 'id="jr"' in s:continue
  title=re.search('<h1>(.*?)</h1>',s)[1]
  if '"@type":"Article"' not in s:s=s.replace('</head>',ld({'@context':'https://schema.org','@type':'Article','headline':title,'inLanguage':'fr-FR','mainEntityOfPage':base+str(f),'publisher':{'@type':'Organization','name':'Place Local','url':base}})+'</head>')
  f.write_text(s)
 urls={k:v for k,v in urls.items() if k not in examples}
 xml('sitemap-annonces.xml',urls.values(),True)
 xml('sitemap-categories.xml',catalog+[base+'categories.html'])
 if pro:xml('sitemap-vitrines.xml',pro)
 else:Path('sitemap-vitrines.xml').unlink(missing_ok=True)
 public=[base+p for p in pages]+list(urls.values())+catalog+pro+geo
 xml('sitemap.xml',public,True)
 missing=[]
 for url in public:
  file=local(url) if url.endswith('/') else Path(url[len(base):])
  s=file.read_text()
  for tag,pattern in [('Titre','<title>[^<]+</title>'),('Description','name="description" content="[^"]+"'),('Canonique','rel="canonical" href="'+re.escape(url)+'"'),('H1','<h1[ >]')]:
   if not re.search(pattern,s):missing.append([url,tag])
  if 'name="robots" content="noindex' in s:raise RuntimeError('Noindex in sitemap')
 Path('assets/seo-bilan.json').write_text(dump(dict(total=len(public),active=len(urls),catalog=len(catalog),pros=len(pro),photos=sum(map(len,pics.values())),missing=missing)))

