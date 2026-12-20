// Rules shared with the single-player web demo. The server replays each action
// against the signed-in player's saved data. Life gold has no monetary value.
import {questions,dayKey} from './practice.js';
export {dayKey};

export const professions=[
  {name:'Quruvchi',icon:'hammer',work:'Yangi uy loyihasi',shop:'Qurilish firmasi',perks:'Buyurtma oling va uy quring.'},
  {name:'Oshpaz',icon:'chef',work:'Tushlik buyurtmasi',shop:'Restoran',perks:'Taom tayyorlang va restoran oching.'},
  {name:'Ustoz',icon:'book',work:'Sinfdagi dars',shop:'O‘quv markazi',perks:'Dars bering va maktab oching.'}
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
  {id:'tower',name:'Biznes minorasi',price:9800,boost:600,needs:'villa',icon:'tower'}
];
export const boost=p=>market.reduce((n,a)=>n+(p.assets.includes(a.id)?a.boost:0),0);
export const level=xp=>1+Math.floor(xp/100);
export const projects=['Mahalla bog‘i','Favvorali maydon','Yashil xiyobon','Botanika bog‘i'];
export function project(trees){
  let stage=0,base=0,size=5;
  while(trees>=base+size){base+=size;stage++;size=Math.min(100,size*2)}
  return {stage,goal:base+size,count:trees-base,size,title:projects[stage%projects.length]};
}
const valid=(list,index)=>Number.isInteger(index)&&index>=0&&index<list.length;
export class RuleError extends Error{}
const check=(condition,message='Tanlovni tekshiring.')=>{if(!condition)throw new RuleError(message)};
export function createPlayer({face,city,job,name},day){
  check(Number.isInteger(face)&&face>=0&&face<6&&valid(cities,city)&&valid(professions,job)&&valid(names,name));
  return {face,city,job,name,known:[job],assets:[],day,done:[],cash:200,xp:0,trees:0,version:1};
}
export function today(player,day){
  if(!player||player.day===day)return player;
  const {duel,rival,decision,...saved}=player;
  return {...saved,day,done:[]};
}
export function tasks(p){
  const job=professions[p.job];
  return [
    {id:'math',icon:'math',title:'Tezkor hisob',desc:'1 ta matematik masala',reward:300,xp:10},
    {id:'work',icon:job.icon,title:job.work,desc:job.name+' · 3 ta topshiriq',reward:450+boost(p),xp:20},
    {id:'story',icon:'star',title:'Kun voqeasi',desc:'Qarorni siz qabul qilasiz',reward:200,xp:10},
    {id:'words',icon:'letters',title:'Ingliz tili',desc:'10 ta so‘z va misol',reward:500,xp:25},
    {id:'read',icon:'book',title:'Kitobxon',desc:'Hikoya va 2 ta savol',reward:700,xp:25},
    {id:'duel',icon:'duel',title:'Do‘st bilan bahs',desc:'5 ta savol · birinchi javob hisoblanadi',reward:1000,xp:30},
  ];
}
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
function practiceJob(job,r){
  const n=3+r(6),m=2+r(3),k=6+r(5);
  const items=[
    [
      ['Uzunligi '+n+' m, eni '+m+' m bo‘lgan polning yuzi qancha?',n*m+' m²',n+m+' m²',n*m+2+' m²','Yuza uzunlik va enning ko‘paytmasi. '+n+' × '+m+' = '+n*m+' m².'],
      [n+' metr devorga har metr uchun '+k+' ta plitka kerak. Jami nechta?',n*k,n*k+2,n+k,'Har metrga bir xil sarflanadi. '+n+' × '+k+' = '+n*k+'.'],
      ['Bo‘yoqning bir litri 5 m² ga yetadi. '+n*5+' m² devorni bir marta bo‘yash uchun necha litr kerak?',n,n+2,n*5,'Devor yuzini 5 ga bo‘lamiz. '+n*5+' ÷ 5 = '+n+' litr.'],
      ['Rejada 1 sm haqiqiy 2 metrga teng. '+n+' sm amalda necha metr?',n*2,n,n*3,'Rejadagi uzunlikni 2 ga ko‘paytiramiz. '+n+' × 2 = '+n*2+' m.'],
      ['Eni 4 m, balandligi '+m+' m devorda 2 m² eshik bor. Bo‘yaladigan yuza necha m²?',4*m-2,4*m,4*m+2,'Devor yuzidan eshik yuzini ayiramiz. 4 × '+m+' − 2 = '+(4*m-2)+' m².'],
      ['Xona '+n+' × '+m+' m. To‘rtta devor bo‘ylab lentaning jami uzunligi necha metr?',2*(n+m),n+m,2*(n+m)+2,'Ikki uzun va ikki qisqa tomonni qo‘shamiz. 2 × ('+n+' + '+m+') = '+2*(n+m)+' m.']
    ],
    [
      [n+' ta buyurtmaning har biriga 2 tadan non kerak. Nechta non olasiz?',n*2,n*2+1,n,'Buyurtmalar sonini ikkiga ko‘paytiring. '+n+' × 2 = '+n*2+'.'],
      ['Bir porsiyaga 100 g guruch ketadi. '+k+' porsiyaga necha gramm kerak?',k*100,k*10,k*100+100,'Guruch miqdori porsiyalar soniga mutanosib. '+k+' × 100 = '+k*100+' g.'],
      ['Har bir krujkaga 250 ml sharbat sig‘adi. '+m+' litr necha krujka bo‘ladi?',m*4,m*2,m*5,'1 litr 1000 ml. Har litr 4 ta krujka, jami '+m*4+' ta.'],
      ['Shirinlikni 14:10 da tayyorlay boshladingiz. 35 daqiqadan so‘ng soat necha bo‘ladi?','14:45','14:35','15:05','10 + 35 = 45 daqiqa. Soat 14:45 bo‘ladi.'],
      ['Xamirga '+k*100+' g un kerak. '+n*50+' g un solindi. Yana necha gramm kerak?',k*100-n*50,k*100+n*50,k*100,'Kerakli miqdordan qo‘shilganini ayiring. '+k*100+' − '+n*50+' = '+(k*100-n*50)+' g.'],
      ['Bir retsept 4 kishiga. 12 kishi uchun miqdorlarni necha marta oshirasiz?',3,2,4,'12 ni 4 ga bo‘ling. Har bir mahsulotdan 3 hissa kerak.']
    ],
    [
      [n*m+' nafar o‘quvchini '+m+' ta teng guruhga ajratsangiz, har birida nechtadan o‘quvchi bo‘ladi?',n,n+1,n+3,'Jami sonni guruhlar soniga bo‘ling. '+n*m+' ÷ '+m+' = '+n+'.'],
      ['Bir o‘quvchi 2 + 3 × 4 ni 20 deb hisoblabdi. Nimadan boshlaysiz?','Avval 3 × 4 ni hisoblaymiz','Avval 2 + 3 ni hisoblaymiz','20 to‘g‘ri deymiz','Ko‘paytirish avval bajariladi. 2 + 12 = 14.'],
      ['«Bolalar bog‘da o‘ynadi» gapida kimlar haqida gap ketyapti?','Bolalar','Bog‘da','O‘ynadi','Ega «Kimlar?» savoliga javob beradi.'],
      ['Har darsda '+n+' ta yangi so‘z berasiz. '+m+' darsda jami nechta yangi so‘z bo‘ladi?',n*m,n*m+1,n*m+3,'Har darsga teng miqdor olamiz. '+n+' × '+m+' = '+n*m+'.'],
      ['Dars 45 daqiqa. Kirish 5, tushuntirish 15 daqiqa. Mashqqa qancha vaqt qoldi?','25 daqiqa','20 daqiqa','30 daqiqa','45 − 5 − 15 = 25 daqiqa.'],
      ['Doskaga inglizcha «Men kitob o‘qiyman» gapini yozing.','I read a book.','I write a book.','I draw a tree.','Read — o‘qimoq. Write — yozmoq, draw — chizmoq.']
    ]
  ];
  return sorted(items[job],r).map(row=>quiz(r,...row));
}
const readings=[
  ['Xaritadagi bo‘sh joy','Nihol kutubxonadan eski xarita topdi. Unda yangi ko‘prik yo‘q edi. U ko‘prikni chizib, xaritaning yangi nusxasini kutubxonaga qaytardi.',
   ['Nihol xaritani qayerdan topdi?','Kutubxonadan','Bozordan','Ko‘prikdan','Nihol eski xaritani kutubxonada ko‘rgan.'],
   ['Nega yangi nusxa tayyorladi?','Yangi ko‘prikni ko‘rsatish uchun','Daryoni o‘chirish uchun','Uy qurish uchun','Eski xaritada ko‘prik hali belgilanmagan edi.']],
  ['Yashil bekat','Issiq yoz kuni Jamshid bekatda soya topolmadi. U mahalladoshlari bilan to‘rtta ko‘chat ekdi. Oradan bir necha yil o‘tib, bekatda odamlar daraxt soyasida kitob o‘qiy boshladi.',
   ['Bekatda avval nima yetishmasdi?','Soya','Kitob','Yo‘l','Jamshid yozda soya topa olmagan edi.'],
   ['Jamshidga kimlar ko‘maklashdi?','Mahalladoshlari','Mehmonlar','Haydovchilar','Ko‘chatlarni mahalladoshlari bilan birga ekdi.']],
  ['Yo‘qolgan kalit','Oshpaz tongda novvoyxona kalitini topolmadi. Kecha un olib kelgan paytini esladi. Kalit tarozi yonida ekan. Endi eshik yoniga kichik ilgak o‘rnatdi.',
   ['Kalit qayerdan topildi?','Tarozi yonidan','Pech ichidan','Eshikdan','Oshpaz un keltirganida uni tarozi yonida qoldirgan.'],
   ['Ilgak nima uchun kerak?','Kalitning doimiy joyi bo‘lishi uchun','Unni tortish uchun','Eshikni ochish uchun','Keyingi safar kalitni qayerdan topishni biladi.']],
  ['Yangi so‘z','Aziza avtobusda uchta yangi inglizcha so‘zni daftariga yozdi. Kechqurun ukasi bilan shu so‘zlardan uchta gap tuzdi. Ertasi kuni ularni daftarsiz ayta oldi.',
   ['Aziza so‘zlarni nimaga yozdi?','Daftariga','Telefoniga','Doskaga','U avtobusda daftariga uchta so‘z yozdi.'],
   ['Aziza so‘zlarni qanday takrorladi?','Gap tuzib','Rasm chizib','Film ko‘rib','U ukasi bilan har bir so‘zni gapda ishlatdi.']],
  ['Tinch soat','Usta Aziz kunduzi tokcha yasadi. Qo‘shnisi kechasi ishlagani uchun tushdan keyin uxlar edi. Aziz shovqinli ishlarni ertalabga ko‘chirdi va bu paytda tokchani bo‘yadi.',
   ['Qo‘shnisi qachon ishlaydi?','Kechasi','Ertalab','Tushlikda','Qo‘shni kechasi ishda bo‘ladi.'],
   ['Nima uchun usta jadvalni o‘zgartirdi?','Qo‘shnisini uyg‘otmaslik uchun','Bo‘yoq topilmagani uchun','Tokcha singani uchun','Usta qo‘shnisining dam olishini hisobga oldi.']],
  ['Yarmarka','Sinfdoshlar yarmarkada qog‘ozdan yasalgan qushlarni sotishdi. Tushgan tangalarga gullar olib, maktab hovlisiga ekishdi. Hovli bahorda ranglarga to‘ldi.',
   ['Nimani sotishdi?','Qog‘oz qushlarni','Gullarni','Kitoblarni','O‘quvchilar qushlarni qog‘ozdan yasab sotishdi.'],
   ['Gullarni qayerga ekishdi?','Maktab hovlisiga','Bozor yoniga','Xonadonga','Yarmarka daromadiga olingan gullar maktab hovlisiga ekildi.']],
  ['Soat ustasi','Soatsoz shogirdiga uchta bir xil ko‘ringan g‘ildirak berdi. Shogird bittasida tish kamligini sanab bildi. Soat tuzalgach, usta uning sinchkovligini maqtadi.',
   ['Shogird nechta g‘ildirakni tekshirdi?','Uchta','Ikkita','To‘rtta','Usta uchta g‘ildirak uzatdi.'],
   ['Shogird farqni qanday topdi?','Tishlarni sanadi','Rangiga qaradi','Vaznini o‘lchadi','Bir g‘ildirakda tish kam edi.']]
];
export function challenges(p,id){
  const day=p.day,r=mix(day+id),serial=Math.floor(Date.parse(day)/86400000);
  if(id==='math')return questions({date:day,grade:4+serial%3,subject:'math'}).slice(0,1);
  if(id==='words')return questions({date:day,grade:1+serial%11,subject:'english'});
  if(id==='read'){
    const [title,passage,...items]=readings[serial%readings.length];
    return items.map(row=>quiz(r,...row,title+'\n'+passage));
  }
  if(id==='work')return practiceJob(p.job,r).slice(0,3);
  if(/^job[0-2]$/.test(id))return practiceJob(Number(id[3]),r).slice(0,5);
  if(id==='duel')return questions({date:day,grade:5,subject:'daily'}).slice(0,5);
  return [];
}
const events=[
  ['Mahallada kitob almashish kuni. Sizda bir soat bo‘sh vaqt bor.','Kitoblarni saralayman','Ochiq o‘qish tashkil qilaman'],
  ['Yangi bekat ochildi. Shahar mehmonlari yo‘l topishda qiynalmoqda.','Yo‘l belgisini chizaman','Piyoda sayr uyushtiraman'],
  ['Bayramga bir kun qoldi. Qo‘shnilar maydonni tayyorlashmoqda.','Chiroqlarni bezayman','Daraxt ekishga yordam beraman'],
  ['Bolalar mahallamiz tarixini bilmoqchi. Arxivda eski suratlar topildi.','Suratlarni to‘playman','Ko‘rgazma tayyorlayman'],
  ['Maktabda kasblar haftaligi boshlandi. O‘quvchilar sizni ham taklif qilishdi.','Qisqa nutq tayyorlayman','Amaliy dars beraman'],
  ['Shaharning yangi bog‘ida dam olish uchun joy kerak.','Skameykani bo‘yayman','Soya uchun bog‘ barpo qilaman'],
  ['Sinfda o‘quvchilar teatrlashtirilgan tomosha tayyorlamoqda.','Afishani chizaman','Sahnani tayyorlayman']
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
  if(type==='buy'){
    const item=market.find(m=>m.id===id);
    check(item&&!p.assets.includes(id),'Xaridni tekshiring.');
    check(!item.needs||p.assets.includes(item.needs),'Avval kerakli binoni oling.');
    check(item.job==null||p.known.includes(item.job),'Avval shu kasbni o‘rganing.');
    check(p.cash>=item.price,'Tanga yetarli emas.');
    next.cash-=item.price;next.assets=[...p.assets,id];
  }else if(type==='job'){
    check(p.known.includes(action.job),'Avval shu kasbni o‘rganing.');
    next.job=action.job;
  }else if(type==='plant'){
    check(!p.done.includes('plant'),'Bugun ko‘chat ekdingiz.');
    next.trees++;next.xp+=10;next.done=[...p.done,'plant'];
  }else if(type==='compare'){
    check(p.duel!==undefined&&p.rival===undefined&&choiceScore(opponent),'Bahs uchun ikkala natija ham kerak.');
    next.rival=opponent;next.cash+=1000;next.xp+=30;
  }else if(type==='finish'){
    check(typeof id==='string'&&!p.done.includes(id),'Bu mukofot bugun olindi.');
    const training=/^job[0-2]$/.test(id);
    const task=training?lesson(Number(id[3])):tasks(p).find(x=>x.id===id);
    check(task);
    if(training)check(!p.known.includes(Number(id[3])),'Bu kasb o‘rganilgan.');
    next.done=[...p.done,id];
    if(id==='story'){
      check(action.pick===0||action.pick===1);
      next.decision=action.pick;
      if(action.pick){next.trees++;next.xp+=20;next.cash+=100;return next}
    }else{
      const quiz=challenges(p,id);
      check(quiz.length&&Array.isArray(answers)&&answers.length===quiz.length&&quiz.every((q,i)=>choice(answers[i])));
      const hits=quiz.reduce((n,q,i)=>n+(answers[i]===q.correct?1:0),0);
      if(id==='duel'){next.duel=hits;return next}
      check(hits===quiz.length,'Xato javobni tuzating.');
      if(training){next.job=Number(id[3]);next.known=[...p.known,next.job]}
    }
    next.cash+=task.reward;next.xp+=task.xp;
  }else throw new RuleError('Amal topilmadi.');
  return next;
}
const choiceScore=n=>Number.isInteger(n)&&n>=0&&n<=5;
