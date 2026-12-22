// Country labels in Uzbek, upstream names in English for unambiguous requests.
export const ramadanCountries=[
 ['uz','O‘zbekiston','Uzbekistan',3,[
  ['Toshkent shahri','Tashkent'],['Toshkent viloyati · Nurafshon','Nurafshon'],
  ['Andijon viloyati · Andijon','Andijan'],['Namangan viloyati · Namangan','Namangan'],
  ['Farg‘ona viloyati · Farg‘ona','Fergana'],['Samarqand viloyati · Samarqand','Samarkand'],
  ['Buxoro viloyati · Buxoro','Bukhara'],['Navoiy viloyati · Navoiy','Navoi'],
  ['Jizzax viloyati · Jizzax','Jizzakh'],['Sirdaryo viloyati · Guliston','Gulistan'],
  ['Qashqadaryo viloyati · Qarshi','Karshi'],['Surxondaryo viloyati · Termiz','Termez'],
  ['Xorazm viloyati · Urganch','Urgench'],['Qoraqalpog‘iston · Nukus','Nukus'],
  ['Qo‘qon','Kokand'],['Xiva','Khiva'],['Uchqo‘rg‘on','Uchkurgan']]],
 ['ru','Rossiya','Russia',14,[['Moskva','Moscow'],['Sankt-Peterburg','Saint Petersburg'],['Qozon','Kazan'],['Ufa','Ufa'],['Yekaterinburg','Yekaterinburg'],['Novosibirsk','Novosibirsk'],['Sochi','Sochi'],['Krasnodar','Krasnodar'],['Maxachqal’a','Makhachkala'],['Grozniy','Grozny'],['Tyumen','Tyumen'],['Samara','Samara']]],
 ['tr','Turkiya','Turkey',13,[['Istanbul','Istanbul'],['Anqara','Ankara'],['Antaliya','Antalya'],['Izmir','Izmir'],['Bursa','Bursa'],['Konya','Konya'],['Gaziantep','Gaziantep']]],
 ['kz','Qozog‘iston','Kazakhstan',3,[['Olmaota','Almaty'],['Astana','Astana'],['Chimkent','Shymkent'],['Turkiston','Turkestan']]],
 ['kg','Qirg‘iziston','Kyrgyzstan',3,[['Bishkek','Bishkek'],['O‘sh','Osh'],['Jalolobod','Jalal-Abad']]],
 ['tj','Tojikiston','Tajikistan',3,[['Dushanbe','Dushanbe'],['Xo‘jand','Khujand']]],
 ['tm','Turkmaniston','Turkmenistan',3,[['Ashxobod','Ashgabat'],['Turkmanobod','Turkmenabat']]],
 ['sa','Saudiya Arabistoni','Saudi Arabia',4,[['Makka','Makkah'],['Madina','Madinah'],['Riyod','Riyadh'],['Jidda','Jeddah']]],
 ['ae','BAA','United Arab Emirates',16,[['Dubay','Dubai'],['Abu-Dabi','Abu Dhabi'],['Sharja','Sharjah']]],
 ['de','Germaniya','Germany',3,[['Berlin','Berlin'],['Frankfurt','Frankfurt'],['Hamburg','Hamburg'],['Myunxen','Munich']]],
 ['gb','Buyuk Britaniya','United Kingdom',3,[['London','London'],['Manchester','Manchester'],['Birmingem','Birmingham']]],
 ['us','AQSH','United States',2,[['Nyu-York','New York'],['Chikago','Chicago'],['Los-Anjeles','Los Angeles'],['Vashington','Washington DC']]],
 ['kr','Janubiy Koreya','South Korea',3,[['Seul','Seoul'],['Busan','Busan'],['Incheon','Incheon']]],
 ['other','Boshqa davlat','',3,[]]
];
export const ramadanMethodNames={2:'ISNA',3:'Musulmonlar jahon ligasi (MWL)',4:'Umm al-Qura',13:'Diyanet hisoblash usuli',14:'Rossiya musulmonlari diniy boshqarmasi hisoblash usuli',16:'Dubay hisoblash usuli'};
export function countryFor(key){return ramadanCountries.find(row=>row[0]===key);}

// City centres for the preset choices. Uzbekistan reuses the site's weather
// city coordinates; Nurafshon is the actual Tashkent Region capital, not a
// same-named village. City-name geocoders can incorrectly choose another town.
export const ramadanCoordinates={
 uz:{Tashkent:[41.2995,69.2401],Nurafshon:[41.04278,69.35722],Andijan:[40.7821,72.3442],Namangan:[40.9983,71.6726],Fergana:[40.3864,71.7864],Samarkand:[39.6542,66.9597],Bukhara:[39.7681,64.4556],Navoi:[40.103,65.3686],Jizzakh:[40.1158,67.8422],Gulistan:[40.4897,68.7842],Karshi:[38.8606,65.7887],Termez:[37.2242,67.2783],Urgench:[41.55,60.6333],Nukus:[42.4531,59.6103],Kokand:[40.5286,70.9425],Khiva:[41.3783,60.3639],Uchkurgan:[41.1169,72.0795]},
 ru:{Moscow:[55.7558,37.6176],'Saint Petersburg':[59.9343,30.3351],Kazan:[55.7961,49.1064],Ufa:[54.7388,55.9721],Yekaterinburg:[56.8389,60.6057],Novosibirsk:[55.0302,82.9204],Sochi:[43.5855,39.7231],Krasnodar:[45.0355,38.9753],Makhachkala:[42.9849,47.5047],Grozny:[43.3187,45.6984],Tyumen:[57.153,65.5343],Samara:[53.1959,50.1002]},
 tr:{Istanbul:[41.0082,28.9784],Ankara:[39.9334,32.8597],Antalya:[36.8969,30.7133],Izmir:[38.4237,27.1428],Bursa:[40.195,29.06],Konya:[37.8746,32.4932],Gaziantep:[37.0662,37.3833]},
 kz:{Almaty:[43.2389,76.8897],Astana:[51.1694,71.4491],Shymkent:[42.3417,69.5901],Turkestan:[43.2973,68.2518]},
 kg:{Bishkek:[42.8746,74.5698],Osh:[40.5139,72.8161],'Jalal-Abad':[40.9333,73.0]},
 tj:{Dushanbe:[38.5598,68.787],Khujand:[40.2826,69.6222]},
 tm:{Ashgabat:[37.9601,58.3261],Turkmenabat:[39.0733,63.5786]},
 sa:{Makkah:[21.4225,39.8262],Madinah:[24.4672,39.6111],Riyadh:[24.7136,46.6753],Jeddah:[21.4858,39.1925]},
 ae:{Dubai:[25.2048,55.2708],'Abu Dhabi':[24.4539,54.3773],Sharjah:[25.3463,55.4209]},
 de:{Berlin:[52.5200,13.4050],Frankfurt:[50.1109,8.6821],Hamburg:[53.5511,9.9937],Munich:[48.1351,11.582]},
 gb:{London:[51.5072,-.1276],Manchester:[53.4808,-2.2426],Birmingham:[52.4862,-1.8904]},
 us:{'New York':[40.7128,-74.006],Chicago:[41.8781,-87.6298],'Los Angeles':[34.0522,-118.2437],'Washington DC':[38.9072,-77.0369]},
 kr:{Seoul:[37.5665,126.978],Busan:[35.1796,129.0756],Incheon:[37.4563,126.7052]}
};
