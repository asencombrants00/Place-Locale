window.plMeasure = async function(client) {
 if(!client || /\/admin\.html$/.test(location.pathname))return;
 const key='pl-day-visitor', stop='pl-no-audience';
 const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(Date.now()+60000);
 const choice=document.getElementById('audienceChoice');
 let viewed=false;
 try{
  if(choice){
   choice.checked=localStorage.getItem(stop)==='1';
   choice.onchange=()=>{
    if(choice.checked){localStorage.setItem(stop,'1');localStorage.removeItem(key)}
    else {localStorage.removeItem(stop);visit()}
   };
  }
  async function visit(){
   if(document.hidden||localStorage.getItem(stop)||navigator.globalPrivacyControl||navigator.doNotTrack==='1')return;
   const today=day();
   let [date,id]=(localStorage.getItem(key)||'').split('/');
   if(date!==today||!id){id=crypto.randomUUID();localStorage.setItem(key,today+'/'+id)}
   const view=!viewed;viewed=true;
   await client.rpc('pl_visit',{p_visitor:id,p_view:view});
  }
  const update=()=>visit().catch(()=>{});
  update();
  setInterval(update,120000);
  document.addEventListener('visibilitychange',update);
 }catch{}
};
