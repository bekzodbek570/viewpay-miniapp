import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLivePush,checkedPushEndpoint} from '../api/_lib/live-push.js';
const user='123456',other='543210',streamId='s'.repeat(32);
const pub=Buffer.concat([Buffer.from([4]),Buffer.alloc(64,5)]).toString('base64url'),priv=Buffer.alloc(32,7).toString('base64url'),auth=Buffer.alloc(16,3).toString('base64url');
const sub=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/sub-'+n,keys:{p256dh:pub,auth}});
function fixture(max=500){let time=100000,generated=0;const records=new Map(),sent=[],expired=new Set();const store={
 async get(k){return structuredClone(records.get(k)||null)},async put(k,v,replace=false){if(!replace&&records.has(k))return false;records.set(k,structuredClone(v));return true;},async remove(k){records.delete(k);return true;},async referralList(dir,offset,limit){return [...records.keys()].filter(k=>k.startsWith(dir+'/')).slice(offset,offset+limit).map(k=>({name:k.split('/').at(-1)+'.json'}));}
 };const push={generateVAPIDKeys(){generated++;return {publicKey:pub,privateKey:priv}},async sendNotification(s,p,o){sent.push({s,p:JSON.parse(p),o});if(expired.has(s.endpoint))throw Object.assign(Error('Gone'),{statusCode:410});}};
 const app=createLivePush({open:async()=>({store}),push,now:()=>time,max});
 async function request(body,id=user,active=true){const res={code:200,setHeader(){},status(n){this.code=n;return this;},json(data){this.data=data;return this;}};await app.handler({siteViewer:id?{id}:null,siteActive:()=>active,body},res);return res;}
 return {app,request,records,sent,expired,get generated(){return generated},advance:ms=>time+=ms,stream:(id=streamId)=>({id,endsAt:time+600000})};}
test('LIVE push credentials are private, stable, and require an authenticated session plus explicit consent',async()=>{
 const f=fixture();assert.equal((await f.request({action:'key'},null)).code,401);assert.equal((await f.request({action:'key'},user,false)).code,401);
 const key=(await f.request({action:'key'})).data;assert.deepEqual(key,{ok:true,publicKey:pub});assert.equal(f.generated,1);assert.equal((await f.request({action:'key'},other)).data.publicKey,pub);assert.equal(f.generated,1);
 assert.equal((await f.request({action:'subscribe',subscription:sub(1),consent:false})).code,400);
 assert.equal((await f.request({action:'subscribe',subscription:sub(1),consent:true})).code,200);
 assert.equal((await f.request({action:'status',endpoint:sub(1).endpoint},other)).data.subscribed,false);
 assert.equal((await f.request({action:'status',endpoint:sub(1).endpoint})).data.subscribed,true);
 await f.request({action:'unsubscribe',endpoint:sub(1).endpoint},other);assert.equal((await f.request({action:'status',endpoint:sub(1).endpoint})).data.subscribed,true);
 await f.request({action:'unsubscribe',endpoint:sub(1).endpoint});assert.equal((await f.request({action:'status',endpoint:sub(1).endpoint})).data.subscribed,false);
});
test('Push endpoint allowlist prevents arbitrary URL requests; subscription key lengths and global cap enforced',async()=>{
 const f=fixture(1);for(const endpoint of ['http://fcm.googleapis.com/fcm/send/x','https://127.0.0.1/x','https://fcm.googleapis.com.evil.example/fcm/x','https://u@fcm.googleapis.com/fcm/x','https://fcm.googleapis.com:444/x','https://evil.example/x'])assert.equal(checkedPushEndpoint(endpoint),null);
 for(const endpoint of ['https://updates.push.services.mozilla.com/wpush/v2/x','https://web.push.apple.com/Qx','https://fcm.googleapis.com/fcm/send/x'])assert.equal(checkedPushEndpoint(endpoint),endpoint);
 assert.equal((await f.request({action:'subscribe',consent:true,subscription:{...sub(1),keys:{p256dh:'bad',auth}}})).code,400);
 await f.request({action:'subscribe',consent:true,subscription:sub(1)});assert.equal((await f.request({action:'subscribe',consent:true,subscription:sub(2)},other)).code,429);
});
test('One broadcast alerts opted-in devices only; duplicate starts suppressed and stale subscriptions removed',async()=>{
 const f=fixture();for(const id of [1,2])await f.request({action:'subscribe',consent:true,subscription:sub(id)});f.expired.add(sub(2).endpoint);
 await f.app.notify(f.stream());assert.equal(f.sent.length,2);assert.ok(f.sent.every(x=>x.p.url==='/sayt/live'&&x.o.TTL<=300));assert.equal((await f.request({action:'status',endpoint:sub(2).endpoint})).data.subscribed,false);
 await f.app.notify(f.stream());assert.equal(f.sent.length,2);await f.app.notify(f.stream('a'.repeat(32)));assert.equal(f.sent.length,2);
 f.advance(61000);await f.app.notify(f.stream('b'.repeat(32)));assert.equal(f.sent.length,3);assert.equal(f.sent.at(-1).s.endpoint,sub(1).endpoint);
});
test('PWA handles only the LIVE notification and explicit browser permission',()=>{
 const worker=readFileSync(new URL('../web/pwa-sw.js',import.meta.url),'utf8'),client=readFileSync(new URL('../web/live-push.js',import.meta.url),'utf8');
 assert.match(worker,/addEventListener\('push'/);assert.match(worker,/showNotification/);assert.match(worker,/addEventListener\('notificationclick'/);assert.match(client,/button\.onclick=async/);assert.match(client,/Notification\.requestPermission\(\)/);assert.match(client,/consent:true/);
});
