"""Generate the initial HTML from the same public inventory as the SEO pages."""
import re, json, urllib.request
from pathlib import Path
from html import escape as esc

def season():
    src=Path('app.js').read_text()
    key=re.search(r"""const SUPABASE_KEY\s*=\s*['"]([^'"]+)""",src)[1]
    if not key.startswith('sb_publishable_'):return None
    try:
        req=urllib.request.Request('https://mrxcbtighrkgbcuyyrof.supabase.co/rest/v1/pl_site_appearance?select=season&id=eq.1',headers={'apikey':key})
        with urllib.request.urlopen(req,timeout=10) as r:value=json.load(r)[0]['season']
        if value in ('printemps','ete','automne','hiver','halloween','noel','nouvel-an'):return value
    except (ValueError,KeyError,IndexError,OSError):pass
    return None

def styles(s):
    # Keep the original cascade. Only the home page gets embedded CSS.
    for name in ['styles','marketplace-polish','assets/saisons','assets/catalogue','assets/mobile-listings','assets/catalog-plus','assets/place-local','assets/parcours','assets/membres']:
        path=name+'.css'
        css=Path(path).read_text()
        if name=='styles':
            css=re.sub(r'^@import url\(.*?\);','',css,count=1)
        if '</style' in css.lower() or '@import ' in css:raise ValueError(path)
        # Keep spaces within quoted strings, SVG URLs and calc() expressions.
        css='\n'.join(line.strip() for line in css.splitlines() if line.strip())
        media=' media="(max-width:760px)"' if name=='assets/mobile-listings' else ''
        pattern='(?:<link rel="stylesheet" href="/?'+re.escape(path)+r'(?:\?[^"]*)?"[^>]*>|<style data-pl-css="'+re.escape(path)+'"[^>]*>.*?</style>)'
        s,count=re.subn(pattern,lambda m:'<style data-pl-css="'+path+'"'+media+'>'+css+'</style>',s,flags=re.S)
        if count!=1:raise ValueError('Homepage style slot: '+path)
    return s

def amount_label(row):
    price=float(row.get('price') or 0)
    value=f'{price:.2f}'.rstrip('0').rstrip('.').replace('.',',')+' €'
    if row['listing_kind']=='wanted':return 'Budget maximum de '+value if price else ('Don uniquement' if 'Don uniquement' in (row.get('description') or '') else 'Budget à convenir')
    return value if price else 'Don'

def card(row,url):
    from seo_public import images
    from intitules import label,condition_label
    title=esc(label(row['title']))
    amount=amount_label(row)
    pics=images(row)
    src=re.sub(r'\.pl-full\.(jpg|webp)$',r'.pl-card.\1',pics[0]) if pics else None
    img='<img src="'+esc(src)+'" width="568" height="498" loading="lazy" decoding="async" alt="'+title+'">' if src else '<span class="photo-placeholder">'+esc(row['category'])+'</span>'
    return ('<article class="listing-card pl-stock-card"><div class="pl-card-meta">'+esc(row['city'])+'</div>'
      '<div class="listing-photo"><a href="'+esc(url)+'" aria-label="'+title+'">'+img+'</a></div>'
      '<div class="listing-info"><div class="listing-category">'+esc(row['category'])+'</div><h3><a href="'+esc(url)+'">'+title+'</a></h3>'
      '<div class="listing-price">'+amount+'</div><div class="listing-details">'+esc(condition_label(row))+'</div></div></article>')

def home(s):
    from seo_public import nav
    active=season()
    if active:s=re.sub('data-current="[a-z-]*"','data-current="'+active+'"',s,count=1)
    current=re.search('data-current="([a-z-]+)"',s)
    if current:
        s=re.sub('(<body data-pl-catalog class="page-home")(?: data-season="[^"]+")?',lambda m:m[1]+' data-season="'+current[1]+'"',s)
    s=s.replace('display=swap','display=optional').replace('app.js?v=flux1','app.js?v=flux2')
    line=re.search('<div class="topline">.*?</div>',s)
    if line:
        s=s[:line.start()]+'<div class="pl-advice-row">'+line[0].replace('class="topline"','class="topline pl-ticker"')+'<a class="pl-advice" href="/journal/"><img src="/assets/frigo-conseils.svg" width="34" height="38" alt="">Besoin de conseils ?</a></div>'+s[line.end():]
    pairs=[]
    for link in re.findall(r'<loc>https://www.place-local.fr/(electromenager-occasion/[a-z0-9-]+/)</loc>',Path('sitemap.xml').read_text()):
        raw=Path(link+'index.html').read_text()
        place=re.search('data-place="([^"]+)"',raw)
        if place and len(pairs)<12:pairs.append(('Électroménager · '+__import__('html').unescape(place[1]),'/'+link))
    for path,title in [('secteur/isere-38/electromenager/','Électroménager d’occasion en Isère'),('electromenager-occasion/roussillon-38/','Annonces à Roussillon'),('electromenager-occasion/saint-maurice-l-exil/','Annonces à Saint-Maurice-l’Exil'),('petit-electromenager-occasion/','Petit électroménager'),('journal/','Le Journal Place Local')]:
        if '<loc>https://www.place-local.fr/'+path+'</loc>' in Path('sitemap.xml').read_text():
            if not any(href=='/'+path for _,href in pairs):pairs.append((title,'/'+path))
    s=re.sub('<!--local-nav-->.*?<!--/local-nav-->',lambda m:'<!--local-nav-->'+nav(pairs)+'<!--/local-nav-->',s,flags=re.S)
    return styles(s).replace('font-family:Manrope;', 'font-family:Manrope,system-ui,sans-serif;')
