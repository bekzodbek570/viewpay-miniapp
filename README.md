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

Admin `/kanal` buyrug‘i orqali mavzu, internet yangiliklari yoki GitHub
yangilanishlaridan post drafti, rasmli Story drafti, reklama materiali va
hamkorlik taklifini tayyorlaydi. Kanal postlari va Story’lar adminning alohida
tasdig‘isiz joylanmaydi. Reklama va hamkorlik takliflari draft sifatida
qoladi, boshqa kanallarga avtomatik yuborilmaydi. Oddiy bot foydalanuvchilariga
ham AI javob beradi.

### A1, media va jadval sozlamalari

A1 API’ning rasmiy hujjatida OpenAI-compatible Base URL
`https://apia1.com/api/v1` deb ko‘rsatilgan. Railway Variables’da A1 kalitini
`CLAUDE_API_KEY` nomi bilan va A1 model katalogidan tanlangan aynan Claude
Sonnet model ID’sini `CLAUDE_MODEL_ID` sifatida kiriting. Hujjat model ID’ni
oldindan belgilamaydi (`<MODEL_ID>`); ilova uni taxmin qilmaydi. A1 ishlamasa
yoki sozlanmagan bo‘lsa `DEEPSEEK_API_KEY` zaxira AI sifatida ishlatiladi.
Manbalar: [A1 Claude integratsiyasi](https://docs.apia1.com/integracii/claude-code),
[A1 model katalogi](https://docs.apia1.com/api-reference/models/catalog).

Rasmli Story draftlari uchun A1 model katalogidan mos rasm modelini tanlab
`A1_IMAGE_MODEL_ID` ni sozlang. Video provayderi hozircha tanlanmagan;
`api/video-generation-provider.js` da 9:16 prompt adapter interfeysi bor,
provayderning API kontrakti tasdiqlanmaguncha video so‘rovi ataylab
ishlamaydi.

Telegram Bot API kanal Stories’ini joylashni qo‘llamaydi. Rasmli Story’ni
joylash uchun `TELEGRAM_STORIES_PUBLISHER_URL` va
`TELEGRAM_STORIES_PUBLISHER_TOKEN` bilan alohida, HTTPS TDLib/MTProto publisher
ko‘prigini sozlang. Ko‘prik `chat_id`, `media_url`, `caption` maydonli POST
qabul qilib JSON’da `{ "ok": true }` qaytarishi kerak; u Telegram’ning rasmiy
`postStory`/`stories.sendStory` yo‘lidan foydalanishi lozim. Kanalda
`can_post_stories` admin huquqi va yetarli boost bo‘lishi, MTProto akkaunt esa
Stories joylash talablariga javob berishi shart. Ko‘prik sozlanmaguncha Story
joylash o‘chiq. Rasmiy ma’lumotlar:
[Telegram Bot API](https://core.telegram.org/bots/api),
[Telegram Stories API](https://core.telegram.org/api/stories),
[TDLib `postStory`](https://core.telegram.org/tdlib/docs/classtd_1_1td__api_1_1post_story.html).

Supabase’da `supabase/migrations/20261216_vibe_ai_drafts.sql` migratsiyasini
qo‘llang. Jadval asosida faqat yangilik draftlarini yaratish uchun Railway’da
`CRON_SECRET` ni o‘rnating va `VIBE_AI_DRAFTS_ENABLED=true` ni admin
tasdiqlagandan keyingina yoqing. `VIBE_AI_SCHEDULED_KIND` qiymati `post`
(standart) yoki `story` bo‘lishi mumkin; Story uchun rasm sozlamalari ham
kerak. Railway Cron service quyidagi so‘rovni tanlangan jadval bo‘yicha
chaqirishi mumkin:

```sh
curl --fail-with-body -X POST \
  -H "Authorization: Bearer $CRON_SECRET" \
  "https://<RAILWAY_PUBLIC_DOMAIN>/api/vibe-ai-cron"
```

Jadval faqat tasdiqlash kutayotgan draftni yaratadi va adminga yuboradi; hech
qachon o‘zi post joylamaydi. Kanal postini yoki Story’ni chiqarish uchun admin
botdagi tasdiqlash tugmasini bosishi shart.
Botni `@Vibe_uz9` kanaliga administrator qilib qo‘shing va post yozish
huquqini bering. Bot obunani tekshirishi uchun ham kanalda administrator bo‘lishi
kerak.

Bot va Mini App’dan foydalanish uchun oddiy foydalanuvchilar `@Vibe_uz9` ga
obuna bo‘lishi shart. Admin bu tekshiruvdan ozod.

Railway service variables’da quyidagilar bo‘lishi kerak:

- `CLAUDE_API_KEY` va `CLAUDE_MODEL_ID` — A1 API key va katalogdan olingan
  Claude Sonnet modeli. Model ID A1 katalogidan tekshirilishi shart.
- `A1_IMAGE_MODEL_ID` — Stories uchun A1 rasm modeli; ixtiyoriy.
- `DEEPSEEK_API_KEY` — A1 ishlamasa matn/rasm tahlili va ASR uchun zaxira AI.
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
AI endpointlari uchun `CLAUDE_API_KEY` va `DEEPSEEK_API_KEY` server tomonda,
faqat Railway Variables’da saqlanadi. Yordamchi kodni ishga
tushirmaydi. Yangi dizayn previewi imzolangan, 24 soatlik havola bilan
himoyalanadi.
