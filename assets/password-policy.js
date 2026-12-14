(() => {
 const rules=[
   ['12 caractères',s=>Array.from(s).length>=12],
   ['1 lettre majuscule (A–Z)',s=>/[A-Z]/.test(s)],
   ['1 lettre minuscule (a–z)',s=>/[a-z]/.test(s)],
   ['1 chiffre (0–9)',s=>/[0-9]/.test(s)],
   ['1 caractère spécial (!@#$%^&*)',s=>/[!@#$%^&*]/.test(s)]
 ];
 document.querySelectorAll('input[name=password][autocomplete=new-password]').forEach((input,i)=>{
   const box=document.createElement('div');
   box.id='passwordRules'+i;
   box.style.cssText='grid-column:1/-1;background:#fff5eb;padding:14px 18px;font:14px/1.6 system-ui;border-radius:12px;color:#242424;margin:8px 0;text-align:left';
   box.innerHTML='<strong>Votre mot de passe doit contenir au moins</strong><ul style="padding-left:18px;margin:6px 0 0"></ul>';
   const items=rules.map(()=>box.lastChild.appendChild(document.createElement('li')));
   input.closest('label').after(box);
   input.setAttribute('aria-describedby',box.id);
   function check(){
    const missing=[];
    rules.forEach(([label,test],i)=>{
     const valid=test(input.value);
     items[i].textContent=(valid?'✓ ':'')+label;
     items[i].style.fontWeight=valid?'700':'400';
     if(!valid)missing.push(label);
    });
    input.setCustomValidity(missing.length?'Il manque '+missing.join(', ')+'.':'');
    return !missing.length;
   }
   input.addEventListener('input',check);
   input.addEventListener('change',check);
   input.form.addEventListener('reset',()=>setTimeout(check));
   input.form.addEventListener('submit',e=>{if(!check()){e.preventDefault();e.stopImmediatePropagation();input.reportValidity()}},true);
   check();
 });
})();
