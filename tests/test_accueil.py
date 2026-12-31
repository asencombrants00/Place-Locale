"""Run after generating the catalogue."""
from pathlib import Path
import sys,re
sys.path.insert(0,'scripts')
from accueil import amount_label,home
import accueil
assert amount_label(dict(price=0,listing_kind='wanted'))=='Budget à convenir'
assert amount_label(dict(price=0,listing_kind='sale'))=='Don'
assert amount_label(dict(price=12.5,listing_kind='sale'))=='12,5 €'
s=Path('index.html').read_text()
accueil.season=lambda:None
assert home(s)==s
assert s.count('class="pl-advice-row"')==1
assert s.count('data-pl-css=')==9
urls=Path('sitemap.xml').read_text()
for f in Path('assets/exemples').glob('*-0.webp'):
 ident=f.name[:-7]
 assert ident not in urls and ident not in ''.join(re.findall('<!--pl-feed-->(.*?)<!--/pl-feed-->',s,re.S))
 for page in Path('annonce').glob('*-'+ident+'/index.html'):
  assert 'content="noindex' in page.read_text()
print("Accueil, prix, exemples et sitemap vérifiés")
