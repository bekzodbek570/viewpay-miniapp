// Rules shared with the single-player web demo. The server replays each action
// against the signed-in player's saved data. Life gold has no monetary value.
export const dayKey=(now=Date.now())=>new Date(Number(now)+3*3600000).toISOString().slice(0,10);

export const professions=[
  {name:'Quruvchi',icon:'hammer',work:'Yangi uy loyihasi',shop:'Qurilish firmasi',perks:'Buyurtma oling va uy quring.'},
  {name:'Oshpaz',icon:'chef',work:'Tushlik buyurtmasi',shop:'Restoran',perks:'Taom tayyorlang va restoran oching.'},
  {name:'Ustoz',icon:'book',work:'Sinfdagi dars',shop:'O‘quv markazi',perks:'Dars bering va maktab oching.'},
  {name:'Haydovchi',icon:'car',work:'Shahar yetkazmasi',shop:'Transport markazi',perks:'Buyurtmalarni yetkazing.'},
  {name:'Bog‘bon',icon:'tree',work:'Bog‘ni parvarishlash',shop:'Issiqxona',perks:'O‘simliklar yetishtiring.'},
  {name:'Dasturchi',icon:'math',work:'Raqamli loyiha',shop:'Texnologiya markazi',perks:'Raqamli xizmat yarating.'}
];
export const names=['Chaqmoq','Yulduz','Lochin','Ziyo','Zukko','Nihol','Quyosh','Oltin','Dono','Samo','Uchqun','Chinor'];
export const cities=[
  ['Toshkent','O‘zbekiston'],['Namangan','O‘zbekiston'],['Uchqo‘rg‘on','O‘zbekiston'],
  ['Andijon','O‘zbekiston'],['Farg‘ona','O‘zbekiston'],['Qo‘qon','O‘zbekiston'],
  ['Samarqand','O‘zbekiston'],['Buxoro','O‘zbekiston'],['Qarshi','O‘zbekiston'],
  ['Urganch','O‘zbekiston'],['Nukus','O‘zbekiston'],['Navoiy','O‘zbekiston'],
  ['Termiz','O‘zbekiston'],['Jizzax','O‘zbekiston'],['Guliston','O‘zbekiston'],
  ['Moskva','Rossiya'],['Sankt-Peterburg','Rossiya'],['Qozon','Rossiya'],
  ['Novosibirsk','Rossiya'],['Olmaota','Qozog‘iston'],['Ostona','Qozog‘iston'],
  ['Dushanbe','Tojikiston'],['Bishkek','Qirg‘iziston'],['Istanbul','Turkiya']
];
export const market=[
  {id:'house',name:'Shinam uy',price:500,boost:50,icon:'home'},
  {id:'car',name:'Shahar avtomobili',price:1200,boost:100,icon:'car'},
  ...professions.map((p,i)=>({id:'shop'+i,name:p.shop,price:2500,job:i,boost:250,icon:p.icon})),
  {id:'villa',name:'Ikki qavatli uy',price:4800,boost:300,needs:'house',icon:'tower'},
  {id:'tower',name:'Biznes minorasi',price:9800,boost:600,needs:'villa',icon:'tower'},
  {id:'bike',name:'Velosiped',price:300,boost:25,icon:'car'},
  {id:'garage',name:'Garaj',price:1900,boost:150,needs:'car',icon:'home'},
  {id:'marketplace',name:'Mahalla bozori',price:3600,boost:280,icon:'shop'},
  {id:'library',name:'Shahar kutubxonasi',price:5300,boost:350,icon:'book'},
  {id:'solar',name:'Quyosh elektr stansiyasi',price:7200,boost:450,icon:'star'},
  {id:'stadium',name:'Sport majmuasi',price:12500,boost:800,needs:'tower',icon:'rank'}
];
export const boost=p=>market.reduce((n,a)=>n+(p.assets.includes(a.id)?a.boost:0),0);
export const level=xp=>1+Math.floor(xp/100);
export const projects=['Mahalla bog‘i','Favvorali maydon','Yashil xiyobon','Botanika bog‘i','Gullar xiyoboni','Mevali bog‘','Yulduzlar bog‘i','Bolalar maydoni'];
export const gardens=[
  {id:'mahalla',title:'Mahalla bog‘i',description:'Shaharingizning birinchi yashil hududi.',xp:0,icon:'tree'},
  {id:'river',title:'Daryo bo‘yidagi bog‘',description:'Suv bo‘yida salqin xiyobon.',xp:30,icon:'city'},
  {id:'mountain',title:'Tog‘ bog‘i',description:'Tog‘ etagida daraxtlar o‘stiring.',xp:70,icon:'tree'},
  {id:'botanical',title:'Botanika bog‘i',description:'Gullar va nodir o‘simliklar bog‘i.',xp:120,icon:'star'}
];
export const gardenDone=id=>id==='mahalla'?'plant':'plant:'+id;
export function gardenCounts(p){
  const values=p.gardens||{},other=gardens.slice(1).reduce((n,g)=>n+Math.max(0,Number(values[g.id])||0),0);
  return Object.fromEntries(gardens.map(g=>[g.id,g.id==='mahalla'?Math.max(0,p.trees-other):Math.max(0,Number(values[g.id])||0)]));
}
export function project(trees){
  let stage=0,base=0,size=5;
  while(trees>=base+size){base+=size;stage++;size=Math.min(100,size*2)}
  return {stage,goal:base+size,count:trees-base,size,title:projects[stage%projects.length]};
}
const valid=(list,index)=>Number.isInteger(index)&&index>=0&&index<list.length;
export class RuleError extends Error{}
const check=(condition,message='Tanlovni tekshiring.')=>{if(!condition)throw new RuleError(message)};
export function normalizeCityName(value){
    const normalized=typeof value==='string'?value.normalize('NFC').trim().replace(/ +/g,' '):'';
    check(normalized.length>=2&&normalized.length<=32&&/^[\p{L}\p{N}][\p{L}\p{N} .’‘ʻ'\-]*$/u.test(normalized),'Shahar nomi 2–32 ta harf yoki raqam bo‘lsin.');
    return normalized;
  }
  export function cityName(p){return p.cityName||cities[p.city][0];}
  export function createPlayer({face,city,job,name,cityName:custom},day){
  check(Number.isInteger(face)&&face>=0&&face<6&&valid(cities,city)&&valid(professions,job)&&valid(names,name));
  return {face,city,cityName:custom==null?cities[city][0]:normalizeCityName(custom),job,name,known:[job],assets:[],day,done:[],scores:{},cash:200,xp:0,trees:0,version:1};
}
export function today(player,day){
  if(!player||player.day===day)return player;
  const {duel,rival,decision,scores,...saved}=player;
  return {...saved,day,done:[],scores:{}};
}
export function tasks(p){
  const job=professions[p.job];
  return [
    {id:'math',icon:'math',title:'Tezkor hisob',desc:'Murakkab matematik masala',reward:300,xp:10},
    {id:'work',icon:job.icon,title:job.work,desc:job.name+' · 3 ta topshiriq',reward:450+boost(p),xp:20},
    {id:'story',icon:'star',title:'Kun voqeasi',desc:'Qarorni siz qabul qilasiz',reward:200,xp:10},
    {id:'words',icon:'letters',title:'Ingliz tili',desc:'10 ta murakkab ingliz tili savoli',reward:500,xp:25},
    {id:'read',icon:'book',title:'Kitobxon',desc:'Matn tahlili va 2 ta mantiqiy savol',reward:700,xp:25},
    {id:'duel',icon:'duel',title:'Do‘st bilan bahs',desc:'5 ta savol · birinchi javob hisoblanadi',reward:1000,xp:30},
    {id:'cityplan',icon:'city',title:'Shahar rejalashtirish',desc:'3 ta shahar masalasi',reward:650,xp:35},
    {id:'nature',icon:'tree',title:'Tabiatni asrash',desc:'3 ta kundalik ekologik masala',reward:550,xp:30},
  ];
}
export const dailyBonus={reward:750,xp:50};
export const dailySolo=p=>tasks(p).filter(t=>t.id!=='duel');
export const bonusReady=p=>dailySolo(p).every(t=>p.done.includes(t.id)&&(!p.scores?.[t.id]||p.scores[t.id].hits>0))&&!p.done.includes('daily-bonus');
export const achievements=p=>[
  {title:'Birinchi uy',description:'Shinam uy sotib oling',count:Number(p.assets.includes('house')),goal:1,icon:'home'},
  {title:'Shahar ustasi',description:'100 tajriba to‘plang',count:p.xp,goal:100,icon:'rank'},
  {title:'Ko‘p kasb egasi',description:'3 ta kasbni o‘rganing',count:p.known.length,goal:3,icon:'hammer'},
  {title:'Yashil shahar',description:'10 ta ko‘chat eking',count:p.trees,goal:10,icon:'tree'},
  {title:'Tadbirkor',description:'3 ta biznes oching',count:p.assets.filter(id=>/^shop\d+$/.test(id)).length,goal:3,icon:'shop'},
  {title:'Shahar bunyodkori',description:'8 ta mulk sotib oling',count:p.assets.length,goal:8,icon:'tower'}
];
const jobId=id=>typeof id==='string'&&/^job[0-9]+$/.test(id)&&valid(professions,Number(id.slice(3)));
export const lesson=(i)=>({id:'job'+i,title:professions[i].name+' bo‘lish',icon:professions[i].icon,desc:'5 ta amaliy mashq · bir martalik',reward:5000,xp:50});

function mix(seed){
  let h=0;
  for(const c of seed)h=(Math.imul(33,h)+c.charCodeAt(0))>>>0;
  return n=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return Math.floor(h*n/4294967296)};
}
function sorted(list,r){
  const arr=[...list];
  for(let i=arr.length-1;i>0;i--){
    const j=r(i+1);[arr[i],arr[j]]=[arr[j],arr[i]];
  }
  return arr;
}
function quiz(r,prompt,answer,b,c,explanation,passage){
  const choices=sorted([answer,b,c].map(String),r);
  return {prompt,choices,correct:choices.indexOf(String(answer)),explanation,passage};
}
function numeric(prompt,value,step,explanation,unit=''){
  const show=n=>String(Number(n.toFixed(3)))+unit;
  return [prompt,show(value),show(value-step),show(value+step),explanation];
}
function difficultMath(r){
  const n=3+r(7),m=5+r(5),a=15+r(11),b=8+r(7),base=200*(8+r(20)),total=a+b+12,overlap=3+r(5);
  const x=3+r(6),y=x+4+r(6),ratio=2+r(4),p=2+r(4),q=p+1+r(4);
  return [
    numeric('Narxi '+base+' tanga bo‘lgan buyum dastlab 15%, keyin qolgan narxidan yana 10% arzonlashtirildi. Yakuniy narx?',base*765/1000,base/20,'Foizlar ketma-ket ko‘paytiriladi: 0,85 × 0,90 = 0,765.',' tanga'),
    numeric('Bir ustaga ishni yolg‘iz tugatish uchun '+3*n+' soat, ikkinchisiga '+6*n+' soat kerak. Birga ishlasa, necha daqiqada tugatadi?',120*n,30,'Birgalikdagi tezlik: 1/(3n)+1/(6n); jami vaqt 2n soat.',' daqiqa'),
    numeric(total+' kishidan '+a+' nafari shaxmat, '+b+' nafari futbol bilan shug‘ullanadi. '+overlap+' nafari ikkala mashg‘ulotda ham bor. Hech birida yo‘q kishilar soni?',total-a-b+overlap,2,'Ikki to‘plam kesishmasi bir marta hisobga olinadi.'),
    numeric('x² − '+(x+y)+'x + '+x*y+' = 0 tenglamaning katta ildizini toping.',y,2,'Viyet teoremasi: ildizlar yig‘indisi '+(x+y)+', ko‘paytmasi '+x*y+'.'),
    numeric('Poyezd yo‘lning '+n+' km qismini 30 km/soat, shuncha qismini 60 km/soat tezlikda bosib o‘tdi. Butun yo‘ldagi o‘rtacha tezlik?',40,5,'O‘rtacha tezlik jami masofa / jami vaqt; tezliklarning oddiy o‘rtachasi emas.',' km/soat'),
    numeric('Ikki sonning nisbati '+p+':'+q+', yig‘indisi '+(p+q)*m+'. Katta son bilan kichik son ayirmasi qancha?',Math.abs(p-q)*m,1,'Bir ulush '+m+' ga teng.'),
    numeric('Bir loyiha mablag‘ining 1/4 qismi sarflandi, qolganining 2/5 qismi ham sarflandi. Boshlang‘ich '+base+' tangadan qancha qoldi?',base*45/100,base/20,'Qolgan ulush 3/4 × 3/5 = 9/20.',' tanga'),
    numeric('Geometrik ketma-ketlik '+n+', '+n*ratio+', '+n*ratio*ratio+', … . 6-hadni toping.',n*ratio**5,n*ratio,'Har bir keyingi had avvalgisidan '+ratio+' marta katta.'),
    numeric('3 ta turli rang, 4 ta uslub va '+m+' ta o‘lchamdan bittadan tanlanadi. Rangning bir turi taqiqlangan bo‘lsa, nechta variant?',8*m,m,'Ko‘paytirish qoidasi: 2 × 4 × '+m+'.'),
    numeric('Suv idishi 120 litr. Avval suvning 40% i olindi, keyin qolgan suvga 18 litr qo‘shildi. Idishdagi suv hajmi?',90,6,'120 ning 60% i 72, unga 18 qo‘shiladi.',' litr'),
    ['Agar barcha rassomlar ijodkor, ba’zi ijodkorlar muhandis bo‘lsa, qaysi xulosa majburiy to‘g‘ri?','Barcha rassomlar ijodkor','Ba’zi rassomlar albatta muhandis','Barcha muhandislar rassom','Berilgan ma’lumotdan boshqa kesishmalar kafolatlanmaydi.'],
    numeric('Bir guruhda '+n+' kishining o‘rtacha ko‘rsatkichi 76, yana '+n+' kishiniki 88. 4 ta yangi kishining o‘rtachasi 70. Barcha ko‘rsatkichlar yig‘indisi?',164*n+280,20,'Har guruhning o‘rtachasi uning kishilar soniga ko‘paytiriladi.')
  ];
}
function difficultJob(job,r){
  const n=4+r(6),m=3+r(5),k=6+r(5),base=200*(10+r(10)),a=10+r(5),b=3+r(5);
  const rooms=n*m*2-4;
  const rows=[
    [
      numeric('Xona '+n+' × '+m+' m. Har qutida 1,5 m² plitka bor. 12% zahira bilan kamida nechta butun quti buyurtma qilasiz?',Math.ceil(n*m*112/150),1,'Yuza 1,12 ga ko‘paytiriladi, quti maydoniga bo‘linadi va yuqoriga yaxlitlanadi.'),
      numeric('2 ta devorning har biri '+n+' × '+m+' m. 4 m² eshik-deraza ayriladi. Ikki qatlam bo‘yoq har litri 5 m² bo‘yasa, kamida necha butun litr kerak?',Math.ceil(rooms*2/5),1,'Avval sof yuza, keyin qatlamlar soni va sarf hisoblanadi.',' litr'),
      numeric('Uzunligi '+n+' m, eni '+m+' m, qalinligi 0,15 m beton pol uchun 5% zaxira bilan necha litr beton kerak?',n*m*150*105/100,75,'m³ ni litrga aylantirish: 1 m³ = 1000 l.',' l'),
      numeric('1:50 masshtabdagi rejada xona '+n+' sm × '+m+' sm. Haqiqiy polning yuzi necha dm²?',n*m*25,25,'1 sm = 0,5 m = 5 dm.',' dm²'),
      numeric('Materialga '+base+' tanga ketadi. 12% narx oshishi va yana 5% zaxira qo‘shilsa, jami?',base*112*105/10000,base/20,'O‘zgarishlar ketma-ket ko‘paytiriladi.',' tanga'),
      numeric('Bir brigada ishni '+n+' kunda, ikkinchisi '+2*n+' kunda tugatadi. Ular birga bir kunda ishning k/'+(2*n)+' qismini bajaradi. k ni toping.',3,1,'1/n +1/(2n) = 3/(2n).')
    ],
    [
      numeric('8 porsiyaga '+k*80+' g mahsulot ketadi. 20 porsiya va 10% zaxira uchun necha gramm?',k*220,20,'20/8 × 1,1 = 2,75.',' g'),
      numeric('Bir taomning tayyor massasi xom massasining 80% iga teng. '+n*800+' g tayyor taom uchun necha gramm xom mahsulot kerak?',n*1000,200,'Tayyor massa 0,8 ga bo‘linadi.',' g'),
      numeric('Mahsulot narxi '+base+' tanga. 15% chegirma qo‘llanib, keyin 10% xizmat qo‘shildi. Jami?',base*935/1000,base/20,'0,85 × 1,10 = 0,935.',' tanga'),
      numeric('3 ta pech har biri 18 daqiqada 4 porsiya qiladi. '+k*12+' porsiyani pishirish uchun kamida necha daqiqa kerak?',k*18,18,'Bir partiya 12 porsiya, partiyalar soni '+k+'.',' daqiqa'),
      numeric('3:2 nisbatda xamir suyuqlik va un aralashmasi. Jami '+n*500+' g. Un (2 ulush) necha gramm?',n*200,100,'5 ulushdan 2 ulush.',' g'),
      numeric('24 buyurtmaning 1/3 qismi salat, qolganining 3/4 qismi asosiy taom. Nechta asosiy taom?',12,2,'24−8 =16; 16 × 3/4 =12.')
    ],
    [
      numeric('Imtihon bahosi 60% yozma ish va 40% loyiha. Ballar 85 hamda 95. Yakuniy ball?',89,2,'85×0,6 +95×0,4 =89.'),
      numeric('Sinfda '+(n*4)+' o‘quvchi bor. 25% kelmadi, kelganlarning 1/3 qismi guruhda ishladi. Guruhda nechta?',n,2,'Kelganlar 3n, uchdan biri n ga teng.'),
      numeric('5 ta darsning har biri 45 daqiqa. Oralarida 4 ta 7 daqiqalik tanaffus bor. Darslar 8:00 da boshlansa, jami necha daqiqada tugaydi?',253,7,'5×45+4×7.',' daqiqa'),
      numeric('Sinfdagi '+n+' kishilik guruh o‘rtachasi 72, yana '+n+' kishilik guruh o‘rtachasi 90. Umumiy o‘rtacha?',81,3,'Guruhlar teng hajmda, o‘rtachalar o‘rtasi 81.'),
      ['Barcha ishtirokchilar topshiriqni bajardi. Ba’zi topshiriq bajarganlar sertifikat olmadi. Qaysi xulosa aniq?','Sertifikat olmagan ayrim topshiriq bajarganlar bor','Barcha ishtirokchilar sertifikatsiz','Hech bir ishtirokchi bajarmadi','Faqat berilgan ma’lumotdan kafolatlangan xulosani tanlang.'],
      numeric('30 o‘quvchining 18 nafari matematika, 15 nafari til to‘garagiga qatnashadi, 9 nafari ikkalasiga. Hech biriga qatnashmaydiganlar?',6,2,'30−(18+15−9)=6.')
    ],
    [
      numeric('Yo‘lning birinchi yarmi 40 km/soat, ikkinchi yarmi 80 km/soat. Butun yo‘ldagi o‘rtacha tezlik qancha  km/soat (eng yaqin butun son)?',53,7,'Teng masofalarda 2/(1/40+1/80)=53,33.'),
      numeric('Bir yo‘l '+n*60+' km. Uning 2/3 qismi 60 km/soat, qolgan qismi 30 km/soat. Jami necha daqiqa?',n*80,20,'Ikki bo‘lak uchun vaqtni alohida hisoblang.',' daqiqa'),
      numeric('Yoqilg‘i nazariy sarfi 100 km ga 8 litr. '+n*50+' km yo‘lda 15% qo‘shimcha sarf bilan qancha litr?',n*4.6,2,'Masofa uchun asosiy sarf ×1,15.',' l'),
      numeric('Yetkazma 2 soat davom etdi, 35 daqiqa to‘xtash bo‘ldi. Bosib o‘tilgan 85 km uchun real harakatdagi tezlik?',60,8,'Harakat vaqti 85 daqiqa=85/60 soat.',' km/soat'),
      numeric('Buyurtma qiymati '+base+' tanga. Avval 12% xarajat ayriladi, qoldiqning 20% i jamg‘ariladi. Jamg‘arma necha tanga?',base*176/1000,base/20,'0,88 × 0,20 =0,176.',' tanga'),
      numeric('4 ta manzil o‘rtacha '+m+' daqiqa. Yana 2 ta manzil 15 daqiqadan. Barcha 6 manzilning jami to‘xtash vaqti?',4*m+30,4,'4m + 2×15.',' daqiqa')
    ],
    [
      numeric('Bog‘ '+n+' × '+m+' m. Maydonning 25% i yo‘lak uchun, qolgan har 2 m² uchun 1 ko‘chat. Ko‘pi bilan nechta ko‘chat joylashadi?',Math.floor(n*m*.75/2),1,'Maydonning 75% ini 2 ga bo‘lib pastga yaxlitlang.'),
      numeric('120 litr suvning 15% i bug‘landi, qolganining 1/3 qismi sarflandi. Qancha litr qoldi?',68,6,'120×0,85×2/3=68.',' l'),
      numeric('Hosil '+n*100+' kg edi. Birinchi yilda 20% oshib, ikkinchi yilda 10% kamaydi. Ikkinchi yil hosili?',n*108,10,'1,2 ×0,9=1,08.',' kg'),
      numeric('1,5 m uzunlik, 2 m kenglik, 0,4 m chuqur gulzorga necha litr tuproq kerak?',1200,100,'1,5×2×0,4=1,2 m³ =1200 l.',' l'),
      numeric('4 qatorning har biriga '+n+' ta, 3 qatorning har biriga '+m+' ta ko‘chat kerak. 10% zaxira bilan kamida nechta?',Math.ceil((4*n+3*m)*11/10),1,'Jami ko‘chat ×1,1, butun songa yuqoriga yaxlitlanadi.'),
      numeric('Bir bog‘ga '+base+' tanga ajratilgan. 3/8 qismi suv tizimiga va qolganining 2/5 qismi ko‘chatga. Qoldiq?',base*375/1000,base/20,'Qolgan ulush 5/8 ×3/5=3/8.',' tanga')
    ],
    [
      numeric('Dastur ichma-ich ikkita siklda ishlaydi: tashqi '+n+' marta, ichki esa tashqi indeks 1 dan '+n+' gacha har safar shu indeks marta. Jami amal soni?',n*(n+1)/2,2,'1+2+…+n=n(n+1)/2.'),
      ['Ikkilik sanoq tizimida 110101₂ soni o‘nlikda qancha?',53,51,55,'32+16+4+1=53.'],
      numeric('8 MB hajmdagi fayl avval 25% siqildi, keyin qolgan hajm 50% ga siqildi. Yakuniy hajm?',3,1,'8×0,75×0,5=3.',' MB'),
      ['x=true, y=false, z=true. (x AND y) OR (NOT y AND z) natijasi?','true','false','Aniqlanmaydi','Birinchi qism false, ikkinchi qism true.'],
      numeric('Algoritm '+n+' element uchun har bir boshqa element bilan faqat bir marta juftlik yaratadi. Nechta turli juftlik?',n*(n-1)/2,1,'Takrorlanmaydigan juftliklar soni n(n−1)/2.'),
      numeric('0 dan boshlanuvchi indeksda '+n+' × '+m+' matritsaning so‘nggi elementi tekis qator-bo‘yicha massivning qaysi indeksida?',n*m-1,1,'Jami elementlar soni n×m; oxirgi indeks jami−1.')
    ]
  ];
  return rows[job]||rows[0];
}
const advancedEnglish=[
  ['If she ___ the evidence earlier, she would have changed her decision.','had seen','would see','has seen','Third conditional: if + past perfect.'],
  ['Not only ___ the deadline, but he also improved the report.','did he meet','he met','has he meet','Inversion after not only.'],
  ['By the time you arrive, the meeting ___.','will have finished','would finish','has been finished','Future perfect for completion before a future time.'],
  ['I wish I ___ more carefully before signing the contract yesterday.','had read','read','would read','Past regret: wish + past perfect.'],
  ['The book, ___ author lives abroad, won a prize.','whose','whom','which','Whose expresses possession.'],
  ['Despite ___ on the project for weeks, they missed the deadline.','having worked','they worked','to work','Despite is followed by a noun or gerund.'],
  ['He denied ___ the confidential document.','having copied','to copy','that copying','Deny takes a gerund.'],
  ['Had I known about the delay, I ___ a different route.','would have taken','will take','had taken','Inverted third conditional.'],
  ['The proposal is feasible. “Feasible” so‘zining eng yaqin ma’nosi?','possible to carry out','impossible to understand','already completed','Feasible means practicable.'],
  ['“Mitigate the impact” iborasi nimani anglatadi?','reduce the harmful effect','increase the influence','ignore all consequences','Mitigate means reduce severity.'],
  ['Choose the sentence with correct parallel structure.','She likes reading, hiking and swimming.','She likes reading, to hike and swimming.','She likes to read, hiking and swim.','Parallel verbs use consistent forms.'],
  ['Hardly ___ the train left when the storm began.','had','did','was','Hardly had … when is standard inversion.'],
  ['The research findings ___ that the original assumption was incomplete.','indicate','indicates','indicating','Plural subject findings takes indicate.'],
  ['I would rather you ___ the file until the review is complete.','did not publish','do not published','will not publish','Would rather + past simple for another person’s present action.'],
  ['“Although the results were promising, they were inconclusive.” Xulosa?','The evidence was not decisive.','The results proved the hypothesis.','The experiment was never conducted.','Inconclusive means not enough for a definite conclusion.']
];
const advancedRead=[
  ['Suv muammosi','Shaharda eski quvurlar 30% suvni yo‘qotar edi. Boshqaruv yangi quvurlar o‘rnatdi va aholi soni ham oshdi. Yangi yilda jami yetkazilgan suv ko‘paydi, biroq bir kishiga to‘g‘ri keladigan suv kamaydi. Boshqaruv faqat umumiy hajmni e’lon qildi. Mustaqil tahlilchi aholi sonini ham hisobga olish kerakligini aytdi.',
    ['Yangi quvurlar samarasini baholash uchun qaysi qo‘shimcha ma’lumot eng zarur?','Aholi soni va yo‘qotilgan suv ulushi','Quvurlarning rangi','E’lon qilingan hisobot shrifti','Umumiy hajm bir kishiga to‘g‘ri keladigan hajmni o‘zi ko‘rsatmaydi.'],
    ['Matndan qanday xulosa kafolatlanadi?','Umumiy hajm ortishi odam boshiga suv ortishini kafolatlamaydi','Yangi quvurlar mutlaqo foydasiz','Aholi soni kamaygan','Matnda jami va odam boshiga hajm turli yo‘nalishda o‘zgargan.']],
  ['Yashil transport','Mahallada avtomobil o‘rniga velosiped yo‘lagi qurildi. Birinchi haftada velosipedchilar ko‘paydi, lekin yomg‘irli ikkinchi haftada son kamaydi. Ikki oy o‘tgach, odamlarning yarmidan ko‘pi qisqa masofaga velosipedda borishini aytdi. Tadqiqotchi natijani baholashda mavsum va masofa kabi omillarni alohida ko‘rdi.',
    ['Bir haftalik pasayish nega loyiha muvaffaqiyatsizligini isbotlamaydi?','Ob-havo vaqtinchalik ta’sir qilishi mumkin','Velosipedlar yo‘qolgan','Har hafta aynan bir xil bo‘ladi','Tashqi omil qisqa muddatli sonlarga ta’sir qilishi mumkin.'],
    ['Qaysi usul uzoq muddatli natijani yaxshiroq baholaydi?','Bir necha oy davomida bir xil sharoit va masofalarni solishtirish','Faqat eng yomg‘irli kunni tanlash','Faqat eng yaxshi bitta kunni hisoblash','Bir nechta davrni o‘lchash bir martalik o‘zgarishdan yaxshiroq.']],
  ['Kutubxona tanlovi','Kutubxona 100 ta yangi kitob uchun bir xil budjet ajratdi. Birinchi taklif ko‘p arzon kitob oladi, lekin mavzular takrorlanadi. Ikkinchi taklif kamroq kitob oladi, ammo o‘quvchilarning eng ko‘p so‘ralgan barcha mavzularini qamrab oladi. Kutubxonachi tashrifchilar ehtiyojini asosiy mezon deb belgiladi.',
    ['Kutubxonachi mezoniga qaysi taklif mos?','Ikkinchi, chunki mavzular ehtiyojni qamrab oladi','Birinchi, chunki son har doim muhimroq','Ikkala taklif bir xil','Belgilangan mezon son emas, ehtiyoj qamrovi.'],
    ['Qaror uchun qanday qo‘shimcha o‘lchov foydali?','Mavzular kesimida kitob so‘rovlari va foydalanish','Muqova rangining o‘rtachasi','Do‘konning logotipi','Ehtiyojni o‘lchash eng ko‘p so‘ralgan mavzularni aniqlaydi.']]
];
function challengingCity(r){
  const n=5+r(6),m=4+r(5);
  return [
    numeric('Mahallada '+n+' ta makonning har biriga '+m+' tadan chiroq rejalashtirilgan. 15% zaxira bilan kamida nechta chiroq xarid qilinadi?',Math.ceil(n*m*115/100),1,'Jami son 1,15 ga ko‘paytirilib yuqoriga yaxlitlanadi.'),
    numeric('3000 tanga shahardagi 3 loyiha uchun 2:3:5 nisbatda ajratiladi. Ikkinchi loyiha ulushi?',900,150,'10 ulushdan 3 tasi.',' tanga'),
    numeric('Aholi 1200 dan 1500 ga o‘sdi. Xizmat punktlari soni 6 dan 8 ga oshdi. Avvalgi har punktga to‘g‘ri kelgan aholi 200 edi. Yangi o‘rtacha?',187.5,12.5,'1500/8=187,5.'),
    ['Qaysi chora yo‘l qurilishida eng adolatli qarorni beradi?','Xarajat, xavfsizlik va aholi ehtiyojini birga baholash','Faqat eng arzon variant','Faqat bitta kishining istagi','Ko‘p mezonli qaror turli tomonlarni hisobga oladi.'],
    numeric('Shahar poligoni 700 tonna chiqindi qabul qiladi. 20% qayta ishlansa va qoldiqning 10% kompostga yuborilsa, poligonga necha tonna qoladi?',504,14,'700×0,8×0,9.',' tonna'),
    numeric('Ikki avtobus 12 va 18 daqiqada bir keladi. Bir vaqtda kelgan bo‘lsa, qayta bir vaqtda necha daqiqadan so‘ng keladi?',36,6,'EKUK(12,18)=36.',' daqiqa')
  ];
}
function challengingNature(r){
  const n=4+r(7);
  return [
    numeric('Idish 240 litr suvni saqlaydi. 25% suv sug‘orishga, qolganining 2/5 qismi yuvishga sarflandi. Qancha litr qoldi?',108,12,'240×0,75×0,6=108.',' l'),
    numeric('Bir uskunaning sarfi 100 kWh. Tejamkor model 15%, keyingi sozlash esa qolgan sarfdan yana 20% tejaydi. Yangi sarf?',68,5,'100×0,85×0,8.',' kWh'),
    numeric('Bog‘dagi ko‘chatlar soni '+n*20+'. Birinchi yili 10% i quridi, ikkinchi yili qolganlarning 10% i quridi. Eng yaqin butun ko‘chat soni?',Math.round(n*20*.81),2,'0,9×0,9=0,81.'),
    ['Tajriba: ikkita bir xil o‘simlikdan biri ko‘proq yorug‘lik oldi, lekin u ham ko‘proq sug‘orildi. Yorug‘lik ta’sirini aniq ajratish uchun nima qilish kerak?','Suvni teng qilib, faqat yorug‘likni o‘zgartirish','Ikkita shartni yana birga o‘zgartirish','Faqat eng baland o‘simlikni tanlash','Bitta mustaqil o‘zgaruvchi qolishi zarur.'],
    numeric('60 kg chiqindining 40% i qog‘oz, qog‘ozning 75% i qayta ishlashga yaroqli. Qancha kg qog‘oz qayta ishlanadi?',18,3,'60×0,4×0,75=18.',' kg'),
    numeric('12 ta quyosh paneli har biri 250 W quvvat beradi. 4 soat davomida ideal sharoitda energiya nechta kWh?',12,2,'12×250W×4h=12000Wh=12kWh.',' kWh')
  ];
}
const expertMathMore=[
 ['A ishni 12 soatda, B 18 soatda tugatadi. Ikkovi 3 soat ishlagach A ketdi. B qolgan ishni necha soatda tugatadi?',10.5,9,12,'3 soatda 5/12 ish; qolgan 7/12 × 18.'],
 ['120 km yo‘lning uchdan birini 30, qolganini 60 km/soat tezlikda bosasiz. 20 daqiqa to‘xtashni ham hisobga olsak, o‘rtacha tezlik?',40,45,48,'Vaqt 40/30+80/60+1/3=3 soat.'],
 ['Ikki musbat sonning ayirmasi 3, kvadratlarining ayirmasi 93. Katta son?',17,16,19,'Yig‘indi 93/3=31; katta son (31+3)/2.'],
 ['5 qizil va 3 ko‘k to‘pdan qaytarmasdan ikkitasi olinadi. Turli rang chiqish ehtimoli?','15/28','3/7','5/8','Turli rang 5×3 juft; jami C(8,2)=28.'],
 ['104 ta o‘yinchi: 62 tasi A, 53 tasi B, 41 tasi C. AB=29, AC=25, BC=21, uchalasida 12. Hech birini tanlamaganlar nechta?',11,9,13,'62+53+41−29−25−21+12=93.'],
 ['Bir narx 20% oshdi, keyin 15% tushdi. Yakuniy narx 816 tanga. Boshlang‘ich narx?',800,780,840,'816/(1,20×0,85)=800.'],
 ['0, 1, 2, 3, 4 raqamlaridan takrorlamay nechta to‘rt xonali juft son tuzish mumkin?',60,54,72,'Oxiri 0 bo‘lsa 4×3×2; oxiri 2 yoki 4 bo‘lsa 2×3×3×2.'],
 ['4 ta kattalar va 3 ta bolalar chiptasi 106 tanga. 2 ta kattalar va 5 ta bolalar chiptasi 88 tanga. Kattalar chiptasi qancha?',19,17,21,'4a+3b=106, 2a+5b=88; b=10, a=19.'],
 ['Muzqaymoq aralashmasida 30% shakar bor. 400 g aralashmaga qancha shakarsiz massa qo‘shilsa, shakar ulushi 16% bo‘ladi?','350 g','300 g','400 g','120 g shakar 750 g umumiy massaning 16 foizi.'],
 ['A yo‘lak 11 daqiqada, B 16 daqiqada aylaniladi. Bir paytda start olishdi. Startga ikkinchi bor yana birga qaytishlari uchun qancha vaqt o‘tadi?','352 daqiqa','176 daqiqa','264 daqiqa','Birinchi birga qaytish EKUK=176; ikkinchisi 352.'],
 ['18 sonning o‘rtachasi 47. Eng katta ikkita son chiqarilgach qolganlarning o‘rtachasi 44. Chiqarilgan sonlardan biri 69 bo‘lsa, ikkinchisi?',73,71,75,'18×47−16×44−69=73.'],
 ['To‘rt usta 6 soatda 72 detal yasaydi. Ustalarning tezligi teng. 7 usta 8 soatda ishlasa, 14 detal tekshiruvdan o‘tmaydi. Nechta yaroqli detal qoladi?',154,146,168,'Bir usta bir soatda 3 detal; 7×8×3−14.'],
 ['Uch sondan birinchisi ikkinchisidan 20% kichik, uchinchisi ikkinchisidan 25% katta. Ularning yig‘indisi 366. Katta va kichik son ayirmasi?',54,48,60,'0,8x+x+1,25x=366; x=120, farq 0,45x.'],
 ['Ikki adolatli kubik tashlandi. Yig‘indi juft ekani ma’lum. Ikkala kubikda ham 4 dan katta son chiqish ehtimoli?','1/9','1/6','2/9','18 juft yig‘indili natijadan (5,5) va (6,6) mos.'],
 ['70% suvli 500 g meva quritildi; suvdan boshqa modda o‘zgarmadi. Yakuniy ulush 40% suv bo‘lsa, necha gramm suv yo‘qoldi?',250,150,300,'Quruq modda 150 g; yakuniy massa 150/0,6=250 g.']
];
const expertJobsMore=[
 [
 ['18×12 m zalda 4×3 m sahnaga pol yotqizilmaydi. Qolganiga 8% zaxira kerak. Bir quti 2,4 m². Kamida nechta quti?',92,90,94,'(216−12)×1,08/2,4=91,8; yuqoriga yaxlitlanadi.'],
 ['To‘rtta devorli 8×6 m xonaning bo‘yi 3 m, ochiq joylar 9 m². 2 qatlam surtish kerak. 1 chelak 23 m² ga yetadi. Kamida nechta chelak?',7,6,8,'(2(8+6)×3−9)×2 /23 = 150/23.'],
 ['1:200 rejada 12×8 sm hovli chizilgan. Hovli chetlaridan ichkariga 2 m kenglikda yo‘lak ajratildi. Yo‘lakning maydoni?','144 m²','128 m²','160 m²','24×16−20×12=144.']
 ],[
 ['120 ta porsiyadan har biriga 90 g tayyor go‘sht kerak. Pishirishda xom go‘sht massasining 25% i yo‘qoladi. So‘ng 10% xom zaxira qo‘shiladi. Xarid?','15,84 kg','14,4 kg','14,85 kg','10,8/0,75×1,1=15,84.'],
 ['10 litr 18% siropga 50% sirop qo‘shilib 30% aralashma qilinadi. Necha litr 50% sirop kerak?',6,5,7,'1,8+0,5x=0,3(10+x).'],
 ['Har biri 5 ta porsiya oladigan 3 pechda 46 ta porsiya pishadi. Har partiya 14 daqiqa, partiyalar oralig‘ida 2 daqiqa qayta qizdirish bor. Dastlab pechlar tayyor. Jami?','62 daqiqa','56 daqiqa','64 daqiqa','4×14+3×2=62.']
 ],[
 ['Bir guruhda 18 o‘quvchining o‘rtachasi 72, ikkinchisida 12 o‘quvchiniki 87. 88 balli bitta o‘quvchi chiqib ketsa, qolgan o‘rtacha ball (0,1 gacha)?','77,7','77,5','79,5','(18×72+12×87−88)/29=77,655…'],
 ['40 o‘quvchidan 24 tasi A, 18 tasi B to‘garagiga boradi. Hech biriga bormaydiganlar 7 ta. Faqat bitta to‘garakka boradiganlar nechta?',24,27,31,'Kamida bittasida 33; ikkalasida 9; faqat bittasida 24.'],
 ['Yakuniy ballning 45% i yozma, 35% i loyiha, 20% i og‘zaki. Yozma 76, loyiha 88. Yakuniy 83 chiqishi uchun og‘zaki ball?',90,86,94,'(83−0,45×76−0,35×88)/0,2=90.']
 ],[
 ['240 km safarning 40% i 80 km/soat, qolgan qismi 60 km/soat tezlikda bosildi. 24 daqiqa kutish bilan o‘rtacha tezlik?','60 km/soat','65 km/soat','72 km/soat','96/80+144/60+0,4=4 soat.'],
 ['Birinchi yo‘l 180 km, 100 km ga 8 litr. Ikkinchisi 165 km, lekin 100 km ga 9 litr. Ikkinchi yo‘l uchun sarf birinchidan qancha ko‘p?','0,45 l','0,9 l','1,05 l','165×0,09−180×0,08=0,45.'],
 ['180 km oraliqdagi ikki mashina bir-biriga qarab yo‘lga chiqadi. Birinchisi 60 km/soat, ikkinchisi 90 km/soat, lekin 30 daqiqa kech chiqadi. Birinchi mashina start olganidan necha daqiqada uchrashishadi?',90,80,100,'Birinchi yolg‘iz 30 km; qolgan 150 km nisbiy 150 tezlikda 1 soat.']
 ],[
 ['30×20 m bog‘da ichkari cheti bo‘ylab 2 m keng yo‘lak bor. Qolgan maydonning 1/4 qismi favvora. Favvorasiz qolgan maydonda 4 m² ga bitta ko‘chat. Eng ko‘pi?',78,72,84,'(26×16)×3/4÷4=78.'],
 ['400 ko‘chatdan avval 20% i quridi. Omon qolganlarning 15% i keyin almashtirildi. Hozirgi ko‘chatlarning nechtasi boshidagi asl ko‘chatlar?',272,260,280,'400×0,8×0,85=272.'],
 ['360 litr idishdagi suvning 5/9 qismi ertalab sarflandi. Keyin qolganiga 90 litr qo‘shildi. Kechki sug‘orish oxirgi hajmning 36% ini oldi. Qoldiq?','160 l','150 l','170 l','(360×4/9+90)×0,64=160.']
 ],[
 ['Ikki siklda i=1…8, j=i…8. Faqat i+j juft bo‘lganda ish bajariladi. Amal soni?',20,16,24,'4 ta toq va 4 ta juft indeks uchun har birida 10 tadan i≤j juftlik.'],
 ['A tuguni B va C dan oldin, B tuguni D dan oldin bajarilishi shart. A,B,C,D ning nechta tartibi barcha shartlarga mos?',3,4,6,'A birinchi. Qolgan uchlikning yarmida B D dan oldin.'],
 ['12×15 matritsa qator bo‘yicha tekislandi. Qator va ustun 0 dan sanaladi. (7,11) elementidan 33 katak keyin qaysi koordinata?','(9,14)','(9,13)','(10,0)','7×15+11+33=149=9×15+14.']
 ]
];
const expertCityMore=[
 ['Uch mahallaga jami 8400 tanga 2:3:7 nisbatda bo‘lindi. Eng katta ulushning 18% i ko‘prikka ajratildi. Qolgan qismi?','4018 tanga','3920 tanga','4102 tanga','8400×7/12×0,82.'],
 ['Markazda 600 kishi xizmatdan foydalanadi (qoniqish 82%), chekkada 400 kishi (62%). Yangi yil 800 markaz (78%) va 200 chekka (60%). Umumiy qoniqish necha foiz punktga o‘zgardi?','0,4 ga oshdi','0,4 ga kamaydi','3 ga kamaydi','Eski 74%; yangi 74,4%; farq +0,4 punkt.'],
 ['Qishloq–Bozor 7 km, Qishloq–Bog‘ 4 km, Bog‘–Bozor 2 km, Bozor–Markaz 4 km, Bog‘–Markaz 9 km. Eng qisqa Qishloq–Markaz yo‘li qancha?','10 km','11 km','13 km','Qishloq–Bog‘–Bozor–Markaz: 4+2+4.'],
 ['Bir ko‘chada oldin 40 hodisa va 20 ming safar, keyin 45 hodisa va 30 ming safar kuzatildi. Har ming safardagi hodisa darajasi necha foiz kamaydi?',25,12.5,33.3,'2 dan 1,5 ga; 0,5/2=25%.']
];
const expertNatureMore=[
 ['Suvdagi tuz miqdori 2,4 kg va eritma 80 kg. Faqat suv bug‘lanadi. Tuz ulushi 5% bo‘lishi uchun necha kg suv bug‘lanishi kerak?',32,28,36,'2,4/0,05=48 kg yakuniy massa.'],
 ['10 ta quyosh paneli har biri 320 W. 5 soat va 82% samaradorlikdan keyin akkumulyator olinadigan energiyaning 10% ini yo‘qotadi. Yaroqli energiya?','11,808 kWh','12,8 kWh','13,12 kWh','10×0,32×5×0,82×0,90.'],
 ['Bog‘da 800 ta hasharot bor. Dastlab 50% ortdi, keyin o‘sha yangi sonning 1/3 qismi ko‘chdi. So‘ng qolganlarning 15% i kamaydi. Yakuniy son?',680,700,720,'800×1,5×2/3×0,85=680.'],
 ['A hudud 30 gektarda 2,4 t/ga, B hudud 50 gektarda 3,2 t/ga beradi. B hosilining 10% i yo‘qolsa, jami qolgan hosilning gektariga o‘rtachasi?','2,7 t','2,8 t','2,9 t','(30×2,4+50×3,2×0,9)/80=2,7.']
];
export const quizVersion='expert-v3';
export function challenges(p,id){
  const r=mix(p.day+id+'expert-v2'),select=(rows,count)=>sorted(rows,r).slice(0,count).map(row=>quiz(r,...row));
  const keep=(rows,indices)=>indices.map(i=>rows[i]);
  const mixed=(fresh,prior,n)=>[...select(fresh,n-1),...select(prior,1)];
  const math=()=>keep(difficultMath(r),[0,1,2,3,4,6,7,11]);
  const work=j=>difficultJob(j,r).filter((_,i)=>!(j===2&&i===4)&&!(j===5&&i===3));
  if(id==='math')return select([...expertMathMore,...math()],1);
  if(id==='words')return select(advancedEnglish,10);
  if(id==='read'){
    const [title,passage,...items]=advancedRead[r(advancedRead.length)];
    return items.map(row=>quiz(r,...row,title+'\n'+passage));
  }
  if(id==='work')return mixed(expertJobsMore[p.job]||expertJobsMore[0],work(p.job),3);
  if(jobId(id)){const j=Number(id.slice(3));return [...select(expertJobsMore[j]||expertJobsMore[0],3),...select(work(j),2)];}
  if(id==='duel')return mixed(expertMathMore,math(),5);
  if(id==='cityplan')return mixed(expertCityMore,keep(challengingCity(r),[0,2,4,5]),3);
  if(id==='nature')return mixed(expertNatureMore,keep(challengingNature(r),[0,1,2,5]),3);
  return [];
}
const events=[
  ['Mahallada kitob almashish kuni. Sizda bir soat bo‘sh vaqt bor.','Kitoblarni saralayman','Ochiq o‘qish tashkil qilaman'],
  ['Yangi bekat ochildi. Shahar mehmonlari yo‘l topishda qiynalmoqda.','Yo‘l belgisini chizaman','Piyoda sayr uyushtiraman'],
  ['Bayramga bir kun qoldi. Qo‘shnilar maydonni tayyorlashmoqda.','Chiroqlarni bezayman','Daraxt ekishga yordam beraman'],
  ['Bolalar mahallamiz tarixini bilmoqchi. Arxivda eski suratlar topildi.','Suratlarni to‘playman','Ko‘rgazma tayyorlayman'],
  ['Maktabda kasblar haftaligi boshlandi. O‘quvchilar sizni ham taklif qilishdi.','Qisqa nutq tayyorlayman','Amaliy dars beraman'],
  ['Shaharning yangi bog‘ida dam olish uchun joy kerak.','Skameykani bo‘yayman','Soya uchun bog‘ barpo qilaman'],
  ['Sinfda o‘quvchilar teatrlashtirilgan tomosha tayyorlamoqda.','Afishani chizaman','Sahnani tayyorlayman'],
  ['Yangi kutubxonada bolalar kitob izlayapti.','Kitob javonlarini tartiblayman','Kutubxona bog‘iga ko‘chat ekaman'],
  ['Shahar bozorida qayta ishlash kuni o‘tkazilmoqda.','Qog‘ozlarni ajrataman','Gullar uchun yangi joy tayyorlayman'],
  ['Mahalla sport maydonida sayohat kuni boshlandi.','Yo‘l-yo‘riq beraman','Maydon atrofiga ko‘chat ekaman'],
  ['Daryo bo‘yida tozalik aksiyasi bo‘lyapti.','Chiqindilarni yig‘aman','Daryo bo‘yiga daraxt ekaman'],
  ['Shahar rassomlari bog‘ni bezamoqchi.','Rangli belgi chizaman','Gulzor yarataman'],
  ['Yaqin atrofda yangi maktab ochilmoqda.','Kitoblarni joylashtiraman','Maktab hovlisiga ko‘chat ekaman']
];
export function eventOf(day){
  const [text,a,b]=events[Math.floor(Date.parse(day)/86400000)%events.length];
  return {text,a,b};
}
const choice=n=>Number.isInteger(n)&&n>=0&&n<3;
export const resultText=(a,b)=>a>b?'G‘alaba!':a===b?'Durang!':'Raqib oldinda';
export function play(old,action,{day,opponent}){
  const p=today(old,day);
  if(action.type==='start'){
    check(!p,'Qahramon allaqachon yaratilgan.');
    return createPlayer(action,day);
  }
  check(p,'Avval qahramon yarating.');
  check(action.day===day&&action.version===p.version,'O‘yin yangilandi. Shaharga qaytib, sahifani yangilang.');
  const next={...p,version:p.version+1};
  const {type,id,answers}=action;
  if(type==='rename-city'){
    next.cityName=normalizeCityName(action.cityName);
  }else if(type==='buy'){
    const item=market.find(m=>m.id===id);
    check(item&&!p.assets.includes(id),'Xaridni tekshiring.');
    check(!item.needs||p.assets.includes(item.needs),'Avval kerakli binoni oling.');
    check(item.job==null||p.known.includes(item.job),'Avval shu kasbni o‘rganing.');
    check(p.cash>=item.price,'Tanga yetarli emas.');
    next.cash-=item.price;next.assets=[...p.assets,id];
  }else if(type==='job'){
    check(p.known.includes(action.job),'Avval shu kasbni o‘rganing.');
    next.job=action.job;
  }else if(type==='daily-bonus'){
    check(bonusReady(p),'Avval barcha mustaqil kunlik vazifalarni tugating.');
    next.cash+=dailyBonus.reward;next.xp+=dailyBonus.xp;next.done=[...p.done,'daily-bonus'];
  }else if(type==='plant'){
    const garden=gardens.find(g=>g.id===(action.garden??'mahalla'));
    check(garden&&p.xp>=garden.xp,'Avval bog‘ni ochish uchun tajriba to‘plang.');
    const mark=gardenDone(garden.id);
    check(!p.done.includes(mark),'Bugun bu bog‘da ko‘chat ekdingiz.');
    const counts=gardenCounts(p);
    next.gardens={...counts,[garden.id]:counts[garden.id]+1};next.trees++;next.xp+=10;next.done=[...p.done,mark];
  }else if(type==='compare'){
    check(p.duel!==undefined&&p.rival===undefined&&choiceScore(opponent),'Bahs uchun ikkala natija ham kerak.');
    next.rival=opponent;next.cash+=1000;next.xp+=30;
  }else if(type==='finish'){
    check(typeof id==='string'&&!p.done.includes(id),'Bu mukofot bugun olindi.');
    const training=jobId(id);
    const task=training?lesson(Number(id.slice(3))):tasks(p).find(x=>x.id===id);
    check(task);
    if(training)check(!p.known.includes(Number(id.slice(3))),'Bu kasb o‘rganilgan.');
    next.done=[...p.done,id];
    if(id==='story'){
      check(action.pick===0||action.pick===1);
      next.decision=action.pick;
      if(action.pick){next.trees++;next.xp+=20;next.cash+=100;return next}
    }else{
      check(action.quizVersion===quizVersion,'Savollar yangilandi. O‘yinni qayta oching.');
      const quiz=challenges(p,id);
      check(quiz.length&&Array.isArray(answers)&&answers.length===quiz.length&&quiz.every((q,i)=>choice(answers[i])));
      const hits=quiz.reduce((n,q,i)=>n+(answers[i]===q.correct?1:0),0);
      next.scores={...p.scores,[id]:{hits,total:quiz.length}};
      if(id==='duel'){next.duel=hits;return next}
      if(training&&hits<Math.ceil(quiz.length*.8)){
        // Training can be tried tomorrow, but an incomplete lesson cannot award its large bonus.
        next.xp+=Math.floor(task.xp*hits/quiz.length);return next;
      }
      if(training){next.job=Number(id.slice(3));next.known=[...p.known,next.job]}
      next.cash+=Math.floor(task.reward*hits/quiz.length);
      next.xp+=Math.floor(task.xp*hits/quiz.length);
      return next;
    }
    next.cash+=task.reward;next.xp+=task.xp;
  }else throw new RuleError('Amal topilmadi.');
  return next;
}
const choiceScore=n=>Number.isInteger(n)&&n>=0&&n<=5;

