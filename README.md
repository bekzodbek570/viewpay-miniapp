# viewpay-miniapp
ViewPay Telegram Mini App

## Railway sozlamalari

Kino, multfilm, seriallar va YouTube qidiruvi uchun Railway service variables ichida
`YOUTUBE_API_KEY` qiymatini o‘rnating. Kalit YouTube Data API v3 uchun
Google Cloud Console’dan olinadi. Ilova `/api/youtube` endpointi orqali
so‘rov yuboradi; kalit brauzerga uzatilmaydi. Serial kategoriyalari YouTube
qidiruv natijalarini ko‘rsatadi; joylashtirishga ruxsat berilgan videolar
ilova ichidagi YouTube pleyerida ochiladi.

## Telegram AI yordamchisi va kanal postlari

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

Admin `/kanal` buyrug‘i orqali mavzu bo‘yicha yoki GitHub’dagi so‘nggi
yangilanishlardan kanal posti tayyorlaydi. AI o‘zbekcha matn va vertikal rasm
yaratib, so‘rovdan so‘ng rasmli postni avtomatik `@Vibe_uz9` kanaliga yuboradi.
Bu 24 soatlik Telegram Channel Story emas, kanal lentasidagi rasmli postdir.
Botni `@Vibe_uz9` kanaliga administrator qilib qo‘shing va post yozish
huquqini bering. Bot obunani tekshirishi uchun ham kanalda administrator bo‘lishi
kerak.

Bot va Mini App’dan foydalanish uchun oddiy foydalanuvchilar `@Vibe_uz9` ga
obuna bo‘lishi shart. Admin bu tekshiruvdan ozod.

Railway service variables’da quyidagilar bo‘lishi kerak:

- `OPENAI_API_KEY` — asosiy AI dizayn provayderi uchun. OpenAI’ni yaratish
  uchun https://platform.openai.com/api-keys sahifasi. AI kanal rasmlari uchun
  kalitda image generation imkoniyati ham bo‘lishi kerak.
- `OPENAI_IMAGE_MODEL` — ixtiyoriy rasm modeli; odatiy qiymati `gpt-image-1`.
- `GEMINI_API_KEY` — ixtiyoriy zaxira provayder. OpenAI kaliti bo‘lmasa
  ishlatiladi.
- `GITHUB_TOKEN` — ushbu repozitoriyaga branch/PR yaratish va tasdiqlangan PR’ni
  merge qilish huquqiga ega fine-grained token (Contents va Pull requests:
  read/write; Metadata: read). Tokenni Telegram chatga yubormang.
- `BOT_TOKEN` yoki `TELEGRAM_BOT_TOKEN` — Telegram bot tokeni.
- `APP_URL` yoki Railway tomonidan beriladigan `RAILWAY_PUBLIC_DOMAIN`.

Telegram webhook faqat `viewpay-production.up.railway.app` domeniga tegishli
Railway servisidan sozlanadi. Boshqa Railway servislar shu bot tokenini ishlatsa
ham webhook’ni qayta tayinlamaydi.

Tokenlar faqat Railway Variables’da saqlanadi. Yordamchi kodni ishga
tushirmaydi. Yangi dizayn previewi imzolangan, 24 soatlik havola bilan
himoyalanadi.
