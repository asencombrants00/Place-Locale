"""Public technical observations only. No account data, tokens or recipient."""
import os, json, datetime as dt, sys, hashlib
from pathlib import Path
from audit_seo import audit
LOG=Path('assets/veille-seo.json')
def record(data,mode,now,generated=None):
 old=json.loads(LOG.read_text()) if LOG.exists() else {}
 history=old.get('history',[])
 ref=next((x for x in history if x['mode']=='production' and not x['critical']),None)
 # Compter séparément les rubriques dont la publication varie suivant le nombre d’articles.
 if ref and data['indexable']-data['maps'].get('/sitemap-journal.xml',0)<(ref['indexable']-ref.get('maps',{}).get('/sitemap-journal.xml',0))*.8:data['critical'].append('Baisse supérieure à 20 % des pages indexables')
 if ref and ref['local'] and not data['local']:data['critical'].append('Aucune commune indexable')
 ids={hashlib.sha256(u.encode()).hexdigest()[:24]:u for u in data['urls']}
 added=[u for k,u in ids.items() if k not in old.get('ids',[]) ] if old and mode=='production' else []
 summary={k:data[k] for k in ('total','indexable','noindex','geo','local','listings','maps','critical')}
 summary.update(at=now,mode=mode,added=len(added),issues=len(data['errors']),broken=len(data['broken']),http=len(data['http']),run=os.environ.get('GITHUB_RUN_ID'))
 summary['incident']=((history[0].get('incident') if history and history[0]['critical']==summary['critical'] else None) or now) if summary['critical'] else None
 out=dict(generated=generated or old.get('generated'),history=([summary]+history)[:64],ids=sorted(ids),added=added[:50],
          errors=data['errors'][:100],broken=data['broken'][:100],http=data['http'],excluded=data['excluded'])
 if data['critical'] and old:out['ids']=old['ids']
 LOG.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
 print(summary)
 return summary
if __name__=='__main__':
 now=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
 if '--check' in sys.argv:
  a=audit()
  if a['critical'] or a['broken'] or any('identique à' not in e for _,e in a['errors']):sys.exit(str([a['critical'],a['broken'],a['errors']])[:1500])
 elif '--live' in sys.argv:
  a=audit(True)
  if os.environ.get('BUILD_STATE')!='success':a['critical'].append('Échec du workflow de génération ou de déploiement')
  record(a,'production',now,os.environ.get('GENERATED') or None)
 elif '--preview' in sys.argv:record(audit(),'prépublication',now,now)
 else:sys.exit('Mode requis')
