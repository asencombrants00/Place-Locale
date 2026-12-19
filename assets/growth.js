(() => {
  const num=n=>n==null?'—':Number(n).toLocaleString('fr-FR',{maximumFractionDigits:1});
  const pct=(n,total)=>total?num(n*100/total)+' %':'—';
  const date=d=>d.slice(8,10)+'/'+d.slice(5,7);
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={google:'Google',facebook:'Facebook',bing:'Bing',tiktok:'TikTok',linkedin:'LinkedIn',instagram:'Instagram',other:'Autres sites et campagnes',qr:'QR code balisé',email:'E-mail identifié',internal:'Page interne',search:'Autres moteurs',direct:'Direct ou provenance masquée',unknown:'Non renseigné',mobile:'Mobile',desktop:'Ordinateur',tablet:'Tablette'};
  const measures={visitors:'Visiteurs par jour',views:'Pages vues',engaged:'Au moins deux pages',members:'Inscriptions',confirmed:'Comptes confirmés',sales:'Ventes publiées',wanted:'Recherches publiées'};
  const sum=(arr,key)=>arr.reduce((s,x)=>s+Number(x[key]||0),0);
  const card=(name,n,detail)=>'<div class="g-box"><b>'+name+'</b><strong>'+n+'</strong><small>'+detail+'</small></div>';
  function distribution(title,segments,dimension,total){
    const counts={};
    for(const s of segments.filter(s=>s.dimension===dimension))counts[s.label]=(counts[s.label]||0)+s.n;
    const missing=total-Object.values(counts).reduce((a,b)=>a+b,0);
    if(missing>0)counts.unknown=(counts.unknown||0)+missing;
    const rows=Object.entries(counts).sort((a,b)=>b[1]-a[1]).map(([k,n])=>
      '<div class="g-break"><div class="g-between"><span>'+esc(labels[k]||labels.unknown)+'</span><b>'+num(n)+' · '+pct(n,total)+'</b></div><div class="g-meter"><i style="width:'+(total?n/total*100:0)+'%"></i></div></div>');
    return '<div class="g-box g-'+dimension+'"><h3>'+title+'</h3>'+(rows.join('')||'<small>Aucune visite mesurée.</small>')+'</div>';
  }
  function conversion(label,n,base){
    return '<div class="g-box"><h3>'+label+'</h3><div class="g-focus">'+pct(n,base)+'</div><small>'+(base?num(n)+' sur '+num(base)+' visiteurs journaliers avec mesure détaillée':'En attente de visites avec la nouvelle mesure')+'</small></div>';
  }
  window.plGrowth=client=>{
    const $=id=>document.getElementById(id);
    const root=$('growData'),status=$('growStatus'),csv=$('growCsv'),refresh=$('growRefresh');
    if(!root||root.dataset.ready)return;
    root.dataset.ready='true';
    let data=null,range=7,metric='visitors',pending=false,version=0,stamp='';
    function selected(){
      const days=data.days.slice(-range),segments=data.segments.filter(s=>s.day>=days[0].day);
      const ads=data.ads.map(a=>({...a,n:a[range===1?'today':range===7?'week':'month']})).sort((a,b)=>b.n-a.n||a.title.localeCompare(b.title,'fr'));
      return {days,segments,ads};
    }
    function plot(days){
      const max=Math.max(1,...days.map(d=>d[metric]||0));
      const plot=$('growPlot'),detail=$('growDetail');
      plot.replaceChildren();
      for(const d of days){
        const n=d[metric],desc=date(d.day)+' · '+measures[metric]+' · '+(n==null?'Non mesuré':num(n));
        const el=document.createElement('button');
        el.type='button';el.setAttribute('aria-label',desc);el.title=desc;
        const bar=document.createElement('i');
        if(n==null)bar.className='g-gap';
        else{
          if(range<=7)el.append(num(n));
          bar.style.height=n?Math.max(3,Math.round(n*78/max))+'%':'2px';
          if(!n)bar.style.background='#bbc5cf';
        }
        el.append(bar);
        el.onfocus=el.onmouseenter=el.onclick=()=>{detail.textContent=desc};
        plot.append(el);
      }
      detail.textContent=measures[metric]+' · '+date(days.at(-1).day)+' · '+num(days.at(-1)[metric])+' · Sélectionnez une barre pour le détail.';
    }
    const kinds={signup:'Inscription',confirm:'Envoi de confirmation',login:'Connexion',publish:'Dépôt d’annonce',upload:'Photos d’annonce',script:'Erreur JavaScript'};
    function report(first){
      const towns=new Map(),errors=new Map();
      for(const x of data.areas||[]){
        if(x.day<first)continue;
        const label=x.city+(x.dept?' ('+x.dept+')':''),key=label.toLowerCase();
        if(!towns.has(key))towns.set(key,{label,members:0,sale:0,wanted:0,views:0});
        towns.get(key)[x.kind]+=Number(x.n);
      }
      for(const x of data.issues||[]){
        if(x.day<first)continue;
        const row=errors.get(x.kind)||{kind:x.kind,name:kinds[x.kind]||'Événement inconnu',n:0,latest:x.latest};
        row.n+=Number(x.n);if(new Date(x.latest)>new Date(row.latest))row.latest=x.latest;errors.set(x.kind,row);
      }
      const score=x=>x.members+x.sale+x.wanted;
      return {towns:[...towns.values()].sort((a,b)=>score(b)-score(a)||b.views-a.views||a.label.localeCompare(b.label,'fr')),errors:[...errors.values()].sort((a,b)=>b.n-a.n)};
    }
    function sections(first){
      const {towns,errors}=report(first);
      const time=t=>new Date(t).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
      return '<div class="g-pair"><section class="g-box" id="territoire"><h3>Activité par ville</h3><div class="g-list">'+
      (towns.map(t=>'<div class="g-row"><div><b>'+esc(t.label)+'</b><small>Inscrits · '+num(t.members)+' &nbsp; Ventes · '+num(t.sale)+' &nbsp; Recherches · '+num(t.wanted)+'</small></div><strong>'+num(t.views)+' vue'+(t.views===1?'':'s')+'</strong></div>').join('')||'<p>Aucune activité locale sur cette période.</p>')+
      '</div><p class="g-note">Villes déclarées par les nouveaux inscrits et sur les nouvelles annonces encore publiques, hors administrateurs. Les vues concernent toutes les fiches publiques de la ville, où que soient les visiteurs.</p></section>'+
      '<section class="g-box" id="surveillance"><div class="g-between"><h3>Surveillance technique</h3><b class="'+(errors.length?'watch-alert':'')+'">'+num(sum(errors,'n'))+' événement'+(sum(errors,'n')===1?'':'s')+'</b></div>'+
      (errors.map(e=>'<details><summary style="cursor:pointer"><b>'+esc(e.name)+'</b> · '+num(e.n)+'<small> — Dernier signal le '+esc(time(e.latest))+' (Paris)</small></summary><p><b>Origine :</b> mesure automatique du site, pas un signalement utilisateur.</p><p><b>Cause exacte :</b> non enregistrée dans ce compteur.</p><p><b>Causes possibles :</b> '+esc(({login:'Identifiants incorrects ou échec de connexion.',publish:'Saisie refusée ou échec de publication.',signup:'Inscription refusée ou indisponible.',confirm:'Échec de confirmation.',upload:'Échec du transfert de photo.',script:'Erreur JavaScript détectée.'})[e.kind]||'Échec non identifié.')+'</p><p><b>Gravité :</b> indéterminée. Vérifier si le problème se reproduit avant de conclure à une panne.</p></details>').join('')||'<p class="watch-empty">Aucun problème signalé sur cette période.</p>')+
      '<p class="g-note">Depuis le 18 décembre 2026. Un événement automatique par type, navigateur et jour. Les signalements volontaires des membres sont dans Modération. Un refus de connexion ou de dépôt peut venir d’une saisie incorrecte. Les interruptions réseau et les visites sans mesure peuvent échapper au suivi.</p></section></div>';
    }
    function render(){
      if(!data)return;
      const {days,segments,ads}=selected(),n=k=>sum(days,k),v=n('visitors');
      const coverage=days.filter(x=>x.measured).length,base=sum(segments.filter(s=>s.dimension==='device'),'n');
      const start=new Date(data.started).toLocaleString('fr-FR',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'});
      const bounds=range===1?'Aujourd’hui':'Du '+date(days[0].day)+' au '+date(days.at(-1).day);
      status.textContent=bounds+' · Audience disponible sur '+coverage+' j / '+range+' · Actualisé à '+stamp;
      const chart='<figure><div class="g-between"><h3>Évolution quotidienne</h3><select id="growthMeasure" aria-label="Indicateur du graphique">'+
        Object.entries(measures).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select></div><div id="growPlot" class="g-plot"></div><div class="g-between"><small>'+date(days[0].day)+'</small><small>Hachures = historique indisponible</small><small>'+date(days.at(-1).day)+'</small></div><figcaption id="growDetail"></figcaption></figure>';
      const table='<details><summary>Détail jour par jour</summary><div class="g-scroll"><table><thead><tr><th>Date</th>'+Object.values(measures).map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
        [...days].reverse().map(d=>'<tr><td>'+date(d.day)+'</td>'+Object.keys(measures).map(k=>'<td>'+num(d[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>';
      root.innerHTML='<div class="g-kpis">'+card(range===1?'Visiteurs':'Visiteurs cumulés',num(v),range===1?'Navigateurs du jour':'Somme des uniques quotidiens')+
        card('Pages vues',num(n('views')),v?num(n('views')/v)+' par visiteur et par jour':'Aucune visite')+
        card('Inscriptions',num(n('members')),num(n('confirmed'))+' avec e-mail confirmé')+
        card('Annonces créées',num(n('sales')+n('wanted')),num(n('sales'))+' en vente · '+num(n('wanted'))+' en recherche')+
        '</div><p class="g-note">Comptes et annonces hors administrateurs. Seules les annonces encore publiées sont comptées. '+(v?pct(n('engaged'),v)+' des visiteurs journaliers ont vu au moins deux pages.':'')+'</p>'+
        sections(days[0].day)+
        '<div style="margin-top:16px">'+chart+table+'</div>'+
        '<div class="g-pair">'+distribution('Appareils',segments,'device',v)+distribution('Origine des visites',segments,'source',v)+'</div>'+
        '<div class="g-pair">'+conversion('Visite → inscription',n('joined'),base)+conversion('Visite → publication',n('posted'),base)+'</div>'+
        '<div class="g-box"><div class="g-between"><h3>Consultations par annonce</h3><b>'+num(sum(ads,'n'))+' vues</b></div><p class="g-note">Mesure depuis le 18 décembre 2026. Fiches actuellement publiques, administrateurs inclus. Les rechargements comptent.</p><div class="g-list">'+
        (ads.map(a=>'<div class="g-row"><div><a target="_blank" rel="noopener" href="annonce.html?id='+encodeURIComponent(a.id)+'">'+esc(a.title||'Annonce')+'</a><small>'+(a.kind==='wanted'?'Recherche':'Vente')+' · '+esc(a.city)+'</small></div><strong>'+num(a.n)+' vue'+(a.n===1?'':'s')+'</strong></div>').join('')||'<p>Aucune annonce publique.</p>')+
        '</div></div><details><summary>Comment lire ces statistiques ?</summary><p class="g-note">Historique activé le '+start+' (Paris). Appareils, sources, consultations des fiches et conversions à partir du 18 décembre 2026, journée partielle. Les inscriptions et annonces antérieures sont calculées à partir des enregistrements encore présents. Un même navigateur peut compter à nouveau chaque jour. La console est exclue, le site public peut inclure vos propres visites. Les appareils sont estimés et la première provenance est connue seulement si le lien ou le navigateur la transmet. Les visites sans nouvelle mesure figurent dans « Non renseigné ».</p><p class="g-note">Chaque taux indique la part des navigateurs mesurés avec le nouveau compteur qui ont signalé au moins une réussite le même jour. Les deux taux sont indépendants. Une inscription peut attendre sa confirmation. Un refus de mesure ou une interruption de connexion peut expliquer un écart avec les comptes et annonces en base.</p></details>';
      $('growthMeasure').value=metric;
      $('growthMeasure').onchange=e=>{metric=e.target.value;plot(days)};
      plot(days);csv.disabled=false;
    }
    $('growPeriod').onclick=e=>{
      const btn=e.target.closest('button[data-days]');
      if(!btn)return;
      range=Number(btn.dataset.days);
      for(const b of $('growPeriod').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===btn));
      render();
    };
    csv.onclick=()=>{
      if(!data)return;
      const {days,segments,ads}=selected();
      const rows=[['Jour',...Object.values(measures),'Navigateurs avec mesure détaillée','Inscriptions signalées','Publications signalées','Taux inscription (%)','Taux publication (%)']];
      for(const d of days){
        const total=sum(segments.filter(s=>s.day===d.day&&s.dimension==='device'),'n');
        const rate=x=>total?(100*x/total).toFixed(2).replace('.',','):'';
        rows.push([d.day,...Object.keys(measures).map(k=>d[k]),d.measured&&d.day>='2026-12-18'?total:'',total?d.joined:'',total?d.posted:'',rate(d.joined),rate(d.posted)]);
      }
      rows.push([],['Appareil ou source','Libellé','Visiteurs cumulés']);
      for(const dim of ['device','source']){
        const counts=new Map();
        for(const s of segments.filter(s=>s.dimension===dim))counts.set(s.label,(counts.get(s.label)||0)+s.n);
        const missing=sum(days,'visitors')-sum(segments.filter(s=>s.dimension===dim),'n');
        if(missing>0)counts.set('unknown',(counts.get('unknown')||0)+missing);
        counts.forEach((value,k)=>rows.push([dim==='device'?'Appareil':'Provenance',labels[k]||labels.unknown,value]));
      }
      rows.push([],['Annonce','Ville','Type','Consultations','ID'],...ads.map(a=>[a.title,a.city,a.kind==='sale'?'Vente':'Recherche',a.n,a.id]));
      const {towns,errors}=report(days[0].day);
      rows.push([],['Ville','Inscrits','Ventes','Recherches','Vues des fiches'],...towns.map(t=>[t.label,t.members,t.sale,t.wanted,t.views]),[],['Incident','Signalements','Dernier signal (ISO)'],...errors.map(e=>[e.name,e.n,e.latest]));
      const field=v=>'"'+String(v??'').replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"';
      const url=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(field).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');link.download='Place-Local-'+data.day+'-'+range+'j.csv';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
    };
    function clear(){
      version++;data=null;root.replaceChildren();csv.disabled=true;status.textContent='Statistiques en attente de vérification.';
    }
    async function load(force=false){
      if(pending||document.hidden||$('adminDashboard').hidden)return;
      pending=true;refresh.disabled=true;
      const current=version;
      try{
        const {data:result,error}=await client.rpc('pl_admin_growth');
        if(current!==version||document.hidden||$('adminDashboard').hidden)return;
        if(error||!result?.days?.length)throw error||new Error();
        const same=JSON.stringify(result)===JSON.stringify(data);
        data=result;stamp=new Date().toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris'});
        if(!same||force)render();
        else status.textContent=status.textContent.replace(/Actualisé à .*/,'Actualisé à '+stamp);
      }catch{
        clear();status.textContent='Statistiques indisponibles. Vérifiez votre session puis actualisez.';
      }finally{
        pending=false;refresh.disabled=false;
        if(current!==version&&!document.hidden&&!data&&status.textContent.startsWith('Statistiques en attente'))load();
      }
    }
    refresh.onclick=()=>load(true);
    document.addEventListener('visibilitychange',()=>document.hidden?clear():load());
    window.addEventListener('pagehide',clear);
    window.addEventListener('pageshow',e=>{if(e.persisted)load()});
    $('adminLogout').addEventListener('click',clear);
    setInterval(()=>load(),60000);
    load();
  };
})();
