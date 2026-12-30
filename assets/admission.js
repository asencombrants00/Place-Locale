window.plRegister=async function(db,payload,form){
 const panel=document.getElementById('waitSignup'),stop=panel.querySelector('button'),label=panel.querySelector('strong'),bar=panel.querySelector('progress');
 let ticket,changed=false;
 const mark=()=>{changed=true;stop.click()};
 form.addEventListener('input',mark);
 const deadline=Date.now()+600000;
 try{
  for(;;){
   if(changed||Date.now()>deadline)throw Error('Inscription interrompue. Vérifiez le formulaire puis réessayez.');
   const response=await db.functions.invoke('register-account',{body:{...payload,ticket}});
   const q=response.data?.queue;
   if(response.error||q?.status!=='wait')return response;
   if(typeof q.ticket!=='string'||!Number.isFinite(q.delay)||q.delay<0||q.delay>481000)throw Error('Délai indisponible. Réessayez plus tard.');
   ticket=q.ticket;
   const until=Date.now()+q.delay+Math.random()*160;
   panel.hidden=false;bar.max=Math.ceil(until-Date.now())+1;
   await new Promise((resolve,reject)=>{
    const timer=setInterval(update,250);
    function done(){clearInterval(timer);stop.onclick=null;panel.hidden=true}
    function update(){
     const left=Math.max(0,until-Date.now());
     label.textContent='Votre tour dans environ '+Math.ceil(left/1000)+' s';
     bar.value=bar.max-left;
     if(!left){done();resolve()}
    }
    stop.onclick=()=>{done();reject(Error('Attente annulée. Vous pouvez reprendre votre inscription.'))};
    if(changed)stop.click();else update();
   });
  }
 }finally{form.removeEventListener('input',mark);panel.hidden=true;stop.onclick=null}
};
