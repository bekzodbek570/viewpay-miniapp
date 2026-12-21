(() => {
  let installPrompt = null;
  let installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const selector='[data-vibe-install]';
  const refresh = () => document.querySelectorAll(selector).forEach(button => {button.hidden=installed;});
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt=event;
    refresh();
  });
  window.addEventListener('appinstalled', () => {installed=true;installPrompt=null;refresh();});
  const instructions = () => {
    const isApple=/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
    const dialog=document.createElement('dialog');
    dialog.className='vibe-install-dialog';
    const title=document.createElement('h2');title.textContent='VibeGo’ni o‘rnatish';
    const body=document.createElement('p');
    body.textContent=isApple
      ? 'Safari’da Ulashish (Share) tugmasini bosing, «Bosh ekranga qo‘shish» (Add to Home Screen) ni tanlang va tasdiqlang.'
      : 'Brauzer menyusini (⋮) oching, «Ilovani o‘rnatish» yoki «Bosh ekranga qo‘shish» bandini tanlang. Agar bu band bo‘lmasa, saytni Chrome’da oching.';
    const close=document.createElement('button');close.type='button';close.textContent='Tushunarli';
    close.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.append(title,body,close);document.body.append(dialog);
    if(typeof dialog.showModal==='function')dialog.showModal();
    else {window.alert(body.textContent);dialog.remove();}
  };
  document.addEventListener('click',async event=>{
    const button=event.target.closest(selector);
    if(!button || installed)return;
    event.preventDefault();
    if(!installPrompt){instructions();return;}
    const prompt=installPrompt;installPrompt=null;
    try {
      await prompt.prompt();
      const choice=await prompt.userChoice;
      if(choice.outcome==='accepted'){installed=true;refresh();}
    } catch {instructions();}
  });
  refresh();
  if('serviceWorker' in navigator && window.isSecureContext &&
    (location.pathname==='/sayt' || location.pathname.startsWith('/sayt/')))
    navigator.serviceWorker.register('/web/pwa-sw.js',{scope:'/sayt'}).catch(()=>{});
})();
