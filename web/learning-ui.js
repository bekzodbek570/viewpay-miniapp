export function el(tag,cls='',...children){
  const node=document.createElement(tag);
  if(cls)node.className='learn-'+cls;
  node.append(...children.filter(item=>item!=null));
  return node;
}
export function btn(label,onClick,cls='secondary'){
  const node=el('button',cls,label);
  node.type='button';
  node.onclick=onClick;
  return node;
}
export function heading(icon,title,right){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
  svg.setAttribute('viewBox','0 0 40 40');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','/web/symbols.svg#'+icon);
  svg.append(use);
  return el('div','title',svg,el('h1','',title),right);
}
export const note=text=>el('p','note',text);
export const sectionTitle=text=>el('h2','subtitle',text);
export function link(text,href,primary=false){
  const a=el('a',primary?'action':'link',text,el('span','','↗'));
  a.href=href;
  a.rel='noopener noreferrer';
  a.target='_blank';
  a.addEventListener('click',event=>{
    const tg=window.Telegram?.WebApp;
    if(tg?.initData&&tg.openLink&&!event.ctrlKey&&!event.metaKey){
      try{tg.openLink(href);event.preventDefault()}catch{}
    }
  });
  return a;
}
export function announce(node){
  node.setAttribute('role','status');
  node.setAttribute('aria-live','polite');
  return node;
}
export function present(root,...nodes){
  root.replaceChildren(...nodes.filter(node=>node!=null));
  root.scrollTop=0;
  window.scrollTo(0,0);
  const title=root.querySelector('h1');
  if(title){title.tabIndex=-1;title.focus({preventScroll:true})}
}
