// Website-only controls. Existing AI chat and Talaba rendering is shared with
// Telegram, so enhance results here without changing the common service code.
export function mountPremiumFiles(source,account){
  const ai=source==='ai';
  const root=document.getElementById(ai?'aiPanelOut':'talaba');
  if(!root)return;
  const urls=new Map();
  function release(){
    for(const [el,url] of urls)if(!el.isConnected){URL.revokeObjectURL(url);urls.delete(el)}
  }
  window.addEventListener('pagehide',()=>{for(const url of urls.values())URL.revokeObjectURL(url);urls.clear()});
  function panel(host,options,read){
    const row=document.createElement('div');row.className='wp-files';
    const status=document.createElement('span');status.setAttribute('role','status');
    for(const [format,label] of options){
      const btn=document.createElement('button');btn.type='button';btn.textContent=label;
      btn.onclick=async()=>{
        if(row.dataset.busy)return;
        row.dataset.busy='1';status.textContent='Tayyorlanmoqda…';release();
        const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),35000);
        try{
          const r=await fetch('/api/site-premium-file',{method:'POST',signal:abort.signal,headers:{'Content-Type':'application/json'},
            body:JSON.stringify({initData:account.initData,source,format,...read()})});
          if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'Fayl tayyorlanmadi.');
          const blob=await r.blob();
          if(!row.isConnected)return;
          const link=document.createElement('a');
          link.href=URL.createObjectURL(blob);urls.set(link,link.href);
          link.download=(ai?'Vibe-AI.':'Vibe-Talaba.')+format;
          link.textContent=format.toUpperCase()+' yuklab olish ↓';status.replaceChildren(link);
        }catch(e){status.textContent=e.name==='AbortError'?'Birozdan keyin qayta urining.':e.message}
        finally{clearTimeout(timer);delete row.dataset.busy}
      };
      row.append(btn);
    }
    row.append(status);host.append(row);
  }
  function decorate(){
    release();
    if(ai){
      const atEnd=root.scrollHeight-root.clientHeight-root.scrollTop<65;
      for(const answer of root.querySelectorAll('.ai-bot')){
        if(answer.querySelector('.wp-files'))continue;
        const text=answer.textContent.trim();
        if(!text||text==='…'||text.startsWith('Xatolik:'))continue;
        panel(answer,[['docx','✦ Word'],['pdf','PDF']],()=>({text}));
      }
      if(atEnd)root.scrollTop=root.scrollHeight;
    }else{
      const block=root.querySelector('.st-downloads')?.parentElement;
      if(!block||block.querySelector('.wp-files')||!root.querySelector('.st-parts .st-part'))return;
      panel(block,[['pptx','✦ Ishdan qisqa taqdimot tayyorlash']],()=>{
        const cover=root.querySelector('.st-paper');
        const parts=[...root.querySelectorAll('.st-part')].map(el=>({
          title:el.querySelector('b')?.textContent||'',
          text:el.querySelector('textarea')?.value??el.querySelector('.st-prose')?.textContent??''
        }));
        return {sections:parts,title:cover?.querySelector('h3')?.textContent||'Qisqa taqdimot',
          university:cover?.querySelector('b')?.textContent||'Vibe Talaba',
          subject:cover?.querySelector('p:last-of-type')?.textContent||'VibeGo.uz'};
      });
    }
  }
  new MutationObserver(decorate).observe(root,{childList:true,subtree:!ai});
  decorate();
}
