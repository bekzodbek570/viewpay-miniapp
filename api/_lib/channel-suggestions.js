import { experientialChat } from "./experiential.js";

// Each theme also has a complete Uzbek edition for days when the free models are unavailable.
const themes = [
  [
    "Telefon bilan video olish",
    "📱 Videongiz xira chiqyaptimi? Avval kamerani yumshoq mato bilan arting. Keyin derazaga yuzlanib, ekranda yuzingizga bir marta bosing. Xuddi shu kadrni oldingi video bilan solishtiring.",
    "Telefonda video olganda sizga nimasi qiyinroq?",
    ["Yorug‘lik", "Ovoz", "Montaj", "G‘oya topish"],
    "🎬 Bitta piyola, uchta kadr. Avval choy quyilishini, keyin bug‘ini, oxirida piyolani ushlagan qo‘lni oling. 9 soniyada tongingizni hikoya qilib ko‘ring.",
  ],
  [
    "Kinoni topish",
    "🍿 Bugun filmni boshqacha ko‘ring. Dastlabki ikki daqiqani ovozsiz tomosha qiling. Qahramonning kayfiyatini qaysi detal oshkor qildi? Ovozini yoqqach taxminingizni tekshiring.",
    "Bugun qaysi janrdagi filmni tanlardingiz?",
    ["Komediya", "Sarguzasht", "Detektiv", "Fantastika"],
    "🎥 Film nomini aytmasdan uchta emoji bilan tasvirlang. Masalan, 🚢🧊💔. Do‘stingiz nechta urinishda topadi?",
  ],
  [
    "Sun’iy intellektdan foydali javob olish",
    "💡 AI bilan kichik tajriba. «Reja tuz» deb yozing. Keyin «Kuniga 15 daqiqam bor. Ingliz tilini endi boshlayapman. 7 kunlik reja tuz» deb so‘rang. Qaysi javobni bugunoq ishlata olasiz?",
    "AI sizga ko‘proq qaysi ishda yordam beradi?",
    ["Tarjima", "O‘qish", "Ish", "Ijod"],
    "✍️ AI’ga bir mavzuni ikki xil usulda tushuntirishni topshiring. Avval 10 yoshli bolaga, keyin shu soha ustasiga. Farqini bitta gap bilan ayta olasizmi?",
  ],
  [
    "Musiqa va xotira",
    "🎧 Sevimli qo‘shig‘ingizni yana bir marta tinglang. Bu safar faqat orqadagi bitta cholg‘uga quloq tuting. Oldin e’tibor bermagan joyingiz bormi?",
    "Kechqurun qaysi musiqani ko‘proq tinglaysiz?",
    ["Sokin kuy", "Raqsbop qo‘shiq", "Eski xitlar", "Har kuni har xil"],
    "🎵 Ismni yashiramiz. Sevimli xonandangizni qo‘shiqlarining nomini aytmay uchta so‘z bilan tasvirlang. Yaqinlaringiz topa oladimi?",
  ],
  [
    "Ingliz tili va kundalik iboralar",
    "🇬🇧 Bugun bitta iborani mashq qilamiz. «I’m on my way» — «Yo‘ldaman». Do‘stingiz «Where are you?» deb so‘rasa, shu ibora bilan javob berib ko‘ring.",
    "Ingliz tilida nimani ko‘proq mashq qilmoqchisiz?",
    ["Gapirish", "Tinglab tushunish", "Yozish", "Yangi so‘zlar"],
    "🗣 Atrofingizdagi uchta buyumni inglizcha ayting. Endi ularni bitta kulgili gapda ishlatib ko‘ring. Taymerga 30 soniya qo‘ying!",
  ],
  [
    "Do‘stlar uchun mantiqiy o‘yin",
    "🧠 Xotirani sinaymiz. Olma, kalit, yomg‘ir, daftar, ko‘prik. Ekranni yoping va besh so‘zni teskari tartibda ayting. Ikkinchi urinishda ulardan kichik hikoya tuzib ko‘ring.",
    "Do‘stlar davrasida qaysi o‘yin qiziqroq?",
    ["Mafiya", "So‘z topish", "Tezkor hisob", "Topishmoqlar"],
    "⏱ 30 soniyada «M» harfi bilan boshlanadigan o‘nta o‘zbekcha so‘z topa olasizmi? Odam ismlarini hisoblamaymiz.",
  ],
  [
    "Telefon galereyasini tartiblash",
    "🖼 Galereyadan kechagi bitta esda qolarli suratni tanlang. Uni «Yilning yaxshi kunlari» albomiga qo‘shing. Har hafta shu odatni takrorlasangiz, yil oxirida o‘z fotoalbomingiz tayyor bo‘ladi.",
    "Galereyangizda ko‘proq nima bor?",
    ["Oilaviy suratlar", "Tabiat", "Skrinshotlar", "Qisqa videolar"],
    "📸 Bir kunni uchta rasm bilan ko‘rsating. Tong, yo‘l va uy. Odamlarning yuzini ko‘rsatmay ham kayfiyatni bera olasizmi?",
  ],
  [
    "Uch jumlalik hikoya",
    "📚 Kichik hikoya yozmoqchi bo‘lsangiz, joy, kutilmagan hodisa va bitta tanlovdan boshlang. Masalan, bekatda sumka turibdi. Ichidan telefon jiringladi. Qahramon nima qiladi?",
    "Hikoyaning qanday yakunini yoqtirasiz?",
    ["Kutilmagan", "Baxtli", "Ochiq qolgan", "Kulgili"],
    "✍️ «Eshik taqilladi. Ochsam, o‘zim turibman». Hikoyani yana bitta jumla bilan tugating.",
  ],
  [
    "Vaqtni rejalash",
    "🗓 Bugungi ro‘yxatingizdan bitta ishni tanlang. «Dars qilish» o‘rniga «Kitobning dastlabki ikki sahifasini o‘qish» deb yozing. Sizning birinchi qadamingiz nima?",
    "Muhim ishni qachon tezroq bitirasiz?",
    ["Erta tongda", "Tushdan keyin", "Kechqurun", "Har xil"],
    "⏳ Taymerni besh daqiqaga qo‘ying. Anchadan beri ortga surayotgan ishingizning eng kichik qismini bajarib ko‘ring. Nimadan boshladingiz?",
  ],
  [
    "Detallarni ko‘rish",
    "🌆 Har kuni yuradigan yo‘lingizda bitta rangni tanlang. Faqat shu rangdagi narsalarni izlang. Odatda ko‘zingiz tushmaydigan qancha detal bor ekan?",
    "Qaysi manzarani suratga olishni yoqtirasiz?",
    ["Shahar chiroqlari", "Tog‘lar", "Suv bo‘yi", "Eski ko‘chalar"],
    "🔎 Yaqin atrofingizdan aylana, uchburchak va to‘rtburchak toping. Uchtalasini bir kadrga sig‘dira olasizmi?",
  ],
  [
    "Telefonda toza ovoz yozish",
    "🎙 Ovoz yozishdan oldin xonada besh soniya jim turib, sinov yozuvini eshiting. Ventilyator yoki ochiq derazadan kelgan shovqinni payqasangiz, joyingizni o‘zgartirib yana sinang.",
    "Qisqa videoda siz uchun nima muhimroq?",
    ["Tiniq ovoz", "Chiroyli tasvir", "Qiziq mavzu", "Subtitrlar"],
    "🎤 15 soniyada eng yaxshi ko‘rgan taomingizni nomini aytmay tariflang. Ovozli yozuvni tinglagan do‘stingiz taomni topa oladimi?",
  ],
  [
    "Oila davrasida suhbat",
    "🏡 Bugun yaqinlaringizdan «Bolaligingizda eng yaxshi ko‘rgan o‘yiningiz qaysi edi?» deb so‘rang. Balki butun oila birga sinab ko‘radigan yangi o‘yin toparsiz.",
    "Dam olish kuni qaysi mashg‘ulotni tanlaysiz?",
    ["Sayr", "Kino", "Oilaviy o‘yin", "Kitob"],
    "🎲 Bitta harf tanlang. Har kim shu harf bilan boshlanadigan shahar, taom va hayvon nomini aytsin. Birinchi harf — «B»!",
  ],
  [
    "AI orqali til mashqi",
    "💬 AI bilan suhbat mashqi uchun shunday yozing. «Sen kafeda ofitsiantsan. Mendan inglizcha buyurtma ol. Bir vaqtda bitta savol ber va javobimdagi xatoni o‘zbekcha tushuntir».",
    "Qaysi vaziyatda chet tilini mashq qilgan bo‘lardingiz?",
    ["Aeroportda", "Ishda", "Do‘konda", "Kafeda"],
    "🌍 «Bekat qayerda?» jumlasini bilgan tillaringizda ayting. Keyin AI’dan yana bir tildagi tarjimasi va talaffuzini so‘rang.",
  ],
  [
    "Tezkor hisob va topqirlik",
    "🔢 19 ni 6 ga ko‘paytirishda avval 20 ni 6 ga ko‘paytiring, so‘ng 6 ni ayiring. Javob 114. Endi shu usulda 29 × 7 ni hisoblab ko‘ring.",
    "Qaysi turdagi savollar sizga yoqadi?",
    ["Mantiq", "Tezkor hisob", "So‘z o‘yinlari", "Kino savollari"],
    "🧩 2, 4, 6 va 8 raqamlarini bir martadan ishlatib, faqat qo‘shish va ayirish bilan 12 hosil qiling. Bir nechta yechim topa olasizmi?",
  ],
];

function line(value, max) {
  if (typeof value !== "string") throw new Error("Missing text");
  const text = value.trim().replace(/\r\n?/g, "\n");
  if (!text || text.length > max || /https?:|www\.|t\.me\/|@|[\u0000-\u0008\u202a-\u202e\u2066-\u2069]/iu.test(text)) {
    throw new Error("Invalid text");
  }
  return text;
}

export function parseSuggestions(raw) {
  const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  const options = parsed.poll.options.map(value => line(value, 80).replace(/\s+/g, " "));
  if (options.length < 2 || options.length > 4 || new Set(options.map(s => s.toLowerCase())).size !== options.length) {
    throw new Error("Invalid poll");
  }
  return [
    { type: "post", text: line(parsed.post, 640) },
    { type: "poll", question: line(parsed.poll.question, 220), options },
    { type: "challenge", text: line(parsed.challenge, 450) },
  ];
}

export async function makeSuggestions({ index, morning, chat = experientialChat }) {
  const [theme, text, question, options, challenge] = themes[index % themes.length];
  const messages = [
    { role: "system", content: [
      "You write engaging, useful Telegram posts for Vibe.uz in natural Uzbek (Latin script).",
      "Return only JSON: {\"post\":\"...\",\"poll\":{\"question\":\"...?\",\"options\":[\"...\",\"...\",\"...\"]},\"challenge\":\"...\"}.",
      "Each item stands alone. Write one practical tip with a concrete example (under 450 characters),",
      "a short anonymous opinion poll with 3-4 distinct concise choices, and one playful 30-second challenge.",
      "Vary the hooks. No fabricated news, stats, links, tags, prizes, advertising, claims about app features or sensitive advice.",
    ].join(" ") },
    { role: "user", content: (morning ? "Ertalab" : "Kechqurun") + " uchun mavzu — " + theme + "." },
  ];
  for (const provider of morning ? ["gpt", "flash"] : ["flash", "gpt"]) {
    try {
      return parseSuggestions(await chat(provider, messages));
    } catch { /* The other free route or the prepared edition can still deliver this slot. */ }
  }
  return [{ type: "post", text }, { type: "poll", question, options }, { type: "challenge", text: challenge }];
}
