// Public route key, service name, search hint, category, accent, requires sign-in.
export const services=[
 ['ai','AI xizmatlari','Chat va kod yozish','Ta’lim va AI','violet'],
 ['life','Vibe Life','Ikkinchi hayot','Hordiq','teal'],
 ['talaba','Vibe Talaba','Referat va taqdimot','Ta’lim va AI','teal'],
 ['music','Musiqa','Qo‘shiq va ijrochilar','Media','pink'],
 ['videos','Kino','Filmlar va multfilmlar','Media','orange'],
 ['translator','Tarjimon','Matn tarjimasi','Ta’lim va AI','blue'],
 ['dictionary','Inglizcha lug‘at','O‘zbekcha ↔ Inglizcha','Ta’lim va AI','teal'],
 ['school','Vibe Maktab','1–11-sinf mashqlari','Ta’lim va AI','violet'],
 ['guide','Davlat xizmatlari','Hujjatlar va navbat','Kundalik','blue'],
 ['suhbat','Vibe Suhbat','Ovozli xonalar','Muloqot','purple'],
 ['tv','Onlayn TV','Jonli telekanallar','Media','aqua'],
 ['books','Kitoblar','Elektron kutubxona','Ta’lim va AI','amber'],
 ['games','O‘yinlar','Mantiq va tezkor hisob','Hordiq','green'],
 ['nearby','Vibe Yaqinim','Joylar ro‘yxati, manzil va koordinatalar','Kundalik','blue'],
 ['weather','Ob-havo','Shaharlar bo‘yicha prognoz','Kundalik','aqua'],
 ['namoz','Namoz vaqtlari','Namoz jadvali va qibla','Kundalik','teal'],
 ['dating','Tanishuv','Yangi tanishuvlar · 18+','Muloqot','pink',true],
 ['call','Vibe Qo‘ng‘iroq','Shaxsiy yozishma, ovozli va video qo‘ng‘iroq','Muloqot','green',true],
 ['usta','Vibe Usta','Ustalar va ish e’lonlari','Kundalik','orange'],
 ['rank','Reyting','Ballar va ishtirokchilar','Hordiq','amber'],
 ['serials','Seriallar','Mamlakatlar bo‘yicha','Media','purple'],
 ['stories','Hikoyalar','Kundalik yangiliklar','Media','blue',true],
 ['reels','Reels','Qisqa videolar · 18+','Media','violet',true],
 ['settings','Sozlamalar','Profil va shaxsiy ma’lumotlar','Kundalik','muted',true],
];
export const websiteOnlyServices=[
 ['ads','Reklama','Administrator joylagan reklamalar','Kundalik','orange'],
 ['support','Adminga yozish','Yordam, shikoyat va javoblar','Muloqot','teal',true],
 ['premium','Premium','Kunlik topshiriqlar va V Coin','Kundalik','amber'],
 ['invite','Do‘stlarni taklif qilish','Shaxsiy havola va takliflar soni','Muloqot','pink'],
 ['live','Jonli efir','Administratorning jonli videosi','Media','pink',true],
 ['ramadan','Ramazon taqvimi','Saharlik va iftor · viloyatlar va davlatlar','Kundalik','teal'],
];
export const websiteServices=[...websiteOnlyServices,...services];
export const botServices=services.filter(([key])=>key!=='call');
export const categories=['Barchasi','Ta’lim va AI','Media','Muloqot','Kundalik','Hordiq'];

// Public website services sharing the legacy app's own lifecycle handlers.
export const fastRoutes=['videos','translator','life','namoz','dictionary','books','weather','music','games','tv','guide','school','serials','nearby','usta','ai','talaba','policy'];
