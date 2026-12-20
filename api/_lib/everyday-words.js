// Short bilingual equivalents supplement the lessons. Keep these separate
// from WordNet senses, which can include unrelated meanings of the same word.
export const everyday=new Map();
function add(pos,lines){
  for(const entry of lines.trim().split(/\s*[;\n]\s*/)){
    const [word,uz]=entry.split('=');
    const list=everyday.get(word)||[];
    list.push({pos,uz});
    everyday.set(word,list);
  }
}

add('noun',`
person=odam, inson; people=odamlar; man=erkak, kishi; woman=ayol; boy=o‘g‘il bola; girl=qiz, qiz bola
son=o‘g‘il; daughter=qiz, qiz farzand; baby=chaqaloq; parents=ota-ona; grandfather=bobo, buva; grandmother=buvi
uncle=amaki, tog‘a; aunt=xola, amma; husband=er, turmush o‘rtoq; wife=xotin, rafiqa; neighbour=qo‘shni; guest=mehmon
name=ism, nom; surname=familiya; age=yosh; birthday=tug‘ilgan kun; gift=sovg‘a; wedding=to‘y; holiday=bayram
doctor=shifokor, doktor; nurse=hamshira; driver=haydovchi; worker=ishchi; builder=quruvchi; painter=rassom, bo‘yoqchi
engineer=muhandis; farmer=dehqon, fermer; seller=sotuvchi; customer=mijoz, xaridor; manager=menejer, rahbar
lesson=dars; class=sinf; classroom=sinf xonasi; pupil=o‘quvchi; exam=imtihon; test=test; grade=baho; page=sahifa, bet
paper=qog‘oz; letter=harf, xat; number=son, raqam; text=matn; story=hikoya; library=kutubxona; bag=sumka
math=matematika; history=tarix; subject=fan, mavzu; science=ilm-fan, ilm; idea=fikr, g‘oya; news=yangiliklar
translation=tarjima; translator=tarjimon; pronunciation=talaffuz; rule=qoida; mistake=xato; problem=muammo, masala
solution=yechim; goal=maqsad; result=natija; reason=sabab; plan=reja; price=narx; salary=maosh, ish haqi, oylik
shop=do‘kon; market=bozor; hospital=kasalxona, shifoxona; pharmacy=dorixona; hotel=mehmonxona; restaurant=restoran
park=bog‘, istirohat bog‘i; garden=bog‘; village=qishloq; country=mamlakat, davlat; capital=poytaxt; street=ko‘cha
road=yo‘l; bridge=ko‘prik; building=bino; office=idora, ofis; factory=zavod, fabrika; airport=aeroport; station=bekat
bus=avtobus; train=poyezd; plane=samolyot; bicycle=velosiped; taxi=taksi; ticket=chipta, bilet; trip=sayohat, safar
room=xona; kitchen=oshxona; bathroom=hammom; bedroom=yotoqxona; door=eshik; window=deraza; wall=devor
floor=pol, qavat; roof=tom; ceiling=shift; table=stol; chair=stul; bed=karavot; carpet=gilam; key=kalit
clock=soat; watch=qo‘l soati; picture=rasm, surat; mirror=ko‘zgu, oyna; clothes=kiyim, kiyimlar; shirt=ko‘ylak
dress=ko‘ylak; trousers=shim; shoes=poyabzal; hat=shlyapa; coat=palto; pocket=cho‘ntak; umbrella=soyabon
head=bosh; hair=soch; face=yuz; eye=ko‘z; ear=quloq; nose=burun; mouth=og‘iz; tooth=tish; tongue=til
hand=qo‘l; finger=barmoq; foot=oyoq; leg=oyoq; heart=yurak, qalb; back=orqa, bel; body=tana; health=sog‘liq
sky=osmon; star=yulduz; cloud=bulut; rain=yomg‘ir; snow=qor; wind=shamol; weather=ob-havo; air=havo; fire=olov, o‘t
earth=yer; mountain=tog‘; river=daryo; sea=dengiz; lake=ko‘l; forest=o‘rmon; grass=maysa, o‘t; stone=tosh; sand=qum
animal=hayvon; bird=qush; horse=ot; cow=sigir; sheep=qo‘y; goat=echki; lion=sher, arslon; tiger=yo‘lbars
wolf=bo‘ri; rabbit=quyon; bear=ayiq; elephant=fil; fish=baliq; chicken=tovuq; duck=o‘rdak; butterfly=kapalak
fruit=meva; banana=banan; grape=uzum; pear=nok; peach=shaftoli; apricot=o‘rik; pomegranate=anor; cherry=gilos
strawberry=qulupnay; watermelon=tarvuz; melon=qovun; lemon=limon; orange=apelsin; vegetable=sabzavot
potato=kartoshka; onion=piyoz; carrot=sabzi; tomato=pomidor; cucumber=bodring; meat=go‘sht; rice=guruch
pilaf=osh, palov; soup=sho‘rva; egg=tuxum; milk=sut; butter=sariyog‘; cheese=pishloq; salt=tuz; sugar=shakar
coffee=qahva, kofe; juice=sharbat; cake=tort; honey=asal; breakfast=nonushta; lunch=tushlik; dinner=kechki ovqat
cup=piyola, finjon; glass=stakan, shisha; spoon=qoshiq; fork=sanchqi; knife=pichoq; plate=likopcha, tarelka
day=kun; night=tun, kecha; morning=ertalab, tong; evening=kechqurun, oqshom; week=hafta; year=yil; hour=soat
minute=daqiqa; second=soniya; spring=bahor; summer=yoz; autumn=kuz; winter=qish; season=fasl; date=sana
monday=dushanba; tuesday=seshanba; wednesday=chorshanba; thursday=payshanba; friday=juma; saturday=shanba; sunday=yakshanba
game=o‘yin; sport=sport; football=futbol; ball=to‘p; music=musiqa; song=qo‘shiq; film=kino, film; cartoon=multfilm
video=video; photo=foto, surat; internet=internet; website=sayt; message=xabar; password=parol; screen=ekran
colour=rang; luck=omad; peace=tinchlik; truth=haqiqat; respect=hurmat; patience=sabr; future=kelajak; past=o‘tmish
`);
add('adj',`
red=qizil; blue=ko‘k, moviy; green=yashil; white=oq; black=qora; yellow=sariq; brown=jigarrang; pink=pushti
purple=binafsha rang; grey=kulrang; orange=to‘q sariq; big=katta; small=kichik, kichkina; long=uzun; short=qisqa, kalta
tall=baland, bo‘yi uzun; high=baland, yuqori; low=past; wide=keng; narrow=tor; heavy=og‘ir; old=eski, qari
young=yosh; hot=issiq; cold=sovuq; warm=iliq; cool=salqin; sweet=shirin; sour=nordon; delicious=mazali
clean=toza; dirty=iflos, kir; strong=kuchli; weak=kuchsiz, zaif; rich=boy; poor=kambag‘al; expensive=qimmat; cheap=arzon
easy=oson; difficult=qiyin; right=to‘g‘ri, o‘ng; wrong=noto‘g‘ri; left=chap; slow=sekin; sad=xafa, g‘amgin
tired=charchagan; hungry=och; thirsty=chanqagan; angry=jahldor, g‘azablangan; sick=kasal; healthy=sog‘lom
ready=tayyor; busy=band; free=bepul, bo‘sh, erkin; clever=aqlli; great=zo‘r, ajoyib; necessary=kerak, zarur
`);
add('verb',`
want=xohlamoq, istamoq; live=yashamoq; sit=o‘tirmoq; stand=turmoq; wake up=uyg‘onmoq; wash=yuvmoq
open=ochmoq; close=yopmoq; say=aytmoq; talk=suhbatlashmoq, gaplashmoq; ask=so‘ramoq; hear=eshitmoq; watch=tomosha qilmoq
wait=kutmoq; look=qaramoq; call=qo‘ng‘iroq qilmoq; send=yubormoq, jo‘natmoq; pay=to‘lamoq; sell=sotmoq
drive=mashina haydamoq, haydamoq; travel=sayohat qilmoq; fly=uchmoq; swim=suzmoq; jump=sakramoq; dance=raqsga tushmoq
sing=kuylamoq, qo‘shiq aytmoq; draw=chizmoq; cook=ovqat pishirmoq; build=qurmoq; start=boshlamoq; finish=tugatmoq
leave=jo‘nab ketmoq; return=qaytmoq; meet=uchrashmoq; remember=eslamoq; forget=unutmoq; try=urinmoq, sinab ko‘rmoq
choose=tanlamoq; smile=tabassum qilmoq; laugh=kulmoq; cry=yig‘lamoq; translate=tarjima qilmoq; rest=dam olmoq
`);
add('adv',`
today=bugun; yesterday=kecha; tomorrow=ertaga; now=hozir; later=keyin; always=har doim, doim; never=hech qachon
sometimes=ba’zan; often=tez-tez; here=shu yerda, bu yerda; there=u yerda; very=juda; slowly=sekin; again=yana
where=qayerda, qayerga; when=qachon; why=nega, nima uchun; how=qanday, qanday qilib; well=yaxshi
`);
add('pronoun','who=kim; what=nima; this=bu; that=u, o‘sha; everyone=hamma, har kim; nothing=hech narsa');
add('number','zero=nol; one=bir; two=ikki; three=uch; four=to‘rt; five=besh; six=olti; seven=yetti; eight=sakkiz; nine=to‘qqiz; ten=o‘n; hundred=yuz; thousand=ming');
add('phrase',`
yes=ha; no=yo‘q; sorry=kechirasiz, uzr; excuse me=kechirasiz; welcome=xush kelibsiz; good luck=omad, omad tilayman
see you=ko‘rishguncha; take care=o‘zingizni ehtiyot qiling; how old are you=yoshingiz nechada, yoshing nechida
where are you from=qayerliksiz, qayerliksan, siz qayerliksiz; where are you=qayerdasiz, qayerdasan
what are you doing=nima qilyapsiz, nima qilyapsan; i am fine=yaxshiman, men yaxshiman; i do not know=bilmayman, men bilmayman
i understand=tushundim; i do not understand=tushunmayapman, tushunmadim; help me=menga yordam bering
what time is it=soat necha, soat nechchi; nice to meet you=tanishganimdan xursandman; happy birthday=tug‘ilgan kuningiz bilan, tug‘ilgan kuning bilan
`);
