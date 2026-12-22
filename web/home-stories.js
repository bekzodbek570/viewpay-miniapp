// Home stories reuse the existing private story API, creator, viewer and
// original story strip. No second feed, fake users, or private profile IDs.
export function mountHomeStories(root,{signed,profile}){
  if(!root)return async()=>{};
  const fallback=root.querySelector('.w-home-story-fallback');
  const strip=document.getElementById('storyStrip');
  let pending=null,last=0;
  function ownAvatar(){
    const settings=profile.value();
    const name=String(settings.first||signed?.first_name||'').trim();
    const letters=name?name.slice(0,1).toUpperCase():'👤';
    for(const ring of root.querySelectorAll('.story-my-wrap .story-ring')){
      if(ring.dataset.homeAvatar==='1')continue;
      ring.dataset.homeAvatar='1';
      const initial=document.createElement('span');initial.className='story-initial';initial.textContent=letters;
      ring.replaceChildren(initial);
      if(signed&&settings.photo){
        const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';
        img.onerror=()=>img.replaceWith(initial);
        img.src=settings.photo;ring.replaceChildren(img);
      }
    }
  }
  const visible=()=>!root.closest('#wHomeSurface')?.hidden;
  function refresh(){
    ownAvatar();
    if(!strip||!visible()||!signed||!window.vpAgeOk?.()||typeof window.loadStories!=='function')return Promise.resolve();
    if(pending)return pending;
    if(last&&Date.now()-last<60000)return Promise.resolve();
    pending=(async()=>{
      // Match the dedicated story route's admin availability and age gate.
      try{
        const r=await fetch('/api/site-service-open',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:'{"id":"stories"}',signal:AbortSignal.timeout(1800)});
        if(!r.ok||!(await r.json()).enabled)return;
      }catch{return;}
      if(!visible()||!window.vpAgeOk?.())return;
      root.append(strip);strip.hidden=true;
      try{
        await window.loadStories();
        if(!strip.querySelector('.story-bubble'))return;
        ownAvatar();fallback.hidden=true;strip.hidden=false;last=Date.now();
      }catch{fallback.hidden=false;strip.hidden=true}
    })().finally(()=>{pending=null});
    return pending;
  }
  // Existing story actions refresh the strip after publish, viewing and delete.
  if(strip)new MutationObserver(()=>{if(root.contains(strip))ownAvatar()}).observe(strip,{childList:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visible())void refresh()});
  return refresh;
}
