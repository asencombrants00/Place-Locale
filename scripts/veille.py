"""Public technical observations only. No account data, tokens or recipient."""
import os, json, datetime as dt, sys, hashlib
from pathlib import Path
from audit_seo import audit
LOG=Path('assets/veille-seo.json')
# Ne conserver que les indicateurs publics de l'accueil, jamais le rapport brut.
def speed_sample(report, strategy):
 import math
 from urllib.parse import urlsplit
 u=urlsplit(report['finalUrl'])
 if report.get('runtimeError') or u.hostname!='www.place-local.fr' or u.path!='/' or report['configSettings']['formFactor']!=strategy:raise ValueError('URL ou profil inattendu')
 values=report['audits']
 score=report['categories']['performance']['score']
 lcp=values['largest-contentful-paint']['numericValue']/1000
 cls=values['cumulative-layout-shift']['numericValue']
 if not all(math.isfinite(x) and x>=0 for x in (score,lcp,cls)) or score>1:raise ValueError('Mesure incomplète')
 return dict(device='Mobile' if strategy=='mobile' else 'Ordinateur',at=report['fetchTime'],score=round(score*100),lcp=round(lcp,3),cls=round(cls,4))

def update_speed(old,now):
 from urllib.request import urlopen
 perf=old.get('speed',{})
 if os.environ.get('GITHUB_EVENT_NAME')!='schedule' or perf.get('attempt','')[:10]==now[:10]:return perf
 if dt.date.fromisoformat(now[:10]).weekday()!=0:return perf
 perf['attempt']=now
 for strategy in ('mobile','desktop'):
  try:
   with urlopen('https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=https%3A%2F%2Fwww.place-local.fr%2F&strategy='+strategy,timeout=45) as r:
    sample=speed_sample(json.load(r)['lighthouseResult'],strategy)
   perf[strategy]=sample
   perf.pop(strategy+'Error',None)
  except Exception as e:
   perf[strategy+'Error']='HTTP '+str(e.code) if hasattr(e,'code') else 'Mesure indisponible'
 return perf

def record(data,mode,now,generated=None):
 old=json.loads(LOG.read_text()) if LOG.exists() else {}
 history=old.get('history',[])
 ref=next((x for x in history if x['mode']=='production' and not x['critical']),None)
 if ref and data['indexable']<ref['indexable']*.8:data['critical'].append('Baisse supérieure à 20 % des pages indexables')
 if ref and ref['local'] and not data['local']:data['critical'].append('Aucune commune indexable')
 ids={hashlib.sha256(u.encode()).hexdigest()[:24]:u for u in data['urls']}
 added=[u for k,u in ids.items() if k not in old.get('ids',[]) ] if old and mode=='production' else []
 summary={k:data[k] for k in ('total','indexable','noindex','geo','local','listings','maps','critical')}
 summary.update(at=now,mode=mode,added=len(added),issues=len(data['errors']),broken=len(data['broken']),http=len(data['http']),run=os.environ.get('GITHUB_RUN_ID'))
 summary['incident']=((history[0].get('incident') if history and history[0]['critical']==summary['critical'] else None) or now) if summary['critical'] else None
 out=dict(generated=generated or old.get('generated'),history=([summary]+history)[:64],ids=sorted(ids),added=added[:50],
          errors=data['errors'][:100],broken=data['broken'][:100],http=data['http'],excluded=data['excluded'])
 if mode=='production':out['speed']=update_speed(old,now)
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
