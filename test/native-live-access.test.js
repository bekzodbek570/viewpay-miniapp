import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createSiteLive} from '../api/_lib/site-live.js';

test('native live ticket binds the verified native bearer, rejects cookies and mismatched token, never grants admin',async t=>{
  const token='a'.repeat(43),other='b'.repeat(43),id='vibe_'+'c'.repeat(32);
  let active=true;const store={get:async()=>null,put:async()=>true,remove:async()=>{}};
  const live=createSiteLive({open:async()=>({store}),ownerId:'90001',ownerEmail:()=>'',now:Date.now});
  const server=createServer();server.on('upgrade',(req,socket,head)=>live.upgrade(req,socket,head));
  server.listen(0,'127.0.0.1');await once(server,'listening');const host='127.0.0.1:'+server.address().port;
  const sockets=[];t.after(()=>{for(const socket of sockets)socket.terminate();live.close();server.close()});
  const res=()=>({code:200,setHeader(){},status(n){this.code=n;return this},json(x){this.data=x;return this}});
  const req={siteViewer:{id,first_name:'Sinov'},siteSessionRef:'x',siteNative:true,siteActive:c=>active&&c==null,siteSocketActive:h=>active&&!h.cookie&&!h.origin&&h.authorization==='Bearer '+token,body:{action:'connect',admin:true}};
  const ticket=await live.connect(req,res());assert.equal(ticket.code,200);
  async function connect(headers){const w=new WebSocket('ws://'+host+'/api/site-live-stream',{headers});sockets.push(w);w.on('error',()=>{});await once(w,'open');return w;}
  const wrong=await connect({authorization:'Bearer '+other});wrong.send(JSON.stringify({ticket:ticket.data.ticket}));assert.equal((await once(wrong,'close'))[0],4001);
  const viewer=await connect({authorization:'Bearer '+token});const ready=once(viewer,'message');viewer.send(JSON.stringify({ticket:ticket.data.ticket}));const [raw]=await ready;assert.equal(JSON.parse(raw.toString()).admin,false);
  const reuse=await connect({authorization:'Bearer '+token});reuse.send(JSON.stringify({ticket:ticket.data.ticket}));assert.equal((await once(reuse,'close'))[0],4001);
  active=false;viewer.send(JSON.stringify({action:'status'}));assert.equal((await once(viewer,'close'))[0],4001);
});
