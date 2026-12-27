import json,re,uuid
from pathlib import Path
from html import escape as E
from urllib.parse import quote

def publish(rows,head,base):
 f=Path('annuaire.html')
 template=f.read_text()
 template=re.sub(r'<div id="proList">.*?</div><!--/pros-->', '<div id="proList"></div>',template,flags=re.S)
 def fill(s,cards):
  return s.replace('<div id="proList"></div>','<div id="proList">'+cards+'</div><!--/pros-->')
 pages=['annuaire.html'];cards=[]
 trades={'debarras':'Débarras','depannage':'Dépannage électroménager','plomberie':'Plombier','electricite':'Électricien','magasin':'Magasin d’électroménager','ressourcerie':'Ressourcerie'}
 for p in rows:
  ident=str(uuid.UUID(p['id']))
  path='pros/'+ident+'/'
  name=p['name'];trade=trades[p['trade']]
  title=name+' · '+trade+' · '+p['town']
  desc=title+' — '+p['bio'][:120]
  image='https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/annuaire/'+quote(p['avatar']) if p.get('avatar') else ''
  org={'@context':'https://schema.org','@type':'Organization','name':name,'description':p['bio'],'areaServed':p['town'],'url':base+path,'identifier':{'@type':'PropertyValue','propertyID':'SIRET','value':p['siret']}}
  if image:org['image']=image
  if p['tel']:org['telephone']=p['tel']
  view='<article class="dir-card" data-trade="'+E(p['trade'])+'" data-code="'+E(p['code'])+'" data-id="'+ident+'" >'+('<img src="'+E(image)+'" alt="Logo de '+E(name)+'">' if image else '')+('<small>Sponsorisé</small>' if p.get('boosted') else '')+'<strong>'+E(trade)+'</strong><h2>'+E(name)+'</h2><b>'+E(p['town'])+'</b>'
  cards.append(view+'<p>'+E(p['bio'][:170])+'</p><a href="/'+path+'">Voir la fiche →</a></article>')
  gallery='<div class="dir-gallery">'+''.join('<img loading="lazy" src="https://mrxcbtighrkgbcuyyrof.supabase.co/storage/v1/object/public/annuaire/'+quote(g)+'" alt="'+E(name)+' · photo '+str(i+1)+'">' for i,g in enumerate(p.get('gallery') or []))+'</div>'
  full=view+gallery+'<p>'+E(p['bio'])+'</p><p>SIRET · '+E(p['siret'])+'</p><p>'+E(p['tel'])+'</p><a href="/annuaire.html">Retour à l’annuaire</a></article>'
  s=head(template.replace('<base href="/">',''),title,desc,path,None)
  s=s.replace('<main id="proPage"','<main data-profile="'+ident+'" id="proPage"').replace('<div id="proBrowse">','<div hidden id="proBrowse">').replace('<form id="proSearch"','<form hidden id="proSearch"').replace('<h1>L’Annuaire des pros</h1>','<h1>'+E(name)+'</h1>')
  s=s.replace('</head>','<script type="application/ld+json">'+json.dumps(org,ensure_ascii=False).replace('<',r'\u003c')+'</script></head>')
  target=Path(path+'index.html');target.parent.mkdir(parents=True,exist_ok=True)
  target.write_text(fill(s,full));pages.append(path)
 f.write_text(fill(template,''.join(cards)))
 for old in Path('pros').glob('*/index.html'):
  if str(old.parent)+'/' not in pages and 'data-profile="' in old.read_text():old.unlink()
 return pages
