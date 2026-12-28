document.addEventListener('DOMContentLoaded',async()=>{
 const {place,cp}=document.body.dataset;
 if(!new URLSearchParams(location.search).has('lieu')){
  try{await loadCommunes()}catch{return}
  const city=resolveCity(place,cp);
  if(city){document.querySelector('#sortSelect').value='nearest';setOrigin(city,'30')}
 }
 await window.placeLocaleReady;
 const list=document.querySelector('[data-needs]');
 if(list&&Array.isArray(window.placeLocaleListings)){
  const live=new Set(window.placeLocaleListings.filter(a=>a.wanted).map(a=>a.id));
  for(const a of list.querySelectorAll('a'))if(!live.has(a.pathname.slice(-37,-1)))a.remove();
  if(!list.querySelector('a'))list.previousElementSibling.hidden=true
 }
});
