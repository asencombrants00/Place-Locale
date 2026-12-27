import http.server, threading
from playwright.sync_api import sync_playwright
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
root='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',headless=True)
 for w in (360,768,1440):
  page=b.new_page(viewport={'width':w,'height':900})
  page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(root+'/') else r.abort())
  for url in ['/conseils.html','/journal/achat/','/conseils/tester-lave-linge-occasion.html','/annuaire.html']:
   page.goto(root+url)
   page.wait_for_selector('.festive',timeout=4000)
   page.wait_for_selector('.pl-advice',timeout=4000)
   if url=='/conseils.html':
    assert page.locator('.jr-topics a').count()==8
    assert page.locator('.jr-front img').first.evaluate('e=>e.naturalWidth>0')
   if url=='/annuaire.html':
    assert page.locator('#proSearch select[name=trade] option').count()==7
    page.fill('#proSearch input','Vienne')
    assert page.locator('#plTowns option').count()>=1
   width=page.evaluate('document.documentElement.scrollWidth')
   print(w,url,width)
   if width>w+1:
    print(page.evaluate("Array.from(document.querySelectorAll('main *')).filter(e=>e.getBoundingClientRect().right>innerWidth).slice(0,8).map(e=>[e.tagName,e.className])"))
    raise AssertionError('Débordement')
  page.close()
 b.close()

