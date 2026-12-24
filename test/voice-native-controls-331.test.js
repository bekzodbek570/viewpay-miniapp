import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import sharp from 'sharp';
import {createWebSessions} from '../api/_lib/web-session.js';
import {createVoiceRooms} from '../api/_lib/voice-rooms.js';
import {createVoiceAvatar} from '../api/_lib/voice-avatar.js';

test('real native login -> HTTP session middleware -> voice reactions, hand, avatar and stage controls', async t=>{
 const records=new Map();
 const store={get:async k=>records.get(k)||null,put:async(k,v,replace=false)=>{if(!replace&&records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const uid=x=>'vibe_'+x.repeat(32);
 const firebase={config:()=>({}),identity:async token=>({fixture:token}),resolve:async identity=>({id:uid(identity.fixture),first_name:'Fixture'})};
 const auth=createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase});
 const raw='data:image/jpeg;base64,'+(await sharp({create:{width:64,height:64,channels:3,background:'#334455'}}).jpeg().toBuffer()).toString('base64');
 records.set('members/'+uid('a'),{photo_url:raw});
 let now=Date.now();
 const voice=createVoiceRooms({verifyInitData:()=>null,now:()=>now,avatarFor:createVoiceAvatar(async()=>({store}))});
 const app=express();app.use(express.json({limit:'16kb'}));app.post('/api/voice',auth.middleware,voice.handle);
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');server.on('upgrade',(req,socket,head)=>voice.upgrade(req,socket,head));
 const sockets=[];t.after(()=>{sockets.forEach(s=>s.terminate());voice.close();auth.close();server.close();});
 const authReq=(action,body,headers={},path='/api/site/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const authRes=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 async function login(id){
  const l=await auth.handle(authReq('auth-firebase',{idToken:id},{origin:'https://vibego.uz'}),authRes());assert.equal(l.code,200);assert.equal(l.value.account.initDataUnsafe.user.id,uid(id));
  const pair=await auth.handle(authReq('native-pair',{key:l.value.account.initData},{origin:'https://vibego.uz',cookie:l.cookie.split(';')[0]}),authRes());assert.equal(pair.code,200);
  const n=await auth.nativeHandle(authReq('login',{code:pair.value.code},{},'/api/native/login'),authRes());assert.equal(n.code,200);return n.value.token;
 }
 const A=await login('a'),B=await login('b');
 const post=async(token,body,headers={})=>{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/voice',{method:'POST',headers:{Host:'vibego.uz','Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}};
 const a=(await post(A,{action:'join',room:'uz'})).body,b=(await post(B,{action:'join',room:'uz'})).body;
 const req=(p,action,data={})=>({room:p.room.id,peer:p.peer,action,...data});
 async function connect(token,p){const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/api/voice-stream',{headers:{authorization:'Bearer '+token}});sockets.push(ws);await once(ws,'open');const ready=once(ws,'message');ws.send(JSON.stringify({room:p.room.id,ticket:p.ticket}));assert.equal((await ready)[0].toString(),'ready');return ws;}
 const w=await connect(A,a);await connect(B,b);
 const member=async(token,p,peer,mode=1)=>(await post(token,req(p,'sync',{voiceUi:mode}))).body.members.find(m=>m.peer===peer);
 const ack=await post(A,req(a,'reaction',{emoji:'🔥',voiceUi:1}));assert.equal(ack.status,200,'native middleware must admit reaction');assert.equal(ack.body.ok,true);assert.equal(ack.body.reaction.emoji,'🔥');assert.ok(ack.body.reaction.id>0);assert.deepEqual((await member(B,b,a.peer)).reaction,ack.body.reaction);
 assert.equal((await post(A,req(a,'reaction',{emoji:'❤️'}))).status,429);now+=1001;
 assert.equal((await post(A,req(a,'reaction',{emoji:'bad'}))).status,400);
 for(const emoji of ['👏','❤️','👍','😂']){assert.equal((await post(A,req(a,'reaction',{emoji}))).status,200);assert.equal((await member(B,b,a.peer)).reaction.emoji,emoji);now+=1001;}
 assert.equal((await post(B,req(a,'reaction',{emoji:'🔥'}))).status,410);
 assert.equal((await post(null,req(a,'reaction',{emoji:'🔥'}))).status,401);
 assert.equal((await post(A,req(a,'admin'))).status,403);
 assert.equal((await post(A,req(a,'reaction',{emoji:'🔥'}),{Origin:'https://vibego.uz'})).status,403);
 assert.equal((await post(A,req(a,'hand',{raised:true}))).status,200);assert.equal((await member(B,b,a.peer)).raised,true);
 assert.equal((await post(A,req(a,'avatar',{share:true}))).status,200);assert.match((await member(B,b,a.peer)).avatar,/^data:image\/jpeg;base64,/);
 assert.equal((await member(B,b,a.peer,0)).avatar,undefined);
 assert.equal((await post(A,req(a,'avatar',{share:false}))).status,200);assert.equal((await member(B,b,a.peer)).avatar,undefined);
 w.send('mic');await new Promise(r=>setTimeout(r,40));assert.equal((await member(B,b,a.peer)).stage,true);
 assert.equal((await post(A,req(a,'stage-leave'))).status,200);assert.equal((await member(B,b,a.peer)).stage,false);
 await auth.nativeHandle(authReq('logout',{},{authorization:'Bearer '+A},'/api/native/logout'),authRes());assert.equal((await post(A,req(a,'reaction',{emoji:'🔥'}))).status,401);
});
