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
 assert 'à l’adresse des mentions légales' not in raw
for file in Path('journal').glob('*/index.html'):
 raw=file.read_text()
 active='class="jr-card"' in raw
 assert (root+str(file.parent)+'/' in main)==active,file
 assert ('content="noindex' in raw)!=active,file
print(len(main),'URL dans le sitemap principal')

# Contrôler aussi les pages générées, les URL et le texte encodé.
import html as entities, unicodedata, subprocess
from urllib.parse import unquote
def normalize_brand(text):
 text=entities.unescape(unquote(text))
 text=re.sub(r'\\u([a-fA-F0-9]{4})',lambda m:chr(int(m[1],16)),text)
 text=re.sub(r'<[^>]+>', ' ',text)
 return ''.join(c for c in unicodedata.normalize('NFKD',text.casefold()) if not unicodedata.combining(c))
private_street=re.compile(r'\bjacques[\W_]+br[e]l\b')
old_name=re.compile(r'(?<![a-z0-9])v[\W_]*depannage(?![a-z])')
found=[]
for name in subprocess.check_output(['git','ls-files','-z']).decode().split('\0'):
 if not name or not Path(name).is_file():continue
 raw=Path(name).read_bytes()
 if b'\x00' in raw[:4096]:continue
 content=raw.decode('utf-8',errors='replace')
 if any(old_name.search(normalize_brand(value)) or private_street.search(normalize_brand(value)) for value in (name,content,entities.escape(content))):
  found.append(name)
assert not found,found
for info in ['fonctionnement.html','confidentialite.html']:
 assert 'nom commercial' in entities.unescape(re.sub('<[^>]+>','',Path(info).read_text())).lower()
print('Identité commerciale et confidentialité de l’adresse vérifiées')
