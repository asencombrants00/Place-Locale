(()=>{
 window.plDeviceAlerts=async container=>{
  if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window))return;
  const reg=await navigator.serviceWorker.ready;
  const choose=async(action,sub)=>{
   const {data,error}=await window.placeLocaleClient.rpc('pl_push_choice',{p_action:action,p_endpoint:sub?.endpoint||null});
   if(error||!data?.key)throw Error();return data
  };
  let sub=await reg.pushManager.getSubscription(),state=await choose('read',sub);
  const panel=document.createElement('div'),b=document.createElement('button'),remove=document.createElement('button'),out=document.createElement('p');
  for(const a of [b,remove]){a.type='button';a.className='pl-soft';panel.append(a)}
  remove.textContent='Désactiver sur tous mes appareils';out.role='status';panel.append(out);container.append(panel);
  const render=()=>{
   b.textContent=state.active?'Désactiver sur cet appareil':'Activer les notifications sur cet appareil';
   remove.hidden=!state.n;
   out.textContent=state.active?'Notifications activées. Aucun détail privé sur l’écran verrouillé.':'Facultatif · Un rappel générique au maximum toutes les 30 minutes.'
  };
  render();
  async function toggle(all){
   b.disabled=remove.disabled=true;
   try{
    if(state.active||all){
     const old=state.active;
     state=await choose(all?'clear':'disable',sub);
     if(old&&sub){await sub.unsubscribe();sub=null}
    }else{
     if(await Notification.requestPermission()!=='granted'){out.textContent='Autorisation non accordée. Aucun abonnement créé.';return}
     if(sub){await sub.unsubscribe();sub=null}
     const key=Uint8Array.from(atob(state.key.replaceAll('-','+').replaceAll('_','/').padEnd(88,'=')),ch=>ch.charCodeAt(0));
     sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
     try{state=await choose('enable',sub);if(!state.active)throw Error()}catch{await sub.unsubscribe();sub=null;throw Error()}
    }
    render()
   }catch{out.textContent='Modification impossible. Vérifiez les autorisations du navigateur et la limite de cinq appareils.'}
   finally{b.disabled=remove.disabled=false}
  }
  b.onclick=()=>toggle(false);remove.onclick=()=>toggle(true)
 }
})();
