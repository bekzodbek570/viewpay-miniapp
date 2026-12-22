const elem=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
export async function mountFilms(root){
 if(!root)return;
 let card=root.querySelector('[data-vibe-films]');
 if(card)return;
 card=elem('section');card.dataset.vibeFilms='';card.style.cssText='margin:.8rem 0;padding:1rem;background:#162337;color:#fff;border-radius:1rem;';
 const area=elem('div');
 card.append(elem('h2','VibeGo kinolari'),area);
 root.prepend(card);
 let player=null;
 try{
   const r=await fetch('/api/site-films',{cache:'no-store'});
   if(!r.ok)throw Error();
   const {items}=await r.json();
   if(!items.length){card.remove();return;}
   for(const film of items){
     const row=elem('article');row.style.marginBottom='1.2em';
     const btn=elem('button','▶ Tomosha qilish');btn.type='button';btn.className='w-primary';
     const state=elem('div');state.setAttribute('role','status');
     row.append(elem('h3',film.title),elem('small',film.category),elem('p',film.description),btn,state);area.append(row);
     btn.onclick=async()=>{
       btn.disabled=true;state.textContent='Video yuklanmoqda…';
       try{
         const r=await fetch('/api/site-films/'+encodeURIComponent(film.id),{cache:'no-store'});
         if(!r.ok)throw Error();
         const {url}=await r.json();if(new URL(url).protocol!=='https:')throw Error();
         player?.pause();player?.remove();
         player=elem('video');player.controls=true;player.playsInline=true;player.preload='metadata';player.style.cssText='display:block;width:100%;margin-top:.7rem;background:#000;max-height:70vh';
         player.onerror=()=>{state.textContent='Video ochilmadi. Tugmani qayta bosing.'};
         player.src=url;state.textContent='';state.append(player);player.play().catch(()=>{});
       }catch{state.textContent='Video ochilmadi. Qayta urinib ko‘ring.'}finally{btn.disabled=false;}
     };
   }
   const observer=new MutationObserver(()=>{if(!root.classList.contains('active'))player?.pause()});
   observer.observe(root,{attributes:true,attributeFilter:['class']});
 }catch{card.remove();}
}
