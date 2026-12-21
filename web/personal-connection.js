// The user's own subscription stays in the dialog and is never sent to
// VibeGo or stored in browser storage. Happ offers the actual VPN controls.
export function happImportLink(value){
  const raw=String(value||'').trim();
  if(raw.length<10||raw.length>2048||/[\u0000-\u0020\u007f]/.test(raw))return null;
  try{
    const url=new URL(raw);
    if(url.protocol!=='https:'||!url.hostname||url.username||url.password)return null;
    return 'happ://add/'+raw;
  }catch{return null}
}
function make(tag,text,className){
  const el=document.createElement(tag);el.textContent=text;
  if(className)el.className=className;
  return el;
}
export async function mountPersonalConnection({anchor,account}){
  if(!anchor||String(account?.initDataUnsafe?.user?.id)!=='8728511614')return;
  let allowed=false;
  try{
    const response=await fetch('/api/site-connection-region',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(6000)});
    allowed=response.ok&&(await response.json()).allowed===true;
  }catch{return}
  if(!allowed||!anchor.isConnected||document.getElementById('wPersonalConnection'))return;
  const entry=make('button','','w-personal-connection');
  entry.type='button';entry.id='wPersonalConnection';
  entry.append(make('strong','⚙ Shaxsiy VPN'),make('span','Administrator sinovi →'));
  const dialog=make('dialog','','w-dialog w-connection-dialog');
  dialog.setAttribute('aria-labelledby','wConnectionTitle');
  const title=make('h2','Shaxsiy VPN ulanishi');title.id='wConnectionTitle';
  const desc=make('p','O‘zingizning amaldagi HTTPS obuna havolangizni kiriting. Havola faqat telefonda qoladi. Ulanish Happ ilovasida tasdiqlanadi.');
  const form=document.createElement('form');form.method='dialog';
  const label=make('label','Obuna havolasi');label.htmlFor='wConnectionInput';
  const input=document.createElement('input');input.id=label.htmlFor;input.type='password';
  input.inputMode='url';input.autocomplete='off';input.spellcheck=false;input.maxLength=2048;input.placeholder='https://…';
  const status=make('p','');status.setAttribute('role','status');
  const open=make('button',"Happ’da qo‘shish",'w-primary');open.type='submit';
  const copy=make('button','INCY uchun nusxalash','w-auth-secondary');copy.type='button';
  const close=make('button','Yopish','w-auth-secondary');close.type='button';close.onclick=()=>dialog.close();
  function valid(){
    const href=happImportLink(input.value);
    status.textContent=href?'':'HTTPS obuna havolasini tekshiring.';
    return href;
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const href=valid();if(!href)return;
    status.textContent="Happ ochilgach obunani qo‘shing va ulanishni tasdiqlang.";
    // The external app, not the web page, establishes the VPN.
    window.location.href=href;
  };
  copy.onclick=async()=>{
    if(!valid())return;
    try{await navigator.clipboard.writeText(input.value.trim());status.textContent="Nusxalandi. INCY ilovasida shaxsiy obunangizni import qiling."}
    catch{status.textContent="Havolani nusxalab, INCY ilovasiga kiriting."}
  };
  dialog.addEventListener('close',()=>{input.value='';status.textContent=''});
  form.append(label,input,open,copy,status,close);dialog.append(title,desc,form);
  document.body.append(dialog);anchor.after(entry);
  entry.onclick=()=>dialog.showModal();
}
