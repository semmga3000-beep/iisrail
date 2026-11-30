const http=require('http'),fs=require('fs'),crypto=require('crypto');
const PORT=process.env.PORT||3000;
const OR=(process.env.OPENROUTER_API_KEY||'').trim();
const MODELS={small:'meta-llama/llama-3.2-3b-instruct:free',medium:'openai/gpt-oss-20b:free',large:'openai/gpt-oss-120b:free'};
const DB='data.json';
let db=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{users:{},keys:{}};
const save=()=>fs.writeFileSync(DB,JSON.stringify(db));
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
function addUser(login,pass,role){const s=crypto.randomBytes(8).toString('hex');db.users[login]={salt:s,hash:hash(pass,s),role};save()}
const AL=process.env.ADMIN_LOGIN||'admin',AP=process.env.ADMIN_PASSWORD;
if(AP&&!db.users[AL])addUser(AL,AP,'admin');
const sessions={};
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'*'});r.end(JSON.stringify(o))};
const body=q=>new Promise(ok=>{let d='';q.on('data',c=>d+=c);q.on('end',()=>{try{ok(JSON.parse(d||'{}'))}catch{ok({})}})});
http.createServer(async(q,r)=>{
 if(q.method==='OPTIONS')return send(r,200,{});
 const u=q.url.split('?')[0],m=q.method;
 if(u==='/'){r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return r.end(fs.readFileSync('public/admin.html'))}
 if(u==='/api/login'&&m==='POST'){const b=await body(q),x=db.users[b.login];
  if(!x||hash(b.password||'',x.salt)!==x.hash)return send(r,401,{error:'Неверный логин или пароль'});
  const t=crypto.randomBytes(24).toString('hex');sessions[t]=b.login;return send(r,200,{token:t,role:x.role,login:b.login})}
 if(u.startsWith('/api/')){
  const me=sessions[q.headers['x-token']],usr=me&&db.users[me];
  if(!usr)return send(r,401,{error:'Войдите заново'});
  const admin=usr.role==='admin';
  if(u==='/api/status')return send(r,200,{openrouter:OR?(OR.startsWith('sk-or-')?'ok':'неверный: начинается на '+OR.slice(0,5)):'не задан'});
  if(u==='/api/keys'&&m==='GET'){const o={};for(const[k,v]of Object.entries(db.keys))if(admin||v.owner===me)o[k]=v;return send(r,200,o)}
  if(u==='/api/keys'&&m==='POST'){const b=await body(q),k='sk-'+crypto.randomBytes(20).toString('hex');db.keys[k]={name:b.name||'без имени',owner:me,uses:0};save();return send(r,200,{key:k})}
  if(u.startsWith('/api/keys/')&&m==='DELETE'){const k=u.slice(10);if(db.keys[k]&&(admin||db.keys[k].owner===me)){delete db.keys[k];save()}return send(r,200,{ok:1})}
  if(!admin)return send(r,403,{error:'Только для админа'});
  if(u==='/api/users'&&m==='GET')return send(r,200,Object.entries(db.users).map(([l,v])=>({login:l,role:v.role})));
  if(u==='/api/users'&&m==='POST'){const b=await body(q);if(!b.login||!b.password)return send(r,400,{error:'Нужны логин и пароль'});if(db.users[b.login])return send(r,400,{error:'Такой логин уже есть'});addUser(b.login,b.password,b.role==='admin'?'admin':'user');return send(r,200,{ok:1})}
  if(u.startsWith('/api/users/')&&m==='DELETE'){const l=decodeURIComponent(u.slice(11));if(l===me)return send(r,400,{error:'Нельзя удалить себя'});delete db.users[l];save();return send(r,200,{ok:1})}
 }
 if(u==='/v1/models')return send(r,200,{data:Object.keys(MODELS).map(id=>({id}))});
 if(u==='/v1/chat/completions'&&m==='POST'){
  const k=(q.headers.authorization||'').replace('Bearer ','').trim();
  if(!db.keys[k])return send(r,401,{error:'Неверный ключ сайта'});
  const b=await body(q);b.model=MODELS[b.model]||MODELS.medium;delete b.stream;
  db.keys[k].uses++;save();
  try{const g=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+OR},body:JSON.stringify(b)});return send(r,g.status,await g.json())}
  catch(e){return send(r,500,{error:String(e)})}
 }
 send(r,404,{error:'Нет такого адреса'});
}).listen(PORT,()=>console.log('ok '+PORT+' openrouter key: '+(OR?OR.slice(0,6)+'...':'НЕ ЗАДАН')));
