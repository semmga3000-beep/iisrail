const http=require('http'),fs=require('fs'),crypto=require('crypto');
const PORT=process.env.PORT||3000,ADMIN=process.env.ADMIN_PASSWORD,GROQ=process.env.OPENROUTER_API_KEY;
const MODELS={small:'meta-llama/llama-3.2-3b-instruct:free',medium:'openai/gpt-oss-20b:free',large:'openai/gpt-oss-120b:free'};
const DB='keys.json';
let keys=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{};
const save=()=>fs.writeFileSync(DB,JSON.stringify(keys));
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'});r.end(JSON.stringify(o))};
const body=q=>new Promise(ok=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{try{ok(JSON.parse(d||'{}'))}catch{ok({})}})});
http.createServer(async(q,r)=>{
 if(q.method==='OPTIONS')return send(r,200,{});
 const u=q.url.split('?')[0];
 if(u==='/'||u==='/admin'){r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return r.end(fs.readFileSync('public/admin.html'))}
 if(u.startsWith('/admin/')){
  if(!ADMIN||q.headers['x-admin']!==ADMIN)return send(r,401,{error:'Неверный пароль'});
  if(u==='/admin/keys'&&q.method==='GET')return send(r,200,keys);
  if(u==='/admin/keys'&&q.method==='POST'){const b=await body(q);const k='sk-'+crypto.randomBytes(20).toString('hex');keys[k]={name:b.name||'без имени',created:Date.now(),uses:0};save();return send(r,200,{key:k})}
  if(u.startsWith('/admin/keys/')&&q.method==='DELETE'){delete keys[u.slice(12)];save();return send(r,200,{ok:true})}
 }
 if(u==='/v1/models')return send(r,200,{data:Object.keys(MODELS).map(id=>({id}))});
 if(u==='/v1/chat/completions'&&q.method==='POST'){
  const k=(q.headers.authorization||'').replace('Bearer ','');
  if(!keys[k])return send(r,401,{error:'Неверный ключ'});
  const b=await body(q);b.model=MODELS[b.model]||MODELS.medium;delete b.stream;
  keys[k].uses++;save();
  try{const g=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+GROQ},body:JSON.stringify(b)});return send(r,g.status,await g.json())}
  catch(e){return send(r,500,{error:String(e)})}
 }
 send(r,404,{error:'Нет такого адреса'});
}).listen(PORT,()=>console.log('ok '+PORT));
