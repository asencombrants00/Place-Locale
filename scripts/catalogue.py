"""Generate static entry points from public data only. Run at repository root."""
import re, json, os, unicodedata, html, urllib.parse, urllib.request, uuid
from pathlib import Path
from xml.etree import ElementTree as ET
base='https://www.place-local.fr/'
def get(f):return Path(f).read_text()
def put(f,s):
 p=Path(f);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(s)
def slug(s):return re.sub('[^a-z0-9]+','-',unicodedata.normalize('NFKD',s.lower()).encode('ascii','ignore').decode()).strip('-')
def safe(s):return html.escape(str(s or '').strip())
def js(d):return json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
def schema(d):return '<script type="application/ld+json">'+js(d)+'</script>'
def fetch():
 s=get('app.js')
 def config(n):return re.search(r"""const """+n+r"""\s*=\s*['"]([^'"]+)""",s)[1]
 host=config('SUPABASE_URL');key=config('SUPABASE_KEY')
 if host!='https://mrxcbtighrkgbcuyyrof.supabase.co':raise ValueError('host')
 if key.startswith('eyJ'):
  import base64
  part=key.split('.')[1]
  assert json.loads(base64.urlsafe_b64decode(part+'='*(-len(part)%4)))['role']=='anon'
 else:assert key.startswith('sb_publishable_')
 rows=[]
 while True:
  q=urllib.parse.urlencode(dict(select='id,title,description,category,brand,city,postal_code,listing_kind,state,price,created_at,is_pro,seller_id,capacity_kg,width_cm,depth_cm,height_cm,energy_class',status='eq.published',order='id.asc',limit=500,offset=len(rows)))
  req=urllib.request.Request(host+'/rest/v1/listings?'+q,headers={'apikey':key})
  with urllib.request.urlopen(req,timeout=25) as r:batch=json.load(r)
  if not isinstance(batch,list):raise ValueError()
  if not batch:break
  if rows and rows[-1]['id']>=batch[0]['id']:raise ValueError('pagination')
  rows.extend(batch)
  if len(rows)>45000:raise ValueError()
 from seo_public import enrich
 return enrich(rows,host,key)
def head(s,title,desc,path,typ='WebPage',noindex=False):
 url=base+path
 s=re.sub(r'<title>.*?</title>|<meta (?:name="(?:description|robots|twitter:[^"]+)"|property="og:[^"]+")[^>]*>|<link rel="canonical"[^>]*>|<script type="application/ld\+json">.*?</script>','',s,flags=re.S)
 title+=' | Place Local'
 tags='<base href="/"><title>'+safe(title)+'</title><link rel="canonical" href="'+url+'"><meta name="description" content="'+safe(desc)+'">'
 if noindex:tags+='<meta name="robots" content="noindex,follow">'
 for k,v in dict(title=title,description=desc,url=url,type='website',locale='fr_FR',site_name='Place Local',image=base+'assets/seconde-vie-appareils.png').items():tags+='<meta property="og:'+k+'" content="'+safe(v)+'">'
 for k,v in dict(card='summary_large_image',title=title,description=desc,image=base+'assets/seconde-vie-appareils.png').items():tags+='<meta name="twitter:'+k+'" content="'+safe(v)+'">'
 trail=[('Accueil',base)]
 if path.startswith('annuaire/'):trail.append(('Annuaire des professionnels',base+'annuaire/'))
 trail.append((title,url))
 tags+=schema({'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i+1,'name':n,'item':u} for i,(n,u) in enumerate(trail)]})
 if typ:tags+=schema({'@context':'https://schema.org','@type':typ,'name':title,'description':desc,'url':url,'inLanguage':'fr-FR'})
 return s.replace('<head>','<head>'+tags,1)
devices="""lave-linge-occasion|Lave-linge|lave-linge|Mesurez la profondeur avec les tuyaux. Demandez la capacité en kilos, la vitesse d’essorage et si les brides de transport sont disponibles.
refrigerateur-occasion|Réfrigérateur|frigo|Vérifiez la hauteur, le sens d’ouverture de la porte et le volume utile. Un combiné offre un compartiment de congélation séparé.
lave-vaisselle-occasion|Lave-vaisselle|lave-vaisselle|Un modèle de 45 cm et un modèle de 60 cm ne rentrent pas dans la même niche. Vérifiez le nombre de couverts et la présence de la façade.
seche-linge-occasion|Sèche-linge|seche-linge|Comparez les modèles à condensation, à évacuation et à pompe à chaleur. Vérifiez le mode d’évacuation de l’eau et l’état des filtres.
four-occasion|Four|four|Relevez les dimensions de la niche et du cadre. Vérifiez les modes de cuisson, les grilles, les rails et l’état de la porte.
micro-ondes-occasion|Micro-ondes|micro-ondes|Mesurez le diamètre du plateau et la place disponible pour l’ouverture de la porte. Demandez si le plateau et son entraîneur sont fournis.
congelateur-occasion|Congélateur|congelateur|Un coffre demande de la hauteur pour le couvercle. Pour une armoire, prévoyez le dégagement nécessaire pour tirer les bacs.
aspirateur-occasion|Aspirateur|aspirateur|Comparez les accessoires fournis et le coût des filtres. Pour un modèle sans fil, demandez l’autonomie constatée en usage courant.
plaque-cuisson-occasion|Plaque de cuisson|plaque|Mesurez la découpe du plan de travail. Distinguez induction, vitrocéramique et gaz avant de comparer le nombre de foyers.
petit-electromenager-occasion|Petit électroménager|petit|Cafetière, robot, grille-pain ou friteuse à air, comparez les capacités et les accessoires. Un bol ou un panier manquant peut changer le coût total.
electromenager-reconditionne|Électroménager reconditionné|reconditionne|Vérifiez qui a remis l’appareil en état, les pièces remplacées et les tests effectués. Demandez les conditions de garantie par écrit.
pieces-detachees|Pièces détachées|pieces|La référence complète de la plaque signalétique permet de comparer deux pièces. Demandez les dimensions, le numéro de série compatible et une photo des connecteurs."""
def fits(key,r):
 t=slug(r['title']);cat=slug(r['category'])
 if key=='reconditionne':return r.get('state')=='Reconditionné'
 if key=='petit':return cat=='petit-electromenager'
 if key=='pieces':return cat=='pieces-detachees'
 if cat=='pieces-detachees':return False
 if key=='four' and 'micro-onde' in t:return False
 return bool(re.search(r'(^|-)('+{'frigo':'frigo|refrigerateur|frigidaire','lave-linge':'lave-linge|machine-a-laver','micro-ondes':'micro-ondes?'}.get(key,key)+r')(-|$)',t))
def publish_journal():
 import subprocess
 key=re.search(r"const SUPABASE_KEY\s*=\s*['\"]([^'\"]+)",get('app.js'))[1]
 if not key.startswith('sb_publishable_'):raise ValueError('Public API key required')
 rows=[]
 while True:
  url='https://mrxcbtighrkgbcuyyrof.supabase.co/rest/v1/pl_journal?select=slug,title,description,category,body,photos,front_slot,published_at,updated_at&order=published_at.desc.nullslast,slug.asc&limit=100&offset='+str(len(rows))
  with urllib.request.urlopen(urllib.request.Request(url,headers={'apikey':key}),timeout=30) as resp:
   batch=json.load(resp)
  if not isinstance(batch,list):raise ValueError('Journal indisponible')
  rows.extend(batch)
  if len(batch)<100:break
 known=json.loads(subprocess.run(['node','scripts/journal.cjs'],input=json.dumps(rows),text=True,check=True,stdout=subprocess.PIPE).stdout)
 return ['conseils/'+key+'.html' for key in known]+[str(f.parent)+'/' for f in Path('journal').glob('*/index.html')]
 
def directory_pages():
 from annuaire import publish
 key=re.search(r"const SUPABASE_KEY\s*=\s*['\"]([^'\"]+)",get('app.js'))[1]
 if not key.startswith('sb_publishable_'):raise ValueError('Public API key required')
 people=[]
 while True:
  req=urllib.request.Request('https://mrxcbtighrkgbcuyyrof.supabase.co/rest/v1/rpc/pl_directory_public?limit=100&offset='+str(len(people)),headers={'apikey':key,'Content-Type':'application/json'},data=b'{}')
  with urllib.request.urlopen(req,timeout=25) as resp:batch=json.load(resp)
  if not isinstance(batch,list):raise ValueError('Annuaire indisponible')
  people.extend(batch)
  if len(batch)<100:break
 return publish(people,head,base)


def build(rows):
 # Remove the previous accessible fallback before reusing the search template.
 for file in ('index.html','annonces.html','recherche.html'):
  put(file,re.sub(r'<!--pl-feed-->.*?<!--/pl-feed-->','',get(file),flags=re.S))
 manifest=Path('assets/annonces-seo.js')
 old=json.loads(manifest.read_text().split('=',1)[1].rstrip(';\n')) if manifest.exists() else {}
 urls={};locs=[]
 # Only identified demonstration posts have these local example illustrations.
 examples={r['id'] for r in rows if Path('assets/exemples/'+str(uuid.UUID(r['id']))+'-0.webp').is_file()}
 for row in rows:
  ident=str(uuid.UUID(row['id']))
  device=row['title'].strip();brand=(row['brand'] or '').strip()
  if brand and slug(brand) not in ('peu-importe','toutes-marques','autre','sans-marque') and slug(brand) not in slug(device):device+=' '+brand
  city=row['city'].strip();postal=row.get('postal_code') or ''
  if re.search(r'@|(?:\d[ .-]*){9}|https?://',device+city,re.I):device=row['category'];city=postal
  wanted=row['listing_kind']=='wanted'
  if row.get('capacity_kg') and 'kg' not in device.lower() and slug(row['category'])=='lavage':device+=' '+str(row['capacity_kg'])+' kg'
  from intitules import local_title
  from accueil import amount_label
  title=local_title(device,city,postal,wanted,amount_label(row))
  path='annonce/'+slug(device+' '+city)[:78]+'-'+ident+'/'
  if ident in old:path=old[ident].removeprefix(base)
  if not re.fullmatch('annonce/[a-z0-9-]+-'+ident+'/',path):raise ValueError('path')
  urls[ident]=base+path
  from accueil import amount_label
  note=str(row.get('state') or '')
  if not wanted and note=='Fonctionnel' and re.search(r'\b(fuite|panne|défaut|dysfonctionnement)\b',row.get('description') or '',re.I):note='État à préciser avec le vendeur'
  desc=title+' · '+amount_label(row)+' · '+note+'. '+('Machine à café. ' if title.startswith('Cafetière') else '')+('Proposez votre appareil' if wanted else 'Contactez le vendeur')+' sur Place Local pour une remise en main propre.'
  s=head(get('annonce.html'),title,desc,path,None,ident in examples)
  s=s.replace('<body class="page-detail">','<body class="page-detail" data-ad-id="'+ident+'">')
  obj={'@context':'https://schema.org','@type':'WebPage','name':title,'url':base+path,'description':desc,'spatialCoverage':{'@type':'City','name':city}}
  if not wanted and float(row['price'] or 0)>0:obj['mainEntity']={'@type':'Product','name':device,'offers':{'@type':'Offer','price':float(row['price']),'priceCurrency':'EUR','availability':'https://schema.org/InStock','url':base+path}}
  s=s.replace('</head>',schema(obj).replace('<script ','<script id="prerender-schema" ')+'</head>')
  s=re.sub(r'<div id="listingDetail">.*?</main>',lambda m:'<div id="listingDetail"><div class="detail-description-block"><h1>'+safe(title)+'</h1><p>'+safe(desc)+'</p><p>'+safe(row['state'])+'</p></div></div></main>',s,flags=re.S)
  detail=(row.get('description') or '').strip()
  if detail and not re.search(r'@|(?:\d[ .-]*){9}|https?://|\b(?:rue|avenue|boulevard|impasse|chemin)\b',detail,re.I):
   s=s.replace('</h1><p>'+safe(desc)+'</p>','</h1><p>'+safe(desc)+'</p><p class="detail-description">'+safe(detail)+'</p>',1)
  if not wanted:
   intro='Électroménager d’occasion à '+city+' · '+row['category']+'. Retrait en main propre.'
   s=s.replace('</main>','<aside class="plLocal"><h2>'+safe(intro)+'</h2><p>Annonce du vendeur : '+safe(device)+'. Demandez confirmation de l’état et des accessoires avant de vous déplacer.</p></aside></main>',1)
  if ident in examples:
   s=s.replace('data-ad-id=', 'data-example="true" data-ad-id=',1)
   s=re.sub(r'<script id="prerender-schema".*?</script>','',s,flags=re.S)
  put(path+'index.html',s)
 for ident,url in old.items():
  if ident not in urls and re.fullmatch(re.escape(base)+r'annonce/[a-z0-9-]+/',url):
   put(url[len(base):]+'index.html','<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Annonce indisponible | Place Local</title><link rel="stylesheet" href="/assets/parcours.css?v=orange-clair1"><link rel="stylesheet" href="/assets/saisons.css?v=orange-clair1"><div class="pl-advice-row"><a class="pl-advice" href="/journal/"><img src="/assets/frigo-conseils.svg" width="34" height="38" alt="">Besoin de conseils ?</a></div><nav class="pl-discover" aria-label="Le Journal et les professionnels"><a href="/journal/"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5h16v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9h2m2-4v12m3-8h8m-8 4h3v3h-3zm6 0h2m-2 3h2"/></svg><span>Le Journal Place Local</span></a><a href="/annuaire/"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 10v10h16V10M2 9l2-5h16l2 5c0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0 0 3-5 3-5 0ZM9 20v-6h6v6"/></svg><span>Annuaire des professionnels</span></a></nav><main class="pl-v2 pl-box"><h1>Cette annonce n’est plus disponible.</h1><a href="/recherche.html">Voir les annonces actuelles</a></main></html>')
 put(manifest,'window.plSEO='+js(urls)+';\n')
 rows=[r for r in rows if r['id'] not in examples]
 links=[]
 for line in devices.splitlines():
  folder,name,key,tip=line.split('|');path=folder+'/'
  sales=[r for r in rows if r['listing_kind']=='sale' and fits(key,r)]
  links.append('<a href="/'+path+'">'+name+'</a>')
  heading=name+(' d’occasion' if key not in ('pieces','reconditionne') else (' pour électroménager' if key=='pieces' else ''))
  s=head(get('recherche.html'),heading+' en Auvergne-Rhône-Alpes',tip,path,'CollectionPage',not sales)
  s=s.replace('<body class="page-search"', '<body data-device="'+name+'" data-scope="'+key+'" class="page-search"')
  s=re.sub(r'(<div class="search-hero-copy">.*?)<h1>.*?</p>',r'\1<h1>'+heading+'</h1><p>'+tip+'</p>',s,count=1,flags=re.S)
  s=s.replace('</main>','<div class="pl-foot"><a href="/journal/">Conseils avant l’achat</a><a href="/categories.html">Toutes les catégories</a></div></main>')
  if sales:
   locs.append(base+path)
   s=s.replace('</main>','<noscript>'+''.join('<a href="'+urls[r['id']]+'">'+safe(r['title'])+' · '+safe(r['city'])+'</a> ' for r in sales[:15])+'</noscript></main>')
  put(path+'index.html',s)
 cats=get('categories.html')
 if 'DEVICE_LINKS' in cats:put('categories.html',cats.replace('DEVICE_LINKS','<div class="pl-foot">'+' '.join(links)+'</div>'))
 pages=['','tarifs.html','a-propos.html','securite.html','annonces.html','recherche.html','categories.html','fonctionnement.html','professionnels.html','confidentialite.html','deposer-une-annonce.html','estimation.html','journal/']+publish_journal()+directory_pages()
 sm=ET.Element('urlset',xmlns='http://www.sitemaps.org/schemas/sitemap/0.9')
 for u in [base+p for p in pages]+sorted(urls.values())+locs:ET.SubElement(ET.SubElement(sm,'url'),'loc').text=u
 ET.indent(sm)
 put('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n'+ET.tostring(sm,encoding='unicode')+'\n')
 from seo_public import extend
 extend(rows,urls,old,devices,head,fits,slug,base,pages,locs,examples)
 from accueil import card,home
 # Public fallback only. Never include contact or account fields.
 for file in ('index.html','annonces.html','recherche.html'):
  text=get(file)
  for key,kind in [('listingGrid','sale'),('wantedGrid','wanted')]:
   if file!='index.html' and key=='wantedGrid':continue
   source=[r for r in rows if file!='index.html' or r['listing_kind']==kind]
   if not source:continue
   newest=sorted(source,key=lambda x:x.get('created_at') or '',reverse=True)[:4 if file=='index.html' else 24]
   fallback='<!--pl-feed--><noscript>'+''.join('<p><a href="'+urls[r['id']]+'">'+('Recherche · ' if r['listing_kind']=='wanted' else 'Vente · ')+safe(r['title'])+' · '+safe(r['city'])+'</a></p>' for r in newest)+'</noscript><!--/pl-feed-->'
   if file=='index.html':
    fallback='<!--pl-feed-->'+''.join(card(r,urls[r['id']]) for r in newest)+'<!--/pl-feed-->'
   text=re.sub('(<div [^>]*id="'+key+'"[^>]*>)',lambda m:m[1]+fallback,text,count=1)
  if file=='index.html':text=home(text)
  put(file,text)
if __name__=='__main__':build(fetch())
