import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminUsers} from '../api/_lib/admin-users.js';

test('counts distinct actual registrations separately from Telegram starts, and attributes only website IP',async()=>{
 const web='vibe_'+'a'.repeat(32), bot='1234567', legacy='2345678', unknown='3456789', both='4567890';
 const t=Date.parse('2026-12-22T00:00:00Z'),fresh=new Date(t-1000).toISOString();
 const dates={[web]:fresh,[bot]:fresh,[unknown]:fresh,[both]:fresh};
 const data={
   ['members/'+web]:{first:'Sayt',registeredAt:dates[web],source:'google'},
   ['members/'+bot]:{first:'Telegram',registeredAt:dates[bot],registeredVia:'telegram'},
   ['members/'+unknown]:{first:'Older',registeredAt:dates[unknown],source:'telegram'},
   ['members/'+both]:{first:'Both',registeredAt:dates[both],registeredVia:'website'},
   ['moderation/activity/'+web]:{surface:'website',ip:'8.8.8.8',country:'US',lastSeen:fresh},
   ['moderation/activity/'+bot]:{surface:'telegram',ip:'8.8.4.4',country:'US',lastSeen:fresh},
   ['moderation/activity/'+unknown]:{surface:'website',ip:'1.1.1.1',country:'AU',lastSeen:new Date(t-31*86400000).toISOString()},
   ['moderation/activity/'+both]:{surface:'telegram',name:'Telegram',websiteObservation:{ip:'1.0.0.1',country:'AU',lastSeen:fresh}},
 };
 const dirs={'members':[web,bot,unknown,both],'admin-users/registration-telegram':[bot],'admin-users/registration-website':[both]};
 const store={get:async k=>data[k],referralList:async k=>(dirs[k]||[]).map(name=>({name:name+'.json'}))};
 const adminUsers={botStarts:async()=>[{telegram_id:bot,updated_at:fresh},{telegram_id:both,updated_at:fresh}],telegramUsers:async()=>[{telegram_id:legacy,username:'old'},{telegram_id:both}]};
 const handler=createAdminUsers({open:async()=>({store,adminUsers}),now:()=>t});
 const res=()=>({code:200,body:null,set(){},status(n){this.code=n;return this;},json(x){this.body=x;}});
 let out=res();
 await handler({body:{},vibeAdminAppUser:{id:'9999999'}},out);assert.equal(out.code,403);
 out=res();await handler({body:{action:'list'},vibeAdminAppUser:{id:'8728511614'}},out);
 assert.deepEqual(out.body.counts,{accounts:5,completed:4,website:2,telegram:1,unknown:1,starts:2,legacy:2,overlap:2});
 assert.equal(out.body.partial,false);
 const rows=Object.fromEntries(out.body.items.map(x=>[x.id,x]));
 assert.equal(rows[web].ip,'8.8.8.8');assert.equal(rows[both].ip,'1.0.0.1');
 assert.equal(rows[bot].ip,null);assert.equal(rows[unknown].ip,null);assert.equal(rows[legacy].completed,false);
});
test('unavailable bot source is unknown, not zero',async()=>{
 const handler=createAdminUsers({open:async()=>({store:{referralList:async()=>[]},adminUsers:{botStarts:async()=>{throw Error('missing');},telegramUsers:async()=>[]}})});
 let data;await handler({body:{},vibeAdminAppUser:{id:'8728511614'}},{set(){},json(x){data=x}});
 assert.equal(data.counts.starts,null);assert.equal(data.partial,true);
});