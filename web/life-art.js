const group=(x,y,s,body)=>`<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const gradient=(id,a,b)=>`<linearGradient id="vl-${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const oval=(x,y,rx,ry,c)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
const path=(d,c)=>`<path d="${d}" fill="${c}"/>`;
function box(x,y,w,h,top,l,r){
  const m=w/2;
  return group(x,y,1,
    path(`M0 0 -${w} -${m}v-${h}l${w} ${m}Z`,l)+
    path(`M0 0 ${w} -${m}v-${h}l-${w} ${m}Z`,r)+
    path(`M0 -${h}l-${w} -${m} ${w} -${m} ${w} ${m}Z`,top));
}
function tree(x,y,s,shade=0){
  const colors=[['#147f7e','#39b797','#b1e36a'],['#126085','#239aa1','#5ce1c4'],['#ad4965','#eb7474','#ffd381']];
  const [a,b,c]=colors[shade%3];
  return group(x,y,s,oval(4,0,15,6,'#04385f45')+path('M-2 0v-22h4V0','#764564')+
    oval(0,-24,14,18,a)+oval(-3,-27,11,15,b)+oval(-5,-33,7,8,c));
}
function windows(side,n,h,offset=0){
  return `<g transform="matrix(${side} -.5 0 1 0 0)">`+repeat(h,j=>repeat(n,i=>{
    const col=(i+2*j+offset)%4;
    return `<rect x="${5+i*10}" y="-${14+j*15}" width="6.8" height="9.5" rx="1" fill="${['#ffe59e','#6ddade','#2c518a','#fff3ba'][col]}"/>`;
  }))+'</g>';
}
function tower(x,y,s,floors,c){
  const h=floors*15+6;
  return group(x,y,s,box(0,0,36,h,c?'#f9b695':'#a2daee',c?'#c8768e':'#507bc4',c?'#864e83':'#304c90')+
    windows(1,3,floors,1)+windows(-1,3,floors,0)+box(0,-h,38,5,c?'#ffdab6':'#cfefff',c?'#f1998e':'#85b9ee',c?'#af6380':'#5785ca')+
    box(0,-h-15,17,8,'#94c2e6','#6283bb','#4769a8')+
    `<path d="M5 -${h+27}v-17" stroke="#406194" stroke-width="3"/>`+oval(5,-h-44,3,3,'#ffb783'));
}
function cottage(x,y,s,villa){
  const h=villa?54:31;
  return group(x,y,s,box(0,0,51,h,'#ffe9b7','#ffe6ab','#e59c82')+
    path(`M-51 -${h+25.5}l25-40 26 65.5Z`,'#fff2cd')+
    path(`M-60 -${h+24}l34-47 60 -30 -34 48Z`,'#ffac72')+
    path(`M4 -${h-6}l-30 -65 60-30 30 65Z`,'#d94c5e')+
    path(`M-29 -${h+59}l-29 42 -6-4 35-49 63-31 6 6 -60 30 30 67 -8 3Z`,'#ff8059')+
    box(22,-h-58,7,35,'#ffc397','#b94459','#853956')+
    windows(1,4,villa?3:1,2)+windows(-1,4,villa?3:1)+
    '<g transform="matrix(1 .5 0 1 0 0)"><rect x="-32" y="-25" width="15" height="25" rx="2" fill="#5c4563"/><rect x="-29" y="-21" width="9" height="9" fill="#ffc16a"/></g>'+
    oval(-26,-h-33,6,6,'#a54459')+oval(-26,-h-33,4,4,'#ffe67e'));
}
function shop(x,y,s,kind){
  const palette=[['#547dc2','#8acce4'],['#e24865','#ffab5d'],['#7463ca','#b3acff'],['#dd9941','#f5cd76'],['#52a568','#acee84'],['#367596','#97d8f6']][kind]||['#547dc2','#8acce4'];
  return group(x,y,s,box(0,0,55,48,'#d3e2ef','#ffd7a3','#ea8c7c')+box(0,-46,58,8,palette[1],palette[0],'#704582')+
    box(0,-58,42,6,'#e1dbd6','#94739d','#705188')+box(6,-80,14,9,'#def7fa','#5f8ba8','#417092')+
    windows(1,5,2)+
    `<g transform="matrix(1 .5 0 1 0 0)"><path d="M-50 -29h45v25h-45z" fill="#385581"/><path d="M-46 -25h14v16h-14zm18 0h8v23h-8zm12 0h8v16h-8" fill="#ffe280"/>
    <path d="M-55 -41H0v10h-55z" fill="#5d3258"/>${repeat(7,i=>`<path d="M${-55+i*8} -40l-6 10v4q4 5 8 0v-4l6-10" fill="${i%2?'#fff5ce':palette[0]}"/>`)}</g>`+
    oval(-28,-83,15,15,palette[0])+
    `<g transform="translate(-39 -94) scale(.93)" stroke="#fff9dc" stroke-linejoin="round" stroke-width="2" fill="none"><path d="${icons[professionsIcon[kind]]}"/></g>`);
}
const professionsIcon=['hammer','chef','book','car','tree','math'];
function car(x,y,s,paint){
  return group(x,y,s,oval(0,0,26,10,'#12305060')+box(0,0,21,10,paint,paint,'#bf4854')+
    path('M-14 -17l2-11 13-6 12 6v11L1-11Z','#365287')+
    path('M-12 -28l13-6 12 6-13 6Z',paint)+path('M1 -22l12-6v10l-12 6Z','#8cdce6')+
    oval(-15,-6,4,5,'#182648')+oval(-4,-1,4,5,'#182648')+oval(4,-8,3,2,'#ffffb3')+oval(16,-14,3,2,'#ffffb3'));
}
const post=(x,y)=>group(x,y,1,`<path d="M0 0v-22" stroke="#385076" stroke-width="3"/>`+oval(0,-24,9,9,'#ffcc6c45')+oval(0,-24,4,4,'#fff3ad'));
const ground=box(320,400,300,30,'#61bc9c','#29679c','#204577')+
  box(320,375,300,10,'#59bb9e','#72d99b','#2a8b83')+
  path('M156 147 186 132 484 282 454 297Z M156 282 454 132 484 147 186 297Z','#aad7c3')+
  path('M160 145 181 134 480 284 459 295Z M160 284 459 134 480 145 181 295Z','#45597d')+
  '<path d="M171 140 469 289M171 289 469 140" stroke="#ffedb9" stroke-width="2.4" stroke-dasharray="9 9"/>'+
  group(316,211,1,'<path d="M-28 1l14-7m-9 10 14-7m-9 10 14-7m21 0 14-7m-9 10 14-7m-9 10 14-7" stroke="#e1fff7" stroke-width="3"/>');
function sky(){
  return `<defs>${gradient('sky','#3746a4','#ffa28f')}${gradient('water','#3575af','#163e74')+gradient('skyTop','#151750','#3746a4')}</defs>
    <path fill="url(#vl-skyTop)" d="M0 -300h640V1H0z"/><path fill="#163e74" d="M0 400h640v360H0z"/>
    <path fill="url(#vl-sky)" d="M0 0h640v210H0z"/>`+
    oval(500,90,78,78,'#ffd99117')+oval(500,90,55,55,'#ffd99124')+oval(500,90,39,39,'#ffe7a4')+
    repeat(45,i=>oval((i*151+i*i*23)%640,-(i*83+i*i*17)%180,1,1,'#ffffff95'))+
    repeat(45,i=>oval((i*113)%640,(i*29+i*i*13)%87,i%3===0?1.6:.8,1,'#ffffff90'))+
    `<g class="vl-cloud" fill="#ffc6b2ac"><path d="M70 53q3-10 15-8 9-22 32-6 13-4 22 7l28 7zm320 19q8-11 18-8 21-24 36 0l38 8zM27 92q16-10 25-6l39 6z"/></g>`+
    path('M0 94 32 102 81 72 147 119 231 63 278 122 389 54 455 97 517 119 612 75 640 100V166H0Z','#7368b1')+
    path('M0 123 48 110 112 90 193 111 272 87 397 109 486 82 542 108 620 97 640 105V175H0Z','#565ba3')+
    repeat(27,i=>`<g transform="translate(${i*25} ${153-(i*41)%53})"><rect width="${20+i%3*5}" height="80" fill="${i%2?'#354e91':'#48599c'}"/><path d="M3 5h4m4 0h4M5 11h5m5 7h3m-12 6h6" stroke="#ffda9280" stroke-width="3"/></g>`)+
    '<path d="M0 158H640V404H0Z" fill="url(#vl-water)"/>'+
    repeat(80,i=>`<rect x="${i*83%640}" y="${166+i*31%226}" width="${i*19%46+7}" height="${i%3+1}" rx="1.5" fill="${i%4?'#80eff634':'#ffbda73f'}"/>`);
}
export function scene(player,trees=0){
  const demo=!player,owned=key=>demo||player.assets.includes(key);
  const planted=demo?9:Math.min(16,trees);
  const job=professionsIcon.map((_,i)=>i).filter(i=>owned('shop'+i));
  let art=sky()+ground+tree(365,104,1,2)+tower(251,156,.67,5,1)+tower(389,151,.62,5,0)+
    tower(319,159,.78,owned('tower')?8:6,0)+tower(354,172,.56,4,1)+
    group(282,170,.63,box(0,0,32,28,'#ffd695','#f6ac80','#ac6687')+windows(1,3,1)+windows(-1,3,1)+
      oval(0,-44,27,25,'#24bcb1')+oval(-5,-52,17,15,'#57ead0')+oval(0,-72,4,6,'#ffda79'))+
    tree(208,170,.8)+tree(426,176,.85)+tree(250,170,.87,1)+tree(296,189,.8)+tree(369,189,.9)+post(339,192)+post(240,191)+
    tree(118,192,.94,1)+tree(80,205,1.05)+tree(216,210,.85,2)+tree(546,202,1.15)+tree(489,185,.98,1);
  art+=box(158,248,73,4,'#f9d99d','#d5a78b','#97758c')+
    (owned('house')?cottage(160,239,1,owned('villa')):group(157,223,1,
      path('M-54 1 -21-42 28-63 56 1 0 26Z','#f3a65b')+path('M-54 1 -21-42 0 26Z','#ffe195')+
      path('M-39 8 -22-20 -13 19Z','#794368')+path('M-22-42v-22l22 4-21 7Z','#ff6572')))+
    tree(97,231,.94)+tree(134,250,.77,2)+tree(201,250,.7)+post(173,258)+
    box(479,252,72,4,'#b3d2c0','#a4aaaa','#7674a8')+
    (job.length?shop(478,240,1,job.includes(player?.job)?player.job:job[0]):group(480,224,.8,
      box(0,0,52,15,'#b2d8d2','#658fc2','#466da0')+box(-15,-25,19,10,'#fdd29a','#cb715e','#954b5a')+
      path('M27-20v-76h9v76M-24-92v-7h88v7Z','#ffbe55')+
      '<path d="M-17-92v29h9" fill="none" stroke="#354273" stroke-width="4"/>'))+
    tree(420,232,.88,2)+tree(556,227,.93)+tree(512,249,.79)+post(444,253);
  art+=`<g class="vl-traffic">${car(0,0,.62,'#ffc951')}</g>`;
  if(owned('car'))art+=car(214,265,.9,'#ff7765');
  if(!demo&&owned('garage'))art+=group(204,239,.5,box(0,0,45,24,'#c7d7e8','#efc06e','#608ba9'));
  if(!demo&&owned('library'))art+=tower(407,130,.5,3,1);
  if(!demo&&owned('marketplace'))art+=shop(408,192,.42,1);
  if(!demo&&owned('solar'))art+=group(380,113,.65,path('M-25 5 0-22 26-9 0 18Z','#244d88')+path('M-14 3 10-19M-4 9 21-14M-17-4 8 10','#9cddff'));
  if(!demo&&owned('stadium'))art+=oval(539,196,26,13,'#6ed3ac')+oval(539,193,20,9,'#3875ae');
  art+=box(320,340,86,5,'#8bd488','#50b893','#298784')+
    oval(320,292,52,28,'#e7d4a9')+oval(320,293,39,19,'#537bba')+oval(320,289,39,19,'#a8e7f2')+oval(320,289,33,15,'#39acc4')+
    (planted>=5?`<g stroke="#c3ffff" stroke-width="4" fill="none"><path d="M290 289q7-57 30 0 21-57 30 0"/><path class="vl-jet" d="M320 288v-44"/></g>`+oval(320,245,4,4,'#dff'):'')+
    post(253,297)+post(387,297)+repeat(planted,i=>{
      const a=i/16*2*Math.PI;
      return tree(320+Math.cos(a)*84,292+Math.sin(a)*40,.64+(i%3)*.07,i%3);
    })+tree(317,349,.77,1);
  return svg('0 0 640 404',art,'scene');
}

/* Continuous six-district plan: same player-owned assets, larger connected city. */
export const cityDistricts=[
  {id:'homes',name:'Turar joy',icon:'home',x:17,y:22},
  {id:'center',name:'Shahar markazi',icon:'tower',x:50,y:22},
  {id:'work',name:'Biznes hududi',icon:'hammer',x:83,y:22},
  {id:'park',name:'Yashil hudud',icon:'tree',x:17,y:71},
  {id:'culture',name:'Ilm va sport',icon:'book',x:50,y:71},
  {id:'transport',name:'Transport',icon:'car',x:83,y:71}
];
export function cityAtlas(player,trees=0){
  const has=id=>player?.assets?.includes(id), w=1440,h=1020;
  const townColors=['#70c6a2','#83ba9b','#6ab3a4','#83c5b2','#8ebca0','#75b7c3'];
  const rect=(x,y,width,height,fill,rx=0)=>`<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="${fill}"/>`;
  const line=(d,stroke,width,dash='')=>`<path d="${d}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" fill="none"${dash?' stroke-dasharray="'+dash+'"':''}/>`;
  let art=rect(0,0,w,h,'#58a78f')+rect(18,18,w-36,h-36,townColors[(player?.city||0)%townColors.length],32);
  // Side streets, district blocks and the river join in one continuous map.
  for(const [x,y,c] of [[35,36,'#9bcb91'],[515,36,'#a4ced0'],[995,36,'#b4ce9c'],[35,566,'#a5d58b'],[515,566,'#b8cdb5'],[995,566,'#9dbacb']]){
    art+=rect(x,y,410,414,'#438e82',24)+rect(x+7,y+7,396,400,c,18);
    art+=rect(x+18,y+28,374,14,'#efe0b3',5)+rect(x+18,y+365,374,16,'#efe0b3',5);
  }
  art+=line('M0 475H1440M0 542H1440','#317eae',55)+rect(0,475,w,67,'#367fb7');
  art+=line('M0 494Q180 467 360 500T720 500T1080 500T1440 500','#9ddcec',3,'17 25')+
    line('M0 525Q180 503 360 525T720 525T1080 525T1440 525','#70b8dd',2,'12 22');
  for(const x of [235,720,1205]){art+=rect(x-34,424,68,155,'#e4d7b6',8)+rect(x-24,424,48,155,'#475971',5)+line(`M${x} 426V577`,'#f8e6a3',3,'12 12')+line(`M${x-32} 479V539M${x+32} 479V539`,'#f4eddd',4);}
  for(const x of [480,960]){art+=line(`M${x} 0V442M${x} 568V1020`,'#d7e5cd',56)+line(`M${x} 0V442M${x} 568V1020`,'#43586e',42)+line(`M${x} 0V442M${x} 568V1020`,'#fff0ae',3,'15 18');}
  for(const y of [265,795]){
    art+=line(`M0 ${y}H1440`,'#e4dfc3',52)+line(`M0 ${y}H1440`,'#506279',38)+line(`M0 ${y}H1440`,'#ffeab1',3,'15 18');
    for(const x of [480,960])art+=line(`M${x-30} ${y-26}h60m-60 12h60m-60 28h60m-60 12h60`,'#e9f4e7',3,'4 7');
  }
  for(const x of [235,720,1205]){
    art+=line(`M${x} 282V442M${x} 570V778`,'#e3e3b5',36)+line(`M${x} 282V442M${x} 570V778`,'#53677b',25)+line(`M${x} 282V442M${x} 570V778`,'#fff0ae',2,'10 13');
  }
  const iconLot=(x,y)=>group(x,y,1,line('M-16 -2 0 -18 16 -2M-12 -4V13H12V-4','#f4edce',3)+line('M-32 24H32','#f4edce',3));
  // The six areas have distinct architecture, with owned properties upgraded in place.
  for(let i=0;i<3;i++){art+=cottage(110+i*112,172,.78,false)+cottage(100+i*112,389,.72,false);}
  art+=rect(278,305,118,124,'#eed0a6',15)+rect(285,312,104,110,'#73bc9e',10);
  art+=has('house')?cottage(339,410,.9,has('villa')):line('M295 326H379V413H295Z','#f4e3bf',4,'9 8')+iconLot(337,369);
  art+=tree(397,412,.8,2)+tree(393,183,.8);
  art+=tower(587,210,.85,5,1)+tower(707,198,.98,has('tower')?10:6,0)+tower(848,210,.85,5,0)+tower(595,395,.72,3,1)+tower(849,399,.78,5,0);
  art+=oval(720,365,45,24,'#dfd0a6')+oval(720,365,35,17,'#378fae')+oval(720,361,24,12,'#8de1e0')+line('M720 359v-35','#efffff',5);
  for(const [i,x,y] of [[0,1050,207],[1,1170,207],[2,1300,207],[3,1055,405],[4,1180,405],[5,1300,405]]){
    art+=has('shop'+i)?oval(x,y,52,24,'#fcdb8f')+shop(x,y,.91,i):shop(x,y,.68,i);
    if(has('shop'+i))art+=oval(x+26,y-80,8,8,'#86f9c0')+line(`M${x+22} ${y-80}l3 3 6-7`,'#18594e',2);
  }
  if(has('marketplace'))art+=shop(1397,392,.48,1);
  // Parks share the player's planted-tree count and keep the existing garden screen.
  art+=oval(140,697,85,42,'#e7d8af')+oval(140,697,71,32,'#59b996')+oval(140,697,43,17,'#47a9cf')+oval(140,693,27,12,'#b6f2ef');
  art+=rect(278,646,120,105,'#dfd08c',22)+rect(291,662,94,72,'#b9d990',15);
  for(let i=0;i<14;i++){const x=62+(i%7)*51,y=938-Math.floor(i/7)*65;art+=tree(x,y,.72+(i%3)*.07,i%3);}
  for(let i=0;i<Math.min(24,Math.max(0,Number(trees)||0));i++){art+=tree(63+(i%8)*47,850+Math.floor(i/8)*45,.55,i%3);}
  // Education/library, school, and the sports field.
  art+=tower(610,750,.84,3,1)+tower(838,750,.85,has('library')?5:3,0);
  art+=rect(553,859,330,116,'#e0c58f',36)+rect(568,871,300,91,'#58a977',25)+rect(583,882,270,69,'#438f72',9);
  art+=line('M718 882V951M583 905H608V930H583M853 905H828V930H853','#e9f7d8',3)+oval(718,917,19,19,'#ffffff25');
  if(has('stadium'))art+=line('M578 872H858Q883 872 883 911V932Q883 975 852 975H583Q553 975 553 941V908Q553 872 578 872','#7698ce',7);
  // Station, garages, parking and vehicles.
  art+=rect(1031,610,348,150,'#7595a2',18)+rect(1044,623,323,123,'#435b75',12);
  for(let i=0;i<4;i++){art+=line(`M1050 ${641+i*29}H1360`,'#a6b0bd',3,'10 8');}
  for(let i=0;i<3;i++)art+=car(1100+i*83,700,.8,['#f5cb6b','#77cef1','#f17e7e'][i]);
  art+=shop(1070,941,.8,3)+tower(1320,948,.63,2,0);
  if(has('garage'))art+=group(1205,948,.9,box(0,0,45,24,'#c7d7e8','#efc06e','#608ba9'));
  if(has('car'))art+=car(1220,915,1,'#ff7463');
  if(has('solar')){for(let i=0;i<4;i++)art+=group(1320+i%2*34,849+Math.floor(i/2)*24,.65,path('M-25 5 0-22 26-9 0 18Z','#244d88')+path('M-14 3 10-19M-4 9 21-14M-17-4 8 10','#9cddff'));}
  for(let i=0;i<18;i++){const x=50+(i%9)*165,y=i<9?244:776;art+=post(x,y)+tree(x+27,y,.53,i%3);}
  art+=`<g class="vl-cityTrafficA">${car(0,262,.6,'#ffbe61')}</g><g class="vl-cityTrafficB">${car(0,275,.63,'#7cbbe5')}</g><g class="vl-cityTrafficC">${car(0,795,.65,'#ed7978')}</g><g class="vl-cityTrafficD">${car(0,808,.65,'#f5d485')}</g>`;
  const walker=(x,y,c)=>group(x,y,1,oval(0,0,6,3,'#25485c55')+path('M-3-15H3L5-6H-5Z',c)+oval(0,-19,4,4,'#ffd9a1')+line('M-2-6l-2 6m6-6 2 6','#29435a',2));
  art+=`<g class="vl-cityWalkA">${walker(0,244,'#e99b59')}</g><g class="vl-cityWalkB">${walker(0,777,'#d58dc1')}</g><g class="vl-cityWalkC">${walker(0,828,'#4e8bd3')}</g>`;
  return svg('0 0 1440 1020',art,'atlasScene');
}

// Four distinct gardens, rendered from local shapes and the player's verified tree count.
export function gardenScene(kind,trees=0,player=null){
  if(kind==='mahalla')return scene(player,trees);
  const planted=Math.max(0,Math.min(22,Number(trees)||0));
  let art=sky()+path('M0 235 270 112 640 218 640 404H0Z','#3e9b81')+path('M0 302 320 198 640 279 640 404H0Z','#2e8170');
  if(kind==='river'){
    art+=path('M0 242Q125 185 260 251T640 240V339Q485 367 310 308T0 339Z','#3289b7')+
      path('M0 283Q143 226 277 286T640 280','none')+
      '<path d="M37 283Q143 247 277 291T603 286" stroke="#abdff0" stroke-width="3" fill="none" stroke-dasharray="14 12"/>'+
      group(285,257,1,path('M-51-28 52-28 65 0-38 0Z','#d4ad76')+path('M-38 0 65 0 65 14-38 14Z','#87623f')+
      '<path d="M-51-33H52M-45-21H57M-35-32v12m35-12v12m35-12v12" fill="none" stroke="#fff2c7" stroke-width="4"/>');
  }else if(kind==='mountain'){
    art+=path('M0 204 125 76 241 204Z','#5d7398')+path('M155 205 320 25 484 205Z','#6079a4')+
      path('M374 207 535 63 640 199Z','#6d87ae')+path('M267 83 320 25 378 89 347 73 324 94 298 74Z','#edf8ff')+
      path('M91 115 125 76 159 115 130 105 115 120Z','#edf8ff')+path('M488 112 535 63 577 112 541 103 526 120Z','#e7f2ff')+
      path('M293 404 265 345 345 282 318 215 344 209 383 291 303 352 341 404Z','#cfbb8c');
  }else{
    art+=group(320,238,1,box(0,0,85,35,'#c7ebcd','#8cc3ad','#4a9d8b')+
      path('M0-99-84-50 0-10 85-50Z','#d2f3e5')+path('M0-99 0-10 85-50Z','#9cd8d0')+
      '<path d="M0-99 0-10M-42-75 0-55 42-75M-85-50 0-10 85-50" stroke="#4c9f96" stroke-width="3" fill="none"/>'+
      '<path d="M-77-48v37m25-23v35m25-23v37M25-25v37m25-49v37m25-49v37" stroke="#effff2" stroke-width="4"/>');
    for(let i=0;i<14;i++){const x=75+i*36,y=i%2?334:320;art+=oval(x,y,15,7,'#257d63')+oval(x,y-9,8,7,['#e7a5e1','#efb863','#f87985'][i%3]);}
  }
  for(let i=0;i<planted;i++){
    const side=i%2?1:-1,row=Math.floor(i/2);
    const x=320+side*(115+row%5*35),y=252+Math.floor(row/5)*55+(row%3)*15;
    art+=tree(x,y,.72+(i%3)*.06,i%3);
  }
  art+=post(92,343)+post(548,343);
  return svg('0 0 640 404',art,'scene');
}
// Sprite geometry is local. No model or player text is inserted into SVG.
const icons={
  home:'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  hammer:'m4 18 9-9 3 3-9 9H4zm5-13 3-3 5 1 5 5-4 4z',
  chef:'M6 17v-4a4 4 0 1 1 2-8 5 5 0 0 1 8 0 4 4 0 1 1 2 8v4zM6 17v4h12v-4M10 12v4m4-4v4',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  car:'m3 11 3-7h12l3 7v7H3zm0 0h18M5 18v2m14-2v2M6 14h2m8 0h2',
  tower:'M3 21h18M5 21V5l10-3v19m0-12h5v12M9 8h2m-2 4h2m-2 4h2',
  math:'M3 6h7M6.5 2.5v7M14 6h7M4 14l5 5m0-5-5 5m10-4h7m-7 4h7',
  star:'m12 2 3 7 7 .5-5.3 5 1.8 7L12 18l-6.5 3.5 1.8-7-5.3-5L9 9z',
  letters:'m2 19 6-14 6 14M4 14h8m10-8h-7m4-2v2m2 0q-1 6-6 8m1-5q2 4 6 5',
  duel:'M3 3l4 1 13 14-2 2L4 7zM14 19l5-5M4 18l5-5m-4 7 5-5m4-6 5-5 2-1-1 4-4 4',
  city:'m2 8 7-4 6 4 7-4v13l-7 4-6-4-7 4zm7-4v13m6-9v13',
  tasks:'M9 4H5v17h14V4h-4M9 2h6v4H9zM8 11l1 1 2-2m2 1h3m-8 5h8',
  shop:'M4 11v10h16V11M2 9l2-6h16l2 6q-2 5-5 1-3 4-5 0-3 4-5 0-3 4-5-1zM9 21v-6h6v6',
  tree:'M12 21v-8m-4 4a5 5 0 0 1-2-9A6 6 0 0 1 18 8a5 5 0 0 1-2 9m-4-3-3-3m3 1 3-3',
  rank:'M7 4h10v5a5 5 0 1 1-10 0zm0 2H3q0 6 5 6m9-6h4q0 6-5 6m-4 2v5m-5 2h10',
  check:'m3 12 6 6L20 6',
  left:'m10 5-7 7 7 7M3 12h18',
  edit:'m3 17 10-10 4 4L7 21H3zm12-12 3-3 4 4-3 3z',
  refresh:'M20 5v6h-6M4 19v-6h6m10-3A8 8 0 0 0 5 8m-1 6a8 8 0 0 0 15 2',
  lock:'M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2',
  coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8.5 9l3.5 7 3.5-7'
};
function svg(box,art,style){
  const node=document.createElementNS('http://www.w3.org/2000/svg','svg');
  node.setAttribute('viewBox',box);
  node.setAttribute('class','vl-'+style);
  node.setAttribute('aria-hidden','true');
  node.innerHTML=art;
  return node;
}
export function icon(name){
  return svg('0 0 24 24',`<path fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" d="${icons[name]}"/>`,'icon');
}
const faces=[
 ['#63d9ca','#eb9d6d','#302845','#2a6393','M13 30Q7 19 16 15L13 8 24 11 33 4 34 9Q57 3 51 31L45 20Q35 28 20 24L16 32Z'],
 ['#fac27f','#ffbe95','#72323b','#ef6353','M9 39Q3 14 23 10Q44 -1 54 22L55 43L46 44L44 25Q30 25 21 17L15 41Z'],
 ['#a1a1ff','#bb7352','#272235','#5276c2','M12 30Q4 25 11 19Q8 10 19 12Q18 3 28 7Q35 -1 41 8Q53 5 51 15Q61 20 51 31L45 26L44 19L22 20L17 29Z'],
 ['#f69fc4','#eaa476','#34213a','#e075a6','M8 39Q3 7 30 7Q55 3 55 38H48L43 21L37 25L34 20L17 28L15 41Z'],
 ['#ffd66c','#edac79','#603728','#278370','M11 29Q6 10 21 11Q28 0 45 9Q50 12 52 29L46 27L42 18Q25 23 21 20L16 32Z'],
 ['#89caff','#b9754f','#241c32','#775fba','M10 40Q7 8 30 8Q53 6 54 42L47 39L44 27L32 16L18 26L16 40Z']
];
export function portrait(index){
  const [bg,skin,hair,shirt,shape]=faces[index];
  return svg('0 0 64 64',`<rect width="64" height="64" rx="17" fill="${bg}"/>
  <path d="M0 49 64 20V64H0" fill="#141039" opacity=".11"/>
  ${index%2?oval(32,32,23,22,hair)+path('M12 34Q8 47 5 50H58Q56 42 51 28',hair):''}
  ${index===5?oval(14,16,10,10,hair)+oval(49,16,10,10,hair):''}
  <path d="M6 64Q9 48 32 48Q55 48 58 64" fill="${shirt}"/><path d="M21 49Q32 61 43 49" stroke="#fff9" stroke-width="4" fill="none"/>
  <rect x="26" y="39" width="12" height="15" rx="6" fill="${skin}"/>
  <g fill="${skin}"><circle cx="15" cy="32" r="5"/><circle cx="49" cy="32" r="5"/><rect x="15" y="12" width="34" height="36" rx="16"/></g>
  <path d="${shape}" fill="${hair}"/>
  ${index===4?'<path d="M10 20Q15 0 38 6Q50 9 51 20" fill="#369984"/><path d="M10 19h48q-7 8-20 4H12" fill="#206963"/>':''}
  <g fill="#282137"><ellipse cx="25" cy="31" rx="1.9" ry="2.7"/><ellipse cx="39" cy="31" rx="1.9" ry="2.7"/></g>
  <path d="M28 39q4 4 8 0" stroke="#7d3840" fill="none" stroke-width="1.9" stroke-linecap="round"/>
  ${index===2||index===3?'<g stroke="#282137" stroke-width="1.5" fill="#fffae522"><circle cx="25" cy="31" r="6"/><circle cx="39" cy="31" r="6"/><path d="M31 30h2"/></g>':''}`,'portrait');
}

