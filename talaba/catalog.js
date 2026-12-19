import { universities } from './universities.js';

const cyr = {
  а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'j',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',
  п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'x',ц:'ts',ч:'ch',ш:'sh',щ:'sh',ъ:'',ы:'i',ь:'',э:'e',ю:'yu',я:'ya',
  ҳ:'h',қ:'q',ў:'o',ғ:'g',
};
export function normalize(value) {
  return value.toLowerCase().normalize('NFKC').replace(/[а-яёҳқўғ]/gu, c=>cyr[c])
    .replace(/[’'ʻ\x60‘ʼ´]/g,'').replace(/[^\p{L}\d]+/gu,' ').trim()
    .replace(/\btashkent\b/g,'toshkent').replace(/\bsamarkand\b/g,'samarqand').replace(/\buniversity\b/g,'universiteti');
}
const index = universities.map(([name,group,alias=''],id)=>{
  const norm = normalize(name);
  const initials = norm.split(' ').map(w=>w[0]).join('');
  return {id,name,group,norm,alias:normalize(alias+' '+initials)};
});
export function lookup(value='', group='') {
  const q = normalize(value), tokens = q.split(' ');
  const result = [];
  for (const uni of index) {
    if (group && group!==uni.group) continue;
    const s = uni.norm+' '+uni.alias;
    if (q && !tokens.every(t=>s.includes(t))) continue;
    const rank = !q ? 0 : uni.norm===q ? 0 : uni.alias.split(' ')[0]===q ? 1 :
      uni.norm.startsWith(q) ? 2 : uni.norm.includes(q) ? 3 : uni.alias.split(' ').includes(q) ? 4 : 5;
    result.push({ ...uni, rank });
  }
  return result.sort((a,b)=>a.rank-b.rank || (q ? Number(/filiali|kampusi/.test(a.norm))-Number(/filiali|kampusi/.test(b.norm)) : 0) || a.id-b.id);
}

const fields = [
  [/axborot|cyber|digital|inha|it park|pdp|amiti|al xorazmiy|texnologiyalar universiteti/, 'Dasturlash|Ma’lumotlar bazasi|Sun’iy intellekt|Kompyuter tarmoqlari|Algoritmlar|Axborot xavfsizligi'],
  [/tibbiyot|farmatsevtika|medical|zarmed|salomatlik/, 'Anatomiya|Fiziologiya|Gistologiya|Tibbiy biologiya|Biokimyo|Jamoat salomatligi'],
  [/iqtisod|moliya|menejment|management|business|servis|vestminster|isft|diplomat/, 'Iqtisodiyot nazariyasi|Moliya|Buxgalteriya hisobi|Marketing|Menejment|Statistika'],
  [/pedagog|education/, 'Pedagogika|Psixologiya|Boshlang‘ich ta’lim|Maktabgacha ta’lim|Ta’lim metodikasi'],
  [/tillar|sharqshunos|adabiyo|vebster/, 'Ingliz tili|Tarjimashunoslik|Tilshunoslik|O‘zbek adabiyoti|Rus tili|Fonetika'],
  [/agrar|qishloq|agro|iqlim|ekolog|veterinar|irrigatsiya/, 'Agronomiya|Ekologiya|Tuproqshunoslik|Botanika|Suv xo‘jaligi|Veterinariya'],
  [/yuridik|huquq|xavfsizlik|ichki ishlar/, 'Konstitutsiyaviy huquq|Davlat va huquq nazariyasi|Fuqarolik huquqi|Xalqaro huquq'],
  [/arxitektura|qurilish/, 'Arxitektura|Qurilish materiallari|Geodeziya|Muhandislik grafikasi|Materiallar qarshiligi'],
  [/texnika|transport|texnolog|geologiya|turin|politex|muhandislik|konchilik/, 'Oliy matematika|Fizika|Muhandislik grafikasi|Elektrotexnika|Mexanika|Materialshunoslik|Logistika'],
  [/sanat|madaniyat|konservatoriya|musiqa|xoreograf|dizayn/, 'San’at tarixi|Musiqa nazariyasi|Dizayn|Kompozitsiya|Madaniyatshunoslik'],
  [/sport|jismoniy/, 'Jismoniy tarbiya|Sport pedagogikasi|Anatomiya|Sport psixologiyasi'],
  [/turizm/, 'Turizm|Mehmonxona ishi|Geografiya|Marketing'],
  [/jurnalist/, 'Jurnalistika|Media savodxonligi|Ommaviy kommunikatsiyalar'],
];
const common = 'Matematika|Ingliz tili|O‘zbekiston tarixi|Informatika|Falsafa|Iqtisodiyot|Fizika|Kimyo|Biologiya|Psixologiya|Pedagogika|Ona tili|Dasturlash|Adabiyot|Huquqshunoslik|Rus tili|Oliy matematika|Statistika|Sotsiologiya|Geografiya|Siyosatshunoslik|Mantiq|Dinshunoslik|Madaniyatshunoslik|Chiziqli algebra|Matematik analiz|Mikroiqtisodiyot|Makroiqtisodiyot|Raqamli iqtisodiyot|Buxgalteriya hisobi|Moliya|Marketing|Menejment|Axborot texnologiyalari|Sun’iy intellekt|Ekologiya|Nemis tili|Fransuz tili|Koreys tili|Arab tili|Xitoy tili|Yapon tili|Jismoniy tarbiya|Tadbirkorlik|Tarix|Mehnat muhofazasi|Jahon tarixi|Ehtimollar nazariyasi|Fizik kimyo|Turizm|O‘zbek tili';
export function subjects(name, query='') {
  const relevant=fields.filter(([pattern])=>pattern.test(normalize(name))).map(([,items])=>items);
  const all=[...new Set([...relevant,common,...fields.map(([,items])=>items)].join('|').split('|'))];
  const q=normalize(query);
  return all.filter(v=>normalize(v).includes(q)).sort((a,b)=>Number(normalize(b).startsWith(q))-Number(normalize(a).startsWith(q)));
}
const themes = [
  [/matemat|algebra|analiz/, 'Kasr-chiziqli tenglamalarni yechish|Funksiyaning hosilasi va uning tatbiqi|Matritsalar va determinantlar'],
  [/dasturlash|algoritm/, 'Python tilida ro‘yxatlar va lug‘atlar|Saralash algoritmlarini taqqoslash|Obyektga yo‘naltirilgan dasturlash'],
  [/malumotlar bazasi/, 'SQL orqali jadvallarni bog‘lash|Ma’lumotlar bazasini normallashtirish|Indekslarning qidiruv tezligiga ta’siri'],
  [/suniy intellekt|informatika|axborot|kompyuter/, 'Ta’limda sun’iy intellekt|Raqamli savodxonlik|Bulutli texnologiyalarning afzalliklari'],
  [/iqtisod|bank|moliya|marketing|buxgalter/, 'Talab va taklif muvozanati|Inflyatsiyaning aholi daromadlariga ta’siri|Kichik biznesda xarajatlar tahlili'],
  [/tarix/, 'Buyuk Ipak yo‘li va shaharlar rivoji|Temuriylar davrida ilm-fan|Jadidlarning ta’limga qo‘shgan hissasi'],
  [/pedagog|talim|psixolog/, 'Interfaol ta’lim metodlari|O‘quv motivatsiyasi|Mustaqil fikrlashni shakllantirish'],
  [/anatomiya|fiziologiya|biologiya/, 'Yurakning tuzilishi va vazifasi|Nafas olish tizimi|Hujayraning asosiy tarkibiy qismlari'],
  [/fizika|mexanika/, 'Energiyaning saqlanish qonuni|Nyuton qonunlari|Tebranma harakat'],
  [/ingliz tili/, 'Present Simple va Present Continuous|Passive Voice|Kundalik suhbatda frazali fe’llar'],
];
export function topics(subject) {
  const menu=themes.find(([r])=>r.test(normalize(subject)));
  return menu ? menu[1].split('|') : [subject+' fanining asosiy tushunchalari',subject+' fanida zamonaviy yondashuvlar',subject+' fanining amaliy ahamiyati'];
}

// ID, label, icon, prompt for the selected learning activity
export const tasks = [
  ['mustaqil','Mustaqil ish','📝','Mavzuni izchil tahlil qil, misollar bilan tushuntir.'],
  ['referat','Referat','📚','Asosiy tushunchalarni solishtir va xulosa qil.'],
  ['kurs','Kurs ishi','📘','Tadqiqot maqsadi, nazariy qism, amaliy tahlil va tavsiyalarni yorit.'],
  ['diplom','Diplom ishi','🎓','Tadqiqot savoli, metod, adabiyotlar tahlili va ilmiy ish tuzishda yordam ber.'],
  ['slides','Prezentatsiya','📊','Har bir slaydga bitta asosiy fikr va qisqa dalil ber.'],
  ['ustoz','AI Ustoz','📷','Vazifani o‘qib tushuntir. Yechimni qadamma-qadam ko‘rsat va tekshirish usulini ber.'],
  ['math','Matematika','∑','Masalani qadamma-qadam yech, shartlarni va natijani tekshir.'],
  ['test','Test yaratish','✓','Har bir savolga 4 ta variant va aniq javob kalitini ber.'],
  ['translate','Tarjimon','🌐','Faqat taqdim etilgan matnni ko‘rsatilgan tilga tarjima qil.'],
  ['notes','Konspekt','📑','Berilgan materialdan qisqa konspekt, asosiy tushunchalar va 3 ta nazorat savolini yoz.'],
  ['essay','Esse','✍️','Kirish, asosiy tezis, dalil, qarshi fikr va xulosadan iborat izchil esse yoz.'],
  ['lab','Laboratoriya','🔬','Maqsad, jihozlar, usul, hisob-kitob va xulosa bilan hisobotga yordam ber. Berilmagan natijalarni o‘ylab topma.'],
  ['chart','Chizma','📈',''],
  ['schedule','Dars jadvali','🗓',''],
  ['defense','Himoyaga tayyorlash','🎤','Ish mazmunidan bitta muhim savol ber va javobimni kut.'],
  ['cv','CV yaratish','💼','Berilgan ko‘nikma, ta’lim va tajriba asosida ixcham CV yoz. Qo‘shimcha malaka to‘qima.'],
  ['other','Boshqa ish','＋','Foydalanuvchining fan bo‘yicha topshirig‘ini bajarishda yordam ber.'],
];
