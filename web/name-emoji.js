// Fixed set shared with the website API. No custom HTML, files or badge URLs.
export const choices=new Map([
  ['👑','Toj'],['💎','Olmos'],['🔥','Olov'],['⭐','Yulduz'],['⚡','Chaqmoq'],['🚀','Raketa'],
  ['😎','Ko‘zoynakli'],['🥰','Mehr'],['🤩','Hayrat'],['🤗','Quchoq'],['🥳','Bayram'],['🫡','Salom'],
  ['❤️','Yurak'],['💜','Binafsha yurak'],['💙','Moviy yurak'],['💚','Yashil yurak'],['🖤','Qora yurak'],['🤍','Oq yurak'],
  ['🌙','Oy'],['☀️','Quyosh'],['🌸','Gul'],['🦋','Kapalak'],['🦁','Arslon'],['🐼','Panda'],
  ['⚽','Futbol'],['🏆','Kubok'],['🎧','Quloqchin'],['🎮','O‘yin'],['🎓','Bitiruvchi'],['🇺🇿','O‘zbekiston']
]);

export function showName(node,name,emoji){
  node.textContent=name;
  if(!choices.has(emoji))return;
  const icon=document.createElement('span');
  icon.className='vn-emoji';
  icon.textContent=emoji;
  icon.title=choices.get(emoji);
  icon.setAttribute('role','img');
  icon.setAttribute('aria-label',icon.title);
  node.append(icon);
}
