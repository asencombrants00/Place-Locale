from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page()
 p.set_content('<main></main>')
 p.evaluate("""()=>{
 window.attempt=0;window.allowed=false;window.events=[];
 Object.defineProperty(navigator,'serviceWorker',{value:{ready:Promise.resolve({pushManager:{getSubscription:async()=>null,subscribe:async opts=>({endpoint:'test',unsubscribe:async()=>true})}})}});
 window.PushManager={};
 Object.defineProperty(window,'Notification',{value:{requestPermission:async()=>{attempt++;return allowed?'granted':'denied'}}});
 window.placeLocaleClient={rpc:async(n,p)=>{events.push(p.p_action);return {data:{active:p.p_action==='enable',key:'A'.repeat(87),n:+(p.p_action==='enable')}}}}
 }""")
 p.add_script_tag(path='assets/push.js')
 p.evaluate("plDeviceAlerts(document.querySelector('main'))")
 assert p.evaluate("attempt===0")
 p.locator('button').first.click();assert p.evaluate("events.join()==='read'&&attempt===1")
 p.evaluate("allowed=true");p.locator('button').first.click()
 assert p.evaluate("events.join()==='read,enable'")
 p.locator('button').first.click();assert p.evaluate("events.join()==='read,enable,disable'")
 print('permission, reject, accept, unsubscribe OK')
