const speechParts={
  noun:'noun · ot', verb:'verb · fe’l', adj:'adjective · sifat', adv:'adverb · ravish',
  pronoun:'pronoun · olmosh', preposition:'preposition · predlog', article:'article · artikl',
  conjunction:'conjunction · bog‘lovchi', interjection:'interjection · undov', phrase:'phrase · ibora',number:'number · son',
};
const daily=['learn','curious','resilient','opportunity','develop','experience','knowledge','discover','challenge','improve','success','friendship','achieve','education','serendipity','important','happy','understand','look after','study','beautiful','technology','language','time','give up','environment','vocabulary','family','light','read','work'];
const modes={
  auto:['Avto','O‘zbekcha yoki inglizcha so‘z','kitob','book','salom'],
  uz:['UZ → EN','O‘zbekcha so‘z yoki ibora','kitob','olma','do‘st'],
  en:['EN → UZ','Inglizcha so‘z yoki ibora','book','opportunity','give up'],
};
function element(tag,cls,text,lang){
  const node=document.createElement(tag);
  node.className=cls;
  if(text)node.textContent=text;
  if(lang)node.lang=lang;
  return node;
}
function action(label,icon,click){
  const button=element('button','dict-icon');
  button.type='button';
  button.title=label;
  button.setAttribute('aria-label',label);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icon);
  svg.append(path);
  button.append(svg);
  button.onclick=click;
  return button;
}

export function createDictionary(page){
  page.innerHTML=
    '<div class="dict-title"><svg viewBox="0 0 40 40" aria-hidden="true"><use href="/web/symbols.svg#dictionary"/></svg><h1>Inglizcha lug‘at</h1></div>'+
    '<div class="dict-modes" role="group" aria-label="Tarjima yo‘nalishi"></div>'+
    '<form role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></svg>'+
    '<input type="search" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" maxlength="64" enterkeyhint="search" aria-label="Inglizcha so‘z yoki ibora" placeholder="So‘z yoki ibora yozing">'+
    '<button type="submit">Qidirish</button></form>'+
    '<div class="dict-chips"></div><p class="dict-notice" role="status"></p><div class="dict-result"></div>'+
    '<details class="dict-saved" hidden><summary></summary><div class="dict-chips"></div></details>';
  const get=selector=>page.querySelector(selector);
  const input=get('input'), notice=get('.dict-notice'), result=get('.dict-result'), saved=get('.dict-saved');
  const user=window.VIBE_WEB?.account?.initDataUnsafe?.user||window.Telegram?.WebApp?.initDataUnsafe?.user;
  const storage='vibe.dictionary.'+(user?.id||'guest');
  let words=[], active, voice, mode='auto';
  try{
    const list=JSON.parse(localStorage.getItem(storage));
    if(Array.isArray(list))words=list.filter(w=>typeof w==='string'&&w.length<=64);
  }catch{}
  function chips(parent,items,lang='en'){
    for(const word of items){
      const chip=element('button','dict-chip',word,lang==='auto'?'':lang);
      chip.type='button';
      chip.onclick=()=>{
        if(mode!=='auto'&&mode!==lang)selectMode(lang);
        input.value=word;
        search(word,false,lang);
        window.scrollTo(0,0);
      };
      parent.append(chip);
    }
  }
  function selectMode(lang){
    mode=lang;
    for(const button of get('.dict-modes').children){
      button.setAttribute('aria-pressed',String(button.dataset.lang===lang));
    }
    input.setAttribute('aria-label',modes[lang][1]);
    input.placeholder=lang==='auto'?'kitob yoki book':lang==='uz'?'Masalan, kitob':'Masalan, book';
    const examples=get('.dict-chips');
    examples.replaceChildren();
    for(const word of modes[lang].slice(2))chips(examples,[word],lang==='auto'?(word==='book'?'en':'uz'):lang);
  }
  for(const [lang,[label,description]] of Object.entries(modes)){
    const button=element('button','',label);
    button.type='button';
    button.dataset.lang=lang;
    button.title=description;
    button.onclick=()=>{
      if(mode===lang)return;
      selectMode(lang);
      const word=input.value.trim();
      if(word)search(word);
      else input.focus();
    };
    get('.dict-modes').append(button);
  }
  function showSaved(){
    saved.hidden=!words.length;
    saved.querySelector('summary').textContent='Saqlangan so‘zlar ('+words.length+')';
    const list=saved.querySelector('div');
    list.replaceChildren();
    chips(list,words);
  }
  function bookmark(word){
    const button=action('So‘zni saqlash','M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z',()=>{
      words=words.includes(word)?words.filter(w=>w!==word):[word,...words];
      try{localStorage.setItem(storage,JSON.stringify(words))}
      catch{notice.textContent='Saqlangan so‘zlar faqat bu sahifa ochiq turganda ko‘rinadi.'}
      update();
      showSaved();
    });
    function update(){
      const on=words.includes(word);
      button.title=on?'Saqlanganlardan olib tashlash':'So‘zni saqlash';
      button.setAttribute('aria-label',button.title);
      button.setAttribute('aria-pressed',String(on));
    }
    update();
    return button;
  }
  function stop(){
    active?.abort();
    active=null;
    if(voice){voice=null;window.speechSynthesis.cancel()}
  }
  function pronounce(word){
    stop();
    notice.textContent='';
    const failed=()=>{notice.textContent='Qurilmada inglizcha talaffuz ishlamadi.'};
    try{
      const utterance=new SpeechSynthesisUtterance(word);
      utterance.lang='en-US';
      utterance.rate=0.88;
      utterance.onerror=()=>{if(voice===utterance){voice=null;failed()}};
      utterance.onend=()=>{if(voice===utterance)voice=null};
      voice=utterance;
      window.speechSynthesis.speak(utterance);
    }catch{voice=null;failed()}
  }
  function meaning({pos,definition,uz,example,translation,synonyms}){
    const box=element('div','dict-sense');
    const line=element('div','dict-part');
    line.append(element('span','dict-tag',speechParts[pos]||pos));
    if(uz)line.append(element('strong','',uz));
    box.append(line);
    if(definition)box.append(element('h3','','Definition','en'),element('p','dict-def',definition,'en'));
    if(example){
      const quote=element('div','dict-sample');
      quote.append(element('h3','','Misol'),element('p','',example,'en'));
      if(translation)quote.append(element('p','dict-trans',translation));
      box.append(quote);
    }
    if(synonyms?.length){
      const links=element('div','dict-chips');
      links.append(element('span','','Sinonimlar'));
      chips(links,synonyms);
      box.append(links);
    }
    return box;
  }
  function display({word,query,senses,source,verb,lang,translations},today){
    const card=element('article','dict-card');
    if(today)card.append(element('p','dict-day','Kun so‘zi'));
    else if(lang==='uz')card.append(element('p','dict-day','O‘zbekcha → Inglizcha'));
    else if(query!==word)card.append(element('p','dict-day',query+' → '+word));
    const header=element('div','dict-head'), controls=element('div','dict-controls');
    const label=word==='english'||/^(mon|tues|wednes|thurs|fri|satur|sun)day$/.test(word)
      ?word[0].toUpperCase()+word.slice(1):word.replace(/^i\b/,'I');
    header.append(element('h2','',label,'en'),controls);
    if(window.speechSynthesis&&window.SpeechSynthesisUtterance){
      controls.append(action('Talaffuzni tinglash','M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',()=>pronounce(label)));
    }
    controls.append(bookmark(word));
    card.append(header);
    if(translations)card.append(...translations.map(meaning));
    if(verb){
      const links=element('div','dict-chips');
      links.append(element('span','','Fe’lning asosiy shakli'));
      chips(links,[verb]);
      card.append(links);
    }
    card.append(...senses.slice(0,2).map(meaning));
    if(lang==='uz'&&!senses[0].definition){
      const more=element('button','dict-chip','Inglizcha lug‘atda ochish →');
      more.type='button';
      more.onclick=()=>{
        selectMode('en');
        input.value=word;
        search(word);
        window.scrollTo(0,0);
      };
      card.append(more);
    }
    if(senses.length>2){
      const more=element('details','dict-extra');
      more.append(element('summary','','Boshqa ma’nolari ('+(senses.length-2)+')'),...senses.slice(2).map(meaning));
      card.append(more);
    }
    result.append(card);
    if(source==='WordNet'){
      const credit=element('a','dict-credit','WordNet 3.1 · Litsenziya');
      credit.href='/api/dictionary?license=wordnet';
      credit.target='_blank';
      credit.rel='noopener';
      result.append(credit);
    }
  }
  function offerTranslation(word,lang){
    const button=element('button','dict-chip dict-translate',lang==='en'?'Tarjimonda o‘zbekchaga o‘girish':'Tarjimonda inglizchaga o‘girish');
    button.type='button';
    button.onclick=()=>{
      const from=lang==='en'?'Ingliz':'O‘zbek';
      const to=lang==='en'?'O‘zbek':'Ingliz';
      if(window.VIBE_WEB){
        try{sessionStorage.setItem('vibe.dictionary.translate',JSON.stringify({word,from,to}))}
        catch{notice.textContent='Matnni tarjimonga ko‘chirib bo‘lmadi.';return}
      }else{
        document.getElementById('translateText').value=word;
        document.getElementById('fromLang').value=from;
        document.getElementById('toLang').value=to;
        document.getElementById('translateResult').textContent='';
      }
      window.go('translator');
    };
    result.append(button);
  }
  async function search(word,today=false,lang=mode){
    stop();
    const request=new AbortController();
    active=request;
    const timeout=setTimeout(()=>request.abort(),12000);
    input.blur();
    result.replaceChildren();
    notice.textContent='Qidirilmoqda…';
    try{
      const response=await fetch('/api/dictionary?word='+encodeURIComponent(word)+'&lang='+lang,{signal:request.signal});
      const data=await response.json();
      if(active!==request)return;
      if(response.status===400||response.status===404){
        notice.textContent=data.error;
        if(data.suggestions?.length){
          const links=element('div','dict-chips');
          links.append(element('span','','O‘xshash so‘zlar'));
          chips(links,data.suggestions,data.lang||lang);
          result.append(links);
        }
        if(response.status===404)offerTranslation(word,lang);
        return;
      }
      if(!response.ok)throw Error();
      notice.textContent='';
      display(data,today);
      for(const entry of data.others||[])display({...entry,lang:data.lang},false);
      if(data.source==='WordNet'&&!data.translations)offerTranslation(word,'en');
    }catch{
      if(active!==request)return;
      notice.textContent='Lug‘atga ulanib bo‘lmadi. Internetni tekshiring.';
      const retry=element('button','dict-chip','Qayta urinish');
      retry.type='button';
      retry.onclick=()=>search(word,today,lang);
      result.replaceChildren(retry);
    }finally{
      clearTimeout(timeout);
      if(active===request)active=null;
    }
  }
  get('form').onsubmit=e=>{
    e.preventDefault();
    const word=input.value.trim();
    if(!word){
      stop();
      result.replaceChildren();
      notice.textContent='So‘z yoki ibora kiriting.';
      input.focus();
    }else search(word);
  };
  selectMode('auto');
  showSaved();
  return {
    open(){
      if(active||result.firstChild)return;
      const word=input.value.trim();
      search(word||daily[Math.floor(Date.now()/86400000)%daily.length],!word,word?mode:'en');
    },
    leave:stop,
  };
}
