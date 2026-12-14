# viewpay-miniapp
ViewPay Telegram Mini App

## Railway sozlamalari

Kino, multfilm va YouTube qidiruvi uchun Railway service variables ichida
`YOUTUBE_API_KEY` qiymatini o‘rnating. Kalit YouTube Data API v3 uchun
Google Cloud Console’dan olinadi. Ilova `/api/youtube` endpointi orqali
so‘rov yuboradi; kalit brauzerga uzatilmaydi.

## Telegram AI dizayn yordamchisi

Administrator (`8728511614`) botda `/start` yuborib **AI dizayn bilan gaplashish**
tugmasini bosishi yoki botga dizayn so‘rovini yozishi mumkin. Yordamchi yangi
CSS taklifini `index.html` dagi dizayn qatlamiga qo‘shib, GitHub pull request va
vaqtinchalik preview tayyorlaydi. Previewni ko‘rib, Telegram’da **Tasdiqlab
chiqarish** bosilmaguncha asosiy branch va foydalanuvchilardagi dizayn
o‘zgarmaydi. Har bir keyingi so‘rov ochiq turgan dizayn draftini yangilaydi.

Railway service variables’da quyidagilar bo‘lishi kerak:

- `OPENAI_API_KEY` — asosiy AI dizayn provayderi uchun. OpenAI’ni yaratish
  uchun https://platform.openai.com/api-keys sahifasi.
- `GEMINI_API_KEY` — ixtiyoriy zaxira provayder. OpenAI kaliti bo‘lmasa
  ishlatiladi.
- `GITHUB_TOKEN` — ushbu repozitoriyaga branch/PR yaratish va tasdiqlangan PR’ni
  merge qilish huquqiga ega fine-grained token (Contents va Pull requests:
  read/write; Metadata: read). Tokenni Telegram chatga yubormang.
- `BOT_TOKEN` yoki `TELEGRAM_BOT_TOKEN` — Telegram bot tokeni.
- `APP_URL` yoki Railway tomonidan beriladigan `RAILWAY_PUBLIC_DOMAIN`.

Tokenlar faqat Railway Variables’da saqlanadi. Yordamchi kodni ishga
tushirmaydi; faqat asosiy ilovaning CSS qatlamini taklif qiladi. Yangi dizayn
previewi imzolangan, 24 soatlik havola bilan himoyalanadi.
