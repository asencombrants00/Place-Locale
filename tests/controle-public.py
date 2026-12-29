import re, subprocess, html as entities, unicodedata
from pathlib import Path
from urllib.parse import unquote
def normalize_brand(text):
 text=entities.unescape(unquote(text))
 text=re.sub(r'\\u([a-fA-F0-9]{4})',lambda m:chr(int(m[1],16)),text)
 text=re.sub(r'<[^>]+>', ' ',text)
 return ''.join(c for c in unicodedata.normalize('NFKD',text.casefold()) if not unicodedata.combining(c))
private_street=re.compile(r'\bjacques[\W_]+br[e]l\b')
old_name=re.compile(r'(?<![a-z0-9])v[\W_]*depannage(?![a-z])')
found=[]
for name in [str(p) for p in Path('.').rglob('*')]:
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
