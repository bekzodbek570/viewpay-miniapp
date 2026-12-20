// Device wall time only. No location request, remote clock or stored preview override.
const weekdays=['Yakshanba','Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba'];
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
export const phases=[
  {id:'day',name:'Kunduz',start:6,range:'06:00 – 18:00'},
  {id:'dusk',name:'Shom',start:18,range:'18:00 – 21:00'},
  {id:'night',name:'Tun',start:21,range:'21:00 – 06:00'},
];
export function phaseAt(date){
  const hour=date.getHours();
  const [day,dusk,night]=phases;
  if(hour<day.start||hour>=night.start)return night;
  return hour>=dusk.start?dusk:day;
}
export function localDate(date){
  return weekdays[date.getDay()]+', '+date.getDate()+' '+months[date.getMonth()];
}
export function watchClock(render){
  let timer;
  function refresh(){
    clearTimeout(timer);
    const date=new Date();
    render(date,phaseAt(date));
    if(!document.hidden)timer=setTimeout(refresh,60000-date.getSeconds()*1000-date.getMilliseconds()+20);
  }
  window.addEventListener('pageshow',refresh);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  refresh();
  return refresh;
}

export function mountChorvoq(hero,dayText,trigger,dialog) {
  let preview, current, reset;
  function paint() {
    const chosen=preview || current;
    hero.dataset.sky=chosen.id;
    trigger.setAttribute('aria-label','Chorvoq · '+chosen.name+'. Vaqtni ko‘rish');
  }
  function automatic() {
    clearTimeout(reset);
    preview=null;
    paint();
  }
  watchClock((date,phase)=>{
    const label=localDate(date);
    if(dayText.textContent!==label)dayText.textContent=label;
    current=phase;
    if(document.hidden || !preview)automatic();
    else paint();
    dialog.querySelector('[data-sky=auto] small').textContent=phase.name+' · '+
      String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
  });
  const choices=dialog.querySelector('.w-times');
  for(const phase of phases){
    const button=document.createElement('button');
    button.type='button';
    button.dataset.sky=phase.id;
    button.innerHTML='<i aria-hidden="true"></i><b>'+phase.name+'</b><small>'+phase.range+'</small>';
    choices.append(button);
  }
  trigger.onclick=()=>{
    for(const button of choices.children)button.setAttribute('aria-pressed',String(button.dataset.sky===(preview?.id||'auto')));
    dialog.showModal();
  };
  choices.onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    clearTimeout(reset);
    preview=phases.find(x=>x.id===button.dataset.sky);
    paint();
    dialog.close();
    if(preview)reset=setTimeout(automatic,15000);
  };
  window.addEventListener('pageshow',automatic);
}
