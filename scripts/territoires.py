"""Public pages built exclusively from the municipal directory and active listings."""
from pathlib import Path
from collections import Counter, defaultdict
from html import escape as esc, unescape
from urllib.parse import urlencode,parse_qs,urlsplit
import json,re,math
from accueil import amount_label
from seo_public import ld,items,nav

NEAR="Serrières|Annonay|Davézieux|Roussillon|Le Péage-de-Roussillon|Salaise-sur-Sanne|Saint-Maurice-l'Exil|Clonas-sur-Varèze|Saint-Clair-du-Rhône|Chavanay|Pélussin|Sablons|Condrieu|Vienne".split('|')
METRO='Lyon|Grenoble|Saint-Étienne|Valence|Clermont-Ferrand|Annecy|Chambéry|Roanne|Bourg-en-Bresse|Montélimar|Villeurbanne|Bourgoin-Jallieu'.split('|')
ROOT='electromenager-occasion'
def km(a,b):
 x,y,u,v=map(math.radians,(*a[3:5],*b[3:5]))
 return 12742*math.asin(math.sqrt(math.sin((y-v)/2)**2+math.cos(y)*math.cos(v)*math.sin((x-u)/2)**2))
def at(s):
 if s.startswith('Le '):return 'au '+s[3:]
 if s.startswith('Les '):return 'aux '+s[4:]
 return 'à '+s
def directory():
 source=Path('assets/communes-ara.js').read_text().split('window.plRegion=',1)[1]
 return json.loads(source.strip().rstrip(';'))
def build(rows,urls,devices,head,fits,slug,base,back,sections,xml):
 cities=directory()
 lookup={(slug(c[0]),cp):c for c in cities for cp in c[2]}
 bycode={c[1]:c for c in cities}
 counts=Counter(slug(c[0]) for c in cities)
 suffix=Counter((slug(c[0]),c[1][:2]) for c in cities)
 def key(c):
  name=slug(c[0]);dep=c[1][:2]
  if suffix[name,dep]>1:return name+'-'+c[1]
  return name+'-'+dep if counts[name]>1 or name in ('vienne','roussillon') else name
 def priority(c):
  return 1 if c[0] in NEAR else 2 if c[0] in METRO else 3
 groups=defaultdict(list)
 for r in rows:
  c=lookup.get((slug(r['city']),r['postal_code']))
  if c:groups[c[1]].append(r)
 targets=sorted([c for c in cities if c[1] in groups or priority(c)<3],key=lambda c:(-sum(r['listing_kind']=='sale' for r in groups.get(c[1],[])),-len(groups.get(c[1],[])),priority(c),c[1]))
 def near(c):
  for code,ads in groups.items():
   other=bycode[code]
   if abs(other[4]-c[4])>.28 or abs(other[3]-c[3])>.41:continue
   d=km(c,other)
   if d<=30:
    for r in ads:yield d,code,r
 def search(c,**params):
  return '/recherche.html?'+urlencode(dict(lieu=c[0],cp=c[2][0],tri='proximite',distance=30,**params))+'#annonces'
 directory_map={};pages=[];report=[]
 signatures=[];used=set()
 def distinct(ids,label):
  if any(len(ids&old)/len(ids|old)>=.8 for old,name in signatures):return False
  signatures.append((ids,label));return True
 spec=[x.split('|') for x in devices.splitlines()]
 for c in targets:
  name,code,cps,_,_=c
  nearby=sorted(near(c),key=lambda x:(x[0],x[2]['id']))
  sales=[r for d,k,r in nearby if r['listing_kind']=='sale']
  home=[r for r in groups.get(code,[]) if r['listing_kind']=='sale']
  wanted=len(nearby)-len(sales)
  ids={r['id'] for _,_,r in nearby}
  shops={r['shop'] for r in sales if r.get('shop') and (r.get('store') or {}).get('name')}
  match=next((label for old,label in signatures if ids and len(ids&old)/len(ids|old)>=.8),None)
  reason=''
  if not sales:reason='Aucune vente à 30 km'
  elif len(ids)<3 and not (len(ids)>=2 and shops):reason='Moins de trois annonces à 30 km sans vitrine complémentaire'
  elif match:reason='Au moins 80 % de contenu commun avec '+match
  eligible=not reason
  if eligible:signatures.append((ids,name))
  path=ROOT+'/'+key(c)+'/'
  make=eligible or bool(priority(c)<3 and sales and wanted)
  report.append(dict(city=name,code=code,tier=priority(c),local=len(home),sales=len(sales),wanted=wanted,path='/'+path if make else None,indexable=eligible,reason=reason,pros=len(shops)))
  if not make:continue
  directory_map[code]='/'+path
  pages.append((c,path,nearby,eligible,None))
  if not eligible:continue
  for folder,label,kind,tip in spec:
   matches=[v for v in nearby if fits(kind,v[2])]
   stock=[r for d,k,r in matches if r['listing_kind']=='sale']
   if len(stock)<3:continue
   if len(stock)<5 and not any(r['listing_kind']=='wanted' for d,k,r in matches):continue
   if len(stock)==sum(fits(kind,r) and r['listing_kind']=='sale' for r in rows):continue
   if distinct({r['id'] for _,_,r in matches},label+' '+name):pages.append((c,folder+'/'+key(c)+'/',matches,True,(folder,label,kind,tip)))
 indexed=[];landing={};template=Path('recherche.html').read_text()
 # Preserve a path to peripheral towns from their nearest generated neighbour.
 neighbours=defaultdict(list)
 generated=[bycode[k] for k in directory_map]
 for town in generated:
  candidates=[t for t in generated if t[1]!=town[1] and abs(t[4]-town[4])<=.28 and abs(t[3]-town[3])<=.41]
  nearest=min(candidates,key=lambda t:km(t,town),default=None)
  if nearest and km(nearest,town)<=30:neighbours[nearest[1]].append(town)
 for c,path,area,indexable,device in pages:
  name,code,cps,_,_=c;place=at(name);url=base+path
  if path in used:raise ValueError(path)
  used.add(path)
  sales=[v for v in area if v[2]['listing_kind']=='sale']
  needs=[v for v in area if v[2]['listing_kind']=='wanted']
  from intitules import label,condition_label
  here=[r for d,k,r in sales if k==code]
  heading=device[1] if device else 'Électroménager'
  typ=heading+('' if device and device[2] in ('pieces','reconditionne') else ' d’occasion')
  title=typ+' '+place+(' · Isère (38)' if code.startswith('38') else ' ('+code[:2]+')')
  around=sorted((t for t in cities if t[1]!=code and abs(c[4]-t[4])<.36 and abs(c[3]-t[3])<.6),key=lambda t:km(c,t))[:6]
  desc=typ+' '+place+' et près de '+', '.join(t[0] for t in around[:2])+'. Consultez les ventes locales et déposez gratuitement votre annonce entre particuliers.'
  if here:
   detail=' · '.join(label(r['title'])+' à '+amount_label(r) if amount_label(r)!='Don' else label(r['title'])+' à donner' for r in here[:2])
   desc=typ+' '+place+' : '+detail+'. Retrait en main propre. Consultez les annonces et publiez votre recherche.'
  s=head(template,title,desc,path,'CollectionPage',not indexable).replace('assets/visits.js?v=29','assets/visits.js?v=31')
  attrs='data-geo="'+code+'" data-place="'+esc(name)+'" data-cp="'+cps[0]+'"'
  if device:attrs+=' data-scope="'+device[2]+'" data-device="'+esc(heading)+'"'
  s=s.replace('<body class="page-search"', '<body '+attrs+' class="page-search"')
  s=s.replace('</head>','<script defer src="/assets/territoires.js?v=31"></script></head>')
  crumb=[('Accueil','/'),('Catégories','/categories.html')]
  if device:crumb.append((name,directory_map[code]))
  crumb='<nav aria-label="Fil d’Ariane" class="pl-foot">'+''.join('<a href="'+u+'">'+esc(t)+'</a> › ' for t,u in crumb)+'<span>'+esc(heading if device else name)+'</span></nav>'
  intro='Achetez ou vendez votre électroménager '+place+'. Les distances sont calculées depuis le centre de '+name+', dans un rayon de 30 km.'
  if device:intro=device[3]+' Retrouvez les offres dans un rayon de 30 km.'
  if not any(k==code for d,k,r in sales):intro+=' La vente la plus proche se trouve '+at(sales[0][2]['city'])+'.'
  hero=crumb+'<h1>'+esc(typ)+' <em>'+esc(place)+'</em></h1><p>'+esc(intro)+'</p><div class="pl-foot pl-v2"><a class="pl-go" href="/'+path+'#annonces">Voir les annonces '+esc(place)+'</a><a class="pl-soft" href="/deposer-une-annonce.html">Vendre mon électroménager</a></div>'
  s=re.sub(r'(<div class="search-hero-copy">.*?)<h1>.*?</p>',lambda m:m[1]+hero,s,count=1,flags=re.S)
  def links(group):
   return [(label(r['title'])+' · '+amount_label(r)+' · '+r['city']+(' · '+str(round(d))+' km' if k!=code else ''),urls[r['id']]) for d,k,r in group[:16]]
  pairs=links(sales)
  s=s.replace('id="listingGrid" role="tabpanel" aria-labelledby="plSale"></div>', 'id="listingGrid" role="tabpanel" aria-labelledby="plSale">'+nav(pairs)+'</div>')
  s=s.replace('</head>',ld(items(pairs))+'</head>')
  extra='<section class="pl-v2 pl-box" data-territory>'
  if here:
   extra+='<h2>À retirer '+esc(place)+'</h2>'+nav([(label(r['title'])+' · '+amount_label(r)+' · '+condition_label(r),urls[r['id']]) for r in here[:6]])
   extra+='<p>Avant le retrait '+esc(place)+', demandez les dimensions et les accessoires inclus. Vous vendez un appareil ? <a href="/estimation.html">Estimez son prix</a> avant de publier.</p>'
  if device:
   extra+='<h2>Choisir son appareil '+esc(place)+'</h2><p>'+esc(device[3])+'</p>'
   from statistics import median
   comparable=[r for _,_,r in sales if float(r.get('price') or 0)>0 and r['category']!='Pièces détachées' and r.get('state')=='Fonctionnel']
   if len(comparable)>=10 and device[2] not in ('petit','pieces','reconditionne'):
    money=median(float(r['price']) for r in comparable)
    extra+='<p>Prix médian demandé pour les appareils déclarés fonctionnels dans ce secteur : '+format(money,'.2f').replace('.',',')+' € sur '+str(len(comparable))+' offres actives hors dons. Les prix de vente conclus peuvent varier.</p>'
   else:extra+='<p>Pour préparer votre budget, comparez les modèles de même capacité et de même état. <a href="/estimation.html">Estimer un appareil</a></p>'
  if needs:extra+='<h2>Les recherches près de '+esc(name)+'</h2><div data-needs>'+nav(links(needs))+'</div>'
  extra+='<button type="button" class="pl-soft" data-wanted>Publier ma recherche</button>'
  extra+='<h2>Vente et don entre particuliers</h2><p>Pour donner un appareil '+esc(place)+', choisissez « Je donne ». Indiquez son état et les conditions de retrait. Pour un appareil en panne, comparez le coût du dépannage avec celui d’un remplacement.</p>'
  extra+=nav([('Dépannage électroménager près de '+name,'/annuaire/?metier=depannage&commune='+code),('Les conseils du Journal','/journal/'),('Déposer une annonce','/deposer-une-annonce.html')])
  cats=sorted(set(r['category'] for d,k,r in sales))
  extra+='<h2>Catégories disponibles</h2>'+nav([(cat,search(c,categorie=cat,type='vente')) for cat in cats])
  specific=[(a[4][1],'/'+a[1]) for a in pages if a[0][1]==code and a[4] and a[1]!=path]
  if specific:extra+=nav(specific)
  shops={r['shop']:((r.get('store') or {}).get('name') or 'Professionnel '+at(r['city'])) for d,k,r in sales if r.get('shop')}
  if shops:extra+='<h2>Professionnels du secteur</h2>'+nav([(t,'/vitrines/'+k+'/') for k,t in shops.items()])
  linked=[t for t in sorted((t for t in targets if t[1]!=code and t[1] in directory_map and km(c,t)<=30),key=lambda t:km(c,t)) if t not in around[:4]]
  around=around[:4]+(linked+[t for t in around[4:] if t not in linked])[:2]
  for t in neighbours[code]:
   if t not in around:around.append(t)
  extra+='<h2>Communes voisines</h2>'+nav([(t[0]+' · '+str(round(km(c,t)))+' km',directory_map.get(t[1],search(t))) for t in around])
  extra+='<h2>Questions pratiques</h2>'
  faq=[('Où vendre mon électroménager '+place+' ?','Déposez une annonce avec la marque, le modèle, le prix et la commune de retrait. Le dépôt est gratuit pour les particuliers.'),
  ('Comment trouver un acheteur près de '+name+' ?','Consultez les demandes dans l’onglet Recherche. '+('Les recherches les plus proches concernent notamment '+', '.join(dict.fromkeys(r['title'] for d,k,r in needs[:2]))+'.' if needs else 'Vous pouvez aussi partager votre annonce après publication.')),
  ('Comment vendre un lave-linge '+place+' ?','Pour revendre votre machine à laver, indiquez sa capacité en kilos, les dimensions avec les tuyaux et les défauts connus. Précisez les conditions d’enlèvement.'),
  ('Comment trouver un frigo près de '+name+' ?','Recherchez un réfrigérateur et précisez votre budget. Pour élargir le secteur, modifiez la distance ou créez une alerte dans les résultats.'),
  ('Comment vendre mon frigo '+place+' ?','Précisez le volume utile, la référence et les dimensions du réfrigérateur. Signalez les défauts et indiquez si le retrait se fait en étage.'),
  ('Quel prix demander pour mon appareil ?','Comparez des modèles équivalents, du même âge et dans un état proche. Le simulateur propose une fourchette dès trois prix comparables.'),
  ('Comment organiser le retrait ?','Convenez du lieu et de l’heure par la messagerie. Vérifiez les dimensions, l’accès et le moyen de transport avant votre déplacement.')]
  extra+=''.join('<details><summary>'+esc(q)+'</summary><p>'+esc(a)+'</p></details>' for q,a in faq)
  extra+=nav([('Estimer mon appareil','/estimation.html'),('Conseils pour vendre','/journal/vente/')])+'</section>'
  s=s.replace('</main>',extra+'</main>',1)
  f=Path(path+'index.html');f.parent.mkdir(parents=True,exist_ok=True);f.write_text(s)
  if indexable:
   indexed.append(url)
   for d,k,r in area:
    if k==code:back[r['id']].insert(0,(typ+' '+place,url))
   if not home and not device:
    for d,k,r in area[:3]:back[r['id']].append((typ+' '+place,url))
   if device:
    f=Path(device[0]+'/index.html');f.write_text(f.read_text().replace('</main>',nav([(typ+' '+place,url)])+'</main>'))
   else:landing[code]=url
 for root in [ROOT]+[v[0] for v in spec]:
  for f in Path(root).glob('*/index.html'):
   if str(f.parent)+'/' not in used and 'data-geo="' in f.read_text():f.unlink()
 for filename in ['index.html']:
  f=Path(filename)
  def replace(m):
   href=unescape(m[1]);q=parse_qs(urlsplit(href).query)
   cp=q.get('cp',[''])[0];t=lookup.get((slug(unescape(m[2])),cp))
   if not t:return m[0]
   dest=directory_map.get(t[1],href)
   return '<a href="'+esc(dest)+'" data-local-origin="'+esc(href)+'">'+m[2]+'</a>' if dest!=href else '<a href="'+esc(href)+'">'+m[2]+'</a>'
  s=re.sub(r'<a href="[^"]+" data-local-origin="([^"]+)">',r'<a href="\1">',f.read_text())
  f.write_text(re.sub(r'<a href="(recherche.html\?lieu=[^"]+)">([^<]+)</a>',replace,s))
 xml('sitemap-geographique.xml',indexed)
 Path('assets/secteurs.json').write_text(json.dumps({'areas':report,'pages':indexed},ensure_ascii=False,separators=(',',':')))
 return indexed,[(bycode[k][0],u) for k,u in landing.items()]
