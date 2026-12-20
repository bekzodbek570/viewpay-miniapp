import {el,btn,heading,sectionTitle,note,link,announce,present} from './learning-ui.js';

const portal=id=>'https://my.gov.uz/uz/service/'+id;
const booking=['Pasport bo‘limiga navbat olish',portal(300)];
const fns=['Soliq idorasiga yozilish','https://order.nalog.ru/'];
const enter='My.gov.uz saytida shaxsiy kabinetingizga kiring.';
const noFiles='Portalda arizaga hujjat biriktirish talab qilinmaydi.';
const post='Ariza 1 ish kunida ko‘riladi. Pochta orqali yetkazish 3 ish kunigacha.';
const postalSteps=[enter,'Arizadagi ma’lumotlarni va yetkazish manzilini tekshiring.','Arizani yuboring va portal hisoblagan yig‘imni to‘lang. Pochta xarajatini ham tekshiring.'];
const uz=(id,info)=>({country:'uz',fee:'Bepul',time:'Avtomatik',docs:[],links:[['My.gov.uz orqali ochish',portal(id)]],...info});
export const services=[
  uz(378,{
    title:'ID-kartani almashtirish',symbol:'ID',tags:'idkarta passport pasport biometrik navbat айди паспорт',
    time:'1 ish kuni',fee:'Portalda 352 440 so‘m (0,801 BHM)',
    place:'Migratsiya va fuqarolikni rasmiylashtirish bo‘limi yoki shu xizmatni ko‘rsatadigan davlat xizmatlari markazi (DXM).',
    docs:['Amaldagi ID-karta yoki biometrik pasport'],
    steps:[enter,'ID-karta uchun arizani yuboring. Pasport bo‘limiga bormoqchi bo‘lsangiz, navbat havolasidan bo‘limni tanlang.','Hujjat bilan shaxsan boring. Xodim sizni suratga oladi va barmoq izlarini qayd etadi.'],
    links:[['ID-karta uchun ariza',portal(378)],booking]
  }),
  uz(418,{
    title:'Xorijga chiqish pasporti',symbol:'✈',tags:'zagran qizil pasport passport biometrik navbat загранпаспорт',
    fee:'Portalda 396 000 so‘m (0,9 BHM)',time:'10 ish kuni',
    place:'Arizada tanlagan migratsiya va fuqarolikni rasmiylashtirish bo‘limi yoki ma’lumot yig‘ish punkti.',
    docs:['O‘zbekiston fuqarosi uchun biometrik pasport yoki ID-karta'],
    steps:[enter,'Ariza yuboring. Belgilangan sana va vaqtni tekshiring. Alohida navbat kerak bo‘lsa, pastdagi havolani oching.','Shaxsan borib suratga tushing va barmoq izlarini topshiring.'],
    extra:'16–25 yoshdagilar uchun qo‘shimcha tekshiruv zarur bo‘lsa, muddat bir oygacha cho‘zilishi mumkin. Bolaga pasport olish shartlarini portalda aniqlang.',
    links:[['Pasport uchun ariza',portal(418)],booking]
  }),
  uz(255,{
    title:'Haydovchilik guvohnomasi',symbol:'🚘',tags:'prava huquq mashina avto YHXX права',
    fee:'Portalda 880 000 so‘m (2 BHM)',time:'DXMda 1 ish kuni',
    place:'My.gov.uz orqali rasmiylashtiring. Guvohnomani DXMdan oling yoki pochta orqali buyurtma qiling.',
    steps:[enter,'ID-kartadagi suratni tanlang. Yangi surat kerak bo‘lsa, DXM yoki yo‘l harakati xavfsizligi bo‘limiga boring.','Telefonda imzo qo‘ying, yetkazish usulini tanlang va to‘lovni bajaring.'],
    extra:'Bu xizmat tayyor guvohnomani rasmiylashtirish uchun. Imtihonga yozilish alohida. Pochta orqali yetkazish 2 ish kuni va qo‘shimcha haq talab qiladi.'
  }),
  uz(133,{
    title:'Nikoh uchun ariza',symbol:'∞',tags:'FHDY zags oila nikohdan o‘tish загс',
    fee:'Ariza yuborish bepul',time:'1 oy',
    place:'Arizani onlayn yuboring. Nikohni tanlangan FHDY bo‘limida qayd etasiz.',
    steps:[enter,'Nikohni qayd etish xizmatini ochib, so‘ralgan ma’lumotlarni kiriting va arizani yuboring.','Qabul sanasi, olib boriladigan hujjatlar va qayd etish xarajatlarini FHDYdan aniqlang. Aloqa raqami 1148.']
  }),
  uz(913,{
    title:'Tug‘ilganlik guvohnomasi',symbol:'👶',tags:'metrika guvohnoma bola chaqaloq yangi FHDY',
    fee:'Gerb yig‘imi 59 400 so‘m (0,135 BHM)',time:post,
    place:'My.gov.uz orqali buyurtma bering. Yetkazib berish uchun pochta manzilini kiriting.',
    steps:postalSteps,extra:'Avval berilgan hujjat yo‘qolgan bo‘lsa, takroriy guvohnoma xizmatini tanlang. Aloqa raqami 1148.'
  }),
  uz(865,{
    title:'Takroriy tug‘ilganlik guvohnomasi',symbol:'⧉',tags:'metrika nusxa yo‘qolgan dublikat tugilganlik FHDY',
    fee:'59 400 so‘m davlat boji va 59 400 so‘m gerb yig‘imi',time:post,
    place:'My.gov.uz orqali. Guvohnoma pochta orqali yuboriladi. Savollar uchun 1148.',
    steps:postalSteps
  }),
  uz(975,{
    title:'Yoshga doir pensiya',symbol:'⌛',tags:'pensiya nafaqa pensioner staj пенсия',
    time:'10 kun',place:'My.gov.uz orqali Pensiya jamg‘armasiga. Ariza uchun idoraga borish shart emas.',
    steps:[enter,'Yoshga doir pensiya xizmatiga kirib so‘rov yuboring.','Shaxsiy kabinetda pensiya tayinlangani yoki rad etilgani haqidagi xabarnomani oching.']
  }),
  uz(1017,{
    title:'Bolalar nafaqasi va moddiy yordam',symbol:'♡',tags:'bola puli bolapuli oila kam ta’minlangan ijtimoiy',
    time:'Bir oy ichida',place:'My.gov.uz orqali Ijtimoiy himoya milliy agentligiga. Savollar uchun 1140.',
    steps:[enter,'Oilaga oid ma’lumotlarni tekshirib, so‘rovnomani yuboring.','Agentlik arizani ko‘rib chiqadi va natijani xabar qiladi. Alohida navbat olish shart emas.']
  }),
  uz(126,{
    title:'Soliq qarzi haqida ma’lumotnoma',symbol:'%',tags:'qarzdorlik solik soliqdan qarzi yo‘qligi справка',
    place:'My.gov.uz orqali onlayn. Soliq idorasiga navbat olish shart emas.',
    steps:[enter,'Ma’lumotnoma olish uchun so‘rov yuboring.','Qarz bor yoki yo‘qligi ko‘rsatilgan hujjatni ochib, saqlab oling.']
  }),
  uz(1238,{
    title:'Haydovchining jarima ballari',symbol:'!',tags:'avto YHXX ball mashina shtraf штраф',
    place:'My.gov.uz orqali onlayn. Navbat talab qilinmaydi.',
    steps:[enter,'Jarima ballari xizmatini ochib, so‘rov yuboring.','Qoidabuzarliklar bo‘yicha hisoblangan ballarni tekshiring. Pul jarimasi summasi alohida hisoblanadi.']
  }),
  uz(1054,{
    title:'Yo‘l jarimasi bo‘yicha shikoyat',symbol:'⚖',tags:'shtraf mashina kamera qaror jarimalar avto штраф',
    time:'10 kun ichida',place:'My.gov.uz orqali Yo‘l harakati xavfsizligi xizmatiga elektron murojaat yuboring.',
    steps:[enter,'Qaror yoki xabarnoma ma’lumotlarini tekshiring. Nima sababdan e’tiroz bildirayotganingizni yozing.','Arizani yuboring va javobni kuzating. Ko‘rsatilgan muddat murojaatni ko‘rib chiqish uchun. Shikoyat berish muddatini qarordan tekshiring.']
  }),
  uz(32,{
    title:'Notarius qabuliga yozilish',symbol:'✎',tags:'notarial navbat ishonchnoma нотариус',
    fee:'Navbat olish bepul',place:'My.gov.uz orqali tanlangan notarius idorasi.',
    steps:[enter,'Notarial harakat turini, notariusni, bo‘sh sana va vaqtni tanlang.','Tasdiqni saqlang va belgilangan vaqtda boring. Kechiksangiz umumiy navbatga turishingiz mumkin.'],
    extra:'Notarial ish uchun kerakli hujjatlar va to‘lovni oldindan notarius bilan aniqlang.',
    links:[['Notariusga navbat olish',portal(32)]]
  }),
  {
    country:'ru',title:'Konsullikka navbat olish',symbol:'UZ',tags:'elchixona konsul moskva pasport qaytish посольство консульство',
    fee:'Navbat olish bepul',time:'Tasdiq avtomatik',docs:[],
    place:'Rossiyadagi yashash hududingizga xizmat qiladigan O‘zbekiston konsulligi. Manzilni rasmiy ro‘yxatdan tekshiring.',
    steps:[enter,'Hududingiz, konsullik, xizmat va bo‘sh vaqtni tanlang.','Tasdiqni saqlang. Qabulga kerakli hujjatlarni tayyorlab, vaqtida boring.'],
    extra:'Yozilish uchun fayl shart emas. Qabuldagi asl hujjatlar va yig‘im tanlangan xizmatga bog‘liq.',
    links:[['Konsullikka yozilish',portal(495)],['Konsulliklar va manzillar','https://gov.uz/ru/mfa/sections/view/52430']]
  },
  {
    country:'ru',title:'Moskvada ishlash uchun patent',symbol:'₽',tags:'patent migrant ish ishlash migratsiya saxarovo sakharovo патент сахарово москва',
    fee:'Markaz xizmatlari va daromad solig‘i (NDFL) avans to‘lovi alohida. Joriy summalarni markazdan oling.',
    time:'Ariza qabulidan keyin 10 ish kunigacha. Soliq hisobiga olinganlik ma’lumoti bo‘lsa, 5 ish kunigacha.',
    place:'Moskva migratsiya markazi, Варшавское шоссе, 64-й км, домовладение 1, стр. 47.',
    docs:['Pasport va rus tiliga notarial tasdiqlangan tarjima','Migratsiya kartasi va migratsiya hisobiga qo‘yilganlik ma’lumoti','Tibbiy tekshiruv hujjatlari','Rus tili, tarix va qonunchilik bo‘yicha tasdiq yoki imtiyoz asosi','Fotosurat va to‘lov kvitansiyalari (tegishli bosqichda)'],
    steps:['Bu yo‘riqnoma vizasiz kirgan va ishlashi uchun patent kerak bo‘lganlarga mo‘ljallangan. Ariza berish muddatini darhol markazdan tekshiring.','+7 (495) 777-77-77 orqali qabul vaqti, navbat, sug‘urta va holatingiz uchun to‘liq ro‘yxatni aniqlang.','Markazga shaxsan boring. Arizangiz qabul qilingan sana va to‘lov tasdiqlarini saqlang.'],
    extra:'Bu boshlang‘ich ro‘yxat. Migratsiya maqomingiz va hududingizga qarab talablar o‘zgaradi.',
    links:[['Markaz manzili va qabul vaqti','https://orgnabor.mos.ru/contacts/'],['Patent to‘lovlari','https://orgnabor.mos.ru/roadmap/125/'],['Migratsiya agentligi qo‘llanmasi (PDF)','https://api-portal.gov.uz/uploads/130/2026/04/24/d906a355-0189-09b4-9ea9-52ffdb631d7b_media_.pdf'],['Ko‘rib chiqish muddati · 115-ФЗ, 13.3-modda','https://www.consultant.ru/document/cons_doc_LAW_37868/78903dca1f0ac1f3abc08d2f8cd1c0e2fddc826b/']]
  },
  {
    country:'ru',title:'INN raqamini bilish',symbol:'№',tags:'inn soliq raqam инн налоговая nalog fns',
    fee:'Bepul',time:'Onlayn so‘rov',place:'Rossiya soliq xizmati (ФНС) saytida. Mavjud raqamni tekshirish uchun navbat shart emas.',
    docs:['Pasportdagi ism-sharif va tug‘ilgan sana','Shaxsni tasdiqlovchi hujjat raqami va berilgan sana'],
    steps:['ФНС saytida ma’lumotlarga ishlov berish shartlarini o‘qing.','Hujjat turini tanlab, ma’lumotlarni faqat rasmiy shaklga kiriting.','So‘rovni yuboring. Raqam topilmasa yozilishini tekshiring yoki ФНС qabuliga yoziling.'],
    links:[['INNni tekshirish','https://service.nalog.ru/inn.do'],fns]
  },
  {
    country:'ru',title:'SNILS olish',symbol:'СФР',tags:'snils snilsni снилс sfr mfc мфц pensiya sug‘urta',
    fee:'Bepul',time:'СФРga shaxsan murojaat qilganda odatda qabul vaqtida. МФЦda muddatni aniqlang.',
    place:'Rossiya Ijtimoiy jamg‘armasi (СФР) mijozlar bo‘limi yoki xizmatni taklif qiluvchi МФЦ.',
    docs:['Shaxsni tasdiqlovchi hujjat va anketa','Doimiy yashashda ВНЖ, vaqtincha yashash ruxsati bo‘lsa РВП'],
    steps:['Hududiy bo‘limga qo‘ng‘iroq qiling. Notarial tarjima kerakligini aniqlang.','8-800-100-0-001 orqali yoki Госуслуги saytida СФР qabuliga yoziling.','Hujjatlarni topshiring va SNILS raqami ko‘rsatilgan tasdiqni oling.'],
    links:[['СФР hujjatlar ro‘yxati','https://sfr.gov.ru/grazhdanam/inostrancam/snils/'],['Qabulga yozilish tartibi','https://sfr.gov.ru/press_center/news/~2026/11/11/286288']]
  },
  {
    country:'ru',title:'Soliq idorasiga navbat',symbol:'ФНС',tags:'qabul inn tax soliq fns налоговая инспекция',
    fee:'Yozilish bepul',time:'Bo‘sh vaqtga qarab',
    place:'ФНС saytidan hudud va soliq inspeksiyasini tanlang. Manzil va sana tasdiqda ko‘rsatiladi.',
    docs:['Госуслуги orqali kirish imkoniyati','Qabul uchun shaxsni tasdiqlovchi hujjat va xizmatga tegishli asl hujjatlar'],
    steps:['ФНС navbat sahifasidan Госуслуги orqali kiring.','Inspeksiya, xizmat va bo‘sh vaqtni tanlang.','Tasdiqni saqlang. Xizmat uchun qo‘shimcha hujjat yoki to‘lov kerakligini inspeksiyadan tekshiring.'],
    links:[fns]
  }
];

const normalize=s=>s.toLowerCase().replace(/['’‘ʻʼ\p{Pd}]/gu,'').replace(/\s+/g,' ').trim();
export function matches(country,text){
  const words=normalize(text).split(' ');
  return services.filter(s=>{
    const key=normalize([s.title,s.tags,s.place].join(' '));
    return country===s.country&&words.every(word=>key.includes(word));
  });
}
export function createApp(root){
  let country='uz',query='',current=null,position=0;
  const checked=new Set();
  function list(restore=false){
    current=null;
    const tabs=el('div','tabs');
    const search=el('input','search');
    search.type='search';search.maxLength=80;
    search.placeholder='Xizmatni qidiring';
    search.setAttribute('aria-label','Xizmat nomi');
    search.autocomplete='off';search.value=query;
    const cards=el('div','cards'),count=announce(el('p','count'));
    const draw=()=>{
      const rows=matches(country,query);
      count.textContent=rows.length+' ta xizmat';
      cards.replaceChildren();
      for(const row of rows){
        const left=el('span','symbol',row.symbol);
        left.setAttribute('aria-hidden','true');
        const label=el('span','text',el('strong','',row.title),el('small','',row.time.split('.')[0]));
        const b=btn(left,()=>{position=window.scrollY;details(row)},'card');
        b.append(label,el('span','arrow','›'));
        cards.append(b);
      }
      if(!rows.length){
        const other=country==='uz'?'ru':'uz';
        if(matches(other,query).length){
          cards.append(btn((other==='uz'?'O‘zbekiston':'Rossiya')+' bo‘limida ko‘rish →',()=>{country=other;list()}));
        }else cards.append(note('Xizmat topilmadi. Nomini qisqaroq yozib ko‘ring.'),btn('Qidiruvni tozalash',()=>{query='';list()}));
      }
    };
    for(const [code,label] of [['uz','O‘zbekiston'],['ru','Rossiya']]){
      const b=btn(label,()=>{country=code;query='';list()},'tab');
      b.setAttribute('aria-pressed',String(country===code));b.dataset.country=code;
      tabs.append(b);
    }
    search.oninput=()=>{query=search.value;draw()};
    draw();
    present(root,heading('guide','Davlat xizmatlari'),tabs,search,count,cards,note('VibeGo yo‘l ko‘rsatadi. Ariza va navbatni idoraning rasmiy sahifasida tasdiqlaysiz. Bu yerga pasport raqamini yozmang.'));
    if(restore)window.scrollTo(0,position);
  }
  function details(row){
    current=row;
    const panel=el('div','panel');
    for(const [name,value] of [['Qayerga murojaat qilaman?',row.place],['Narxi',row.fee],['Muddati',row.time]]){
      panel.append(el('div','info',el('strong','',name),el('p','',value)));
    }
    const docs=el('div','docs');
    if(!row.docs.length)docs.append(el('p','',noFiles));
    for(const item of row.docs){
      const box=el('input');box.type='checkbox';box.checked=checked.has(item);
      box.onchange=()=>box.checked?checked.add(item):checked.delete(item);
      docs.append(el('label','check',box,el('span','',item)));
    }
    const steps=el('ol','steps',...row.steps.map(s=>el('li','',s)));
    const links=el('div','links',...row.links.map(([text,href],i)=>link(text,href,i===0)));
    present(root,heading('guide',row.title),panel,sectionTitle('Nima kerak?'),docs,
      sectionTitle('Qanday murojaat qilaman?'),steps,row.extra?note(row.extra):null,
      links,note('20.12.2026 da tekshirildi. Talablar va to‘lovlar o‘zgarishi mumkin. Ariza berishdan oldin idora sahifasida tekshiring.'),
      btn('← Xizmatlarga qaytish',()=>list(true),'plain'));
  }
  return {open:()=>list(),back(){if(!current)return false;list(true);return true},
    leave(){current=null;query='';checked.clear()}};
}
