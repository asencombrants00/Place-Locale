from pathlib import Path
import tempfile,sys,json
sys.path.insert(0,'scripts')
import audit_seo as seo,veille
def simulate(changes):
 def read(u):
  text=Path('.'+u+('index.html' if u.endswith('/') else '')).read_text()
  return changes.get(u,lambda s:('200',s,''))(text)
 return seo.audit(reader=read)
normal=simulate({})
assert not any(normal[k] for k in ('critical','broken','errors')),normal
bad=simulate({'/':lambda s:('200',s+'<a href="/erreur-test">x</a>','X-Robots-Tag: noindex'),
 '/sitemap-geographique.xml':lambda s:('200','<invalid>',''),
 '/sitemap.xml':lambda s:('503','','')})
assert 'Accueil en noindex' in bad['critical'] and 'XML /sitemap-geographique.xml' in bad['critical']
assert '/erreur-test' in bad['broken'] and bad['http']=={'/sitemap.xml':'503'}
with tempfile.TemporaryDirectory() as d:
 veille.LOG=Path(d)/'state.json'
 veille.record(normal,'production','a')
 first=veille.record(bad,'production','b')
 again=veille.record(simulate({'/':lambda s:('200',s,'X-Robots-Tag: noindex'),'/sitemap-geographique.xml':lambda s:('200','<invalid>',''),'/sitemap.xml':lambda s:('503','','')}),'production','c')
 assert first['incident']==again['incident']=='b'
 assert not veille.record(normal,'production','d')['incident']
print('PASS')
