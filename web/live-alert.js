// A lightweight site-wide live indicator. Public status contains no account,
// viewer or room identifier. Hidden tabs do not poll; reopening checks now.
export function mountLiveAlerts(){
  const top=document.getElementById('webTop');if(!top||document.getElementById('vibeLiveBanner'))return;
  if(!document.getElementById('vibe-live-alert-style')){
    const css=document.createElement('link');css.id='vibe-live-alert-style';css.rel='stylesheet';css.href='/web/live-alert.css';document.head.append(css);
  }
  const banner=document.createElement('a');banner.id='vibeLiveBanner';banner.className='vl-alert';banner.href='/sayt/live';banner.hidden=true;
  const icon=document.createElement('span');icon.className='vl-alert-badge';icon.textContent='● LIVE';
  const message=document.createElement('span');message.className='vl-alert-text';message.textContent='VibeGo jonli efirda';
  const go=document.createElement('strong');go.className='vl-alert-go';go.textContent='Tomosha qilish ↗';
  banner.setAttribute('aria-label','Jonli efir boshlandi. Tomosha qilish');banner.setAttribute('aria-live','polite');
  banner.append(icon,message,go);top.insertBefore(banner,top.firstElementChild);
  let status={live:false},timer=null,busy=false,dead=false,expires=null,lastCheck=0;
  const isLivePage=()=>/^\/sayt\/live\/?$/.test(location.pathname);
  function render(){banner.hidden=!status.live||isLivePage();}
  function set(data){
    const live=data?.live===true&&Number.isFinite(data.startedAt)&&Number.isFinite(data.endsAt)&&data.endsAt>data.startedAt;
    status=live?{live:true,startedAt:data.startedAt,endsAt:data.endsAt}:{live:false};
    clearTimeout(expires);expires=null;
    if(live){
      // The server is authoritative; polling refreshes. Do not retain a stale
      // active banner indefinitely when the network is down or tab suspended.
      expires=setTimeout(()=>{if(!dead){status={live:false};render();}},Math.min(900000,Math.max(30000,data.endsAt-data.startedAt+5000)));
    }
    render();window.dispatchEvent(new CustomEvent('vibe-live-status',{detail:{...status}}));
  }
  function schedule(){clearTimeout(timer);if(!dead&&!document.hidden)timer=setTimeout(check,20000+Math.floor(Math.random()*5000));}
  async function check(){
    if(dead||document.hidden||busy)return;
    // Visibility/focus handlers can fire together; avoid duplicate requests.
    if(Date.now()-lastCheck<3000){schedule();return;}
    busy=true;lastCheck=Date.now();
    try{
      const response=await fetch('/api/site-live/status',{method:'GET',credentials:'omit',cache:'default',signal:AbortSignal.timeout(6000)});
      if(!dead&&!document.hidden&&response.ok)set(await response.json());
      else if(!dead&&!document.hidden&&[404,503].includes(response.status))set({live:false});
    }catch{if(!dead){status={live:false};render();}}
    finally{busy=false;schedule();}
  }
  function visible(){if(document.hidden)clearTimeout(timer);else void check();}
  window.addEventListener('focus',visible);window.addEventListener('popstate',render);window.addEventListener('hashchange',render);document.addEventListener('visibilitychange',visible);
  window.addEventListener('pagehide',event=>{clearTimeout(timer);if(!event.persisted){dead=true;clearTimeout(expires);window.removeEventListener('focus',visible);window.removeEventListener('popstate',render);window.removeEventListener('hashchange',render);document.removeEventListener('visibilitychange',visible);}});
  window.addEventListener('pageshow',event=>{if(event.persisted){render();void check();}});
  void check();
}
