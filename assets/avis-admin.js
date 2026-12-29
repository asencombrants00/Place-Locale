(()=>{
 const dash=document.querySelector('#adminDashboard'), panel=document.querySelector('#retours')
 const output=panel.querySelector('#avisData'), status=panel.querySelector('#avisStatus'), refresh=panel.querySelector('#avisRefresh')
 const tasks={compte:'Compte',vente:'Vente ou don',photo:'Photos',etat:'État de l’appareil',recherche:'Demande de recherche',distance:'Proximité',filtres:'Filtres',message:'Messagerie',annuaire:'Annuaire',journal:'Journal'}
 const comments={forts:'Points forts',faibles:'Points faibles',incident:'Problème rencontré',amelioration:'Amélioration proposée',depot:'Publication',local:'Besoins locaux',suggestion:'Dernier mot'}
 const plain=v=>typeof v==='string'?v:''
 function add(parent,tag,value=''){
   const el=document.createElement(tag);el.textContent=value;parent.append(el);return el
 }
 function render(rows){
  output.replaceChildren()
  status.textContent=rows.length===0?'Aucune réponse pour le moment.':rows.length+' réponse'+(rows.length>1?'s reçues':' reçue')
  if(!rows.length)return
  const answers=rows.map(row=>row.reponses||{})
  function tally(label,list){
   const counts=new Map()
   for(const v of list.filter(Boolean)) counts.set(v,(counts.get(v)||0)+1)
   if(!counts.size)return
   add(output,'h3',label)
   add(output,'p',[...counts].sort((a,b)=>b[1]-a[1]).map(([t,n])=>t+' ('+n+')').join(' · '))
  }
  tally('Priorités des testeurs',answers.map(x=>plain(x.priorite)))
  tally('Problèmes signalés',answers.flatMap(x=>Array.isArray(x.problemes)?x.problemes.map(plain).filter(v=>v!=='Aucun souci'):[]))
  tally('Envie de revenir',answers.map(x=>plain(x.retour)))
  const stats=add(output,'details');add(stats,'summary','Bilan par fonctionnalité')
  for(const [key,name] of Object.entries(tasks)){
   const notes=['Facile','Difficile','Bloqué','Pas testé'].map(v=>[v,answers.filter(x=>x[key]===v).length])
   add(stats,'strong',name);add(stats,'p',notes.map(([v,n])=>v+' '+n).join(' · '))
  }
  add(output,'h3','Réponses individuelles')
  const search=add(output,'input');search.type='search';search.placeholder='Rechercher un pseudo ou un mot';search.setAttribute('aria-label',search.placeholder)
  const list=add(output,'div')
  for(const {pseudo,recu_le,reponses:r} of rows){
   const card=add(list,'details')
   const when=new Date(recu_le).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'})
   add(card,'summary',(pseudo||'Sans pseudo')+' · '+when+' · '+plain(r.appareil))
   if(pseudo){
    const find=add(card,'button','Rechercher ce membre');find.type='button';find.className='btn btn-outline'
    find.onclick=()=>{
     const form=document.querySelector('#memberSearch')
     form.querySelector('input').value=pseudo
     document.querySelector('.admin-sections a[href="#directory"]').click()
     form.requestSubmit()
    }
   }
   function line(label,value){
    if(!value)return
    const p=add(card,'p');add(p,'strong',label+' — ');p.append(value)
   }
   line('Navigateur',plain(r.navigateur));line('Priorité',plain(r.priorite));line('Envie de revenir',plain(r.retour))
   line('Difficultés',Array.isArray(r.problemes)?r.problemes.map(plain).join(', '):'')
   for(const [key,name] of Object.entries({...comments,...tasks}))line(name,plain(r[key]))
  }
  search.oninput=()=>{for(const card of list.children)card.hidden=!card.textContent.toLowerCase().includes(search.value.trim().toLowerCase())}
 }
 let busy=false
 async function load(){
  if(busy||dash.hidden)return
  busy=true;refresh.disabled=true;output.replaceChildren();status.textContent='Chargement des réponses…'
  try{
   await window.placeLocaleReady
   const rows=[]
   for(;;){
    const {data,error}=await window.placeLocaleClient.from('pl_avis_testeurs').select('id,pseudo,recu_le,reponses').order('recu_le',{ascending:false}).order('id').range(rows.length,rows.length+99)
    if(error)throw error
    rows.push(...data)
    if(data.length<100)break
   }
   if(!dash.hidden)render(rows)
  }catch{status.textContent='Chargement impossible. Actualisez ou reconnectez-vous.'}
  finally{busy=false;refresh.disabled=false}
 }
 refresh.onclick=load
 new MutationObserver(()=>{if(dash.hidden)output.replaceChildren();else load()}).observe(dash,{attributes:true,attributeFilter:['hidden']})
 if(!dash.hidden)load()
})()
