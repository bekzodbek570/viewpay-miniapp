import {showName} from './name-emoji.js';
import {watchClock} from './chorvoq.js';
const $=id=>document.getElementById(id);
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
const months='yanvar fevral mart aprel may iyun iyul avgust sentabr oktabr noyabr dekabr'.split(' ');
function timestamp(value){
  const date=new Date(value),pad=n=>String(n).padStart(2,'0');
  const year=date.getFullYear()===new Date().getFullYear()?'':' '+date.getFullYear();
  return date.getDate()+' '+months[date.getMonth()]+year+' · '+pad(date.getHours())+':'+pad(date.getMinutes());
}
const paths={
  like:'M20.5 4.9a5.35 5.35 0 0 0-7.6 0L12 6l-1-1.1a5.35 5.35 0 0 0-7.6 7.6L12 21l8.5-8.5a5.35 5.35 0 0 0 0-7.6Z',
  comment:'M21 11.6a9 9 0 0 1-13 8.1L3 21l1.3-5A9 9 0 1 1 21 11.6ZM8 10h8m-8 4h5',
  share:'M12 16V3m-5 5 5-5 5 5M6 11H4v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8h-2',
  options:'M5 11.9v.2m7-.2v.2m7-.2v.2'
};
function node(tag,cls='',text=''){
  const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
}
function button(label,fn,cls='',icon=''){
  const el=node('button',cls);el.type='button';el.onclick=fn;
  if(icon){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',paths[icon]);svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');svg.append(path);el.append(svg);
  }
  if(label)el.append(label);
  return el;
}
function byline(row){
  const el=node('div','wf-by');
  const initials=row.name.split(' ').slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase();
  const face=node('span','wf-face',initials);
  face.setAttribute('aria-hidden','true');
  face.dataset.color=String(row.name.codePointAt(0)%4);
  const title=node('div','wf-author');
  const name=node('strong');
  showName(name,row.name,row.emoji);
  if(row.moderator)name.append(node('span','wf-label','Admin'));
  if(row.premium)name.append(node('span','wf-label wf-gold','✦ Premium'));
  if(row.mine)name.append(node('span','wf-label','Siz'));
  if(row.reports)name.append(node('span','wf-label',row.reports+' ta shikoyat'));
  const time=node('time','',timestamp(row.created)+(row.edited?' · tahrirlangan':''));
  time.dateTime=new Date(row.created).toISOString();
  title.append(name,time);el.append(face,title);return el;
}
async function encodePhoto(file){
  if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw Error('20 MB gacha bo‘lgan rasmni tanlang.');
  const url=URL.createObjectURL(file),img=new Image();
  try{
    img.src=url;await img.decode();
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{alpha:false});
    const edge=Math.max(img.naturalWidth,img.naturalHeight);
    let scale=Math.min(1,1440/edge);
    for(let i=0;i<5;i++,scale*=.74){
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [.84,.7,.56]){
        const data=canvas.toDataURL('image/jpeg',q);
        if(data.startsWith('data:image/jpeg;base64,')&&data.length<=345000)return data;
      }
    }
  }catch{}finally{URL.revokeObjectURL(url)}
  throw Error('Rasmni ochib bo‘lmadi. Boshqa surat tanlang.');
}

export function mountFeed({account,signIn,post,premium=false}){
  const panel=$('wfPanel'),list=$('wfList'),status=$('wfStatus'),more=$('wfMore');
  const editor=$('wfEditor'),thread=$('wfThread'),actions=$('wfActions');
  const cover=panel.querySelector('.wf-cover');
  watchClock((_,phase)=>{cover.dataset.sky=phase.id});
  const api=(action,fields={})=>post('/api/site-feed',{...fields,action,initData:account?.initData});
  const aliasKey='vibe.feed.alias.'+account?.initDataUnsafe?.user?.id;
  function alias(){try{return localStorage.getItem(aliasKey)||''}catch{return ''}}
  function saveName(name){try{localStorage.setItem(aliasKey,name)}catch{}}
  let noticeTimer,tab='latest',cursor=null,sequence=0,focusId=null;
  function notice(text){
    clearTimeout(noticeTimer);
    const el=$('wfNotice');el.textContent=text;el.hidden=false;
    noticeTimer=setTimeout(()=>el.hidden=true,3500);
  }
  function showEmpty(){
    const empty=!list.childElementCount&&!cursor;
    $('wfEmpty').hidden=!empty;
    if(!empty)return;
    $('wfEmptyTitle').textContent=tab==='mine'?'Hali post yozmadingiz':tab==='reports'?'Shikoyatlar yo‘q':'Birinchi postni siz yozing';
    $('wfEmptyHint').textContent=tab==='reports'?'Yangi shikoyatlar shu yerda ko‘rinadi.':
      'Fikringiz yoki suratingizni ulashing. Postlarni mehmonlar ham ko‘ra oladi.';
    $('wfFirst').hidden=tab==='reports';
    $('wfFirst').textContent=account?'Post yozish':'Post yozish uchun kirish';
  }
  function update(row){
    const old=$('wfp-'+row.id);
    if(!old)return;
    if(old.dataset.reports)row.reports=Number(old.dataset.reports);
    const fresh=card(row);
    const gallery=old.querySelector('.wf-gallery');
    if(gallery&&row.image)fresh.querySelector('.wf-gallery').replaceWith(gallery);
    old.replaceWith(fresh);
  }
  function card(row){
    const el=node('article','wf-box wf-card');el.id='wfp-'+row.id;
    if(row.reports)el.dataset.reports=row.reports;
    const top=byline(row);
    const options=button('',()=>choices(row),'wf-round wf-options','options');
    options.setAttribute('aria-label','Post amallari');top.append(options);el.append(top);
    if(row.body)el.append(node('p','wf-body',row.body));
    if(row.image){
      const gallery=node('div','wf-gallery');
      const pictures=row.images||[row.image];
      for(const [i,url] of pictures.entries()){
        const photo=new Image();photo.alt='Postdagi surat '+(i+1);photo.loading='lazy';
        photo.className='wf-photo';photo.src=url;gallery.append(photo);
      }
      el.append(gallery);
      if(pictures.length>1){
        const nav=node('div','wf-pages');
        pictures.forEach((_,i)=>{
          const dot=button('',()=>gallery.scrollTo({left:i*gallery.clientWidth,behavior:'smooth'}));
          dot.setAttribute('aria-label',(i+1)+'-rasm');dot.setAttribute('aria-pressed',String(i===0));
          nav.append(dot);
        });
        gallery.onscroll=()=>{
          const index=Math.round(gallery.scrollLeft/gallery.clientWidth);
          [...nav.children].forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)));
        };
        el.append(nav);
      }
    }
    const bar=node('div','wf-bar');
    const like=button(String(row.likes),async()=>{
      if(!account)return signIn();
      like.disabled=true;
      try{update((await api('like',{id:row.id,liked:!row.liked})).post)}
      catch(e){notice(e.message)}finally{like.disabled=false}
    },'wf-like','like');
    like.setAttribute('aria-pressed',String(row.liked));
    like.setAttribute('aria-label',(row.liked?'Laykni olish':'Layk bosish')+' · '+row.likes);
    const comment=button(row.commentCount+' izoh',()=>viewComments(row),'wf-comment','comment');
    const share=button('',()=>sharePost(row),'wf-share','share');
    share.setAttribute('aria-label','Ulashish');share.title='Ulashish';
    bar.append(like,comment,share);el.append(bar);return el;
  }
  async function sharePost(row){
    const url=location.origin+'/sayt/feed#post='+row.id;
    if(navigator.share){
      try{await navigator.share({title:'VibeGo.uz · '+row.name,url});return}
      catch(e){if(e.name==='AbortError')return}
    }
    try{await navigator.clipboard.writeText(url);notice('Havola nusxalandi.')}
    catch{window.prompt('Post havolasini nusxalang',url)}
  }
  function select(next){
    if(next!=='latest'&&!account)return signIn();
    history.replaceState(null,'','/sayt/feed');focusId=null;tab=next;load();
  }
  async function load(append=false){
    const turn=++sequence;
    panel.dataset.ready='false';
    if(!append){list.replaceChildren();cursor=null}
    for(const el of $('wfTabs').querySelectorAll('button')){
      el.setAttribute('aria-pressed',String(!focusId&&tab===el.dataset.tab));
    }
    more.hidden=true;$('wfEmpty').hidden=true;
    status.hidden=false;status.textContent='Postlar yuklanmoqda…';
    $('wfRefresh').disabled=true;
    try{
      const data=focusId?await api('one',{id:focusId}):await api('list',{tab,cursor});
      if(turn!==sequence)return;
      const posts=focusId?[data.post]:data.posts;
      $('wfTabs').querySelector('[data-tab=reports]').hidden=!data.admin;
      cursor=data.next||null;
      for(const row of posts)if(!$('wfp-'+row.id))list.append(card(row));
      status.hidden=!focusId;status.textContent=focusId?'Ulashilgan post':'';
      more.hidden=!cursor;showEmpty();
      panel.dataset.ready='true';
    }catch(e){
      if(turn!==sequence)return;
      status.textContent=e.message+' ';
      status.append(button(focusId?'Barchasini ko‘rish':'Qayta urinish',()=>focusId?select('latest'):load(append)));
    }finally{if(turn===sequence)$('wfRefresh').disabled=false}
  }
  function choices(row){
    const box=$('wfChoices');box.replaceChildren();
    function option(text,fn,cls=''){
      box.append(button(text,async()=>{
        actions.close();
        try{await fn()}catch(e){notice(e.message)}
      },cls));
    }
    if(row.mine)option('Matnni tahrirlash',()=>edit(row));
    option('Havolani ulashish',()=>sharePost(row));
    if(!row.mine&&!row.reports)option('Shikoyat qilish',async()=>{
      if(!account)return signIn();
      if(!confirm('Bu postni tekshirish uchun administratorga yuborasizmi?'))return;
      await api('report',{id:row.id});notice('Shikoyat qabul qilindi.');
    });
    if(row.reports)option('Shikoyatni yopish',async()=>{
      await api('dismiss',{id:row.id});load();
    });
    if(row.mine||!$('wfTabs').querySelector('[data-tab=reports]').hidden)option('Postni o‘chirish',async()=>{
      if(!confirm('Post va unga yozilgan barcha izohlar o‘chirilsinmi?'))return;
      await api('remove',{id:row.id});select(focusId?'latest':tab);notice('Post o‘chirildi.');
    },'wf-danger');
    actions.showModal();
  }

  $('wfFile').multiple=premium;
  let editing=null,photos=[],posting=false,converting=false,postKey;
  function preview(values=[]){
    $('wfPreview').hidden=!values.length;
    $('wfImages').replaceChildren(...values.map((src,i)=>{
      const img=new Image();img.src=src;img.alt='Tanlangan surat '+(i+1);return img;
    }));
    $('wfPhoto').lastChild.textContent=values.length?'Rasmlarni almashtirish':premium?'Rasmlar qo‘shish':'Rasm qo‘shish';
  }
  function checkForm(){
    const body=$('wfText').value;
    $('wfCount').textContent=body.length+' / 1600';
    $('wfPublish').disabled=posting||converting||!(body.trim()||photos.length||editing?.image);
    $('wfPhoto').disabled=$('wfClearImage').disabled=posting||converting;
    $('wfText').readOnly=$('wfAlias').readOnly=posting;
    $('wfPublish').textContent=posting?'Saqlanmoqda…':converting?'Rasm tayyorlanmoqda…':editing?'Saqlash':'E’lon qilish';
  }
  function edit(row=null){
    if(!account)return signIn('feed#new');
    editing=row;photos=[];postKey=nonce();
    $('wfTitle').textContent=row?'Postni tahrirlash':'Yangi post';
    $('wfAlias').value=row?.name||alias();
    $('wfAliasLabel').hidden=$('wfAlias').disabled=!!row;
    $('wfText').value=row?.body||'';$('wfError').textContent='';
    $('wfClearImage').hidden=$('wfPhoto').hidden=!!row;
    $('wfPhotoHint').hidden=!premium||!!row;
    preview(row?.images||(row?.image?[row.image]:[]));checkForm();
    editor.showModal();
    ($('wfAlias').value?$('wfText'):$('wfAlias')).focus();
  }
  $('wfText').oninput=checkForm;
  $('wfPhoto').onclick=()=>$('wfFile').click();
  $('wfFile').onchange=async e=>{
    const files=[...e.target.files];e.target.value='';
    if(!files.length||editing||converting||posting)return;
    if(files.length>(premium?4:1)){
      $('wfError').textContent=premium?'4 tagacha rasm tanlang.':'Bir nechta rasm uchun Premium kerak.';return;
    }
    $('wfError').textContent='';converting=true;checkForm();
    try{
      const converted=[];
      for(const file of files)converted.push(await encodePhoto(file));
      photos=converted;preview(photos);
    }
    catch(e){$('wfError').textContent=e.message}
    finally{converting=false;checkForm()}
  };
  $('wfClearImage').onclick=()=>{photos=[];preview();checkForm()};
  $('wfForm').onsubmit=async e=>{
    e.preventDefault();if(posting||converting)return;
    const body=$('wfText').value.trim(),name=$('wfAlias').value.trim();
    posting=true;checkForm();$('wfError').textContent='';
    try{
      if(editing){
        update((await api('edit',{id:editing.id,body})).post);
        notice('Post yangilandi.');
      }else{
        const data=await api('publish',{name,body,photos,nonce:postKey});
        saveName(data.post.name);
        select('latest');window.scrollTo(0,0);notice('Post e’lon qilindi.');
      }
      editor.close();photos=[];preview();$('wfText').value='';
    }catch(e){$('wfError').textContent=e.message}
    finally{posting=false;checkForm()}
  };
  let target=null,replyKey,replying=false;
  function showComments(row){
    const comments=$('wfComments');comments.replaceChildren();
    $('wfThreadTitle').textContent='Izohlar · '+row.commentCount;
    if(!row.commentCount)comments.append(node('p','wf-muted','Hozircha izoh yo‘q.'));
    for(const c of row.comments){
      const el=node('div','wf-reply'),top=byline(c);
      if(c.canRemove)top.append(button('O‘chirish',async()=>{
        if(replying||!confirm('Izohni o‘chirasizmi?'))return;
        await changeComment('removeComment',{comment:c.id});
      },'wf-danger'));
      el.append(top,node('p','wf-body',c.body));comments.append(el);
    }
    $('wfReply').hidden=!account;
    $('wfReplyLogin').hidden=!!account;
  }
  async function viewComments(row){
    target=row.id;replyKey=nonce();
    $('wfThreadTitle').textContent='Izohlar';
    $('wfComments').textContent='Yuklanmoqda…';
    $('wfReply').hidden=$('wfReplyLogin').hidden=true;
    $('wfReplyName').value=alias();$('wfReplyText').value='';
    $('wfReplyError').textContent='';thread.showModal();
    const key=replyKey;
    try{
      const data=await api('one',{id:row.id});
      if(key===replyKey&&thread.open){update(data.post);showComments(data.post)}
    }catch(e){if(key===replyKey)$('wfComments').textContent=e.message}
  }
  async function changeComment(action,fields){
    replying=$('wfReplySend').disabled=$('wfReplyText').readOnly=$('wfReplyName').readOnly=true;
    $('wfReplyError').textContent='';
    try{
      const {post:row}=await api(action,{id:target,...fields});
      update(row);showComments(row);
      if(action==='comment'){
        replyKey=nonce();saveName(fields.name);$('wfReplyText').value='';
        $('wfComments').scrollTop=$('wfComments').scrollHeight;
      }
    }catch(e){$('wfReplyError').textContent=e.message}
    finally{replying=$('wfReplySend').disabled=$('wfReplyText').readOnly=$('wfReplyName').readOnly=false}
  }
  $('wfReply').onsubmit=e=>{
    e.preventDefault();
    if(!replying)changeComment('comment',{body:$('wfReplyText').value.trim(),name:$('wfReplyName').value.trim(),nonce:replyKey});
  };
  $('wfReplyLogin').onclick=()=>{thread.close();signIn('feed#post='+target)};
  function close(dialog){
    if(posting||converting||replying)return;
    const draft=dialog===editor?photos.length||$('wfText').value!==(editing?.body||''):
      dialog===thread&&$('wfReplyText').value.trim();
    if(draft&&!confirm('Yozganlaringiz saqlanmaydi. Yopasizmi?'))return;
    dialog.close();
    if(dialog===editor){photos=[];preview();$('wfText').value=''}
  }
  for(const dialog of [actions,editor,thread]){
    dialog.querySelector('.w-close').onclick=()=>close(dialog);
    dialog.oncancel=e=>{e.preventDefault();close(dialog)};
  }
  $('wfNew').onclick=$('wfFirst').onclick=()=>edit();
  $('wNavPost').onclick=e=>{e.preventDefault();edit()};
  $('wfRefresh').onclick=()=>load();
  more.onclick=()=>load(true);
  for(const el of $('wfTabs').querySelectorAll('button'))el.onclick=()=>select(el.dataset.tab);
  function route(){
    focusId=location.hash.match(/^#post=([a-f0-9]{24})$/)?.[1]||null;
    tab='latest';load();
    if(location.hash==='#new'){history.replaceState(null,'','/sayt/feed');edit()}
  }
  window.addEventListener('hashchange',route);
  route();
}
