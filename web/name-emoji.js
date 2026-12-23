// Curated set shared by website and Android server. Fixed Unicode emoji only.
export const emojiGroups=[
 {id:'status',title:'Premium / Status',items:[
 ['👑','Toj'],['💎','Olmos'],['⭐','Yulduz'],['🌟','Yorqin yulduz'],['🔥','Olov'],['⚡','Chaqmoq'],['💫','Yaltiroq'],['🏆','Kubok'],['🥇','Oltin medal'],['🎖️','Medal'],['🚀','Raketa'],['🛸','Kosmik kema'],['✨','Uchqun'],['💯','Yuz foiz'],['🛡️','Qalqon'],['🇺🇿','O‘zbekiston']]},
 {id:'mood',title:'Kayfiyat / Emotsiya',items:[
 ['😎','Ko‘zoynakli'],['🥰','Mehr'],['😈','Hazilkash'],['😇','Farishta'],['🥳','Bayram'],['🤠','Kovboy'],['🥶','Sovuq'],['🤯','Hayratda'],['🫡','Salom'],['🫶','Mehrli qo‘l'],['❤️','Yurak'],['🖤','Qora yurak'],['🤍','Oq yurak'],['💛','Sariq yurak'],['💙','Moviy yurak'],['💜','Binafsha yurak'],['💚','Yashil yurak'],['🤩','Hayrat'],['🤗','Quchoq'],['😊','Tabassum'],['😂','Kulgi'],['🥹','Ta’sirlanish']]},
 {id:'nature',title:'Hayvonlar / Tabiat',items:[
 ['🦁','Arslon'],['🐺','Bo‘ri'],['🦅','Burgut'],['🐉','Ajdar'],['🦋','Kapalak'],['🐼','Panda'],['🦊','Tulki'],['🐱','Mushuk'],['🐻','Ayiq'],['🦄','Yakkashox'],['🐝','Asalari'],['🦈','Akula'],['🐬','Delfin'],['🐯','Yo‘lbars'],['🐘','Fil'],['🦉','Boyo‘g‘li'],['🌸','Gul'],['🌹','Atirgul']]},
 {id:'hobby',title:'Xobbi / Musiqa / O‘yin',items:[
 ['🎵','Musiqa'],['🎧','Quloqchin'],['🎤','Mikrofon'],['🎬','Kino'],['🎮','O‘yin'],['⚽','Futbol'],['🏀','Basketbol'],['🏎️','Poyga'],['✈️','Samolyot'],['🌍','Yer'],['💻','Kompyuter'],['📸','Kamera'],['☕','Qahva'],['🌙','Oy'],['☀️','Quyosh'],['🎓','Bitiruvchi'],['🎸','Gitara'],['🎹','Pianino'],['📚','Kitoblar'],['🎯','Nishon'],['🚴','Velosiped'],['🏔️','Tog‘'],['🎨','San’at'],['🧩','Pazl']]}
];
export const choices=new Map(emojiGroups.flatMap(group=>group.items));
export function showName(node,name,emoji){
 node.textContent=name;
 if(!choices.has(emoji))return;
 const icon=document.createElement('span');
 icon.className='vn-emoji';icon.textContent=emoji;icon.title=choices.get(emoji);
 icon.setAttribute('role','img');icon.setAttribute('aria-label',icon.title);node.append(icon);
}
