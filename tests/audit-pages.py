from pathlib import Path
import xml.etree.ElementTree as ET
import re
from urllib.parse import urljoin,urlsplit
root='https://www.place-local.fr/'
def urls(file):
 return [u.text for u in ET.parse(file).findall('{*}url/{*}loc')]
main=urls('sitemap.xml')
assert len(main)==len(set(main))
assert Path('robots.txt').read_text().count('Sitemap:')==1
def html(url):
 path=urlsplit(url).path.lstrip('/')
 return Path(path+('index.html' if not path or path.endswith('/') else '')).read_text()
for url in main+[root+'inscription.html']:
 raw=html(url)
 base=root if '<base href="/">' in raw else url
 links={urljoin(base,h) for h in re.findall('<a [^>]*href="([^"]+)"',raw)}
 for k in ('fonctionnement.html#mentions','fonctionnement.html#cgu','confidentialite.html'):
  assert root+k in links,(url,k)
  if '#' in k:assert 'id="'+k.split('#')[1]+'"' in html(root+k)
for page in ('fonctionnement.html','confidentialite.html'):
 raw=html(root+page)
 assert not re.search('à compléter|à renseigner|Montalant Vicenzo, [0-9]',raw,re.I)
 assert 'Saint Maurice l’Exil - 38550' in raw
 assert raw.count('Jacques Brel')==int(page=='fonctionnement.html')
for file in Path('journal').glob('*/index.html'):
 raw=file.read_text()
 active='class="jr-card"' in raw
 assert (root+str(file.parent)+'/' in main)==active,file
 assert ('content="noindex' in raw)!=active,file
print(len(main),'URL dans le sitemap principal')
