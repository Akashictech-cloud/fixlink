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
app.post('/api/register',wrap(async(q,r)=>{const{email,password,name,role}=q.body;
 if(!email||!password||!name||!['client','tech'].includes(role)||password.length<8)return r.status(400).json({error:'Name, email, 8+ char password and role required'});
 if(await O('SELECT 1 FROM users WHERE email=$1',[email.toLowerCase()]))return r.status(409).json({error:'Email already registered'});
 const u=await O('INSERT INTO users(email,pw,name,role,created) VALUES($1,$2,$3,$4,$5) RETURNING *',[email.toLowerCase(),bcrypt.hashSync(password,10),name,role,Date.now()]);r.json({token:sign(u),user:pub(u)})}));
app.post('/api/login',wrap(async(q,r)=>{const u=await O('SELECT * FROM users WHERE email=$1',[(q.body.email||'').toLowerCase()]);
 if(!u||!bcrypt.compareSync(q.body.password||'',u.pw))return r.status(401).json({error:'Invalid credentials'});r.json({token:sign(u),user:pub(u)})}));
app.get('/api/me',auth,(q,r)=>r.json(pub(q.user)));
app.put('/api/profile',auth,need('tech'),wrap(async(q,r)=>{const{head='',rate=25,bio='',skills=[]}=q.body;
 r.json(pub(await O('UPDATE users SET head=$1,rate=$2,bio=$3,skills=$4 WHERE id=$5 RETURNING *',[head,Math.max(5,+rate||25),bio,JSON.stringify(skills.slice(0,20)),q.user.id]))) }));
app.get('/api/techs',wrap(async(q,r)=>{let l=await Q("SELECT id,name,head,rate,bio,skills FROM users WHERE role='tech' ORDER BY rate ASC");const skill=(q.query.skill||'').toLowerCase();if(skill)l=l.filter(t=>t.skills.toLowerCase().includes(skill));r.json(l.map(pub))}));
