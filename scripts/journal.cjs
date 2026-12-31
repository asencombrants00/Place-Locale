const fs=require('node:fs');
const journal=require('../assets/journal.js');
const template=fs.readFileSync('journal/index.html','utf8');
const rows=JSON.parse(fs.readFileSync(0,'utf8'));
const valid=s=>/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s);
if(!Array.isArray(rows)||rows.some(r=>!valid(r.slug)))throw Error('Journal invalide');
for(const entry of journal.plGuides)if(!rows.some(r=>r.slug===entry.slug))rows.push(entry);
const known=rows.map(r=>r.slug);
const prior=fs.readdirSync('conseils').filter(f=>f.endsWith('.html')).map(f=>f.slice(0,-5)).filter(valid);
for(const slug of new Set(['',...known,...prior]))render(slug,'');
for(const [topic] of journal.topics)render('',topic);
function render(slug,topic){
  const result=journal(rows,slug,null,topic);
  const html=template.replace(/<head>.*?<meta charset="utf-8">/s,()=>'<head><base href="/">'+result.head+'<meta charset="utf-8">')
    .replace(/<main .*?<\/main>/s,()=>'<main id="jr" data-topic="'+topic+'" data-slug="'+slug+'" data-known="'+known.join(',')+'">'+result.html+'</main>');
  if(!html.includes('id="jr"')||!html.includes(result.head))throw Error('Gabarit du journal incompatible');
  if(topic)fs.mkdirSync('journal/'+topic,{recursive:true});
  fs.writeFileSync(topic?'journal/'+topic+'/index.html':slug?'conseils/'+slug+'.html':'journal/index.html',html);
}


process.stdout.write(JSON.stringify(known));
