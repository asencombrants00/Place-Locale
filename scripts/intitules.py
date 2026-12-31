"""Public product wording. Never change listing identity or seller data."""
import re, unicodedata

def fold(t):
 return ''.join(c for c in unicodedata.normalize('NFD',t.casefold()) if not unicodedata.combining(c))

def label(s):
 s=' '.join(s.split())
 s=re.sub(r'(?i)\bmachine [aà] caf[eé]\b','machine à café',s)
 if re.search(r'\bmachine a cafe\b',fold(s)) and not re.search(r'cafetiere|piece|filtre|joint|reservoir|pompe|accessoire|dosette|capsule',fold(s)):
  s='Cafetière '+re.sub(r'(?i)\bmachine à café\b','',s).strip()
 elif re.search(r'\bfrigo\b',fold(s)) and 'refrigerateur' not in fold(s):
  s=re.sub(r'(?i)\bfrigo\b','réfrigérateur',s)
 elif re.search(r'\bmachine a laver\b',fold(s)) and 'lave-linge' not in fold(s):
  s=re.sub(r'(?i)\bmachine [aà] laver\b','lave-linge',s)
 return s[:1].upper()+s[1:] if not s.startswith('Cafetière ') else s.strip()

def local_title(device,city,postal,wanted,amount):
 name=label(device)
 condition='' if 'occasion' in fold(name) or 'reconditionn' in fold(name) else ' d’occasion'
 return ('Recherche : ' if wanted else 'Don : ' if amount=='Don' else '')+name+condition+' à '+city+(' ('+postal[:2]+')' if postal else '')

def condition_label(row):
 state=str(row.get('state') or '')
 if row.get('listing_kind')=='sale' and state=='Fonctionnel' and re.search(r'\b(fuite|panne|défaut|dysfonctionnement)\b',row.get('description') or '',re.I):
  return 'État à préciser avec le vendeur'
 return state
