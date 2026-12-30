window.ownListingTools=async(db,container,items,userId)=>{
 const cards=[...container.querySelectorAll('[data-own-id]')];
 const map=new Map(items.map(item=>[item.id,item]));
 for(const card of cards){
   const item=map.get(card.dataset.ownId);if(!item)continue;
   const photo=document.createElement('img');photo.className='own-photo';photo.alt='';photo.loading='lazy';photo.src='/assets/atelier-local.svg';
   card.prepend(photo);
   if(!['published','pending','draft'].includes(item.status))continue;
   const edit=document.createElement('button');edit.type='button';edit.textContent='Modifier';edit.className='button own-edit';
   const form=document.createElement('form');form.className='own-form';form.hidden=true;
   form.innerHTML='<label>Titre<input name="headline" maxlength="120" required></label><label>Description<textarea name="description" rows="5" maxlength="4000" required></textarea></label><label>Montant (€)<input name="price" type="number" step=".01" min="0"></label><label>Marque<input name="brand" maxlength="80"></label><button>Enregistrer</button> <button type="button">Annuler</button><span role="status"></span>';
   function reset(){
     form.elements.headline.value=item.title;
     for(const k of ['description','price','brand'])form.elements[k].value=item[k]??'';
   }
   edit.onclick=()=>{reset();form.hidden=!form.hidden;edit.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)form.elements.headline.focus()};
   form.querySelector('[type=button]').onclick=()=>{form.hidden=true;edit.setAttribute('aria-expanded','false');edit.focus()};
   form.onsubmit=async e=>{
     e.preventDefault();const f=form.elements,status=form.querySelector('span'),submit=form.querySelector('button');
     const patch={title:f.headline.value.trim(),description:f.description.value.trim(),price:f.price.value===''?null:Number(f.price.value),brand:f.brand.value.trim()};
     if(!patch.title||!patch.description||(!patch.price&&item.listing_kind!=='wanted')){status.textContent='Vérifiez le titre, la description et le montant.';return}
     submit.disabled=true;
     try{
       const {error}=await db.from('listings').update(patch).eq('id',item.id).eq('seller_id',userId).eq('status',item.status).select('id').single();
       if(error)throw error;
       location.reload();
     }catch{status.textContent='Enregistrement impossible. Vérifiez vos données et réessayez.';submit.disabled=false}
   };
   card.querySelector('.listing-actions')?.prepend(edit);card.append(form);
 }
 const {data}=await db.from('listing_photos').select('listing_id,storage_path,sort_order').in('listing_id',items.map(r=>r.id)).order('sort_order');
 const covers=new Map();
 for(const r of data||[])if(r.storage_path&&!covers.has(r.listing_id))covers.set(r.listing_id,r.storage_path);
 for(const card of cards){
   const path=covers.get(card.dataset.ownId);if(!path)continue;
   const img=card.querySelector('.own-photo');if(!img)continue;
   img.onerror=()=>{img.onerror=null;img.src='/assets/atelier-local.svg'};
   img.loading="lazy";img.src=db.storage.from('listing-photos').getPublicUrl(window.plCard?.(path)||path).data.publicUrl;
   img.alt=map.get(card.dataset.ownId).title;
 }
};
