const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const journal=require('../assets/journal.js');
const article={slug:'essai',title:'Un test </script><script>1</script>',category:'Achat',
 description:'Prix & photos',body:'## Sous-titre\nTexte <img onerror=alert(1)>',
 photos:[{file:'12345678-1234-1234-1234-123456789012.webp',alt:'Une "photo"'}],
 published_at:'2026-12-27T00:00:00Z'};
const card=journal([article],null,new Set());
assert.match(card.html,/journal\/\?article=essai/);
const edition=journal(Array.from({length:7},(_,i)=>({...article,slug:'a-'+i,title:'Article '+i,front_slot:i===6?1:i===0?4:null}))).html;
assert.match(edition,/<\/aside><a class="jr-card" href="\/conseils\/a-6.html"/);
assert.deepEqual([...edition.matchAll(/href="\/conseils\/a-(\d).html"/g)].map(x=>x[1]),['1','2','0','3','6','4','5']);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'journal-'));
try{
 fs.mkdirSync(path.join(dir,'conseils'));fs.mkdirSync(path.join(dir,'journal'));
 fs.copyFileSync('journal/index.html',path.join(dir,'journal/index.html'));
 const render=rows=>execFileSync(process.execPath,[path.resolve('scripts/journal.cjs')],{input:JSON.stringify(rows),cwd:dir});
 const page=()=>fs.readFileSync(path.join(dir,'conseils/essai.html'),'utf8');
 render([article]);
 const topic=k=>fs.readFileSync(path.join(dir,'journal',k,'index.html'),'utf8');
 assert.doesNotMatch(topic('achat'),/content="noindex/);
 assert.match(topic('budget'),/content="noindex/);
 assert.match(page(),/<h2>Sous-titre<\/h2>/);
 assert.doesNotMatch(page(),/<script>1|<img onerror/);
 assert.match(page(),/alt="Une &quot;photo&quot;"/);
 assert.equal(JSON.parse(page().match(/application\/ld\+json">(.*?)<\/script>/)[1]).headline,article.title);
 render([{...article,title:'Titre révisé'}]);
 assert.match(page(),/<h1>Titre révisé<\/h1>/);
 render([]);
 assert.match(topic('achat'),/content="noindex/);
 assert.match(page(),/noindex,follow/);
 assert.doesNotMatch(page(),/Titre révisé/);
 assert.doesNotMatch(fs.readFileSync(path.join(dir,'journal/index.html'),'utf8'),/essai.html/);
}finally{fs.rmSync(dir,{recursive:true,force:true})}
