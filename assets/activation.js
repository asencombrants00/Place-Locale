(()=>{
 const token=location.hash.slice(1);
 history.replaceState(null,'',location.pathname);
 const form=document.querySelector('#activation'),msg=document.querySelector('#msg'),button=form.querySelector('button');
 if(!/^[a-f0-9-]{72}$/.test(token))return;
 msg.textContent='';form.hidden=false;
 form.onsubmit=async e=>{
  e.preventDefault();
  const password=form.elements.password.value;
  if(button.disabled||!form.elements.accept.checked)return;
  if(password!==form.elements.repeat.value){msg.textContent='Les mots de passe ne correspondent pas.';return}
  if(!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%^&*]/.test(password)||new TextEncoder().encode(password).length>72){msg.textContent='Vérifiez les caractères demandés et la longueur du mot de passe.';return}
  button.disabled=true;msg.textContent='Vérification en cours…';
  try{
   const r=await fetch('https://mrxcbtighrkgbcuyyrof.supabase.co/functions/v1/profile-activation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'activate',token,password,accepted:true})});
   if(!r.ok||!(await r.json()).ok)throw Error();
   msg.textContent='Votre compte est activé. Connectez-vous avec votre adresse e-mail.';
  }catch{msg.textContent='Activation non confirmée. Le lien peut avoir expiré ou avoir déjà été utilisé. Contactez Place Local si vous ne pouvez pas vous connecter.'}
  form.reset();form.hidden=true;
 };
})();
