// A user must explicitly turn LIVE alerts on. No background permission popups.
const supported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
function publicKey(value){const s=value.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));}
async function worker(){
 const active=await navigator.serviceWorker.getRegistration('/sayt');
 if(active?.active)return active;
 await navigator.serviceWorker.register('/web/pwa-sw.js',{scope:'/sayt'});
 return Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Ilovani yangilab qayta urinib ko‘ring.')),9000))]);
}
export function mountLivePush(target,account){
 if(!target||target.dataset.livePushMounted||!account?.initData)return;
 target.dataset.livePushMounted='1';
 const button=document.createElement('button'),status=document.createElement('small');button.type='button';button.className='btn secondary';button.style.cssText='width:100%;margin:4px 0;padding:10px;font-size:13px;min-height:38px;';status.style.cssText='display:block;color:inherit;font-size:11px;opacity:.85;line-height:1.35';status.setAttribute('role','status');target.append(button,status);
 if(!supported()){button.textContent='LIVE xabarlar';button.disabled=true;status.textContent='Bu brauzer yopiq ilova bildirishnomalarini qo‘llamaydi.';return;}
 let enabled=false,working=false;
 const api=async(action,more={})=>{const response=await fetch('/api/site-live-push',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'same-origin',body:JSON.stringify({initData:account.initData,action,...more}),signal:AbortSignal.timeout(10000)});const result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'LIVE xabarlarini sozlab bo‘lmadi.');return result;};
 const render=()=>{button.disabled=working;button.textContent=enabled?'🔕 LIVE xabarlarini o‘chirish':'🔔 LIVE xabarlarini yoqish';};
 render();
 async function refresh(){try{const registration=await navigator.serviceWorker.getRegistration('/sayt'),sub=await registration?.pushManager.getSubscription();if(sub&&Notification.permission==='granted')enabled=(await api('status',{endpoint:sub.endpoint})).subscribed===true;else enabled=false;}catch{enabled=false;}render();}
 window.addEventListener('vibe-live-push-changed',()=>{if(target.isConnected)void refresh()});void refresh();
 button.onclick=async()=>{
  if(working)return;working=true;render();status.textContent='';
  try{
   if(enabled){const registration=await worker(),sub=await registration.pushManager.getSubscription();if(sub){await api('unsubscribe',{endpoint:sub.endpoint});await sub.unsubscribe();}enabled=false;status.textContent='LIVE xabarlar o‘chirildi.';}
   else{
    const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    if(permission!=='granted')throw Error('Bildirishnomalar uchun brauzer ruxsati berilmadi.');
    const registration=await worker(),config=await api('key');let sub=await registration.pushManager.getSubscription();
    if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey(config.publicKey)});
    await api('subscribe',{subscription:sub.toJSON(),consent:true});enabled=true;status.textContent='LIVE boshlansa, sizga bildirishnoma keladi.';
   }
   window.dispatchEvent(new Event('vibe-live-push-changed'));
  }catch(error){status.textContent=error.message||'Ruxsatni tekshirib qayta urining.';}finally{working=false;render();}
 };
}
