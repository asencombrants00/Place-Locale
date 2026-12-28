"""Audit source or deployed HTML. Only public, first-party GET requests."""
import collections as co, json, re, sys, datetime as dt, os, subprocess, tempfile
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit,unquote
from concurrent.futures import ThreadPoolExecutor
import xml.etree.ElementTree as ET
BASE='https://www.place-local.fr'
NS='{http://www.sitemaps.org/schemas/sitemap/0.9}'
EXCLUDE=('source-originale/','supabase/','tests/','google550','fonctionnement(1)')
def route(p):return '/'+str(p).removesuffix('index.html')
def files():
 return {route(p):p for p in Path('.').rglob('*.html') if not str(p).startswith(EXCLUDE)}
class Doc(HTMLParser):
 def __init__(self,url,html):
  super().__init__();self.base=BASE+url;self.values=co.defaultdict(list);self.tag='';self.feed(html);self.close()
 def handle_starttag(self,k,attrs):
  a=dict(attrs);v=self.values
  if k=='base':self.base=urljoin(self.base,a.get('href',''))
  if k=='meta':v[a.get('name','').lower()].append(a.get('content',''))
  if k=='link' and a.get('rel')=='canonical':v['canonical'].append(a.get('href',''))
  if k in ['h1','h2','h3','title'] or k=='script' and a.get('type')=='application/ld+json':
   self.tag=k;v[k].append('')
  if k=='img' and 'alt' not in a:v['alt'].append(1)
  if k=='a' and a.get('href'):
   u=urlsplit(urljoin(self.base,a['href']))
   if u.hostname=='www.place-local.fr':v['links'].append(unquote(u.path).removesuffix('/index.html')+'/' if u.path.endswith('/index.html') else unquote(u.path))
 def handle_endtag(self,k):
  if self.tag==k:self.tag=''
 def handle_data(self,d):
  if self.tag:self.values[self.tag][-1]+=d
def fetch(path):
 with tempfile.TemporaryDirectory() as d:
  h=d+'/header'
  r=subprocess.run(['curl','-sS','--compressed','--retry','1','--max-time','20','-D',h,BASE+path],capture_output=True)
  header=Path(h).read_text(errors='replace') if Path(h).exists() else ''
  status=re.findall('^HTTP/[^ ]+ (\\d+)',header,re.M)
  return (status[-1] if status and not r.returncode else '000',r.stdout.decode(errors='replace'),header)
def audit(live=False,reader=None):
 paths=files();sources={**paths,**{'/'+p.name:p for p in Path('.').glob('sitemap*.xml')},'/robots.txt':Path('robots.txt')}
 if reader or live:
  with ThreadPoolExecutor(5) as pool:data=dict(zip(sources,pool.map(reader or fetch,sources)))
 else:data={k:('200',v.read_text(),'') for k,v in sources.items()}
 errors=[];blocked=[];eligible=set();seen={};graph={};broken=set();maps={};critical=set();http={}
 def err(path,why):errors.append([path,why])
 for path,(code,s,h) in data.items():
  if code!='200':
   http[path]=code;err(path,'HTTP '+code)
   if path=='/' or path not in paths or code in ('403','500','503'):critical.add('Accès HTTP '+path)
   continue
  if path=='/robots.txt':
   if re.search(r'(?im)^disallow:\s*/\s*$',s) or BASE+'/sitemap.xml' not in s:critical.add('robots.txt')
   continue
  if path.endswith('.xml'):
   try:
    root=ET.fromstring(s);urls=[u.findtext(NS+'loc','') for u in root]
    if root.tag!=NS+'urlset' or len(urls)>50000 or len(set(urls))!=len(urls) or any(not x.startswith(BASE+'/') or '?' in x or '#' in x for x in urls) or (not urls and path=='/sitemap.xml'):raise ValueError()
    maps[path]={x[len(BASE):] for x in urls}
   except (ValueError,ET.ParseError):critical.add('XML '+path);err(path,'XML invalide')
   continue
  v=Doc(path,s).values
  no=bool(re.search(r'\b(noindex|none)\b',' '.join(v['robots']+v['googlebot']+re.findall('(?im)^x-robots-tag:(.*)',h)),re.I))
  if no:
   blocked.append(path)
   if path=='/':critical.add('Accueil en noindex')
  if path in ('/mon-compte.html','/admin.html','/messagerie.html','/favoris.html','/notifications.html','/profil.html','/connexion.html','/inscription.html') and not no:critical.add('Protection absente '+path)
  if no and path!='/' and 'data-geo="' not in s:continue
  graph[path]=set(v['links'])
  for link in graph[path]:
   if link not in paths and not Path('.'+link).is_file():broken.add(link)
  if not no:eligible.add(path)
  for tag in ('title','description','h1','canonical','viewport'):
   if len(v[tag])!=1 or not v[tag][0].strip():err(path,tag+' absent ou multiple');continue
   val=v[tag][0].strip()
   if tag=='canonical' and val!=BASE+path:err(path,'Canonique différente')
   if tag in ('title','description'):
    if (tag,val) in seen:err(path,tag+' identique à '+seen[tag,val])
    seen[tag,val]=path
  if v['alt']:err(path,'Image sans alt')
  if v['h3'] and not v['h2']:err(path,'H3 sans H2')
  if 'page introuvable' in ' '.join(v['title']+v['h1']).lower():err(path,'Soft 404 possible')
  for raw in v['script']:
   try: json.loads(raw)
   except ValueError:err(path,'JSON-LD invalide')
  if 'data-geo="' in s and (not v['script'] or (not no and not any(u.startswith('/annonce/') for u in graph[path]))):critical.add('Génération locale '+path)
 main=maps.get('/sitemap.xml',set());geo=maps.get('/sitemap-geographique.xml',set())
 for key in ('/sitemap.xml','/sitemap-geographique.xml','/sitemap-annonces.xml','/sitemap-categories.xml','/sitemap-journal.xml','/sitemap-annuaire.xml'):
  if key not in maps:critical.add('Sitemap indisponible '+key)
 for path in sorted(main^eligible):err(path,'Absent du sitemap' if path in eligible else 'URL non indexable dans le sitemap')
 for name,prefix in [('/sitemap-annonces.xml','/annonce/'),('/sitemap-vitrines.xml','/vitrines/')]:
  if maps.get(name,set())!={u for u in main if u.startswith(prefix)}:critical.add('Contenu incohérent '+name)
 if '/sitemap-journal.xml' in maps and maps['/sitemap-journal.xml']!={u for u in main if u.startswith(('/journal/','/conseils/')) or u=='/conseils.html'}:critical.add('Sitemap du Journal incohérent')
 if maps.get('/sitemap-annuaire.xml')!={u for u in main if u.startswith('/annuaire/')}:critical.add('Sitemap de l’annuaire incohérent')
 if geo!={u for u in eligible if 'data-geo="' in data[u][1]}:critical.add('Sitemap géographique incohérent')
 for name,urls in maps.items():
  if urls-main:critical.add('Hors sitemap principal '+name)
 reach={'/'};todo=['/']
 while todo:
  for link in graph.get(todo.pop(),[]):
   if link not in reach:reach.add(link);todo.append(link)
 orphans=sorted(eligible-reach)
 for x in orphans:err(x,'Sans chemin depuis l’accueil')
 if len(http)>max(2,len(paths)//10):critical.add('Erreurs HTTP nombreuses')
 if any(x not in main for x in ['/','/categories.html','/recherche.html']):critical.add('Pages principales absentes')
 return dict(total=len(paths),indexable=len(eligible),noindex=len(blocked),geo=sum(x.startswith('/electromenager-occasion/') for x in paths),local=sum(x.startswith('/electromenager-occasion/') for x in geo),listings=len(maps.get('/sitemap-annonces.xml',[])),urls=sorted(main),errors=errors,broken=sorted(broken),http=http,critical=sorted(critical),excluded=sorted(blocked),maps={k:len(v) for k,v in maps.items()})
if __name__=='__main__':
 print(json.dumps(audit('--live' in sys.argv),ensure_ascii=False))
