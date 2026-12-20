export const subjects=[
  {id:'math',name:'Matematika',symbol:'×÷',min:1},
  {id:'english',name:'Ingliz tili',symbol:'Aa',min:1},
  {id:'russian',name:'Rus tili',symbol:'Я',min:1},
  {id:'native',name:'Ona tili',symbol:'O‘',min:1},
  {id:'history',name:'Tarix',symbol:'⌛',min:5},
  {id:'geography',name:'Geografiya',symbol:'◎',min:5},
  {id:'biology',name:'Biologiya',symbol:'☘',min:5},
  {id:'physics',name:'Fizika',symbol:'Ω',min:6},
  {id:'chemistry',name:'Kimyo',symbol:'H₂',min:7}
];
export const validGrade=n=>Number.isInteger(n)&&n>=1&&n<=11;
export const available=grade=>subjects.filter(s=>s.min<=grade);
export const dayKey=(now=Date.now())=>new Date(Number(now)+3*3600000).toISOString().slice(0,10);
export function weekKey(day){
  const d=new Date(day+'T00:00:00Z');
  d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  return d.toISOString().slice(0,10);
}
const rows=raw=>raw.trim().split('\n').map(line=>line.trim().split('|'));

// The same card works in either direction. Each example uses the word in context.
const words=rows(`
book|книга|kitob|I read a book.|Я читаю книгу.|Men kitob o‘qiyman.
cat|кошка|mushuk|The cat sleeps.|Кошка спит.|Mushuk uxlayapti.
sun|солнце|quyosh|The sun shines.|Солнце светит.|Quyosh charaqlayapti.
apple|яблоко|olma|This is an apple.|Это яблоко.|Bu olma.
water|вода|suv|I drink water.|Я пью воду.|Men suv ichaman.
house|дом|uy|Our house is big.|Наш дом большой.|Uyimiz katta.
red|красный|qizil|The ball is red.|Мяч красный.|Koptok qizil.
dog|собака|it|The dog runs.|Собака бежит.|It yuguryapti.
tree|дерево|daraxt|This tree is tall.|Это дерево высокое.|Bu daraxt baland.
milk|молоко|sut|I like milk.|Я люблю молоко.|Men sutni yaxshi ko‘raman.
friend|друг|do‘st|He is my friend.|Он мой друг.|U mening do‘stim.
school|школа|maktab|Our school is new.|Наша школа новая.|Maktabimiz yangi.
morning|утро|tong|Good morning!|Доброе утро!|Xayrli tong!
window|окно|deraza|Open the window.|Открой окно.|Derazani och.
garden|сад|bog‘|We have a garden.|У нас есть сад.|Bizda bog‘ bor.
river|река|daryo|The river is wide.|Река широкая.|Daryo keng.
pencil|карандаш|qalam|I need a pencil.|Мне нужен карандаш.|Menga qalam kerak.
rain|дождь|yomg‘ir|I like rain.|Я люблю дождь.|Yomg‘irni yaxshi ko‘raman.
quickly|быстро|tez|She runs quickly.|Она быстро бегает.|U tez yuguradi.
always|всегда|har doim|He is always here.|Он всегда здесь.|U har doim shu yerda.
tomorrow|завтра|ertaga|See you tomorrow!|До завтра!|Ertaga ko‘rishguncha!
travel|путешествовать|sayohat qilmoq|I like to travel.|Я люблю путешествовать.|Men sayohat qilishni yoqtiraman.
answer|ответ|javob|The answer is correct.|Ответ верный.|Javob to‘g‘ri.
question|вопрос|savol|I have a question.|У меня есть вопрос.|Menda savol bor.
quiet|тихий|sokin|It is a quiet place.|Это тихое место.|Bu sokin joy.
useful|полезный|foydali|This is useful advice.|Это полезный совет.|Bu foydali maslahat.
choose|выбирать|tanlamoq|You can choose.|Ты можешь выбирать.|Sen tanlashing mumkin.
discover|открывать|kashf etmoq|We discover new things.|Мы открываем новое.|Biz yangi narsalarni kashf etamiz.
explain|объяснять|tushuntirmoq|I can explain.|Я могу объяснить.|Men tushuntira olaman.
compare|сравнивать|taqqoslamoq|Compare the results.|Сравни результаты.|Natijalarni taqqosla.
journey|путешествие|sayohat|The journey was long.|Путешествие было долгим.|Sayohat uzoq davom etdi.
knowledge|знание|bilim|Knowledge is power.|Знание — сила.|Bilim kuchdir.
increase|увеличивать|oshirmoq|We must increase speed.|Нужно увеличить скорость.|Tezlikni oshirish kerak.
environment|окружающая среда|atrof-muhit|Protect the environment.|Защищай окружающую среду.|Atrof-muhitni asra.
opportunity|возможность|imkoniyat|Use this opportunity.|Используй эту возможность.|Bu imkoniyatdan foydalan.
evidence|доказательство|dalil|We need evidence.|Нам нужны доказательства.|Bizga dalillar kerak.
responsibility|ответственность|mas’uliyat|This is my responsibility.|Это моя ответственность.|Bu mening mas’uliyatim.
although|хотя|garchi|Although it is cold, we walk.|Хотя холодно, мы гуляем.|Garchi sovuq bo‘lsa ham, sayr qilamiz.
achieve|достигать|erishmoq|We can achieve our goal.|Мы можем достичь цели.|Maqsadimizga erisha olamiz.
consequence|последствие|oqibat|Consider the consequences.|Подумай о последствиях.|Oqibatlarini o‘ylab ko‘r.
research|исследование|tadqiqot|Research takes time.|Исследование требует времени.|Tadqiqot vaqt talab qiladi.
assumption|предположение|taxmin|Check your assumption.|Проверь своё предположение.|Taxminingni tekshir.
`);

const facts={
  native:rows(`
Qaysi harf unli tovushni bildiradi?|A|B|K|A tovushini aytganda havo to‘siqqa uchramaydi.
«Olma» so‘zida nechta harf bor?|4|3|5|Harflarni bittadan sanaymiz. O, l, m, a.
«Kitob» so‘zida nechta bo‘g‘in bor?|2|1|3|Ki-tob. Ikki unli tovush ikki bo‘g‘in hosil qiladi.
«Katta»ning teskarisi qaysi?|Kichik|Ulkan|Keng|Katta va kichik hajm bo‘yicha qarama-qarshi ma’noli so‘zlar.
So‘roq gap oxiriga nima qo‘yiladi?|?|!|.|«Isming nima?» javob so‘raydi, shuning uchun so‘roq belgisi kerak.
Qaysi so‘z ism?|Malika|qalam|maktab|Malika kishining ismi bo‘lib, bosh harf bilan yoziladi.
«Bola»ning ko‘pligi qaysi?|Bolalar|Bolam|Bolaga|Bir nechta bolani bildirish uchun -lar qo‘shiladi.
Qaysi biri rangni bildiradi?|Yashil|Daraxt|Sakradi|«Qanday barg?» deb so‘raymiz. Yashil barg.
«Suv» so‘zi nechta bo‘g‘in?|1|2|3|Faqat bitta unli tovush bor. U bitta bo‘g‘in hosil qiladi.
Harakatni bildirgan so‘zni toping.|Yozdi|Daftar|Oq|«Nima qildi?» degan savolga «yozdi» deb javob beramiz.
Qaysi so‘z sonni bildiradi?|Besh|Bilim|Baland|«Nechta?» savoliga «besh» javob bo‘ladi.
«Chiroyli»ga ma’nodosh so‘z qaysi?|Go‘zal|Xunuk|Og‘ir|Chiroyli va go‘zal bir-biriga yaqin ma’noda ishlatiladi.
Qaysi so‘z ot?|Gul|Tez|Yugurdi|Ot narsa nomini bildiradi. «Nima?» — gul.
«Qush uchdi» gapining egasi qaysi?|Qush|Uchdi|Ikkalasi|Uchish harakatini qush bajaryapti. «Nima uchdi?» deb so‘rang.
«Oq bulut»dagi sifat qaysi?|Oq|Bulut|Ikkalasi|Oq bulutning rangini, ya’ni belgisini bildiradi.
«Uyda» qaysi kelishikda?|O‘rin-payt|Jo‘nalish|Chiqish|«Qayerda?» savoli va -da qo‘shimchasi o‘rin-payt kelishigini bildiradi.
«Bog‘bon» so‘zining o‘zagi qaysi?|Bog‘|-bon|Bog‘bon|Bog‘ so‘ziga kasb bildiruvchi -bon qo‘shilib yangi so‘z yasalgan.
«Biz» qaysi so‘z turkumiga kiradi?|Olmosh|Sifat|Son|Biz so‘zlovchi va unga qo‘shilgan kishilarni nom o‘rnida bildiradi.
«Keldi» qaysi zamonda?|O‘tgan|Hozirgi|Kelasi|-di shakli harakat oldin bajarilganini bildiradi.
«Kitobni»dagi -ni qaysi kelishikniki?|Tushum|Qaratqich|Jo‘nalish|«Nimani?» savoliga tushum kelishigidagi so‘z javob beradi.
«U tez yurdi» gapida «tez» nima?|Hol|Ega|Kesim|«Qanday yurdi?» Harakatning tarzini bildirgan bo‘lak hol bo‘ladi.
«Va» qanday yordamchi so‘z?|Bog‘lovchi|Ko‘makchi|Yuklama|«Olma va nok» birikmasida va ikki teng bo‘lakni bog‘laydi.
Qaysi biri ravishdosh?|Kulib|Kulgi|Kulgan|-ib qo‘shimchasi qo‘shimcha harakatni bildiradi. U kulib gapirdi.
«O‘qigan bola»da «o‘qigan» qanday shakl?|Sifatdosh|Harakat nomi|Ravishdosh|-gan shakli harakat orqali bolaning belgisini bildiradi.
«Gulladi» so‘zida fe’l yasovchi qism qaysi?|-la|-di|gul|Gul otiga -la qo‘shib fe’l yasaladi. -di esa zamonni bildiradi.
«Do‘stim, kut!» gapida «do‘stim» nima?|Undalma|To‘ldiruvchi|Ega|So‘zlovchi do‘stiga murojaat qilgan. Undalma vergul bilan ajratiladi.
«Yuz» (bet) va «yuz» (100) qanday so‘zlar?|Shakldosh|Ma’nodosh|Zid ma’noli|Talaffuzi bir xil, ma’nolari boshqa-boshqa bo‘lgan so‘zlar shakldosh bo‘ladi.
`),
  history:rows(`
Amir Temur davlatining poytaxti qaysi shahar edi?|Samarqand|Xiva|Toshkent|Amir Temur Samarqandni davlat markaziga aylantirib, katta qurilishlar olib borgan.
Buyuk Ipak yo‘li qanday vazifani bajargan?|Savdo va madaniy aloqa|Faqat sug‘orish|Faqat mudofaa|Karvon yo‘llari orqali savdogarlar tovarlar bilan birga bilim va g‘oyalarni ham olib borishgan.
Misr piramidalari qaysi qit’ada?|Afrika|Avstraliya|Janubiy Amerika|Giza piramidalari Nil vodiysida, Afrikaning shimoli-sharqida joylashgan.
Bir asr necha yil?|100|10|1000|O‘n yillik 10 yil, asr 100 yil, ming yillik 1000 yil.
O‘zbekiston mustaqilligi qaysi yili e’lon qilingan?|1991|1992|1989|Mustaqillik 1991-yil 31-avgustda e’lon qilingan. Bayram 1-sentabrda nishonlanadi.
Mirzo Ulug‘bek rasadxonasida nima kuzatilgan?|Osmon jismlari|Daryo oqimi|O‘simliklar|Rasadxona astronomik kuzatuvlarga mo‘ljallangan. Olim yulduzlar jadvalini tuzgan.
«Boburnoma»ni kim yozgan?|Zahiriddin Muhammad Bobur|Alisher Navoiy|Ibn Sino|Bobur o‘z hayoti va safarlarini shu asarida bayon qilgan.
Arxeolog nima bilan o‘tmishni o‘rganadi?|Moddiy topilmalar|Faqat ob-havo|Kelajak taxminlari|Qazishmalardan chiqqan idishlar va mehnat qurollari moddiy manbalardir.
Ichan qal’a qaysi shaharda?|Xiva|Andijon|Termiz|Ichan qal’a Xivaning devor bilan o‘ralgan tarixiy ichki qismi.
Ilk Olimpiya o‘yinlari qayerda o‘tgan?|Qadimgi Yunoniston|Qadimgi Xitoy|Qadimgi Hindiston|O‘yinlar Yunonistondagi Olimpiya shahrida o‘tkazilgan.
Mesopotamiya qaysi ikki daryo oralig‘ida?|Dajla va Frot|Amu va Sirdaryo|Nil va Kongo|Mesopotamiya «ikki daryo oralig‘i» degan ma’noni anglatadi. Bu hudud Dajla va Frot oralig‘ida.
«Tib qonunlari» muallifi kim?|Ibn Sino|Al-Xorazmiy|Ahmad Farg‘oniy|Ibn Sino bu asarida o‘z davrining tibbiy bilimlarini jamlagan.
1992-yil qaysi asrga mansub?|XX|XIX|XXI|1901–2000-yillar XX asrni tashkil qiladi. XXI asr 2001-yilda boshlangan.
O‘zbekiston Konstitutsiyasi ilk bor qachon qabul qilingan?|1992-yil 8-dekabr|1991-yil 1-sentabr|1992-yil 2-mart|Mustaqil O‘zbekiston Konstitutsiyasi 1992-yil 8-dekabrda qabul qilingan.
Uyg‘onish davri Yevropada dastlab qayerda rivojlandi?|Italiya|Norvegiya|Irlandiya|Florensiya kabi Italiya shaharlarida san’at va ilmga homiylik kuchaygan.
Amir Temur qaysi asrda tug‘ilgan?|XIV|XIII|XV|1336-yil 1301–1400 oralig‘ida, ya’ni XIV asrga kiradi.
BMT qachon tuzildi?|1945-yil|1919-yil|1961-yil|BMT Nizomi 1945-yil 24-oktabrda kuchga kirgan.
Fransuz inqilobi qaysi yili boshlandi?|1789|1776|1812|1789-yil iyulida Bastiliya egallanishi inqilobning muhim dastlabki hodisasidir.
`),
  geography:rows(`
O‘zbekiston poytaxti qaysi shahar?|Toshkent|Buxoro|Qarshi|Davlat boshqaruvi markazi Toshkentda joylashgan.
Dunyodagi eng katta okean qaysi?|Tinch|Hind|Atlantika|Tinch okeani Osiyo va Amerika orasida juda katta maydonni egallaydi.
Globus nima?|Yerning kichraytirilgan modeli|Yulduzlar ro‘yxati|Ob-havo asbobi|Globus sharsimon bo‘lib, unda quruqlik va suv havzalari aks ettiriladi.
Xaritada shimol yuqorida bo‘lsa, sharq qayerda?|O‘ngda|Chapda|Pastda|Shimolga qarab tursangiz, sharq o‘ngda, g‘arb chapda bo‘ladi.
Yerning tabiiy yo‘ldoshi qaysi?|Oy|Quyosh|Mars|Oy Yer atrofida aylanadi. Yer esa Quyosh atrofida aylanadi.
Sahroi Kabir qayerda joylashgan?|Afrikada|Yevropada|Avstraliyada|Bu ulkan cho‘l Shimoliy Afrikada joylashgan.
Ekvator Yerni qaysi yarimsharlarga ajratadi?|Shimoliy va janubiy|Sharqiy va g‘arbiy|G‘arbiy va janubiy|Ekvator 0° kenglik bo‘lib, uning ikki tomonida shimoliy va janubiy kengliklar bor.
Orol dengizi qaysi davlatlar orasida?|O‘zbekiston va Qozog‘iston|Xitoy va Hindiston|Misr va Sudan|Orolning shimoliy qismi Qozog‘iston, janubiy qismi O‘zbekiston hududida.
Tokio qaysi davlat poytaxti?|Yaponiya|Koreya Respublikasi|Xitoy|Tokio Yaponiyaning Xonsyu orolida. Xitoy poytaxti Pekin.
Kun va tun nima sabab almashadi?|Yer o‘z o‘qi atrofida aylanadi|Oy tutiladi|Yer Quyoshdan uzoqlashadi|Yerning Quyoshga qaragan qismida kunduz bo‘ladi. Aylanish tufayli bu qism o‘zgaradi.
1:100 000 masshtabda 1 sm necha km?|1 km|10 km|100 km|Xaritadagi 1 sm joyda 100 000 sm. Bu 1 000 m yoki 1 km.
Bosh meridian necha darajali uzunlikdan o‘tadi?|0°|90°|180°|Grinvich meridiani geografik uzunliklar uchun boshlang‘ich chiziq.
Okeanning quruqlik ichiga kirgan qismi nima deyiladi?|Qo‘ltiq|Orol|Tog‘|Qo‘ltiq uch tomondan quruqlik bilan o‘ralishi mumkin. Orol esa suv bilan o‘ralgan quruqlik.
Aholi zichligi qanday hisoblanadi?|Aholi soni ÷ maydon|Maydon × aholi soni|Maydon ÷ aholi soni|1 km² ga to‘g‘ri keladigan aholi sonini topish uchun sonni maydonga bo‘lamiz.
Havo bosimini qaysi asbob o‘lchaydi?|Barometr|Termometr|Kompas|Barometr havo bosimini, termometr haroratni, kompas esa yo‘nalishni ko‘rsatadi.
Nil daryosi qaysi dengizga quyiladi?|O‘rta dengiz|Qizil dengiz|Qora dengiz|Nil shimolga oqib, Misr shimolidagi delta orqali O‘rta dengizga quyiladi.
Kenglik qaysi chiziqdan o‘lchanadi?|Ekvatordan|Grinvich meridianidan|Sana almashish chizig‘idan|Kenglik ekvatordan shimolga yoki janubga burchak masofasidir.
30° uzunlik farqi mahalliy quyosh vaqtida necha soat?|2 soat|1 soat|3 soat|Yer 24 soatda 360° aylanadi. Bir soatga 15° to‘g‘ri keladi, demak 30 ÷ 15 = 2.
`),
biology:rows(`
O‘simlik suvni asosan qayerdan shimadi?|Ildizdan|Guldan|Mevadan|Ildiz tukchalari tuproqdan suv va erigan moddalarni shimadi.
Qaysi biri sutemizuvchi?|Delfin|Akula|Laqqa baliq|Delfin bolasini sut bilan boqadi va o‘pka orqali nafas oladi.
Baliqlar asosan nima orqali nafas oladi?|Jabra|Qanot|Tangacha|Jabralar suvda erigan kislorodni oladi.
Qaysi organ qonni tomirlarga haydaydi?|Yurak|Oshqozon|Buyrak|Yurak mushaklari qisqarganda qon tomirlarga haydaladi.
Inson havodan kislorodni asosan qaysi a’zo orqali oladi?|O‘pka|Jigar|Oshqozon|O‘pkadagi mayda pufakchalarda kislorod qonga o‘tadi.
Bargning yashil rangiga nima sabab?|Xlorofill|Kraxmal|Suv|Xlorofill yashil pigment bo‘lib, yorug‘lik energiyasini yutadi.
Asalari guldan gulga nimani ko‘chiradi?|Chang donalarini|Ildizni|Urug‘ kurtagini|Gul changi asalarining tanasiga yopishib, keyingi gulga o‘tadi.
Fotosintezda o‘simlik havodan qaysi gazni oladi?|Karbonat angidrid|Geliy|Vodorod|O‘simlik yorug‘likda karbonat angidrid va suvdan organik modda hosil qiladi.
Organizmning asosiy tuzilish birligi nima?|Hujayra|Organ|To‘qima|Hujayralar birikib to‘qimalarni, to‘qimalar esa organlarni hosil qiladi.
Qaysi biri umurtqasiz hayvon?|Kapalak|Ilon|Qurbaqa|Kapalak hasharot bo‘lib, umurtqa pog‘onasi yo‘q.
Qonda kislorodni asosan qaysi hujayra tashiydi?|Eritrotsit|Leykotsit|Trombotsit|Eritrotsitdagi gemoglobin kislorodni bog‘lab, to‘qimalarga olib boradi.
Irsiy axborot asosan qaysi molekulada saqlanadi?|DNK|Kraxmal|Yog‘|DNKdagi nukleotidlar ketma-ketligi irsiy axborotni ifodalaydi.
O‘simlik hujayrasida fotosintez qayerda kechadi?|Xloroplastda|Vakuolada|Yadroda|Xloroplastlarda yorug‘likni yutuvchi xlorofill bor.
Oqsillar nimadan tuzilgan?|Aminokislotalardan|Yog‘ kislotalaridan|Faqat suvdan|Aminokislotalar peptid bog‘lari orqali zanjir hosil qiladi.
Odamning odatiy yadroli tana hujayrasida nechta xromosoma bor?|46|23|92|23 juft xromosoma bor. 23 × 2 = 46.
Genning muqobil shakllari nima deyiladi?|Allellar|Fermentlar|To‘qimalar|Bitta genning bir joyda uchraydigan turli shakllari allel deyiladi.
Ekotizimdagi produtsentni toping.|Yashil o‘simlik|Bo‘ri|Quyon|Yashil o‘simlik fotosintez orqali organik moddalarni o‘zi hosil qiladi.
Fermentning asosiy vazifasi qaysi?|Reaksiyani tezlashtirish|Kislorod tashish|Axborotni meros qoldirish|Ferment biologik katalizator bo‘lib, reaksiya uchun kerakli faollanish energiyasini kamaytiradi.
`),
  physics:rows(`
Masofaning SI dagi birligi qaysi?|Metr|Sekund|Kilogramm|Metr uzunlikni, sekund vaqtni, kilogramm massani o‘lchaydi.
Bir soat necha sekund?|3600|600|60|Bir soat 60 daqiqa. Har daqiqada 60 sekund bo‘lgani uchun 60 × 60 = 3600.
Jism 2 soatda 100 km yurdi. O‘rtacha tezligi qancha?|50 km/soat|200 km/soat|98 km/soat|Masofani vaqtga bo‘lamiz. 100 ÷ 2 = 50 km/soat.
Haroratni nima bilan o‘lchaymiz?|Termometr|Tarozi|Sekundomer|Termometr harorat o‘zgarganda fizik xossalar o‘zgarishidan foydalanadi.
Massaning SI birligi nima?|Kilogramm|Metr|Nyuton|Kilogramm massa birligi. Nyuton esa kuch birligi.
Kuch qanday birlikda o‘lchanadi?|Nyuton|Joul|Vatt|Kuch birligi 1 N = 1 kg · m/s². Joul ishni, vatt quvvatni ifodalaydi.
Jism 5 m/s tezlikda 4 s da qancha yo‘l bosadi?|20 m|9 m|1 m|Tekis harakatda yo‘l tezlik bilan vaqt ko‘paytmasi. 5 × 4 = 20.
Tovush qaysi muhitda tarqalmaydi?|Vakuumda|Suvda|Havoda|Tovush mexanik tebranishdir. Vakuumda tebranishni uzatuvchi zarrachalar yo‘q.
Zichlik qanday hisoblanadi?|Massa ÷ hajm|Massa × hajm|Hajm ÷ massa|Zichlik birlik hajmga to‘g‘ri kelgan massa. Shuning uchun ρ = m/V.
72 km/soat necha m/s?|20|72|36|Bir kilometr 1000 metr, bir soat 3600 sekund. 72 ni 3,6 ga bo‘lamiz.
2 kg jismga 6 N natijaviy kuch ta’sir etsa, tezlanish qancha?|3 m/s²|12 m/s²|4 m/s²|Nyutonning ikkinchi qonuni F = ma. Demak, a = 6 ÷ 2 = 3 m/s².
Elektr toki kuchining birligi qaysi?|Amper|Volt|Om|Amper tok kuchini, volt kuchlanishni, om qarshilikni bildiradi.
12 V kuchlanish va 4 Ω qarshilikda tok qancha?|3 A|48 A|8 A|Om qonuniga ko‘ra I = U/R. 12 ÷ 4 = 3 A.
20 J ish 5 s da bajarildi. O‘rtacha quvvat qancha?|4 W|100 W|15 W|Quvvat vaqt birligidagi ishga teng. 20 ÷ 5 = 4 W.
Chastota 2 Hz bo‘lsa, davr qancha?|0,5 s|2 s|4 s|Davr chastotaga teskari. T = 1/f = 1/2 s.
Tezlik 2 marta oshib, massa saqlansa, kinetik energiya qanday o‘zgaradi?|4 marta ortadi|2 marta ortadi|O‘zgarmaydi|E = mv²/2 bo‘lgani uchun tezlikning ikki baravari energiyani to‘rt baravar oshiradi.
Yassi ko‘zguda tushish burchagi 35° bo‘lsa, qaytish burchagi qancha?|35°|55°|70°|Ikkala burchak sirtga perpendikulyardan o‘lchanadi va bir-biriga teng.
Ketma-ket ulangan 3 Ω va 5 Ω qarshiliklar jami qancha?|8 Ω|2 Ω|15 Ω|Ketma-ket ulanishda qarshiliklar qo‘shiladi. 3 + 5 = 8 Ω.
`),
  chemistry:rows(`
Suvning formulasi qaysi?|H₂O|O₂|CO₂|Suv molekulasida ikki vodorod va bitta kislorod atomi bor.
Kislorod elementining belgisi qaysi?|O|K|C|O belgisi kislorodni, K kaliyni va C uglerodni bildiradi.
Osh tuzining asosiy moddasi qaysi?|NaCl|H₂O|CO₂|Osh tuzi asosan natriy va xlor ionlaridan tashkil topgan natriy xloriddir.
CO₂ tarkibida jami nechta atom bor?|3|2|4|C yonida indeks yo‘q, demak bitta uglerod bor. Yana ikki kislorod bilan jami uchta.
Fe belgisi qaysi elementga tegishli?|Temir|Ftor|Fosfor|Temirning lotincha nomi ferrum. Ftor F, fosfor P bilan belgilanadi.
Qaysi biri oddiy modda?|O₂|H₂O|NaCl|O₂ faqat kislorod atomlaridan tuzilgan. Qolganlarida ikki xil element bor.
H₂SO₄ tarkibida nechta kislorod atomi bor?|4|2|1|O dan keyingi 4 indeksi aynan kislorod atomlarining sonini bildiradi.
Atom yadrosida qaysi zarracha musbat zaryadga ega?|Proton|Elektron|Neytron|Proton musbat, elektron manfiy, neytron esa zaryadsiz.
Kimyoviy elementning tartib raqami nimaga teng?|Protonlar soniga|Neytronlar soniga|Molekulalar soniga|Yadrodagi protonlar soni elementning turini belgilaydi.
Neytral natriy atomida 11 proton bor. Elektronlar nechta?|11|12|22|Neytral atomda musbat va manfiy zaryadlar tenglashadi.
H ning molyar massasi 1, O niki 16 g/mol. H₂O niki qancha?|18 g/mol|17 g/mol|34 g/mol|Ikki H va bir O massalarini qo‘shamiz. 2 × 1 + 16 = 18.
25 °C da neytral suvning pH qiymati taxminan qancha?|7|0|14|Neytral suvda vodorod va gidroksid ionlari konsentratsiyalari teng bo‘ladi.
1 mol CO₂ massasi qancha? C = 12 va O = 16.|44 g|28 g|32 g|Molyar massa 12 + 2 × 16 = 44 g/mol. Bir mol 44 g bo‘ladi.
Izotoplar nimasi bilan farqlanadi?|Neytronlar soni|Protonlar soni|Element belgisi|Izotoplar bitta elementga mansub. Protonlar soni teng, neytronlar soni turli bo‘ladi.
Na⁺ ioni qanday hosil bo‘ladi?|Bitta elektron yo‘qotib|Bitta elektron olib|Bitta neytron olib|Elektron manfiy zaryadli. Uni yo‘qotgan neytral atomda bitta ortiqcha musbat zaryad qoladi.
Oksidlanishda zarracha nima qiladi?|Elektron beradi|Elektron oladi|Faqat neytron oladi|Elektron berilganda oksidlanish darajasi ortadi.
Metanning formulasi qanday?|CH₄|C₂H₆|CO|Metanda bitta uglerod atomi to‘rtta vodorod bilan bog‘langan.
1 litr eritmada 2 mol modda bo‘lsa, molyar konsentratsiya qancha?|2 mol/l|0,5 mol/l|3 mol/l|Molyar konsentratsiya modda miqdorining hajmga nisbatidir. 2 ÷ 1 = 2.
`)
};
// Stable per day and grade so the server can calculate the score from the answers.
function randomFor(seed){
  let x=73831;
  for(const ch of seed)x=(Math.imul(x,31)+ch.charCodeAt(0))>>>0;
  return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return Math.floor(x/4294967296*n)};
}
function shuffle(items,random){
  const copy=items.slice();
  for(let i=copy.length-1;i>0;i--){
    const j=random(i+1);
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}

function numbers(grade,r){
  const n=1+r(8),k=2+r(8),x=2+r(13);
  const a=grade===1?n:grade===2?10+r(50):100+r(690),b=grade<=2?k:10+r(81);
  const add=()=>r(2)
    ?[a+' + '+b+' = ?',a+b,'Avval '+a+' ni olamiz. Yana '+b+' ni qo‘shsak, '+(a+b)+' bo‘ladi. Tekshiramiz. '+(a+b)+' − '+b+' = '+a+'.']
    :[(a+b)+' − '+a+' = ?',b,'Ayirishni qo‘shish orqali tekshiramiz. '+a+' ga '+b+' ni qo‘shsak, '+(a+b)+' hosil bo‘ladi.'];
  const times=()=>r(2)
    ?[n+' × '+k+' = ?',n*k,'Har birida '+k+' tadan bo‘lgan '+n+' ta guruhni qo‘shamiz. '+Array(n).fill(k).join(' + ')+' = '+(n*k)+'.']
    :[(n*k)+' ÷ '+k+' = ?',n,'Ko‘paytirib tekshiramiz. '+n+' × '+k+' = '+(n*k)+'.'];
  const order=()=>[x+' + '+n+' × '+k+' = ?',x+n*k,'Avval ko‘paytiramiz. '+n+' × '+k+' = '+n*k+'. So‘ng '+x+' ni qo‘shamiz.'];
  const area=()=>['Tomonlari '+x+' va '+k+' sm bo‘lgan to‘g‘ri to‘rtburchakning yuzi necha sm²?',x*k,'Yuzani topish uchun uzunlikni eniga ko‘paytiramiz. '+x+' × '+k+' = '+x*k+' sm².'];
  const fraction=()=>[(x*k)+' ning 1/'+k+' qismi nechaga teng?',x,'Butunni '+k+' ta teng qismga ajratamiz. '+(x*k)+' ÷ '+k+' = '+x+'.'];
  const percent=()=>[(x*10)+' ning '+n*10+' foizi qancha?',x*n,'Foiz yuzdan birni bildiradi. '+(x*10)+' × '+n*10+' ÷ 100 = '+x*n+'.'];
  const equation=()=>[k+'x + '+n+' = '+(k*x+n)+'. x ni toping.',x,'Ikkala tomondan '+n+' ni ayiring. '+k+'x = '+k*x+'. Endi '+k+' ga bo‘ling. x = '+x+'.'];
  const square=()=>['√'+(x*x)+' + '+k+' = ?',x+k,x+' × '+x+' = '+x*x+'. Musbat ildizga '+k+' ni qo‘shamiz. '+x+' + '+k+' = '+(x+k)+'.'];
  const seq=()=>['Arifmetik progressiya '+n+', '+(n+k)+', '+(n+2*k)+', … Uning '+x+'-hadi qancha?',n+(x-1)*k,'Har safar '+k+' qo‘shiladi. Birinchi haddan '+x+'-hadgacha '+(x-1)+' qadam bor. '+n+' + '+(x-1)+' × '+k+' = '+(n+(x-1)*k)+'.'];
  const roots=()=>['x² − '+(x+k)+'x + '+(x*k)+' = 0. Ildizlar yig‘indisi qancha?',x+k,'Viyet teoremasiga ko‘ra x² + bx + c = 0 tenglamada ildizlar yig‘indisi −b. Bu yerda b = −'+(x+k)+'.'];
  const log=()=>['log₂('+2**k+') + '+n+' = ?',k+n,'2 ni '+k+'-darajaga ko‘tarsak, '+2**k+' chiqadi. Demak logarifm '+k+' ga teng. Unga '+n+' ni qo‘shamiz.'];
  const derivative=()=>['f(x) = '+k+'x² + '+n+'x. f′('+x+') ni toping.',2*k*x+n,'x² ning hosilasi 2x. f′(x) = '+(2*k)+'x + '+n+'. x o‘rniga '+x+' qo‘ysak, '+(2*k*x+n)+' hosil bo‘ladi.'];
  const level=[null,[add],[add,times],[times,add,order],[order,area,times],[area,fraction,order],[percent,fraction,area],
    [equation,percent,order],[square,equation,percent],[roots,square,seq,equation],[log,seq,roots],[derivative,log,seq,roots]][grade];
  const [prompt,answer,why]=level[r(level.length)]();
  const near=shuffle([-1,1,2,-2,k,-k,10],r);
  const other=[...new Set(near.map(delta=>answer+delta).filter(v=>v>=0))];
  return [prompt,String(answer),String(other[0]),String(other[1]),why];
}

function pool(subject,grade,r){
  const id=subject.id;
  if(id==='math'){
    const list=new Map();
    for(let i=0;i<200&&list.size<10;i++){
      const row=numbers(grade,r);
      list.set(row[0],row);
    }
    return [...list.values()];
  }
  if(id==='english'||id==='russian'){
    const start=Math.floor((grade-1)*(words.length-10)/10);
    const group=words.slice(start,start+10);
    const lang=id==='english'?0:1,reverse=r(2);
    return shuffle(group,r).map((card,i)=>{
      const back=(i+reverse)%2===0;
      const col=back?lang:2;
      const prompt=back?'«'+card[2]+'» '+(lang?'rus':'ingliz')+' tilida nima deyiladi?':'«'+card[lang]+'» so‘zining o‘zbekchasi qaysi?';
      const other=shuffle(group.filter(x=>x!==card),r);
      return [prompt,card[col],other[0][col],other[1][col],card[lang]+' — '+card[2]+'. '+card[lang+3]+' — '+card[5]];
    });
  }
  const group=facts[id];
  const start=Math.floor((grade-subject.min)*(group.length-11)/(11-subject.min));
  return shuffle(group.slice(start,start+11),r).slice(0,10);
}

export function questions({date,grade,subject='daily',round=0}){
  if(!validGrade(grade)||!Number.isInteger(round)||round<0||round>1e6||!Number.isFinite(Date.parse(date)))throw RangeError('Bad quiz');
  const daily=subject==='daily';
  const allowed=available(grade).filter(s=>daily||s.id===subject);
  if(!allowed.length)throw RangeError('Bad subject');
  const r=randomFor([date,grade,subject,daily?0:round].join('/'));
  const banks=new Map(allowed.map(s=>[s.id,pool(s,grade,r)]));
  const order=[];
  while(order.length<10)order.push(...shuffle(allowed,r));
  return order.slice(0,10).map(({id})=>{
    const [prompt,answer,b,c,explanation]=banks.get(id).pop();
    const choices=shuffle([answer,b,c],r);
    return {subject:id,prompt,choices,correct:choices.indexOf(answer),explanation};
  });
}
export const score=(quiz,answers)=>answers.reduce((n,value,i)=>n+Number(quiz[i].correct===value),0);
