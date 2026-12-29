const express=require('express'),cors=require('cors'),path=require('path'),http=require('http');
const {Pool,types}=require('pg'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),{WebSocketServer}=require('ws');
types.setTypeParser(20,v=>parseInt(v,10)); // BIGINT -> number
const SECRET=process.env.JWT_SECRET||'dev-secret',FEE=+(process.env.PLATFORM_FEE||0.1),ADMIN=(process.env.ADMIN_EMAIL||'').toLowerCase();
if(process.env.NODE_ENV==='production'&&!process.env.JWT_SECRET){console.error('JWT_SECRET is required in production');process.exit(1)}
const stripe=process.env.STRIPE_SECRET_KEY?require('stripe')(process.env.STRIPE_SECRET_KEY):null;
const url=process.env.DATABASE_URL||'postgres://localhost:5432/fixlink';
const pool=new Pool({connectionString:url,ssl:/localhost|127\.0\.0\.1/.test(url)?false:{rejectUnauthorized:false}});
const Q=(t,p)=>pool.query(t,p).then(r=>r.rows),O=(t,p)=>Q(t,p).then(r=>r[0]);
const SCHEMA=`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY,email TEXT UNIQUE NOT NULL,pw TEXT NOT NULL,name TEXT,role TEXT,head TEXT DEFAULT '',rate DOUBLE PRECISION DEFAULT 25,bio TEXT DEFAULT '',skills TEXT DEFAULT '[]',stripe_customer TEXT,created BIGINT);
CREATE TABLE IF NOT EXISTS jobs(id SERIAL PRIMARY KEY,cid INT,tid INT,code TEXT,status TEXT,rate DOUBLE PRECISION,issue TEXT,promo TEXT,started BIGINT,ended BIGINT,created BIGINT);
CREATE TABLE IF NOT EXISTS invoices(id SERIAL PRIMARY KEY,job_id INT,cid INT,tid INT,mins INT,subtotal DOUBLE PRECISION,discount DOUBLE PRECISION,total DOUBLE PRECISION,fee DOUBLE PRECISION,net DOUBLE PRECISION,status TEXT,created BIGINT);
CREATE TABLE IF NOT EXISTS campaigns(id SERIAL PRIMARY KEY,name TEXT,channel TEXT,sent INT DEFAULT 0,clicks INT DEFAULT 0,signups INT DEFAULT 0,created BIGINT);
CREATE TABLE IF NOT EXISTS promos(id SERIAL PRIMARY KEY,code TEXT UNIQUE,pct INT,used INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS subs(email TEXT UNIQUE,created BIGINT);`;
const app=express();app.set('trust proxy',1);app.use(cors(),express.json());app.use(express.static(path.join(__dirname,'public')));
const wrap=f=>(q,r,n)=>Promise.resolve(f(q,r,n)).catch(e=>{console.error(e);r.status(500).json({error:'Server error'})});
const pub=u=>u&&({id:u.id,name:u.name,role:u.role,head:u.head,rate:u.rate,bio:u.bio,skills:JSON.parse(u.skills||'[]'),email:u.email,admin:u.email===ADMIN});
const sign=u=>jwt.sign({id:u.id},SECRET,{expiresIn:'30d'});
const auth=async(q,r,n)=>{try{const t=(q.headers.authorization||'').replace('Bearer ','');q.user=await O('SELECT * FROM users WHERE id=$1',[jwt.verify(t,SECRET).id]);if(!q.user)throw 0;n()}catch{r.status(401).json({error:'Unauthorized'})}};
const need=role=>(q,r,n)=>q.user.role===role||(role==='admin'&&ADMIN&&q.user.email===ADMIN)?n():r.status(403).json({error:'Forbidden'});
app.get('/health',(q,r)=>r.json({ok:true}));
// ---- auth
app.post('/api/register',wrap(async(q,r)=>{const{email,password,name,role}=q.body;
 if(!email||!password||!name||!['client','tech'].includes(role)||password.length<8)return r.status(400).json({error:'Name, email, 8+ char password and role required'});
 if(await O('SELECT 1 FROM users WHERE email=$1',[email.toLowerCase()]))return r.status(409).json({error:'Email already registered'});
 const u=await O('INSERT INTO users(email,pw,name,role,created) VALUES($1,$2,$3,$4,$5) RETURNING *',[email.toLowerCase(),bcrypt.hashSync(password,10),name,role,Date.now()]);r.json({token:sign(u),user:pub(u)})}));
app.post('/api/login',wrap(async(q,r)=>{const u=await O('SELECT * FROM users WHERE email=$1',[(q.body.email||'').toLowerCase()]);
 if(!u||!bcrypt.compareSync(q.body.password||'',u.pw))return r.status(401).json({error:'Invalid credentials'});r.json({token:sign(u),user:pub(u)})}));
app.get('/api/me',auth,(q,r)=>r.json(pub(q.user)));
app.put('/api/profile',auth,need('tech'),wrap(async(q,r)=>{const{head='',rate=25,bio='',skills=[]}=q.body;
 r.json(pub(await O('UPDATE users SET head=$1,rate=$2,bio=$3,skills=$4 WHERE id=$5 RETURNING *',[head,Math.max(5,+rate||25),bio,JSON.stringify(skills.slice(0,20)),q.user.id])))}));
app.get('/api/techs',wrap(async(q,r)=>{let l=(await Q("SELECT * FROM users WHERE role='tech' AND head<>''")).map(pub);
 if(q.query.skill)l=l.filter(t=>t.skills.includes(q.query.skill));r.json(l)}));
// ---- jobs
app.post('/api/jobs',auth,need('client'),wrap(async(q,r)=>{const t=await O("SELECT * FROM users WHERE id=$1 AND role='tech'",[+q.body.techId||0]);if(!t)return r.status(404).json({error:'Technician not found'});
 const code=String(Math.floor(100000+Math.random()*900000));
 r.json(await O('INSERT INTO jobs(cid,tid,code,status,rate,issue,promo,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[q.user.id,t.id,code,'requested',t.rate,q.body.issue||'',q.body.promo||null,Date.now()]))}));
app.get('/api/jobs',auth,wrap(async(q,r)=>{const col=q.user.role==='tech'?'tid':'cid';
 r.json((await Q(`SELECT j.*,c.name cname,t.name tname FROM jobs j JOIN users c ON c.id=j.cid JOIN users t ON t.id=j.tid WHERE j.${col}=$1 ORDER BY j.id DESC`,[q.user.id])).map(j=>q.user.role==='tech'?{...j,code:j.status==='requested'?null:j.code}:j))}));
const myJob=q=>O('SELECT * FROM jobs WHERE id=$1 AND (cid=$2 OR tid=$2)',[+q.params.id||0,q.user.id]);
app.post('/api/jobs/:id/accept',auth,need('tech'),wrap(async(q,r)=>{const j=await myJob(q);if(!j||j.status!=='requested')return r.status(400).json({error:'Not available'});await Q("UPDATE jobs SET status='accepted' WHERE id=$1",[j.id]);r.json({ok:true,code:j.code})}));
app.post('/api/jobs/:id/start',auth,wrap(async(q,r)=>{const j=await myJob(q);if(!j||!['accepted','active'].includes(j.status))return r.status(400).json({error:'Job not ready'});
 if(!j.started)await Q("UPDATE jobs SET status='active',started=$1 WHERE id=$2",[Date.now(),j.id]);r.json(await O('SELECT * FROM jobs WHERE id=$1',[j.id]))}));
app.post('/api/jobs/:id/end',auth,wrap(async(q,r)=>{const j=await myJob(q);if(!j||j.status!=='active')return r.status(400).json({error:'No active session'});
 const done=await O("UPDATE jobs SET status='done',ended=$1 WHERE id=$2 AND status='active' RETURNING *",[Date.now(),j.id]);if(!done)return r.status(409).json({error:'Already ended'});
 const end=done.ended,mins=Math.max(1,Math.ceil((end-j.started)/60000)),sub=+(mins*j.rate/60).toFixed(2);
 const p=j.promo&&await O('SELECT * FROM promos WHERE code=$1',[j.promo.toUpperCase()]),disc=p?+(sub*p.pct/100).toFixed(2):0,total=+(sub-disc).toFixed(2),fee=+(total*FEE).toFixed(2);
 let status='unpaid';
 if(stripe){const c=(await O('SELECT stripe_customer FROM users WHERE id=$1',[j.cid])).stripe_customer;
  if(c){try{const pm=(await stripe.paymentMethods.list({customer:c,type:'card'})).data[0];
   await stripe.paymentIntents.create({amount:Math.round(total*100),currency:'usd',customer:c,payment_method:pm.id,off_session:true,confirm:true});status='paid'}catch(e){status='failed'}}}
 if(p)await Q('UPDATE promos SET used=used+1 WHERE id=$1',[p.id]);
 r.json(await O('INSERT INTO invoices(job_id,cid,tid,mins,subtotal,discount,total,fee,net,status,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',[j.id,j.cid,j.tid,mins,sub,disc,total,fee,+(total-fee).toFixed(2),status,end]))}));
app.get('/api/invoices',auth,wrap(async(q,r)=>r.json(await Q(`SELECT * FROM invoices WHERE ${q.user.role==='tech'?'tid':'cid'}=$1 ORDER BY id DESC`,[q.user.id]))));
// ---- billing (card on file via Stripe SetupIntent)
app.post('/api/billing/setup',auth,need('client'),wrap(async(q,r)=>{if(!stripe)return r.status(501).json({error:'Stripe not configured'});
 let c=q.user.stripe_customer;if(!c){c=(await stripe.customers.create({email:q.user.email,name:q.user.name})).id;await Q('UPDATE users SET stripe_customer=$1 WHERE id=$2',[c,q.user.id])}
 r.json({clientSecret:(await stripe.setupIntents.create({customer:c,usage:'off_session'})).client_secret})}));
// ---- marketing
app.post('/api/subscribe',wrap(async(q,r)=>{const e=(q.body.email||'').toLowerCase().trim();if(e)await Q('INSERT INTO subs VALUES($1,$2) ON CONFLICT DO NOTHING',[e,Date.now()]);r.json({ok:true})}));
app.post('/api/promos/validate',wrap(async(q,r)=>{const p=await O('SELECT code,pct FROM promos WHERE code=$1',[(q.body.code||'').toUpperCase()]);p?r.json(p):r.status(404).json({error:'Invalid code'})}));
const adm=[auth,need('admin')];
app.get('/api/marketing',adm,wrap(async(q,r)=>r.json({campaigns:await Q('SELECT * FROM campaigns ORDER BY id DESC'),promos:await Q('SELECT * FROM promos'),subscribers:(await Q('SELECT email FROM subs')).map(s=>s.email)})));
app.post('/api/marketing/campaigns',adm,wrap(async(q,r)=>{await Q('INSERT INTO campaigns(name,channel,created) VALUES($1,$2,$3)',[q.body.name,q.body.channel||'Email',Date.now()]);r.json({ok:true})}));
app.post('/api/marketing/promos',adm,wrap(async(q,r)=>{await Q('INSERT INTO promos(code,pct) VALUES($1,$2) ON CONFLICT DO NOTHING',[q.body.code.toUpperCase(),Math.min(90,+q.body.pct)]);r.json({ok:true})}));
// ---- FixBot AI chat (key stays on the server)
const SYS="You are FixBot, the friendly AI assistant for FixLink, a marketplace where clients hire vetted remote IT technicians by the hour. Give short, safe, step-by-step troubleshooting tips for computer, network, printer, email and phone problems, and recommend hiring a technician when the problem is complex or risky. How it works: clients register, hire a technician, install the FixLink app on the device (or use Chrome Remote Desktop), share a 6-digit session code, and pay per minute at the technician's hourly rate. Technicians keep "+Math.round((1-FEE)*100)+"%. Never ask for passwords or payment details. Keep answers under 120 words.";
const rl=new Map();
app.post('/api/chat',wrap(async(q,r)=>{const now=Date.now(),a=(rl.get(q.ip)||[]).filter(t=>now-t<60000);if(a.length>=10)return r.status(429).json({error:'Too many messages, try again in a minute'});a.push(now);rl.set(q.ip,a);
 const msgs=(q.body.messages||[]).slice(-10).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content).slice(0,1000)}));
 while(msgs.length&&msgs[0].role!=='user')msgs.shift();
 if(!msgs.length||msgs[msgs.length-1].role!=='user')return r.status(400).json({error:'Bad request'});
 if(!process.env.ANTHROPIC_API_KEY)return r.json({reply:'The AI assistant is not switched on yet. You can still browse technicians and hire an expert by the hour.'});
 const x=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':process.env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01'},body:JSON.stringify({model:process.env.CHAT_MODEL||'claude-sonnet-5-5',max_tokens:400,system:SYS,messages:msgs})});
 const d=await x.json();if(!x.ok)throw new Error((d.error&&d.error.message)||'AI error');r.json({reply:d.content.map(c=>c.text||'').join('')})}));
// ---- WebRTC signaling: wss://host/ws?token=JWT&code=SESSIONCODE
const server=http.createServer(app),wss=new WebSocketServer({server,path:'/ws'}),rooms=new Map();
wss.on('connection',(ws,req)=>{const pending=[];let room=null;ws.on('message',m=>room?relay(m):pending.push(m));const relay=m=>room.forEach(p=>p!==ws&&p.readyState===1&&p.send(m.toString()));
 ws.on('close',()=>{if(!room)return;room.delete(ws);room.forEach(p=>p.send(JSON.stringify({type:'bye'})));if(!room.size)for(const[k,v]of rooms)if(v===room)rooms.delete(k)});
 (async()=>{try{const u=new URL(req.url,'http://x'),id=jwt.verify(u.searchParams.get('token'),SECRET).id,code=u.searchParams.get('code');
  const j=await O("SELECT 1 FROM jobs WHERE code=$1 AND (cid=$2 OR tid=$2) AND status IN ('accepted','active')",[code,id]);if(!j)return ws.close(4003,'denied');
  room=rooms.get(code)||new Set();rooms.set(code,room);room.forEach(p=>p.send(JSON.stringify({type:'peer'})));room.add(ws);pending.splice(0).forEach(relay)}catch{ws.close(4001,'auth')}})()});
pool.query(SCHEMA).then(()=>server.listen(process.env.PORT||3000,()=>console.log('FixLink API on :'+(process.env.PORT||3000)))).catch(e=>{console.error('Database error:',e.message);process.exit(1)});
