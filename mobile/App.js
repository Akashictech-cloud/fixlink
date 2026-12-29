import React,{useState,useEffect,useRef} from 'react';
import {View,Text,TextInput,TouchableOpacity,FlatList,ScrollView,StyleSheet,Alert,SafeAreaView,KeyboardAvoidingView,Platform} from 'react-native';
import {API} from './config';
import * as SecureStore from 'expo-secure-store';
import {RTCPeerConnection,RTCView,mediaDevices} from 'react-native-webrtc';
const SKILLS=['Windows','macOS','Linux','Networking','Malware removal','Printers','Email setup','Data recovery','Microsoft 365','Servers','Mobile devices','Cybersecurity'];
let TOKEN=null;
const api=async(p,m='GET',b)=>{const r=await fetch(API+p,{method:m,headers:{'Content-Type':'application/json',...(TOKEN?{Authorization:'Bearer '+TOKEN}:{})},body:b?JSON.stringify(b):undefined});
 const d=await r.json();if(!r.ok)throw new Error(d.error||'Error');return d};
const Btn=({t,onPress,o})=><TouchableOpacity onPress={onPress} style={[s.btn,o&&s.btnO]}><Text style={[s.bt,o&&{color:'#14213d'}]}>{t}</Text></TouchableOpacity>;
function Root(){
 const [user,setUser]=useState(null),[tab,setTab]=useState('a'),[sess,setSess]=useState(null),[gate,setGate]=useState(null);
 useEffect(()=>{SecureStore.getItemAsync('tok').then(async t=>{if(t){TOKEN=t;try{setUser(await api('/api/me'))}catch{}}})},[]);
 const logout=async()=>{TOKEN=null;await SecureStore.deleteItemAsync('tok');setUser(null)};
 if(!user&&gate===null)return <Welcome onGo={setGate}/>;
 if(!user)return <Auth startReg={gate!=='login'} role0={gate==='tech'?'tech':'client'} onDone={async(d)=>{TOKEN=d.token;await SecureStore.setItemAsync('tok',d.token);setUser(d.user)}}/>;
 if(sess)return <Session job={sess} user={user} onExit={()=>setSess(null)}/>;
 const isT=user.role==='tech';
 return <SafeAreaView style={s.f}><View style={s.bar}><Text style={s.h}>🛠 FixLink</Text><Btn t="Log out" o onPress={logout}/></View>
  <View style={s.tabs}>{(isT?[['a','Jobs'],['b','Profile'],['c','Earnings']]:[['a','Jobs'],['b','Find tech'],['c','Billing']]).map(([k,l])=>
   <TouchableOpacity key={k} onPress={()=>setTab(k)} style={[s.tab,tab===k&&s.tabOn]}><Text>{l}</Text></TouchableOpacity>)}</View>
  {tab==='a'&&<Jobs isT={isT} onOpen={setSess}/>}
  {tab==='b'&&(isT?<Profile user={user} onSave={setUser}/>:<Find onHired={()=>setTab('a')}/>)}
  {tab==='c'&&<Invoices/>}</SafeAreaView>}
function Auth({onDone,startReg,role0}){const [role,setRole]=useState(role0),[reg,setReg]=useState(startReg),[name,setName]=useState(''),[email,setEmail]=useState(''),[pw,setPw]=useState('');
 const go=async()=>{try{onDone(reg?await api('/api/register','POST',{name,email,password:pw,role}):await api('/api/login','POST',{email,password:pw}))}catch(e){Alert.alert('Error',e.message)}};
 return <SafeAreaView style={[s.f,{padding:24,justifyContent:'center'}]}><Text style={[s.h,{fontSize:30,marginBottom:16}]}>🛠 FixLink</Text>
  {reg&&<><View style={s.row}><Btn t="I need help" o={role!=='client'} onPress={()=>setRole('client')}/><Btn t="I'm a technician" o={role!=='tech'} onPress={()=>setRole('tech')}/></View>
   <TextInput style={s.in} placeholder="Full name" value={name} onChangeText={setName}/></>}
  <TextInput style={s.in} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail}/>
  <TextInput style={s.in} placeholder="Password (8+)" secureTextEntry value={pw} onChangeText={setPw}/>
  <Btn t={reg?'Create account':'Log in'} onPress={go}/><Btn t={reg?'Have an account? Log in':'New here? Register'} o onPress={()=>setReg(!reg)}/></SafeAreaView>}
function Jobs({isT,onOpen}){const [l,setL]=useState([]),load=()=>api('/api/jobs').then(setL).catch(()=>{});useEffect(()=>{load();const i=setInterval(load,8000);return()=>clearInterval(i)},[]);
 return <FlatList data={l} keyExtractor={j=>String(j.id)} contentContainerStyle={{padding:14}} ListEmptyComponent={<Text style={s.mu}>No jobs yet.</Text>} renderItem={({item:j})=>
  <View style={s.card}><Text style={s.b}>{isT?j.cname:j.tname} · ${j.rate}/hr</Text><Text style={s.mu}>{j.status}{j.code&&!isT?'  ·  Session code '+j.code:''}</Text>
   {j.issue?<Text>{j.issue}</Text>:null}
   {isT&&j.status==='requested'&&<Btn t="Accept" onPress={async()=>{await api(`/api/jobs/${j.id}/accept`,'POST');load()}}/>}
   {['accepted','active'].includes(j.status)&&<Btn t={isT?'Connect to client':'Start session / share screen'} onPress={()=>onOpen(j)}/>}</View>}/>}
function Find({onHired}){const [l,setL]=useState([]),[sk,setSk]=useState(''),[issue,setIssue]=useState('');
 useEffect(()=>{api('/api/techs'+(sk?'?skill='+encodeURIComponent(sk):'')).then(setL)},[sk]);
 return <ScrollView contentContainerStyle={{padding:14}}><ScrollView horizontal showsHorizontalScrollIndicator={false}>{['',...SKILLS].map(k=><TouchableOpacity key={k} onPress={()=>setSk(k)} style={[s.chip,sk===k&&s.tabOn]}><Text>{k||'All'}</Text></TouchableOpacity>)}</ScrollView>
  <TextInput style={s.in} placeholder="Describe your problem" value={issue} onChangeText={setIssue}/>
  {l.map(t=><View key={t.id} style={s.card}><Text style={s.b}>{t.name} · ${t.rate}/hr</Text><Text style={s.mu}>{t.head}</Text><Text>{t.skills.join(' · ')}</Text>
   <Btn t="Hire" onPress={async()=>{try{await api('/api/jobs','POST',{techId:t.id,issue});Alert.alert('Request sent');onHired()}catch(e){Alert.alert('Error',e.message)}}}/></View>)}</ScrollView>}
function Profile({user,onSave}){const [h,setH]=useState(user.head),[r,setR]=useState(String(user.rate)),[b,setB]=useState(user.bio),[sk,setSk]=useState(user.skills);
 return <ScrollView contentContainerStyle={{padding:14}}><TextInput style={s.in} placeholder="Headline" value={h} onChangeText={setH}/><TextInput style={s.in} placeholder="Hourly rate USD" keyboardType="numeric" value={r} onChangeText={setR}/>
  <TextInput style={[s.in,{height:80}]} multiline placeholder="About you" value={b} onChangeText={setB}/>
  <View style={{flexDirection:'row',flexWrap:'wrap'}}>{SKILLS.map(k=><TouchableOpacity key={k} onPress={()=>setSk(sk.includes(k)?sk.filter(x=>x!==k):[...sk,k])} style={[s.chip,sk.includes(k)&&s.tabOn]}><Text>{k}</Text></TouchableOpacity>)}</View>
  <Btn t="Save profile" onPress={async()=>{onSave(await api('/api/profile','PUT',{head:h,rate:+r,bio:b,skills:sk}));Alert.alert('Saved')}}/></ScrollView>}
function Invoices(){const [l,setL]=useState([]);useEffect(()=>{api('/api/invoices').then(setL)},[]);
 return <FlatList data={l} keyExtractor={i=>String(i.id)} contentContainerStyle={{padding:14}} ListEmptyComponent={<Text style={s.mu}>No invoices yet.</Text>} renderItem={({item:i})=><View style={s.card}><Text style={s.b}>${i.total} · {i.mins} min</Text><Text style={s.mu}>{new Date(i.created).toLocaleDateString()} · {i.status} · your net ${i.net}</Text></View>}/>}
// Screen share (client) / viewer (technician) over WebRTC with the backend /ws signaling
function Session({job,user,onExit}){const isT=user.role==='tech',[st,setSt]=useState('Ready'),[sec,setSec]=useState(0),[url,setUrl]=useState(null),pc=useRef(null),ws=useRef(null),stream=useRef(null),t0=useRef(null);
 useEffect(()=>{const i=setInterval(()=>t0.current&&setSec(Math.floor((Date.now()-t0.current)/1000)),1000);return()=>{clearInterval(i);stop()}},[]);
 function stop(){stream.current&&stream.current.getTracks().forEach(t=>t.stop());pc.current&&pc.current.close();ws.current&&ws.current.close()}
 const connect=async()=>{try{const j=await api(`/api/jobs/${job.id}/start`,'POST');t0.current=j.started;
  const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});pc.current=p;
  const w=new WebSocket(API.replace('http','ws')+`/ws?token=${TOKEN}&code=${job.code}`);ws.current=w;
  p.onicecandidate=e=>e.candidate&&w.send(JSON.stringify({type:'ice',c:e.candidate}));
  if(isT)p.ontrack=e=>{setUrl(e.streams[0].toURL());setSt('Viewing client screen')};
  else{stream.current=await mediaDevices.getDisplayMedia();stream.current.getTracks().forEach(t=>p.addTrack(t,stream.current))}
  w.onopen=()=>setSt('Waiting for the other side…');
  w.onmessage=async e=>{const m=JSON.parse(e.data);
   if(m.type==='peer'&&!isT){const o=await p.createOffer();await p.setLocalDescription(o);w.send(JSON.stringify({type:'offer',sdp:o}));setSt('Sharing your screen')}
   else if(m.type==='offer'&&isT){await p.setRemoteDescription(m.sdp);const a=await p.createAnswer();await p.setLocalDescription(a);w.send(JSON.stringify({type:'answer',sdp:a}))}
   else if(m.type==='answer')p.setRemoteDescription(m.sdp);else if(m.type==='ice')p.addIceCandidate(m.c)}}catch(e){Alert.alert('Error',e.message)}};
 const end=async()=>{stop();try{const i=await api(`/api/jobs/${job.id}/end`,'POST');Alert.alert('Session ended',`${i.mins} min · $${i.total}`)}catch{}onExit()};
 const f=n=>String(n).padStart(2,'0');
 return <SafeAreaView style={[s.f,{padding:16}]}><Text style={s.h}>Live session</Text><Text style={s.mu}>Code {job.code} · ${job.rate}/hr</Text>
  <Text style={s.timer}>{f(Math.floor(sec/3600))}:{f(Math.floor(sec/60)%60)}:{f(sec%60)}</Text><Text>${(Math.ceil(sec/60)*job.rate/60).toFixed(2)} so far · {st}</Text>
  {url&&<RTCView streamURL={url} style={{flex:1,backgroundColor:'#000',marginVertical:10}} objectFit="contain"/>}
  {!t0.current&&<Btn t={isT?'Connect':'Start & share screen'} onPress={connect}/>}{t0.current&&<Btn t="End session & bill" onPress={end}/>}<Btn t="Back" o onPress={()=>{stop();onExit()}}/></SafeAreaView>}
const s=StyleSheet.create({fab:{position:'absolute',right:16,bottom:28,width:56,height:56,borderRadius:28,backgroundColor:'#0a7d5a',alignItems:'center',justifyContent:'center',elevation:6},
 pill:{color:'#fff',backgroundColor:'#ffffff22',alignSelf:'flex-start',paddingHorizontal:12,paddingVertical:4,borderRadius:16,overflow:'hidden',marginBottom:14},hT:{color:'#fff',fontSize:32,fontWeight:'800',lineHeight:38,marginBottom:12},hP:{color:'#dfeee8',fontSize:16,marginBottom:20},
 feat:{backgroundColor:'#ffffff14',borderRadius:12,padding:14,marginTop:10},fa:{color:'#fff',fontWeight:'700',fontSize:16},fb:{color:'#cfe3db',marginTop:2},
 chat:{position:'absolute',top:0,bottom:0,left:0,right:0,backgroundColor:'#f7f8fa'},cbar:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',padding:14,backgroundColor:'#0a7d5a'},
 bub:{maxWidth:'85%',padding:10,borderRadius:12,marginVertical:4},bubB:{backgroundColor:'#e4f5ee',alignSelf:'flex-start'},bubU:{backgroundColor:'#0a7d5a',alignSelf:'flex-end'},f:{flex:1,backgroundColor:'#f7f8fa'},bar:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',padding:14},h:{fontSize:20,fontWeight:'800',color:'#0a7d5a'},
 tabs:{flexDirection:'row',paddingHorizontal:10},tab:{padding:10,borderBottomWidth:3,borderColor:'transparent'},tabOn:{borderColor:'#0a7d5a',backgroundColor:'#e4f5ee'},
 btn:{backgroundColor:'#0a7d5a',padding:12,borderRadius:8,marginVertical:5,alignItems:'center'},btnO:{backgroundColor:'#fff',borderWidth:1,borderColor:'#ccd'},bt:{color:'#fff',fontWeight:'700'},
 in:{backgroundColor:'#fff',borderWidth:1,borderColor:'#dde',borderRadius:8,padding:10,marginVertical:5},card:{backgroundColor:'#fff',borderRadius:12,padding:14,marginBottom:10,borderWidth:1,borderColor:'#e3e6ec'},
 b:{fontWeight:'700',fontSize:16},mu:{color:'#5b6578',marginVertical:4},row:{flexDirection:'row',gap:8},chip:{padding:8,borderRadius:20,borderWidth:1,borderColor:'#dde',margin:3,backgroundColor:'#fff'},timer:{fontSize:44,fontWeight:'800',color:'#0a7d5a',marginTop:10}});

function Welcome({onGo}){return <ScrollView style={{backgroundColor:'#0b3d2e'}} contentContainerStyle={{padding:24,paddingTop:70,paddingBottom:100}}>
 <Text style={s.pill}>⚡ Technicians online now</Text><Text style={s.hT}>Computer trouble? Get an expert connected in minutes.</Text>
 <Text style={s.hP}>Hire vetted IT technicians by the hour. They securely connect to your device, fix it, and you pay only for the minutes used.</Text>
 <Btn t="Get help now" onPress={()=>onGo('client')}/><Btn t="Join as a technician" o onPress={()=>onGo('tech')}/><Btn t="I already have an account" o onPress={()=>onGo('login')}/>
 {[['Pay per minute','Billed only while the session runs'],['Skill-matched experts','Windows, macOS, Linux, networks and more'],['You stay in control','Share with a code, end any time']].map(([x,y])=><View key={x} style={s.feat}><Text style={s.fa}>{x}</Text><Text style={s.fb}>{y}</Text></View>)}
 <Text style={[s.fb,{marginTop:16}]}>Technicians keep 90% of every completed session.</Text></ScrollView>}
function Chat({onClose}){const [m,setM]=useState([{role:'assistant',content:'Hi, I’m FixBot. Describe your problem and I’ll suggest quick fixes or help you find a technician.'}]),[t,setT]=useState(''),[busy,setBusy]=useState(false);
 const send=async()=>{const q=t.trim();if(!q||busy)return;const n=[...m,{role:'user',content:q}];setM(n);setT('');setBusy(true);
  try{const d=await api('/api/chat','POST',{messages:n.slice(1)});setM([...n,{role:'assistant',content:d.reply}])}catch(e){setM([...n,{role:'assistant',content:'Sorry, I couldn’t reach the assistant: '+e.message}])}setBusy(false)};
 return <KeyboardAvoidingView style={s.chat} behavior={Platform.OS==='ios'?'padding':undefined}><SafeAreaView style={{flex:1}}><View style={s.cbar}><Text style={[s.bt,{fontSize:16}]}>🤖 FixBot · AI assistant</Text><TouchableOpacity onPress={onClose}><Text style={s.bt}>Close</Text></TouchableOpacity></View>
  <FlatList data={m} keyExtractor={(_,i)=>String(i)} contentContainerStyle={{padding:12}} renderItem={({item})=><View style={[s.bub,item.role==='user'?s.bubU:s.bubB]}><Text style={item.role==='user'&&{color:'#fff'}}>{item.content}</Text></View>} ListFooterComponent={busy?<Text style={s.mu}>FixBot is typing…</Text>:null}/>
  <View style={[s.row,{padding:10}]}><TextInput style={[s.in,{flex:1}]} placeholder="Describe your issue" value={t} onChangeText={setT} onSubmitEditing={send}/><Btn t="Send" onPress={send}/></View>
  <Text style={[s.mu,{textAlign:'center',fontSize:11,paddingBottom:6}]}>AI can make mistakes. Never share passwords.</Text></SafeAreaView></KeyboardAvoidingView>}
export default function App(){const [chat,setChat]=useState(false);
 return <View style={{flex:1}}><Root/>{chat?<Chat onClose={()=>setChat(false)}/>:<TouchableOpacity style={s.fab} onPress={()=>setChat(true)}><Text style={{fontSize:26}}>💬</Text></TouchableOpacity>}</View>}
