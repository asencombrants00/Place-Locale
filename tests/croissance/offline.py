from playwright.sync_api import sync_playwright
from pathlib import Path
import http.server,threading,os
chrome=str(Path('../chrome').resolve())
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)
with sync_playwright() as pw:
 b=pw.chromium.launch()
 c=b.new_context();p=c.new_page();p.goto(url+'/hors-ligne.html')
 p.evaluate("async()=>{await navigator.serviceWorker.register('/pl-worker.js');await navigator.serviceWorker.ready}")
 p.reload()
 assert p.evaluate("!!navigator.serviceWorker.controller")
 p.evaluate("fetch('/mon-compte.html').then(()=>fetch('/messagerie.html'))")
 cache=p.evaluate('async()=> (await (await caches.open("pl-public-29a")).keys()).map(x=>new URL(x.url).pathname)')
 print(cache);assert len(cache)==5 and all(x.startswith('/assets/') or x=='/hors-ligne.html' for x in cache)
 c.set_offline(True);p.goto(url+'/favoris.html',timeout=6500);assert 'hors connexion' in p.inner_text('body')
 print('offline OK')
 b.close()
server.shutdown()
