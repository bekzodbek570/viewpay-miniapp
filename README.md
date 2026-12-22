# viewpay-miniapp
ViewPay Telegram Mini App

## Onlayn TV

Sayt va Telegram mini-ilovasida `/sayt/tv` va `/bot?section=tv` bir xil
pleyerni ishlatadi. `GET /api/tv` odatda [IPTV-org](https://github.com/iptv-org/iptv)
ochiq katalogidan brauzerga mos HTTPS HLS manzillarini oladi. O‘zbekiston
MTRK kanallari rasmiy jonli efir sahifalarida ochiladi. Ayrim kanallar
hududga yoki brauzerga qarab cheklanishi mumkin.

O‘z ro‘yxatingiz uchun Railway’da `TV_PLAYLIST_URL` ni M3U katalogining
manziliga o‘rnating. Katalogdagi kanal manzillari tomoshabinga ko‘rinadi.
Shaxsiy kalitlar kiritilgan efir havolalarini ishlatmang. Video oqimi
bevosita provayderdan keladi. Katalog 5 daqiqaga keshlanadi. Manba
ishlamasa, server oxirgi yaroqli nusxadan bir soatgacha foydalanadi,
keyin qisqa zaxira ro‘yxatni beradi.

## Inglizcha lug‘at

Saytda `/sayt/dictionary`, Telegram mini-ilovasida `/bot?section=dictionary`
orqali ochiladi. Ikkala menyuda ham «Ta’lim va AI» bo‘limida joylashgan.
`GET /api/dictionary?word=kitob` o‘zbekchadan inglizchaga, `?word=book`
inglizchadan o‘zbekchaga qidiradi. `lang=auto` odatiy rejim. Ikkala tilda
ham uchraydigan so‘zlar uchun `lang=uz` yoki `lang=en` tanlang. Masalan,
`it` o‘zbek tilida hayvon, ingliz tilida olmosh. O‘zbekcha so‘zlarni
lotin yoki kirill yozuvida kiritish mumkin. Bitta so‘zga bir nechta
inglizcha tarjima mos kelsa, qo‘shimcha natijalar `others` ichida qaytadi.
`api/_lib/learner-words.js` dagi so‘zlar uchun o‘zbekcha ma’no va tarjima
qilingan misollar bor. `api/_lib/everyday-words.js` qisqa tarjimalarni beradi.
Lug‘atda topilmagan so‘zni Tarjimonga o‘tkazish mumkin. Foydalanuvchi
«Tarjima qilish»ni bosgandagina tarjima so‘rovi yuboriladi.
Boshqa inglizcha so‘zlar uchun server mahalliy WordNet 3.1
bazasidan inglizcha ta’rif, mavjud bo‘lsa misol va sinonimlarni qaytaradi.
Litsenziya `/api/dictionary?license=wordnet` orqali ochiladi.
Qidiruv uchun API kaliti kerak emas. Saqlangan so‘zlar shu qurilmadagi
brauzer yoki Telegram xotirasida qoladi. Talaffuz qurilma ovozidan foydalanadi.

## VibeGo qo‘ng‘iroqlari — zaxira TURN

`VIBE_TURN_ENABLED=true`, `VIBE_TURN_PROVIDER=turnix` va server-only
`TURNIX_API_TOKEN` qiymati zaxira TURN ulanishini faollashtiradi.
Turnix faqat FREE, 10 GB gacha va ortiqcha to‘lovsiz tarifda ishlatiladi;
tarif o‘zgarsa yoki limit tugasa, WebRTC STUN va mavjud shifrlangan
zaxira yo‘li saqlanadi. Maxfiy token brauzerga va GitHub’ga yuborilmaydi.
Tashqi xizmatga foydalanuvchi ismi, emaili, chat identifikatori va IP
manzili API so‘rovida yuborilmaydi. Media WebRTC bilan shifrlangan.

## Railway sozlamalari

Kino, multfilm, seriallar va YouTube qidiruvi uchun Railway service variables ichida
`YOUTUBE_API_KEY` qiymatini o‘rnating. Kalit YouTube Data API v3 uchun
Google Cloud Console’dan olinadi. Ilova `/api/youtube` orqali so‘rov yuboradi.
Kalit serverda qoladi.

`serial-uz`, `serial-tr` va `serial-ru` kataloglari bot va sayt uchun umumiy.
Asosiy Railway servisi YouTube kanallarini har 15 daqiqada, yangi qismlar
qidiruvini har 4 soatda yangilaydi. Kanallar ro‘yxati va qism nomlari uchun
filtrlar `api/_lib/kino-catalog.js` faylida. Har sahifada 36 tagacha video
qaytadi. Keyingi so‘rovda `category` bilan birga oldingi javobning `cursor`
qiymatini yuboring. Katalog server xotirasida saqlanadi va xizmat qayta
ishga tushganda yangidan yig‘iladi. `/api/serial-media` faqat oldin yuklangan
videolarni ko‘rish uchun `list` va `play` amallarini qabul qiladi.

## Telegram AI yordamchisi va kanal postlari

### Mini App uchun Experiential Labs

Railway’da Telegram menyusi ochadigan `viewpay-production.up.railway.app`
servisining **Variables** bo‘limiga `EXPERIENTIAL_API_KEY` qo‘shing va
o‘zgarishni deploy qiling. `EXPLABS_API_KEY` ham qabul qilinadi. Bittasi yetarli.
Kalit faqat serverda saqlanadi. Uni Telegram, HTML yoki GitHub’ga kiritmang.

**AI xizmatlar** bo‘limida DeepSeek, GPT-6 Luna va DeepSeek Flash tugmalari
darhol ko‘rinadi. Luna va Flash bepul modellar ro‘yxati tekshirilgach
faollashadi. Ulanish uzilsa, «Qayta tekshirish» tugmasi chiqadi.
Ikkalasi matn, matnli fayl va rasm qabul qiladi.
Server `GET /v1/models` ro‘yxatini 5 daqiqa, to‘liq bo‘lmagan ro‘yxatni
esa 15 soniya saqlaydi va faqat `:free`
variantlarini tanlaydi. DeepSeek Flash uchun avval `deepseek-flash-latest:free`,
so‘ng hisobda mavjud V4.1 Flash versiyalari tekshiriladi.
Hisobda bepul kirish ochilmagan yoki limit tugagan bo‘lsa, so‘rov to‘xtaydi.
DeepSeek, tarjima va admin yordamchisining sozlamalari alohida.

`GET /api/ai-chat` Luna va Flash modellaridan qaysilari mavjudligini qaytaradi.
Eski `viewpay-miniapp-production-5c19f623.up.railway.app` manzilida
`/api/ai-chat` ro‘yxat va chat so‘rovlarini asosiy serverga uzatadi.
Chat uchun ikkala server ham Telegram imzosini tekshiradi.
AI kalitlarini eski xizmatga ko‘chirish shart emas.
Kalitning haqiqiyligini tekshirish uchun Telegram ichida har bir yangi
modelga «Salom» yuboring. O‘chirish uchun shu kalitni olib tashlab, qayta deploy qiling.

### Admin yordamchisi

Administrator (`8728511614`) botda `/start` yuborib
**AI bilan suhbat / xato tuzatish** tugmasini bosishi yoki botga bevosita
xabar yuborishi mumkin. Oddiy savollarga bot chatda javob beradi; xato matni
yoki tuzatish so‘rovi yuborilganda yordamchi GitHub PR tayyorlaydi. U backend
va Mini App manba fayllaridagi kod, matn va interfeys o‘zgarishlarini taklif
qila oladi. Ruxsat etilgan fayllardagi o‘zgarishlar GitHub testlari
muvaffaqiyatli tugagach avtomatik `main` branch’ga qo‘shiladi va Railway
deploy qiladi. Dizayn PR’i uchun vaqtinchalik preview ham beriladi.

Avtomatik chiqarish xavfsizligi uchun autentifikatsiya, admin huquqlari,
to‘lov/pul yechish qoidalari, maxfiy kalitlar, dependency manifestlari,
deploy sozlamalari va GitHub workflow fayllari AI tahriridan himoyalangan.
GitHub Actions’da **AI assistant validation** workflow’i muvaffaqiyatli
ishlashi shart; workflow’lar tasdiq kutayotgan bo‘lsa, GitHub Actions sahifasida
run’ni tasdiqlang. Tekshiruv o‘tmasa yoki himoyalangan fayl kerak bo‘lsa,
avtomatik deploy bo‘lmaydi.

### Kanal takliflari

Bot har kuni **10:00 va 18:00 da** (Moskva vaqti) administratorga shaxsiy
chatda uchta variant yuboradi. Ular foydali post, anonim so‘rovnoma va qisqa
o‘yin. Avval bittasini tanlang. **Kanalga joylash** tugmasi ko‘rib turgan
variantingizni `@Vibe_uz9` kanaliga joylaydi. Bir to‘plamdan faqat bitta
variant chiqadi. Takliflar yetti kun amal qiladi.

Botga shaxsiy chatda `/kanal` yuboring. **Hozir 3 ta taklif** tugmasi yoki
`/taklif` buyrug‘i yangi to‘plam tayyorlaydi. **Mavzu bo‘yicha post** orqali o‘z mavzuingizni yozing yoki
**VibeGo yangiliklari** orqali so‘nggi GitHub o‘zgarishlaridan post tayyorlang.
Bu matnlar ham tasdiq kutadi. Shu menyuda kundalik takliflarni to‘xtatish va
qayta yoqish mumkin.

Rejali takliflar va yangi to‘plamlar faqat Experiential Labs bepul modellarini
ishlatadi. Ertalab avval GPT-6 Luna, kechqurun avval DeepSeek Flash sinab
ko‘riladi. Ikkala xizmat ham ishlamasa, bot oldindan yozilgan variantlarni
tanlaydi. O‘z mavzuingiz va GitHub yangiliklari avvalgidek alohida DeepSeek
API orqali tayyorlanadi.

Asosiy Railway servisi Supabase Storage’da yopiq `vibe-channel-private`
bo‘limini yaratadi. U jadval sozlamalari, qoralamalar va takror yuborishdan
saqlovchi qaydlarni saqlaydi. Agar server ishga tushganda Supabase Storage
ochilmasa, bitta asosiy bot nusxasi serverning yopiq vaqtinchalik
papkasida ishlaydi. Bu holda qayta deploy qilinganda eski takliflar va
tanaffus sozlamasi yo‘qolishi mumkin. Yangi nusxa o‘tgan vaqtdagi taklifni
takror yubormaydi. `/health` javobidagi `channelSchedulerReady`
Telegram webhook sozlanganini va jadval saqlash joyi ishga tushganini bildiradi.
`telegramCallbackModeReady` Telegram tugma bosilganda asl xabarni qaytarish
sozlamasini qabul qilganini bildiradi. Asl xabar kelmasa, bot admin so‘ragan
qoralamani faqat uning shaxsiy chatiga yuboradi. Kanalga joylash uchun bot
shaxsiy chatni, tanlangan matnni va tasdiq tugmasini tekshiradi.
Telegram webhook so‘rovlari `TELEGRAM_WEBHOOK_SECRET` orqali tekshiriladi.
U berilmasa, server bot tokeni asosida alohida maxfiy qiymat hisoblaydi.

Botni `@Vibe_uz9` kanaliga administrator qilib qo‘shing va post yozish
huquqini bering. Bot obunani tekshirishi uchun ham kanalda administrator bo‘lishi
kerak.

Bot va Mini App’dan foydalanish uchun oddiy foydalanuvchilar `@Vibe_uz9` ga
obuna bo‘lishi shart. Admin bu tekshiruvdan ozod.

Railway service variables’da quyidagilar bo‘lishi kerak:

- `DEEPSEEK_API_KEY` — Mini App chat/tarjima, admin AI yordamchisi, kanal posti
  va qo‘llab-quvvatlanadigan rasm/ovoz so‘rovlari uchun DeepSeek API kaliti.
  Kalitni https://platform.deepseek.com/api_keys sahifasidan oling.
- DeepSeek modellari kodda rasmiy `deepseek-flash` (umumiy chat va rasm
  tahlili) hamda `deepseek-v4-pro` (kod tahlili va murakkab o‘zgarishlar)
  sifatida belgilangan.
- DeepSeek ovozni matnga o‘girish uchun OGG/Opus yoki WAV faylini qabul qiladi;
  WebM ovozli fayllari hozircha qo‘llanmaydi. PDF hujjatlarni bevosita tahlil
  qilish ham qo‘llanmaydi.
- `GITHUB_TOKEN` — ushbu repozitoriyaga branch/PR yaratish va tasdiqlangan PR’ni
  merge qilish huquqiga ega fine-grained token (Contents va Pull requests:
  read/write; Metadata: read). Tokenni Telegram chatga yubormang.
- `BOT_TOKEN` yoki `TELEGRAM_BOT_TOKEN` — Telegram bot tokeni.
- `APP_URL` yoki Railway tomonidan beriladigan `RAILWAY_PUBLIC_DOMAIN`.

Telegram webhook faqat `viewpay-production.up.railway.app` domeniga tegishli
Railway servisidan sozlanadi. Boshqa Railway servislar shu bot tokenini ishlatsa
ham webhook’ni qayta tayinlamaydi.

Telegram Mini App AI endpointlari Telegram `initData` imzosini tekshiradi.
AI endpointlari uchun `DEEPSEEK_API_KEY` server tomonda, faqat Railway
Variables’da saqlanadi. Yordamchi kodni ishga
tushirmaydi. Yangi dizayn previewi imzolangan, 24 soatlik havola bilan
himoyalanadi.

## Vibe Talaba

Bosh menyudan universitet, fan, ish turi va mavzuni tanlash mumkin.
OTMlar ro‘yxati talaba/universities.js faylida. Asosiy manbalar vazirlikning
2025/2026 yilgi ochiq jadvali va qabul portalidir. Filiallar va qo‘shimcha
nomlar uchun havolalar ham shu faylda. Bu qo‘lda yangilanadigan ro‘yxat.
Fanlar tavsiya sifatida ko‘rsatiladi. Talaba o‘z OTM va fanini yozishi mumkin.

Titul va reja namunasi, chizma va dars jadvali AI so‘rovisiz ishlaydi.
Jadval qurilmada saqlanadi. Eslatmani yoqish uchun telefon taqvimiga
Darslar.ics faylini import qiling. AI so‘rovlari /api/ai-chat orqali o‘tadi.
Titul uchun ajratilgan maydonlar AI so‘roviga kiritilmaydi.
Adabiyotlarni va AI bergan matnni talaba tekshiradi.

Vibe Talabada standart «Avtomatik» rejim avval GPT-6 Luna bepul modelini
sinaydi. Vaqtinchalik xato yoki chala javobda tugallanmagan qism DeepSeek
Flash bepul modelida yana bir marta so‘raladi. Keyingi qismni oxirgi
muvaffaqiyatli model boshlaydi. Model qo‘lda tanlansa, urinishlar o‘sha
model bilan cheklanadi. Kirish, to‘lov va limit xatolari takrorlanmaydi.
Har bir urinish uchun serverda 40 soniya, ilovada 45 soniya ajratilgan.
Mustaqil ish, referat, kurs va diplom ishlarining har bir matnli bo‘limi
alohida tayyorlanadi. Masalan, 5 betlik ishda AI ikkita bo‘limni yozadi.
Titul, mundarija va adabiyotlar sahifalarini ilova qo‘shadi.
«Davom ettirish» joriy oynada saqlangan tayyor qismlarni takrorlamaydi.

Telegram imzosi tekshirilgach /api/talaba-export hujjatni xotirada yaratadi.
Shaxsiy chatga yuborish alohida tugma bilan bajariladi. Qabul qiluvchi
faqat imzolangan Telegram foydalanuvchisi bo‘ladi.
Bo‘limni alohida tekshirish uchun node --test test/talaba.test.js buyrug‘ini bajaring.

## VibeGo.uz sayti va Telegram

Brauzerda asosiy manzil /sayt sahifasiga o‘tadi. Telegram ishga tushirish
ma’lumotlari bor bo‘lsa, Mini App o‘z menyusida qoladi. /bot shu menyuni
to‘g‘ridan to‘g‘ri ochadi. Tekshirish uchun Telegram haqiqiy imzosi zarur.

Bot va sayt bir xil menyu, qidiruv va xizmat kartalaridan foydalanadi.
Menyu web/directory.html, web/directory.js va web/theme.css orqali ishlaydi.
Xatcho‘plar qurilmada saqlanadi. Mini App ichida web/bot.js mavjud
tugmalarni kartalarga ko‘chiradi va Telegram bergan manzilni saqlaydi.
Brauzerda web/portal.js xizmatlarni /sayt/<id> sahifalarida ochadi.
Yangi xizmat uchun web/catalog.js, web/symbols.svg va web/services.js
fayllarini tekshiring. Maxsus amal kerak bo‘lsa, index.html dagi tugmaga
xizmat kalitini data-bot-service atributi orqali bering.

Saytdagi kirish havolasi botda /start website buyrug‘ini chaqiradi.
Botning shaxsiy chatidagi tugma /sayt-kod oynasini ochadi. A’zolik va
Telegram imzosi tekshirilgach, ikki daqiqalik bir martalik kod beriladi.
Brauzerga Telegram imzosi berilmaydi. U maxsus cookie va so‘rov kalitidan
foydalanadi. Sayt sessiyasi 12 soatgacha, tizimdan chiqish yoki server
qayta ishga tushguncha amal qiladi. Asosiy Railway xizmatini bitta
nusxada ishlating. Ko‘p nusxa kerak bo‘lsa, avval kod va sessiyalarni
barcha nusxalar uchun yagona, muddatli saqlash tizimiga ko‘chiring.

Sinov uchun node --test test/web-portal.test.js buyrug‘ini bajaring.

## Davlat xizmatlari va Vibe Maktab

/sayt/guide sahifasidagi O‘zbekiston va Rossiya yo‘riqnomalari web/guide.js ichida.
Talablar, muddatlar va narxlarni yangilaganda rasmiy havolalarni qayta tekshiring
va tekshiruv sanasini yangilang. Arizalar va navbatni idora o‘z saytida qabul qiladi.

/sayt/school va /bot?section=school bir xil web/practice.js savollaridan foydalanadi.
Sinf, mashqlar, ball va yulduzlar qurilmada saqlanadi. Kun Moskva vaqti bilan
yangilanadi, hafta dushanba kuni boshlanadi. Haftalik reyting ixtiyoriy.
Server kunlik natijani qayta hisoblaydi. Supabase Storage ichidagi yopiq
vibe-school-private bo‘limida ikki hafta uchun navbat bilan yoziladigan
fayllarda haftalik taxallus kaliti, ball va qatnashilgan oxirgi kun saqlanadi.
Server bitta nusxada ishlashi kerak. Yangi AI izohlari hisobga kuniga 10 tagacha.
AI xizmati ulanmasa ham savollarning tayyor izohlari ishlaydi.
## Vibe Life

`/sayt/life` va `/bot?section=life` da bir xil o‘yin ishlaydi. Mehmonning
natijasi shu brauzerda qoladi. Saytga bot orqali kirgan foydalanuvchining
Telegram va saytdagi qahramoni bitta. Mehmon natijasi hisobga o‘tkazilmaydi.
O‘yin tangalari alohida saqlanadi, ularni sotib olish yoki yechish mumkin emas.

`POST /api/life` har bir amalni saqlangan holat va versiya bo‘yicha tekshiradi.
Kun Moskva vaqti bilan yarim tunda yangilanadi. Do‘st bilan bahs uchun
kunlik natija kodi ishlatiladi. Reytingda taxallus, avatar, tanlangan shahar
va tajriba ko‘rinadi. Kun voqeasi uchun AI ishlamasa, tayyor hikoya chiqadi.

Server bitta nusxada ishlashi kerak. Amallar bir jarayon ichida navbatga
olinadi. Birinchi murojaatda Supabase Storage ichida yopiq
`vibe-life-private` bo‘limi yaratiladi. Ma’lumotlar 8 ta faylga taqsimlanadi,
har bir fayl hajmi 2 MiB bilan cheklangan. Bir nechta nusxaga o‘tishdan
oldin saqlashni tranzaksiyali bazaga ko‘chiring.


### VibeGo website independent login

The website supports discoverable WebAuthn passkeys independently of Telegram. New users can create an account with their device's PIN/biometric verification; existing Telegram users can first sign in using the existing bot code and add a passkey from their profile, retaining their account ID. Passkeys do not give the app a fingerprint, face image or PIN. The relying party is `vibego.uz` (HTTPS). Telegram-only features remain separately authenticated; site messaging, profile, feed, preferences, wallet, school and life use the authenticated website account.

Optional Google and email magic-link login are wired through Supabase Auth using server-side PKCE, but the options are hidden until configured:

- In Supabase Auth URL Configuration allow `https://vibego.uz/api/site/auth-callback` (and `https://www.vibego.uz/api/site/auth-callback` if that host is used).
- For Google: enable Google in Supabase Auth Providers, using the project's Google OAuth client credentials and the Supabase callback URL provided by the dashboard.
- For email: enable email provider and configure SMTP for real users, retaining the magic-link template. Links must open in the same browser that requested them.
- Set the public `SUPABASE_AUTH_ANON_KEY` (or `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY`) in the Railway service. Never expose a Supabase service-role/secret key in the browser or repository. Set `VIBE_AUTH_GOOGLE_ENABLED=true` and/or `VIBE_AUTH_EMAIL_ENABLED=true` only after the respective provider is configured.
- Verify both a new account and linking from an existing signed-in account before announcing provider availability.

### Private application-data recovery snapshots

When `VIBE_BACKUP_ENABLED=true` and an independent 32-byte hexadecimal
`VIBE_BACKUP_KEY` is set in the backend's private environment, the main service
makes one authenticated AES-256-GCM encrypted snapshot per UTC day. The
database function `vibe_backup_snapshot` is executable by the server role only.
Application rows and selected private storage objects are read without sending
their contents to logs or a client. The private backup bucket retains up to
seven successful daily recovery points; a previous point is only pruned after
a newly uploaded archive has been downloaded and cryptographically verified.

The storage budget is deliberately bounded (10 MiB per archive, at most
80 MiB for the rolling set including an in-flight snapshot). Oversize core
data fails closed instead of silently truncating records. Large direct-chat
attachment objects may be omitted and the archive marks that limitation.
Public video assets, transient login sessions, admin session tokens and
temporary activity records are not included. This is an application-data
snapshot, not a PostgreSQL schema dump or a cross-provider disaster-recovery
backup; deletion of the entire Supabase project also deletes this bucket.

To inspect a recovery point in an authorized private environment, download
only the encrypted `YYYY-MM-DD.vgb` object from the private bucket and inject
the existing backup key as an environment variable. Run
`node scripts/decrypt-backup.js YYYY-MM-DD.vgb recovered.json`.
The command checks authentication and writes a new restricted local file; it
does not upload or restore any records. Never store the key with the archive,
commit the key or plaintext recovery file, or expose them via a public route.
Do not rotate the key without preserving it for existing recovery points.
Recover records to an isolated test project first and reconcile user deletions
and newer writes before applying any recovery to production.
