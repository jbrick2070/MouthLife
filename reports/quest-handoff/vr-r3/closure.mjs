import fs from 'fs'; import path from 'path';
const seen=new Set(); const q=['src/quest/main.ts'];
while(q.length){const f=q.pop(); if(seen.has(f))continue; seen.add(f);
 let s; try{s=fs.readFileSync(f,'utf8')}catch{continue}
 for(const m of s.matchAll(/(?:from|import\()\s*['"](\.[^'"]+)['"]/g)){
  let p=path.normalize(path.join(path.dirname(f),m[1]));
  for(const c of [p+'.ts',p+'/index.ts',p,p.replace(/\.js$/,'.ts')]){ if(fs.existsSync(c)&&fs.statSync(c).isFile()){q.push(c);break;} }
 }}
for(const f of [...seen].sort()){const s=fs.readFileSync(f,'utf8'); if(/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(s)) console.log(f, (s.match(/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/g)||[]).join(','));}
console.log(seen.size);
