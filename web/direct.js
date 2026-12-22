import {showName} from './name-emoji.js';
import {deviceFor,channelKeys,parseCode,validCode,pretty} from './direct-keys.js';
import {calls} from './direct-rtc.js';
import {mountRingtoneSettings} from './direct-ring.js';
import {transferChunks,retryChunk} from './direct-transfer.js';

const $=id=>document.getElementById(id);
const svg=path=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
const searchIcon=svg('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>');
const phone=svg('<path d="M7.5 3H5C3 3 2 4 2.5 6.5 4 14 10 20 17.5 21.5 20 22 21 21 21 19v-2.5l-5-2-2 2c-2.5-1.3-5.2-4-6.5-6.5l2-2Z"/>');
const camera=svg('<rect x="2" y="5" width="13.5" height="14" rx="3"/><path d="m15.5 10 6-4v12l-6-4"/>');
const lock=svg('<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/>');
const copyIcon=svg('<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v9a2 2 0 0 0 2 2h1"/>');
const sendIcon=svg('<path d="M3 3 22 12 3 21l3-9zm3 9h15"/>');
const micIcon=svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-4 0h8"/>');
const smileIcon=svg('<circle cx="12" cy="12" r="9"/><path d="M8 14a5 5 0 0 0 8 0M9 9h.01M15 9h.01"/>');
const stopIcon=svg('<rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" stroke="none"/>');
const cancelIcon=svg('<path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6"/>');
const paperclip=svg('<path d="M21 11 11 21a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L9 19a2 2 0 0 1-3-3L16 6"/>');
const stickers=['😀','😂','😍','🥰','👍','❤️','🔥','👏','🎉','😎','🙏','👋','🤔','😢','💪','🤩'];
const prefix='\u0000VibeGo:';
const maxFile=200*1024*1024,chunkSize=3*1024*1024;
const fileBinding=(id,index)=>'attachment/'+id+'/'+index;
const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/ogg']);
const audioTypes=new Set(['audio/mp4','audio/webm','audio/ogg','audio/mpeg','audio/wav','audio/aac']);
function avatarView(el,avatar,fallback='V'){
  el.replaceChildren();
  if(typeof avatar==='string'&&avatar.length<=20000&&avatar.startsWith('data:image/jpeg;base64,/9j/')){
    const img=document.createElement('img');img.src=avatar;img.alt='';img.onerror=()=>el.textContent=fallback;el.append(img);
  }else el.textContent=fallback;
}
async function profilePicture(file){
  if(!file.type.startsWith('image/')||file.size>12*1024*1024)throw Error('12 MB gacha rasm tanlang.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(!image.width||!image.height)throw Error('Rasmni ochib bo‘lmadi.');
    const canvas=document.createElement('canvas'),size=Math.min(image.width,image.height);canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#19263d';ctx.fillRect(0,0,128,128);ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,128,128);
    for(const quality of [.8,.6,.4,.25]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=20000)return data;}
    throw Error('Rasmni kichraytirib bo‘lmadi.');
  }finally{URL.revokeObjectURL(url)}
}
const chatThemes=['auto','night','ocean','forest','violet','sand'];
const chatSizes=[14,16,19,22];
const validWallpaper=value=>typeof value==='string'&&value.length<=360000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value);
async function chatWallpaper(file){
  if(!file?.type.startsWith('image/')||!file.size||file.size>12*1024*1024)throw Error('12 MB gacha rasm tanlang.');
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    if(!img.width||!img.height)throw Error('Rasmni ochib bo‘lmadi.');
    const ratio=Math.min(1,960/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#19263d';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
    for(const quality of [.8,.65,.5,.35]){const data=canvas.toDataURL('image/jpeg',quality);if(validWallpaper(data))return data}
    throw Error('Rasmni kichraytirib bo‘lmadi.');
  }finally{URL.revokeObjectURL(url)}
}
function mountChatAppearance(root,scope,history){
  if(!root||!history)return;
  const key='vibe.direct.appearance.'+scope;
  let prefs={theme:'auto',textSize:16,wallpaper:''};
  try{const x=JSON.parse(localStorage.getItem(key)||'{}');
    if(chatThemes.includes(x.theme))prefs.theme=x.theme;
    if(chatSizes.includes(x.textSize))prefs.textSize=x.textSize;
    if(validWallpaper(x.wallpaper))prefs.wallpaper=x.wallpaper;
  }catch{}
  root.innerHTML='<h3>Chat ko‘rinishi</h3><div class="vd-sound-section"><label for="vdChatTheme">Chat foni</label><select id="vdChatTheme"><option value="auto">Avtomatik</option><option value="night">Tun</option><option value="ocean">Dengiz</option><option value="forest">Tabiat</option><option value="violet">Binafsha</option><option value="sand">Qum rang</option></select>'+
    '<div class="vd-ring-buttons"><button type="button" class="vd-action" id="vdWallpaperChoose">Telefonimdan rasm</button><button type="button" class="vd-action" id="vdWallpaperReset">Rasmni olib tashlash</button></div><input id="vdWallpaperFile" type="file" accept="image/*" hidden>'+
    '<label for="vdChatSize">Xabar yozuvi kattaligi</label><select id="vdChatSize"><option value="14">Kichik</option><option value="16">Standart</option><option value="19">Katta</option><option value="22">Juda katta</option></select>'+
    '<div id="vdChatPreview" class="vd-appearance-preview" aria-label="Chat namunasi"><span class="vd-bubble">Salom! 👋</span><span class="vd-bubble mine">VibeGo’ga xush kelibsiz!</span></div><p id="vdAppearanceStatus" role="status"></p><small>Faqat o‘zingizning qurilmangizda ko‘rinadi. Rasm serverga yuklanmaydi.</small></div>';
  const get=id=>root.querySelector('#'+id),preview=get('vdChatPreview');
  function paint(){
    for(const node of [history,preview]){
      node.dataset.chatTheme=prefs.theme;node.style.setProperty('--vd-chat-text',prefs.textSize+'px');
      node.dataset.chatWallpaper=String(!!prefs.wallpaper);
      if(prefs.wallpaper)node.style.setProperty('--vd-wallpaper','url("'+prefs.wallpaper+'")');else node.style.removeProperty('--vd-wallpaper');
    }
    get('vdChatTheme').value=prefs.theme;get('vdChatSize').value=String(prefs.textSize);get('vdWallpaperReset').disabled=!prefs.wallpaper;
  }
  function save(changes){
    try{const next={...prefs,...changes};localStorage.setItem(key,JSON.stringify(next));prefs=next;get('vdAppearanceStatus').textContent='Saqlandi.'}
    catch{get('vdAppearanceStatus').textContent='Xotirada joy yetarli emas. Sozlama saqlanmadi.'}
    paint();
  }
  get('vdChatTheme').onchange=()=>{const theme=get('vdChatTheme').value;if(chatThemes.includes(theme))save({theme,wallpaper:''})};
  get('vdChatSize').onchange=()=>{const size=Number(get('vdChatSize').value);if(chatSizes.includes(size))save({textSize:size})};
  const file=get('vdWallpaperFile');get('vdWallpaperChoose').onclick=()=>file.click();get('vdWallpaperReset').onclick=()=>save({wallpaper:''});
  file.onchange=async()=>{if(!file.files[0])return;try{get('vdAppearanceStatus').textContent='Rasm tayyorlanmoqda…';const wallpaper=await chatWallpaper(file.files[0]);save({wallpaper})}catch(e){get('vdAppearanceStatus').textContent=e.message}finally{file.value=''}};
  paint();
}
const typed=(kind,data)=>prefix+JSON.stringify({kind,...data});
function unpack(text){try{return text.startsWith(prefix)?JSON.parse(text.slice(prefix.length)):null}catch{return null}}
const arrow=svg('<path d="M20 12H4m7-7-7 7 7 7"/>');
const settingIcons={"account":"<circle cx=\"12\" cy=\"7\" r=\"4\"/><path d=\"M4 21v-2a8 8 0 0 1 16 0v2\"/>","bell":"<path d=\"M18 8a6 6 0 0 0-12 0c0 6-2 7-2 9h16c0-2-2-3-2-9m-8 12a2 2 0 0 0 4 0\"/>","shield":"<path d=\"M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z\"/><path d=\"m9 12 2 2 4-4\"/>","device":"<rect x=\"3\" y=\"4\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M3 20h8\"/><rect x=\"16\" y=\"10\" width=\"5\" height=\"11\" rx=\"1\"/>","chat":"<path d=\"M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z\"/><path d=\"M8 11h8\"/>","people":"<circle cx=\"9\" cy=\"7\" r=\"3\"/><path d=\"M3 20v-1a6 6 0 0 1 12 0v1M16 4a3 3 0 0 1 0 6m5 10v-1a6 6 0 0 0-4-5\"/>","paint":"<path d=\"m3 17 10-10 4 4L7 21H3ZM15 5l2-2 4 4-2 2M5 5v4M3 7h4M19 15v4m-2-2h4\"/>","link":"<path d=\"m9 15 6-6M10 19l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m1-5 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0\"/>","battery":"<rect x=\"3\" y=\"6\" width=\"17\" height=\"12\" rx=\"2\"/><path d=\"M22 10v4M7 12h6\"/>","media":"<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"3\"/><circle cx=\"8\" cy=\"9\" r=\"2\"/><path d=\"m3 17 5-5 4 4 4-5 5 5\"/>","help":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3h.01\"/>","info":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 10v6m0-9h.01\"/>","gear":"<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M10 2h4l.6 3.1 2.3 1.3 3-.9 2 3.5-2.2 2.2v2.6L22 16l-2 3.5-3-.9-2.3 1.3-.7 3.1h-4l-.7-3.1L7 18.6l-3 .9L2 16l2.2-2.2v-2.6L2 9l2-3.5 3 .9 2.3-1.3Z\"/>","pencil":"<path d=\"m4 16 12-12 4 4L8 20H4Z M13 7l4 4\"/>"};
const settingsRow=(target,icon,title,sub='')=>'<button type="button" class="vd-setting-row" data-settings="'+target+'"><span class="vd-setting-icon">'+svg(settingIcons[icon])+'</span><span class="vd-setting-label">'+title+(sub?'<small>'+sub+'</small>':'')+'</span><span class="vd-setting-arrow" aria-hidden="true">›</span></button>';
const ownSettingsSections=['vdSettingsMenu','vdOwnDetails','vdPrivacySettings','vdRingSettings','vdAppearanceSettings','vdDevicesSettings','vdContactsSettings','vdMessagesSettings','vdPowerSettings','vdMediaSettings','vdFoldersSettings','vdLanguageSettings','vdAboutSettings'];
const sectionTitles={vdSettingsMenu:'Sozlamalar',vdOwnDetails:'Hisob',vdPrivacySettings:'Xavfsizlik va maxfiylik',vdRingSettings:'Bildirishnomalar va ovoz',vdAppearanceSettings:'Dizayn',vdDevicesSettings:'Qurilmalar',vdContactsSettings:'Kontaktlar',vdMessagesSettings:'Xabarlar',vdPowerSettings:'Batareyani tejash',vdMediaSettings:'Ma’lumotlar va xotira',vdFoldersSettings:'Chat papkalari',vdLanguageSettings:'Ilova tili',vdAboutSettings:'Ilova haqida'};
// Only one primary action and one composer row are visible at a time.
const receiptCovers=(receipt,at,nonce)=>!!receipt&&Number.isSafeInteger(receipt.at)&&(receipt.at>at||receipt.at===at&&receipt.nonce===nonce);
function recordingClock(ms){const seconds=Math.max(0,Math.floor(ms/1000));return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')}
function paintComposer(draft,disabled){
  const recording=draft?.recorder?.state==='recording',preview=!!draft?.file,hasText=!!$('vdText').value.trim();
  $('vdWrite').hidden=!!draft;$('vdVoiceDraft').hidden=!draft;
  $('vdRecord').hidden=hasText;$('vdSend').hidden=!hasText;
  for(const id of ['vdSend','vdAttach','vdSticker','vdText','vdRecord'])$(id).disabled=disabled||!!draft;
  $('vdVoiceStop').hidden=preview;$('vdVoiceStop').disabled=disabled||!recording;
  $('vdVoiceSend').hidden=!preview;$('vdVoiceSend').disabled=disabled;
  $('vdRecordInfo').hidden=preview;$('vdRecordDot').hidden=!recording;$('vdRecordTime').hidden=!recording;
}
function layout(page){
  page.dataset.view='lobby';
  page.innerHTML='<aside id="vdLobby"><div class="vd-title"><button type="button" id="vdHome" aria-label="VibeGo bosh sahifasiga qaytish" title="Bosh sahifa">'+arrow+'</button><button type="button" class="vd-icon" id="vdOwnProfile" aria-label="Mening profilim" hidden><span id="vdMyAvatar" class="vd-letter vd-avatar">V</span></button><div class="vd-brand"><h1>Chatlar</h1><p id="vdStatus" role="status">Ulanmoqda…</p></div><button id="vdChatSearchToggle" type="button" class="vd-search-toggle" aria-label="Chatlarni qidirish" aria-expanded="false">'+searchIcon+'</button><button id="vdNewChat" type="button" class="vd-new" aria-label="Yangi suhbat">＋</button></div>'+
    '<div id="vdSearchPanel" class="vd-search" hidden>'+svg('<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>')+'<input id="vdSearch" placeholder="Chatlarni qidirish" aria-label="Chatlarni qidirish" autocomplete="off"></div>'+
    '<div class="vd-filters" aria-label="Chat toifalari"><button id="vdAll" type="button" aria-pressed="true">Barchasi</button><button id="vdUnread" type="button" aria-pressed="false">O‘qilmagan <b id="vdUnreadCount" hidden>0</b></button><button id="vdFavorites" type="button" aria-pressed="false">Sevimlilar</button></div>'+
    '<section id="vdNewContactPanel" hidden><header class="vd-new-contact-header"><button type="button" id="vdNewBack" aria-label="Orqaga">'+arrow+'</button><strong>Suhbatni boshlash</strong><button type="button" id="vdNewSearch" aria-label="Foydalanuvchini qidirish" aria-expanded="false">'+searchIcon+'</button></header>'+
    '<form id="vdFind" hidden><label for="vdWho">Taxallus, Vibe ID yoki havola</label><div class="vd-row"><input id="vdWho" aria-label="Suhbatdoshning taxallusi yoki Vibe ID raqami" autocomplete="off" autocapitalize="none" maxlength="160" placeholder="@taxallus yoki Vibe ID"><button class="vd-primary" id="vdOpen" disabled>Topish</button></div><p id="vdFindStatus" role="status"></p></form>'+
    '<div class="vd-new-contact-actions"><button type="button" id="vdFindHandle">'+searchIcon+'<span>Taxallus bo‘yicha topish</span></button><button type="button" id="vdFindID">'+svg(settingIcons.account)+'<span>Vibe ID yoki havola bo‘yicha topish</span></button><button type="button" id="vdShareInvite">'+svg(settingIcons.link)+'<span>Havola orqali taklif qilish</span></button></div>'+
    '<h3 class="vd-new-contact-caption">Suhbatlar</h3><div id="vdNewContactList"></div><button type="button" class="vd-list-retry" id="vdRecoverChats">Eski chatlarni tiklash</button></section>'+
    '<section id="vdRequests" class="vd-profile-card" hidden><h3>Yangi suhbat so‘rovlari <span id="vdRequestCount"></span></h3><div id="vdRequestList"></div></section><div id="vdPeople" aria-label="Suhbatlar"></div><nav class="vd-nav"><button type="button" id="vdNavChats" class="is-active">'+svg('<path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/>')+'<span>Chatlar</span></button><button type="button" id="vdNavProfile">'+svg('<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>')+'<span>Profil</span></button><button type="button" id="vdNavSounds" aria-label="Bildirishnomalar va ovozlar">'+svg(settingIcons.gear)+'<span>Sozlamalar</span></button></nav></aside>'+
    '<div id="vdEmpty"><div class="vd-empty-icon">'+phone+'</div><h2>Suhbatni tanlang</h2><p>Shaxsiy yozishmalar, ovozli va video qo‘ng‘iroqlar.</p></div>'+
    '<div id="vdThread" hidden><div class="vd-row vd-header"><button id="vdBack" class="vd-small" aria-label="Suhbatlarga qaytish">'+arrow+'</button>'+
    '<button type="button" id="vdPeerProfile" aria-label="Suhbatdosh profilini ochish"><span id="vdPeerAvatar" class="vd-letter vd-avatar">V</span><span class="vd-user"><strong id="vdName"></strong><small id="vdOnline"></small></span></button>'+
    '<button id="vdVoice" class="vd-small" aria-label="Ovozli qo‘ng‘iroq">'+phone+'</button>'+
    '<button id="vdVideo" class="vd-small" aria-label="Videoqo‘ng‘iroq">'+camera+'</button></div>'+
    '<section id="vdPermission" class="vd-permission" hidden><strong id="vdPermissionText"></strong><div><button type="button" class="vd-action" id="vdContactInvite" hidden>Ruxsat so‘rash</button><button type="button" class="vd-action" id="vdContactAccept" hidden>Qabul qilish</button><button type="button" class="vd-action" id="vdContactDeny" hidden>Rad etish</button></div></section><div class="vd-badge">'+lock+'<span>Shifrlangan suhbat</span></div>'+
    '<div id="vdHistory"><button id="vdOlder" hidden>Oldingi xabarlar</button><div id="vdMessages" role="log" aria-live="polite"></div></div>'+
    '<div id="vdStickers" hidden aria-label="Stikerlar"></div>'+
    '<div id="vdVoiceDraft" class="vd-compose-row" hidden><div class="vd-compose-pill"><button type="button" class="vd-compose-muted" id="vdVoiceCancel" aria-label="Ovoz yozishni bekor qilish" title="Bekor qilish">'+cancelIcon+'</button><div id="vdRecordInfo"><span id="vdRecordDot" hidden aria-hidden="true"></span><span id="vdRecordTime" hidden>0:00</span><span id="vdRecordStatus" role="status">Mikrofon…</span></div><audio id="vdVoicePreview" controls preload="metadata" hidden></audio></div><button type="button" class="vd-compose-action" id="vdVoiceStop" aria-label="Ovoz yozishni to‘xtatish" title="To‘xtatish" disabled>'+stopIcon+'</button><button type="button" class="vd-compose-action" id="vdVoiceSend" aria-label="Ovozli xabarni yuborish" title="Yuborish" hidden>'+sendIcon+'</button></div>'+
    '<form id="vdWrite" class="vd-compose-row"><div class="vd-compose-pill"><button type="button" class="vd-compose-muted" id="vdSticker" aria-label="Stiker yuborish" title="Stikerlar">'+smileIcon+'</button><input id="vdText" aria-label="Xabar" maxlength="4000" placeholder="Xabar yozing…" autocomplete="off"><button type="button" class="vd-compose-muted" id="vdAttach" aria-label="Fayl yuborish" title="Fayl yuborish (200 MB gacha)">'+paperclip+'</button></div><input id="vdFile" type="file" hidden><button type="button" class="vd-compose-action" id="vdRecord" aria-label="Ovozli xabar yozish" title="Ovozli xabar yozish">'+micIcon+'</button><button type="submit" id="vdSend" class="vd-compose-action" aria-label="Yuborish" hidden>'+sendIcon+'</button></form></div>'+
    '<section id="vdProfilePage" hidden><div id="vdProfileScroll"><div id="vdSettingsHeader" hidden class="vd-settings-header"><button type="button" id="vdSettingsBack" aria-label="Orqaga">'+arrow+'</button><strong id="vdSettingsTitle">Sozlamalar</strong><button type="button" id="vdSettingsEdit" aria-label="Profilni tahrirlash">'+svg(settingIcons.pencil)+'</button></div><div id="vdProfileHero" class="vd-profile-hero"><button id="vdProfileBack" type="button" class="vd-profile-back" aria-label="Orqaga">'+arrow+'</button><div id="vdProfileAvatar" class="vd-letter vd-avatar">V</div><h2 id="vdProfileName"></h2><p id="vdProfileStatus"></p><div id="vdPeerActions" class="vd-profile-actions"><button id="vdProfileChat" type="button">'+svg('<path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/>')+'<span>Chat</span></button><button id="vdProfileMute" type="button">'+svg('<path d="M18 8a6 6 0 0 0-12 0c0 6-2 7-2 9h16c0-2-2-3-2-9m-8 12a2 2 0 0 0 4 0"/>')+'<span>Bildirishnoma</span></button><button id="vdProfileVoice" type="button">'+phone+'<span>Qo‘ng‘iroq</span></button><button id="vdProfileVideo" type="button">'+camera+'<span>Video</span></button></div><div id="vdOwnActions" hidden><button id="vdPhoto" type="button" disabled>Rasm qo‘yish</button><button id="vdRemovePhoto" type="button" hidden>Rasmni olib tashlash</button><input id="vdPhotoFile" type="file" accept="image/*" hidden></div></div>'+
    '<div id="vdPeerDetails" class="vd-profile-card"><button id="vdContactRevoke" type="button" class="vd-action" hidden>Suhbat ruxsatini bekor qilish</button><div><strong id="vdProfileId"></strong><small>Vibe ID</small></div><div id="vdBioRow" hidden><strong id="vdProfileBio"></strong><small>O‘zi haqida</small></div><div id="vdHandleRow" hidden><strong id="vdProfileHandle"></strong><small>Taxallus</small></div><div id="vdPhoneRow" hidden><strong id="vdProfilePhone"></strong><small>Telefon</small></div><div id="vdBirthdayRow" hidden><strong id="vdProfileBirthday"></strong><small>Tug‘ilgan kuni</small></div></div>'+
    '<div id="vdOwnDetails" hidden class="vd-profile-card"><div><span class="vd-label">Mening Vibe ID raqamim</span><button type="button" id="vdCopy" aria-label="Vibe ID ni nusxalash" disabled><b id="vdMine">…</b>'+copyIcon+'</button><button id="vdInvite" class="vd-action" disabled>Taklif havolasini nusxalash</button></div><form id="vdProfileForm"><label for="vdBio">O‘zim haqida</label><textarea id="vdBio" maxlength="160" placeholder="O‘zingiz haqingizda qisqacha"></textarea><label for="vdHandle">Taxallus (@username, ixtiyoriy; qidiruv uchun yagona)</label><input id="vdHandle" maxlength="32" placeholder="Taxallus" autocomplete="off"><label for="vdPhone">Telefon (ixtiyoriy)</label><input id="vdPhone" type="tel" maxlength="25" placeholder="+998 …"><label class="vd-check"><input id="vdShowPhone" type="checkbox"> Suhbatdoshlarga telefonni ko‘rsatish</label><label for="vdBirthday">Tug‘ilgan kun (KK.OO, ixtiyoriy)</label><input id="vdBirthday" maxlength="5" placeholder="11.09" inputmode="decimal"><label class="vd-check"><input id="vdShowBirthday" type="checkbox"> Tug‘ilgan kunni ko‘rsatish</label><button id="vdSaveProfile" class="vd-primary" type="submit">Saqlash</button><a class="vd-action" href="/sayt/settings#profile">Ism va familiyani tahrirlash</a><small>O‘zingiz qo‘shgan ma’lumotlar Vibe ID orqali siz bilan suhbat ochgan foydalanuvchilarga ko‘rinadi. Telefon va sana faqat ruxsat bersangiz ko‘rinadi.</small></form></div>'+
    '<div id="vdSettingsMenu" class="vd-settings-menu" hidden><div class="vd-settings-group">'+settingsRow('vdOwnDetails','account','Akkaunt','Ism, taxallus, o‘zim haqimda')+settingsRow('vdAppearanceSettings','paint','Chat sozlamalari','Fon, rang, shrift')+settingsRow('vdPrivacySettings','shield','Maxfiylik va xavfsizlik','Xabarlar, qo‘ng‘iroqlar, profil')+settingsRow('vdRingSettings','bell','Bildirishnomalar va ovoz','Xabar va qo‘ng‘iroq ohangi')+settingsRow('vdMediaSettings','media','Ma’lumotlar va xotira','Internet sarfi, rasm va fayllar')+settingsRow('vdFoldersSettings','chat','Chat papkalari','Sevimlilar, o‘qilmaganlar')+settingsRow('vdDevicesSettings','device','Qurilmalar','Faol chat ulanishlari')+settingsRow('vdPowerSettings','battery','Batareyani tejash','Animatsiyalarni kamaytirish')+settingsRow('vdLanguageSettings','info','Ilova tili','O‘zbekcha')+'</div><div class="vd-settings-group">'+settingsRow('vdMessagesSettings','chat','Xabarlar')+settingsRow('vdContactsSettings','people','Kontaktlar')+settingsRow('invite','link','Do‘stlarni taklif qilish')+'</div><div class="vd-settings-group"><a class="vd-settings-external" href="/sayt/premium">✦ VibeGo Premium va V Coin <span>›</span></a>'+settingsRow('help','help','Yordam')+settingsRow('vdAboutSettings','info','Ilova haqida')+'</div></div>'+
    '<div id="vdPrivacySettings" class="vd-profile-card vd-settings-content" hidden><h3>Kim siz bilan bog‘lana oladi?</h3><label class="vd-check"><input id="vdAllowCalls" type="checkbox" role="switch" disabled> Kontaktlar qo‘ng‘iroq qilishi mumkin</label><label class="vd-check"><input id="vdAllowRequests" type="checkbox" role="switch" disabled> Yangi suhbat so‘rovlarini qabul qilish</label><small>Begona odamlar ruxsatsiz xabar yoza olmaydi. Administrator bilan yordam uchun muloqot qilish mumkin. Qo‘ng‘iroqlarni o‘chirsangiz, kiruvchi qo‘ng‘iroq kelmaydi.</small><button id="vdOpenRequests" type="button" class="vd-action">Suhbat so‘rovlari</button><button id="vdPrivacyProfile" type="button" class="vd-action">Telefon va tug‘ilgan kun maxfiyligi</button><p id="vdPrivacyStatus" role="status"></p></div>'+
    '<div id="vdRingSettings" class="vd-profile-card" hidden></div><div id="vdAppearanceSettings" class="vd-profile-card" hidden></div>'+
    '<div id="vdDevicesSettings" class="vd-profile-card vd-settings-content" hidden><h3>Joriy qurilma</h3><p id="vdCurrentDevice"></p><small>Ushbu qurilmadagi Vibe ID</small><strong id="vdCurrentDeviceId"></strong><h3>Hozir Vibe Chat’ga ulangan qurilmalar</h3><div id="vdDeviceList" role="status"></div><button id="vdDeviceRefresh" type="button" class="vd-action">Yangilash</button><small>Ro‘yxatda faqat hozir aloqa o‘rnatgan chat qurilmalari ko‘rinadi. Saytning barcha kirish seanslari ro‘yxati emas.</small><a href="/sayt/settings#profile">Hisobni boshqarish / chiqish</a></div>'+
    '<div id="vdContactsSettings" class="vd-profile-card vd-settings-content" hidden><h3>Kontaktlar</h3><p>Vibe ID orqali tanishingizni toping yoki yangi suhbat taklifini qabul qiling.</p><button id="vdNewContact" type="button" class="vd-action">Kontakt qo‘shish</button><button id="vdContactRequestsLink" type="button" class="vd-action">Suhbat so‘rovlari</button><button id="vdAllChatsLink" type="button" class="vd-action">Suhbatlar ro‘yxati</button></div>'+
    '<div id="vdMessagesSettings" class="vd-profile-card vd-settings-content" hidden><h3>Xabarlar</h3><label class="vd-check"><input id="vdShowPreviews" type="checkbox" role="switch" disabled> Chatlar ro‘yxatida xabar matnini ko‘rsatish</label><button id="vdReadChats" type="button" class="vd-action">Barcha xabarlar</button><button id="vdUnreadChats" type="button" class="vd-action">O‘qilmagan xabarlar</button><button id="vdMsgSounds" type="button" class="vd-action">Xabar ovozi sozlamalari</button><small>Shaxsiy yozishmalar shifrlangan. Ruxsat berilmagan odam yozolmaydi.</small><p id="vdMessagesStatus" role="status"></p></div>'+
    '<div id="vdFoldersSettings" class="vd-profile-card vd-settings-content" hidden><h3>Chat papkalari</h3><p>Sevimli suhbatlarni belgilang. Ular chatlar ro‘yxatidagi Sevimlilar papkasiga tushadi.</p><div id="vdFolderList"></div><button id="vdOpenFavorites" type="button" class="vd-action">Sevimlilarni ochish</button><p id="vdFolderStatus" role="status"></p></div>'+
    '<div id="vdPowerSettings" class="vd-profile-card vd-settings-content" hidden><h3>Yengil rejim</h3><label class="vd-check"><input id="vdLowMotion" type="checkbox" role="switch"> Animatsiyalarni kamaytirish</label><small>Shu hisobning chat oynasida harakat va animatsiyalar kamayadi. Telefonning tizim sozlamalariga tegmaydi.</small><p id="vdPowerStatus" role="status"></p></div>'+
    '<div id="vdMediaSettings" class="vd-profile-card vd-settings-content" hidden><h3>Internet sarfi</h3><label class="vd-check"><input id="vdLowData" type="checkbox" role="switch" disabled> Qo‘ng‘iroqda internetni tejash</label><small>Keyingi video qo‘ng‘iroqlarda pastroq tasvir aniqligi tanlanadi.</small><h3>Qurilma xotirasi</h3><p id="vdStorageEstimate">Hisoblanmoqda…</p><p>Rasm, video va fayllar bosib yuklanadi. Har bir fayl 200 MB gacha.</p><button id="vdMediaChats" type="button" class="vd-action">Suhbat fayllarini ko‘rish</button><small>Fayl faqat o‘zingiz tanlasangiz qurilmaga saqlanadi.</small><p id="vdMediaStatus" role="status"></p></div>'+
    '<div id="vdLanguageSettings" class="vd-profile-card vd-settings-content" hidden><h3>Ilova tili</h3><p>✓ O‘zbekcha</p><small>VibeGo’ning joriy veb-versiyasi o‘zbek tilida. Boshqa tillar to‘liq tarjima qilingandan keyin qo‘shiladi.</small></div>'+
    '<div id="vdAboutSettings" class="vd-profile-card vd-settings-content" hidden><h3>VibeGo.uz</h3><p>Vibe Qo‘ng‘iroq — mustaqil shaxsiy chat, ovozli va video qo‘ng‘iroqlar.</p><a href="/sayt/policy">Foydalanish shartlari</a><a href="/sayt/support">Adminga yozish</a><a href="/sayt">Bosh sahifa</a></div><div id="vdShared" class="vd-profile-card"><div class="vd-shared-tabs" aria-label="Suhbat fayllari"><button type="button" data-shared="media" aria-pressed="true">Media</button><button type="button" data-shared="files" aria-pressed="false">Fayllar</button><button type="button" data-shared="links" aria-pressed="false">Havolalar</button></div><div id="vdSharedItems"></div><button id="vdSharedOlder" type="button" hidden>Oldingi xabarlarni ko‘rish</button></div></div><nav id="vdProfileNav" class="vd-nav" aria-label="Vibe navigatsiya" hidden><button type="button" id="vdProfileNavChats">'+svg('<path d="M20 11a8 8 0 0 1-8 8H5l1-4a8 8 0 1 1 14-4Z"/>')+'<span>Chatlar</span></button><button type="button" id="vdProfileNavOwn" class="is-active" aria-current="page">'+svg(settingIcons.gear)+'<span>Sozlamalar</span></button></nav></section>';
}
async function copy(text,notice){
  try{await navigator.clipboard.writeText(text);notice('Nusxalandi.')}
  catch{window.prompt('Nusxalash uchun matnni tanlang',text)}
}
export async function openDirect({account,page}){
  if(!account?.initDataUnsafe?.user?.id)return;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/web/direct.css';document.head.append(css);
  if(page)layout(page);
  let device;
  try{device=await deviceFor(account.initDataUnsafe.user.id,!!page)}
  catch{if(page)$('vdStatus').textContent='Shaxsiy kalit saqlanmadi. Brauzer xotirasini tekshiring.';return}
  if(!device)return;
  const tip=document.createElement('div');tip.className='vd-toast';tip.hidden=true;tip.setAttribute('role','status');document.body.append(tip);
  let timer;
  function notice(text,peer){
    clearTimeout(timer);
    tip.textContent=text;tip.hidden=false;
    if(peer){
      const a=document.createElement('a');a.textContent='Ochish';a.href='/sayt/call#'+peer.id;
      if(page)a.onclick=e=>{e.preventDefault();tip.hidden=true;show(peer.id)};
      tip.append(a);
    }
    timer=setTimeout(()=>tip.hidden=true,4800);
  }
  let ws,online=false,seq=0,retry,stopped=false,delay=900;
  const pending=new Map(),contacts=new Map();
  let selected,permission='none',version=0,older=null,keys,packets=new Map(),current='',sending=false,fileTarget=null,myAvatar=null,myName='V';
  let myReceipt=null,peerReceipt=null,receiptTimer,receiptInFlight=null;
  let view='lobby',profileMode='',ownSection='vdSettingsMenu',profileTurn=0,sharedTab='media',historyEntries=[],onlyUnread=false,onlyFavorites=false,listState='loading',refreshing=false;
  const localKey='vibe.direct.preferences.'+device.id;
  let userPrefs={allowCalls:true,allowRequests:true,previews:true,lowData:false,favorites:[]},prefsReady=false;
  function paintUserPrefs(){
    if(!page)return;
    for(const [id,key] of [['vdAllowCalls','allowCalls'],['vdAllowRequests','allowRequests'],['vdShowPreviews','previews'],['vdLowData','lowData']]){
      $(id).checked=!!userPrefs[key];$(id).disabled=!prefsReady;
    }
    people();
    if(profileMode==='own'&&ownSection==='vdFoldersSettings')paintFolders();
  }
  async function saveUserPrefs(patch,statusId){
    if(!prefsReady)return;
    const status=$(statusId);status.textContent='Saqlanmoqda…';
    try{const data=await request('settings-save',{patch});userPrefs=data.settings;status.textContent='Saqlandi.'}
    catch(e){status.textContent=e.message}
    paintUserPrefs();
  }
  function paintFolders(){
    const list=$('vdFolderList');list.replaceChildren();
    if(!contacts.size){list.textContent='Suhbatlar hali yo‘q.';return;}
    for(const peer of [...contacts.values()].sort((a,b)=>a.name.localeCompare(b.name,'uz'))){
      const label=document.createElement('label'),input=document.createElement('input');label.className='vd-check';input.type='checkbox';input.checked=userPrefs.favorites.includes(peer.id);input.disabled=!prefsReady;
      label.append(input,document.createTextNode(' '+peer.name));list.append(label);
      input.onchange=()=>{const favorites=input.checked?[...new Set([...userPrefs.favorites,peer.id])]:userPrefs.favorites.filter(id=>id!==peer.id);input.disabled=true;void saveUserPrefs({favorites},'vdFolderStatus');};
    }
  }
  async function activeDevices(){
    const list=$('vdDeviceList');list.textContent='Yuklanmoqda…';
    try{const {devices}=await request('active-devices');list.replaceChildren();
      for(const row of devices){const item=document.createElement('p');item.textContent=(row.current?'✓ Shu ulanish · ':'')+row.platform+' · '+pretty(row.id)+' · '+new Date(row.connectedAt).toLocaleString('uz-UZ');if(row.canEnd){const end=document.createElement('button');end.type='button';end.className='vd-action';end.textContent='Ulanishni tugatish';end.onclick=async()=>{if(!confirm('Shu qurilmani VibeGo hisobidan chiqarasizmi?'))return;end.disabled=true;try{await request('end-device',{sessionId:row.sessionId});await activeDevices()}catch(e){notice(e.message);end.disabled=false}};item.append(end)}list.append(item);}
      if(!devices.length)list.textContent='Faol ulanish yo‘q.';
    }catch(e){list.textContent=e.message;}
  }
  async function estimateStorage(){
    const node=$('vdStorageEstimate');
    try{const {usage}=await navigator.storage.estimate();if(!Number.isFinite(usage))throw Error();node.textContent='VibeGo sayti qurilmada taxminan '+(usage/1048576).toFixed(1)+' MB joy ishlatmoqda.'}
    catch{node.textContent='Brauzer xotira hajmini ko‘rsatmayapti.'}
  }
  let local={read:{},muted:[]};try{const saved=JSON.parse(localStorage.getItem(localKey));if(saved&&typeof saved.read==='object'&&saved.read&&Array.isArray(saved.muted))local=saved}catch{}
  const saveLocal=()=>{try{localStorage.setItem(localKey,JSON.stringify(local))}catch{}};
  const isMuted=id=>local.muted.includes(id);
  function readMark(id,at){if(!id||!Number.isFinite(at))return;local.read[id]=Math.max(local.read[id]||0,at);saveLocal();}
  function fitProfile(){
    if(!page||view!=='profile')return;
    const panel=$('vdProfilePage'),viewport=window.visualViewport;
    const bottom=viewport?viewport.height+viewport.offsetTop:window.innerHeight;
    const height=Math.max(150,bottom-panel.getBoundingClientRect().top-4);
    panel.style.setProperty('--vd-profile-height',Math.floor(height)+'px');
  }
  if(page){
    window.addEventListener('resize',fitProfile);
    window.visualViewport?.addEventListener('resize',fitProfile);
    window.visualViewport?.addEventListener('scroll',fitProfile);
  }
  function setView(next){if(!page)return;if(next!=='thread')cancelVoice();view=next;controls();if(next==='thread'&&current&&contacts.has(current)){const row=contacts.get(current);row.unread=false;readMark(current,row.at)}page.dataset.view=next;$('vdThread').hidden=next!=='thread';$('vdProfilePage').hidden=next!=='profile';$('vdLobby').hidden=false;if(next==='profile'){ $('vdProfileScroll').scrollTop=0;requestAnimationFrame(fitProfile); }if(next==='thread')queueReadReceipt();people();}
  function setMyPhoto(avatar){myAvatar=avatar;if(!page)return;avatarView($('vdMyAvatar'),avatar,myName[0]||'V');$('vdRemovePhoto').hidden=!avatar;$('vdPhoto').textContent=avatar?'Almashtirish':'Rasm qo‘yish';if(profileMode==='own')avatarView($('vdProfileAvatar'),avatar,myName[0]||'V')}
  const timeFor=at=>Number.isFinite(at)?new Date(at).toLocaleDateString('uz-UZ')===new Date().toLocaleDateString('uz-UZ')?new Date(at).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'}):new Date(at).toLocaleDateString('uz-UZ',{day:'numeric',month:'short'}):'';
  const previewText=clear=>{const x=unpack(clear);return x?.kind==='file'?'📎 '+String(x.name||'Fayl'):x?.kind==='sticker'?String(x.value||'')+' Stiker':clear.replace(/\s+/g,' ').slice(0,100)};
  async function updatePreview(row,packet){
    if(!page||!row?.publicKey||!packet||stopped)return;
    try{const secret=await channelKeys(device,row),clear=await secret.read(packet),live=contacts.get(row.id);if(!stopped&&live&&(!live.previewAt||live.previewAt<=packet.at)){live.preview=(packet.from===device.id?'Siz: ':'')+previewText(clear);live.previewAt=packet.at;live.lastFrom=packet.from;live.unread=!(row.id===current&&view==='thread')&&packet.from!==device.id&&packet.at>(local.read[row.id]||0);people()}}
    catch{/* unread encrypted previews never become plaintext on the server */}
  }
  const powerKey='vibe.direct.power.'+device.id;
  function paintPower(){
    if(!page)return;
    let enabled=false;try{enabled=localStorage.getItem(powerKey)==='1'}catch{}
    page.dataset.lowMotion=String(enabled);$('vdLowMotion').checked=enabled;
  }
  function showOwnSection(id){
    if(profileMode!=='own'||!ownSettingsSections.includes(id))return;
    ownSection=id;
    for(const section of ownSettingsSections)$(section).hidden=section!==id;
    const menu=id==='vdSettingsMenu',account=id==='vdOwnDetails';
    $('vdProfilePage').dataset.ownSection=id;
    $('vdSettingsHeader').hidden=false;
    $('vdSettingsTitle').textContent=sectionTitles[id]||'Sozlamalar';
    $('vdSettingsEdit').hidden=!menu;
    $('vdProfileHero').hidden=!menu&&!account;
    $('vdProfileBack').hidden=true;$('vdOwnActions').hidden=!account;
    $('vdProfileNav').hidden=!menu;
    $('vdProfileScroll').scrollTop=0;requestAnimationFrame(fitProfile);
  }
  function profileStatus(){return !online?'Ulanmoqda…':selected?.online?'Tarmoqda':'Oflayn'}
  function detail(row,id,text){$(row).hidden=!text;$(id).textContent=text||''}
  function paintProfile(p){
    $('vdProfileName').textContent=p.name||'Vibe';avatarView($('vdProfileAvatar'),p.avatar,p.name?.[0]||'V');
    $('vdProfileStatus').textContent=profileMode==='own'?(p.handle?'@'+p.handle:p.phone||'Vibe ID · '+pretty(p.id)):profileStatus();
    $('vdProfileId').textContent=pretty(p.id);detail('vdBioRow','vdProfileBio',p.bio);detail('vdHandleRow','vdProfileHandle',p.handle?'@'+p.handle:'');detail('vdPhoneRow','vdProfilePhone',p.phone);detail('vdBirthdayRow','vdProfileBirthday',p.birthday);
    if(profileMode==='own'){$('vdBio').value=p.bio||'';$('vdHandle').value=p.handle||'';$('vdPhone').value=p.phone||'';$('vdBirthday').value=p.birthday||'';$('vdShowPhone').checked=!!p.showPhone;$('vdShowBirthday').checked=!!p.showBirthday;}
  }
  function sharedList(){
    if(!page||profileMode!=='peer')return;
    const list=$('vdSharedItems');list.replaceChildren();let count=0;
    for(const entry of [...historyEntries].sort((a,b)=>b.at-a.at)){
      const x=entry.content,links=entry.links||[];
      if(sharedTab==='links'){
        for(const link of links){const a=document.createElement('a');a.textContent=link;a.href=link;a.target='_blank';a.rel='noopener noreferrer';a.className='vd-shared-item';list.append(a);count++;}continue;
      }
      if(x?.kind!=='file'||typeof x.name!=='string')continue;
      const media=/\.(mp4|mov|webm|mkv|avi|jpg|jpeg|png|gif|webp|heic|mp3|wav|ogg)$/i.test(x.name)||videoTypes.has(x.mime);
      if(sharedTab==='media'&&!media)continue;
      const b=document.createElement('button');b.type='button';b.className='vd-shared-item';b.textContent=(media?'▣ ':'📎 ')+x.name;
      b.onclick=()=>{setView('thread');const bubble=[...$('vdMessages').children].find(el=>el.dataset.ref===entry.ref);if(bubble){bubble.scrollIntoView({block:'center'});bubble.classList.add('vd-highlight');setTimeout(()=>bubble.classList.remove('vd-highlight'),1500)}};list.append(b);count++;
    }
    if(!count)list.textContent=sharedTab==='media'?'Media hali yo‘q.':sharedTab==='files'?'Fayllar hali yo‘q.':'Havolalar hali yo‘q.';
    $('vdSharedOlder').hidden=older===null;
  }
  async function profile(mode,section='vdSettingsMenu'){
    if(mode==='peer'&&!selected)return;
    const turn=++profileTurn,target=mode==='own'?device.id:selected.id;profileMode=mode;sharedTab='media';
    $('vdPeerActions').hidden=$('vdPeerDetails').hidden=$('vdShared').hidden=mode==='own';
    $('vdProfilePage').dataset.profileMode=mode;
    if(mode==='own')showOwnSection(section);
    else {for(const id of ownSettingsSections)$(id).hidden=true;$('vdProfilePage').removeAttribute('data-own-section');$('vdSettingsHeader').hidden=true;$('vdProfileHero').hidden=false;$('vdProfileBack').hidden=false;$('vdOwnActions').hidden=$('vdProfileNav').hidden=true;}
    if(mode==='own'){paintProfile({id:device.id,name:myName,avatar:myAvatar});for(const input of $('vdProfileForm').elements)input.disabled=true;}else {paintProfile(selected);$('vdProfileMute').querySelector('span').textContent=isMuted(target)?'Yoqish':'Ovoz';}
    for(const b of $('vdShared').querySelectorAll('[data-shared]'))b.setAttribute('aria-pressed',String(b.dataset.shared===sharedTab));
    setView('profile');availability();sharedList();
    try{const result=await request('profile',{to:target});if(turn===profileTurn&&view==='profile'&&result.profile.id===target){paintProfile(result.profile);if(mode==='own')for(const input of $('vdProfileForm').elements)input.disabled=false;}}catch(e){if(turn===profileTurn)notice(e.message)}
  }
  function backProfile(){if(profileMode==='own'&&ownSection!=='vdSettingsMenu'){showOwnSection('vdSettingsMenu');return;}profileTurn++;profileMode='';if(location.hash==='#settings')history.replaceState(null,'',location.pathname+location.search);setView(current?'thread':'lobby')}

  const pendingPeer=parseCode(location.hash);
  function request(action,data={}){
    return new Promise((resolve,reject)=>{
      if(!online||ws?.readyState!==1)return reject(Error('Saytga ulanishni kuting.'));
      const id=++seq;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Javob kelmadi. Qayta urinib ko‘ring.'))},20000);
      pending.set(id,{resolve,reject,timer});
      ws.send(JSON.stringify({...data,seq:id,action}));
    });
  }
  const rtc=calls(request,notice,device,packet=>{
    if(online&&ws.readyState===1&&ws.bufferedAmount<64000)ws.send(packet);
  },()=>userPrefs.lowData);
  if(page){mountRingtoneSettings($('vdRingSettings'),rtc.tones);mountChatAppearance($('vdAppearanceSettings'),device.id,$('vdHistory'));}
  async function fileRequest(action,data){
    const r=await fetch('/api/vibe-chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:account.initData,action,deviceId:device.id,...data})});
    let result;try{result=await r.json()}catch(e){if(r.ok)throw e}
    if(!r.ok){const error=Error(result?.error||'Fayl xizmatida xatolik.');error.status=r.status;throw error}return result;
  }
  let voiceDraft=null;
  function cancelVoice(){
    if(!voiceDraft)return;
    const draft=voiceDraft;voiceDraft=null;
    clearTimeout(draft.timer);clearInterval(draft.clock);
    if(draft.recorder?.state==='recording')draft.recorder.stop();
    draft.stream?.getTracks().forEach(track=>track.stop());
    if(draft.url)URL.revokeObjectURL(draft.url);
    draft.parts=[];
    if(page){
      const audio=$('vdVoicePreview');audio.pause();audio.removeAttribute('src');audio.load();audio.hidden=true;
      $('vdRecordTime').textContent='0:00';paintComposer(null,!online||sending||!selected||permission!=='allowed');
    }
  }
  function controls(){if(page){
    const disabled=!online||sending||!selected||permission!=='allowed';
    if(disabled&&voiceDraft)cancelVoice();
    paintComposer(voiceDraft,disabled);
    paintPermission();
  }}
  function paintPermission(){
    if(!page)return;
    $('vdPermission').hidden=!selected||permission==='allowed';
    $('vdContactRevoke').hidden=!selected||permission!=='allowed';
    const labels={none:'Bu foydalanuvchiga yozish uchun avval ruxsat so‘rang.',pending:'Taklif yuborildi. Qabul qilinishini kuting.',incoming:'Bu odam siz bilan suhbatlashmoqchi.',denied:'Bu foydalanuvchi takliflarni qabul qilmayapti.','denied-by-me':'Siz ushbu aloqani rad etgansiz.'};
    $('vdPermissionText').textContent=labels[permission]||'';
    $('vdContactInvite').hidden=!['none','denied-by-me'].includes(permission);
    $('vdContactAccept').hidden=$('vdContactDeny').hidden=permission!=='incoming';
    $('vdContactInvite').disabled=$('vdContactAccept').disabled=$('vdContactDeny').disabled=!online;
  }
  async function contactAction(action,id){
    if(!online||!id)return;
    try{
      const data=await request(action,{to:id});
      if(current===id){permission=data.state;availability();}
      await refreshRequests();
      if(action==='contact-accept')await show(id);
      if(action==='contact-invite'&&data.state==='pending')notice('Suhbat so‘rovi yuborildi.');
    }catch(e){notice(e.message)}
  }
  async function refreshRequests(){
    if(!page||!online)return;
    try{
      const {requests}=await request('contact-requests');
      if(stopped)return;
      const list=$('vdRequestList');list.replaceChildren();
      $('vdRequests').hidden=!requests.length;$('vdRequestCount').textContent=String(requests.length);
      for(const row of requests){
        const div=document.createElement('div');div.className='vd-request-row';
        const name=document.createElement('strong');name.textContent=row.name||'Vibe foydalanuvchisi';
        const buttons=document.createElement('div');
        for(const [action,label] of [['contact-accept','Qabul qilish'],['contact-deny','Rad etish']]){
          const button=document.createElement('button');button.type='button';button.className='vd-action';button.textContent=label;button.onclick=()=>{button.disabled=true;contactAction(action,row.id).finally(()=>button.disabled=false)};buttons.append(button);
        }
        div.append(name,buttons);list.append(div);
      }
    }catch{}
  }
  function status(text){
    if(!page)return;
    $('vdStatus').textContent=text;
    $('vdOpen').disabled=!online;controls();
    $('vdCopy').disabled=$('vdInvite').disabled=$('vdPhoto').disabled=$('vdRemovePhoto').disabled=!online;
    if(selected)availability();
  }
  function availability(){
    controls();
    avatarView($('vdPeerAvatar'),selected?.avatar,selected?.name?.[0]||'V');
    const connected=online&&selected?.online&&permission==='allowed';
    if(profileMode==='peer')$('vdProfileStatus').textContent=profileStatus();
    $('vdOnline').textContent=!online?'Ulanmoqda…':connected?'Saytda':'Oflayn';
    $('vdOnline').classList.toggle('on',!!connected);
    for(const id of ['vdVoice','vdVideo','vdProfileVoice','vdProfileVideo']){$(id).setAttribute('aria-disabled',String(!connected));$(id).disabled=!connected;}
  }
  function setChatSearch(open){
    if(!page)return;
    $('vdSearchPanel').hidden=!open;$('vdChatSearchToggle').setAttribute('aria-expanded',String(open));
    if(open)$('vdSearch').focus();else{$('vdSearch').value='';people()}
  }
  function newContactSearch(open,mode='handle'){
    $('vdFind').hidden=!open;$('vdNewSearch').setAttribute('aria-expanded',String(open));
    if(open){$('vdWho').placeholder=mode==='id'?'Vibe ID yoki havola':'@taxallus';$('vdWho').focus()}
    else{$('vdWho').value='';$('vdFindStatus').textContent=''}
  }
  function newContacts(open,focus=false){
    if(!page)return;
    page.dataset.newContact=String(open);$('vdNewContactPanel').hidden=!open;
    newContactSearch(open&&focus);
    if(open)people();
  }
  function paintNewContacts(all){
    if($('vdNewContactPanel').hidden)return;
    const list=$('vdNewContactList');list.replaceChildren();
    const sorted=[...all].sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'uz'));
    if(!sorted.length){const empty=document.createElement('p');empty.className='vd-list-empty';empty.textContent='Hali suhbatlar yo‘q. Taxallus orqali do‘stingizni toping.';list.append(empty);return}
    for(const peer of sorted){
      const b=document.createElement('button');b.type='button';b.className='vd-person';
      const letter=document.createElement('span');letter.className='vd-letter vd-avatar';avatarView(letter,peer.avatar,peer.name?.[0]||'V');
      const info=document.createElement('span');info.className='vd-person-info';
      const name=document.createElement('strong');showName(name,peer.name,peer.emoji);
      const note=document.createElement('small');note.textContent='Suhbatni ochish';info.append(name,note);b.append(letter,info);b.onclick=()=>show(peer.id);list.append(b);
    }
  }
  let finding=false;
  async function findByIdentifier(value){
    const text=String(value||'').trim();
    if(!text)return;
    if(!text.startsWith('@')&&validCode(parseCode(text)))return show(text);
    const handle=text.replace(/^@/,'');
    if(!/^[A-Za-z0-9_]{3,32}$/.test(handle)){ $('vdFindStatus').textContent='To‘g‘ri @taxallus yoki Vibe ID kiriting.';return; }
    if(finding)return;
    finding=true;$('vdOpen').disabled=true;$('vdFindStatus').textContent='Qidirilmoqda…';
    try{
      const data=await request('find-handle',{handle});
      if($('vdNewContactPanel').hidden||$('vdWho').value.trim()!==text)return;
      if(!data.id){$('vdFindStatus').textContent='Bunday taxallus topilmadi.';return;}
      $('vdFindStatus').textContent='Topildi. Suhbat ochilmoqda…';await show(data.id);
    }catch(error){$('vdFindStatus').textContent=error.message;}finally{finding=false;$('vdOpen').disabled=!online;}
  }
  function people(){
    if(!page)return;
    const list=$('vdPeople');list.replaceChildren();
    const query=$('vdSearch').value.trim().toLocaleLowerCase(),all=[...contacts.values()].sort((a,b)=>(b.at||0)-(a.at||0));
    paintNewContacts(all);
    const unread=all.filter(p=>p.unread).length;$('vdUnreadCount').hidden=!unread;$('vdUnreadCount').textContent=String(unread);
    const filtered=all.filter(peer=>(!onlyUnread||peer.unread)&&(!onlyFavorites||userPrefs.favorites.includes(peer.id))&&(!query||[peer.name,pretty(peer.id),peer.preview||''].join(' ').toLocaleLowerCase().includes(query)));
    if(!filtered.length){
      const empty=document.createElement('p');empty.className='vd-list-empty';
      empty.textContent=listState==='loading'?'Chatlar yuklanmoqda…':listState==='error'?'Chatlar yuklanmadi. Qayta urinib ko‘ring.':query?'Suhbat topilmadi.':onlyUnread?'O‘qilmagan xabarlar yo‘q.':onlyFavorites?'Sevimli suhbatlar yo‘q.':'Yangi suhbat uchun + tugmasini bosing.';
      list.append(empty);
      if(!query&&!onlyUnread&&!onlyFavorites&&listState!=='loading'){
        const retry=document.createElement('button');retry.type='button';retry.className='vd-list-retry';retry.textContent='Eski chatlarni tiklash';retry.onclick=()=>refresh(true);list.append(retry);
      }
      return;
    }
    for(const peer of filtered){
      const b=document.createElement('button');b.type='button';b.className='vd-person';b.classList.toggle('is-current',current===peer.id);b.setAttribute('aria-label',peer.name+' bilan suhbat');
      const letter=document.createElement('span');letter.className='vd-letter vd-avatar';avatarView(letter,peer.avatar,peer.name?.[0]?.toUpperCase()||'V');
      const info=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('small');
      showName(name,peer.name,peer.emoji);meta.textContent=userPrefs.previews?(peer.preview||'Suhbatni ochish'):'Suhbatni ochish';info.className='vd-person-info';info.append(name,meta);
      const right=document.createElement('span'),time=document.createElement('time');right.className='vd-person-right';time.textContent=timeFor(peer.at);right.append(time);
      if(peer.unread){const tag=document.createElement('b');tag.textContent='●';tag.setAttribute('aria-label','Yangi xabar');right.append(tag)}
      b.append(letter,info,right);b.onclick=()=>show(peer.id);list.append(b);
    }
  }
  function paintReadReceipts(){if(!page)return;for(const badge of $('vdMessages').querySelectorAll('[data-receipt-nonce]')){
    const read=receiptCovers(peerReceipt,Number(badge.dataset.receiptAt),badge.dataset.receiptNonce);
    badge.textContent=read?'✓✓':'✓';badge.dataset.read=String(read);badge.title=read?'O‘qildi':'Yuborildi';badge.setAttribute('aria-label',badge.title);
  }}
  function queueReadReceipt(){
    if(!page)return;
    clearTimeout(receiptTimer);const turn=version;
    receiptTimer=setTimeout(async()=>{
      if(turn!==version||receiptInFlight||!online||view!=='thread'||document.visibilityState!=='visible'||permission!=='allowed'||!selected||stopped)return;
      const viewport=$('vdHistory').getBoundingClientRect();
      const candidates=[...$('vdMessages').querySelectorAll('[data-read-nonce]')].filter(node=>{
        const rect=node.getBoundingClientRect();return node.dataset.readPeer===current&&rect.height>0&&rect.bottom>viewport.top&&rect.top<viewport.bottom&&!receiptCovers(myReceipt,Number(node.dataset.readAt),node.dataset.readNonce);
      });
      const target=candidates.reduce((newest,node)=>!newest||Number(node.dataset.readAt)>=Number(newest.dataset.readAt)?node:newest,null);
      if(!target)return;
      const token={turn};receiptInFlight=token;
      const payload={to:current,nonce:target.dataset.readNonce};if(target.dataset.readPart!=null)payload.part=Number(target.dataset.readPart);
      let confirmed=false;try{const result=await request('read-receipt',payload);if(turn===version&&result.receipt){myReceipt=result.receipt;confirmed=receiptCovers(myReceipt,Number(target.dataset.readAt),target.dataset.readNonce);}}
      catch{/* Never show or assume a receipt without server acknowledgement. */}
      finally{if(receiptInFlight===token){receiptInFlight=null;if(confirmed)queueReadReceipt();}}
    },160);
  }
  async function render(items,reset=false,prepend=false,part=null){
    if(!page||!keys||!selected)return;
    const session=version,secret=keys;
    const html=document.createDocumentFragment(),list=$('vdMessages'),scroll=$('vdHistory');
    const before=scroll.scrollHeight;
    if(reset){packets=new Map();historyEntries=[];list.replaceChildren()}
    for(const item of items){
      if(session!==version)return;
      const ref=item.from+'/'+item.nonce;
      if(packets.has(ref))continue;
      packets.set(ref,true);
      const bubble=document.createElement('div');bubble.dataset.ref=ref;bubble.className=item.from===device.id?'vd-bubble mine':'vd-bubble';
      try{
        const clear=await secret.read(item),content=unpack(clear);
        if(session!==version)return;
        if(item.from!==device.id){bubble.dataset.readNonce=item.nonce;bubble.dataset.readPeer=selected.id;bubble.dataset.readAt=String(item.at);if(Number.isSafeInteger(part))bubble.dataset.readPart=String(part);}
        const links=content?[]:[...new Set((clear.match(/https?:\/\/[^\s<>"']+/g)||[]).filter(v=>v.length<=2048).slice(0,10))];historyEntries.push({ref,at:item.at,content,links});
        const contact=contacts.get(selected.id);if(contact&&(!contact.previewAt||contact.previewAt<=item.at)){contact.preview=(item.from===device.id?'Siz: ':'')+previewText(clear);contact.previewAt=item.at;contact.at=Math.max(contact.at||0,item.at);if(view==='thread'){contact.unread=false;readMark(contact.id,item.at);}}
        if(content?.kind==='sticker'&&stickers.includes(content.value)){
          const sticker=document.createElement('span');sticker.className='vd-sticker-art';sticker.textContent=content.value;bubble.classList.add('vd-sticker-bubble');bubble.append(sticker);
        }else if(content?.kind==='file'&&typeof content.name==='string'&&Number.isInteger(content.size)&&content.size>0&&content.size<=maxFile&&typeof content.fileId==='string'&&/^[0-9a-f-]{36}$/.test(content.fileId)){
          const label=document.createElement('span');label.className='vd-file-name';label.textContent='📎 '+content.name;
          const button=document.createElement('button');button.type='button';button.className='vd-download';button.textContent='Yuklab olish · '+(content.size>=1048576?(content.size/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(content.size/1024))+' KB');
          const to=selected.id;
          async function getFile(progress){
            const active=()=>version===session&&permission==='allowed'&&!stopped;
            const {file:meta}=await retryChunk(()=>fileRequest('file-read',{to,from:item.from,nonce:item.nonce}),active);
            if(meta.size!==content.size||meta.count!==Math.ceil(content.size/chunkSize))throw Error('Fayl hajmi mos kelmadi.');
            return transferChunks(meta.count,async(i,running)=>{
              const {file}=await retryChunk(()=>fileRequest('file-read',{to,from:item.from,nonce:item.nonce,index:i}),running);
              const data=await secret.readBytes(file,fileBinding(content.fileId,i));
              if(data.byteLength!==Math.min(chunkSize,content.size-i*chunkSize))throw Error('Fayl bo‘lagi noto‘g‘ri.');
              return data;
            },progress,active);
          }
          button.onclick=async()=>{
            const title=button.textContent;button.disabled=true;
            try{
              const parts=await getFile(p=>button.textContent='Yuklanmoqda · '+p+'%');
              if(version!==session||permission!=='allowed')return;
              const url=URL.createObjectURL(new Blob(parts,{type:'application/octet-stream'}));
              const link=document.createElement('a');link.href=url;link.download=content.name.replace(/[\\/\u0000-\u001f]/g,'_').slice(0,180)||'vibe-file';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
            }catch(e){if(version===session)notice(e.message)}finally{button.textContent=title;button.disabled=false}
          };
          if(videoTypes.has(content.mime)||audioTypes.has(content.mime)){
            const isAudio=audioTypes.has(content.mime),playLabel=isAudio?'▶ Ovozni tinglash':'▶ Videoni ko‘rish';
            const play=document.createElement('button');play.type='button';play.className='vd-download';play.textContent=playLabel;
            play.onclick=async()=>{
              play.disabled=true;
              try{
                const parts=await getFile(p=>play.textContent=(isAudio?'Ovoz':'Video')+' yuklanmoqda · '+p+'%');if(version!==session||permission!=='allowed')return;
                const video=document.createElement(isAudio?'audio':'video');video.controls=true;video.playsInline=true;video.preload='metadata';
                const url=URL.createObjectURL(new Blob(parts,{type:content.mime}));video.src=url;video.className='vd-file-video';
                const clean=new MutationObserver(()=>{if(!video.isConnected){video.pause();URL.revokeObjectURL(url);clean.disconnect()}});clean.observe($('vdMessages'),{childList:true,subtree:true});
                play.replaceWith(video);video.play().catch(()=>{});
              }catch(e){if(version===session)notice(e.message);play.disabled=false;play.textContent=playLabel}
            };
            bubble.append(label,play,button);
          }else bubble.append(label,button);
        }else bubble.textContent=clear;
      }catch{bubble.textContent='Xabarni ochib bo‘lmadi.'}
      const time=document.createElement('time');time.textContent=new Date(item.at).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
      if(item.from===device.id){const badge=document.createElement('span');badge.className='vd-receipt';badge.dataset.receiptNonce=item.nonce;badge.dataset.receiptAt=String(item.at);time.append(' ',badge);}
      bubble.append(time);html.append(bubble);
    }
    if(session!==version)return;
    if(prepend){list.prepend(html);scroll.scrollTop+=scroll.scrollHeight-before}
    else{list.append(html);scroll.scrollTop=scroll.scrollHeight}
    $('vdOlder').hidden=older===null;paintReadReceipts();queueReadReceipt();people();if(view==='profile')sharedList();
  }
  function lobby(){
    cancelVoice();newContacts(false);version++;profileTurn++;profileMode='';selected=null;permission='none';keys=null;current='';historyEntries=[];
    $('vdText').value='';$('vdStickers').hidden=true;$('vdFile').value='';fileTarget=null;$('vdMessages').replaceChildren();setView('lobby');
    history.replaceState(null,'',location.pathname+location.search);refresh();
  }
  async function show(input){
    const id=parseCode(input);
    if(!validCode(id))return notice('Vibe ID yoki taklif havolasini tekshiring.');
    if(id===device.id)return notice('O‘zingizning ID raqamingizni kiritdingiz.');
    cancelVoice();clearTimeout(receiptTimer);receiptInFlight=null;const turn=++version;
    $('vdOpen').disabled=true;
    try{
      const data=await request('open',{to:id});
      if(data.peer.id!==id)throw Error('Vibe ID mos kelmadi.');
      const secret=await channelKeys(device,data.peer);
      if(turn!==version)return;
      if(current!==id){$('vdText').value='';$('vdStickers').hidden=true;fileTarget=null;}
      current=id;selected=data.peer;permission=data.permission||'none';keys=secret;older=data.older;myReceipt=data.myRead||null;peerReceipt=data.peerRead||null;
      showName($('vdName'),selected.name,selected.emoji);$('vdName').title=pretty(id);availability();
      newContacts(false);profileMode='';profileTurn++;setView('thread');
      history.replaceState(null,'',location.pathname+location.search+'#'+id);
      contacts.set(id,{...contacts.get(id),...data.peer,at:contacts.get(id)?.at||data.items.at(-1)?.at||Date.now(),unread:false,avatar:data.peer.avatar||null});readMark(id,contacts.get(id).at);people();
      await render(data.items,true,false,data.older==null?0:data.older+1);
    }catch(error){notice(error.message)}
    finally{$('vdOpen').disabled=!online}
  }
  async function refresh(recover=false){
    if(!page||!online||refreshing)return;
    refreshing=true;listState='loading';people();
    try{
      const {people:list}=await request('contacts',{previews:true,recover});
      if(stopped)return;
      for(const row of list){const old=contacts.get(row.id);contacts.set(row.id,{...old,...row,at:Math.max(row.at||0,old?.at||0),avatar:row.avatar||null});if(row.last)updatePreview(row,row.last);}
      listState='ready';people();
      if(recover&&!list.length)notice('Bu Vibe ID bo‘yicha eski yozishmalar topilmadi.');
    }catch(e){if(!stopped){listState='error';people();notice(e.message)}}finally{refreshing=false}
  }
  if(page){
    $('vdMine').textContent=pretty(device.id);
    $('vdSearch').oninput=people;
    $('vdChatSearchToggle').onclick=()=>setChatSearch($('vdSearchPanel').hidden);
    $('vdSearch').onkeydown=e=>{if(e.key==='Escape'){setChatSearch(false);return;}if(e.key==='Enter'&&$('vdSearch').value.trim().startsWith('@')){const value=$('vdSearch').value.trim();setChatSearch(false);newContacts(true,true);$('vdWho').value=value;findByIdentifier(value);}};
    function folder(tab){onlyUnread=tab==='vdUnread';onlyFavorites=tab==='vdFavorites';for(const id of ['vdAll','vdUnread','vdFavorites'])$(id).setAttribute('aria-pressed',String(tab===id));people();}
    for(const id of ['vdAll','vdUnread','vdFavorites'])$(id).onclick=()=>folder(id);
    $('vdRecoverChats').onclick=()=>refresh(true);
    $('vdNewChat').onclick=()=>{setChatSearch(false);newContacts(true)};
    $('vdNewBack').onclick=()=>newContacts(false);
    $('vdNewSearch').onclick=()=>newContactSearch($('vdFind').hidden);
    $('vdFindHandle').onclick=()=>newContactSearch(true,'handle');
    $('vdFindID').onclick=()=>newContactSearch(true,'id');
    $('vdShareInvite').onclick=()=>copy(location.origin+'/sayt/call#'+device.id,notice);
    $('vdHome').onclick=()=>location.assign('/sayt');
    $('vdOwnProfile').onclick=$('vdNavProfile').onclick=()=>profile('own','vdOwnDetails');$('vdNavChats').onclick=$('vdProfileNavChats').onclick=lobby;$('vdProfileNavOwn').onclick=()=>showOwnSection('vdSettingsMenu');
    $('vdNavSounds').onclick=()=>profile('own','vdSettingsMenu');
    $('vdSettingsBack').onclick=backProfile;$('vdSettingsEdit').onclick=()=>showOwnSection('vdOwnDetails');
    for(const button of $('vdSettingsMenu').querySelectorAll('[data-settings]'))button.onclick=()=>{
      const target=button.dataset.settings;
      if(target==='invite')return copy(location.origin+'/sayt/call#'+device.id,notice);
      if(target==='help'){location.assign('/sayt/support');return;}
      showOwnSection(target);
      if(target==='vdDevicesSettings')void activeDevices();
      if(target==='vdFoldersSettings')paintFolders();
      if(target==='vdMediaSettings')void estimateStorage();
    };
    $('vdCurrentDevice').textContent=(navigator.userAgentData?.platform||navigator.platform||'Brauzer')+' · shu qurilma';
    $('vdCurrentDeviceId').textContent=pretty(device.id);
    for(const [id,key,status] of [['vdAllowCalls','allowCalls','vdPrivacyStatus'],['vdAllowRequests','allowRequests','vdPrivacyStatus'],['vdShowPreviews','previews','vdMessagesStatus'],['vdLowData','lowData','vdMediaStatus']])$(id).onchange=()=>{const value=$(id).checked;$(id).disabled=true;void saveUserPrefs({[key]:value},status)};
    $('vdPrivacyProfile').onclick=()=>showOwnSection('vdOwnDetails');
    $('vdDeviceRefresh').onclick=activeDevices;
    $('vdOpenFavorites').onclick=()=>{lobby();$('vdFavorites').click()};
    $('vdContactRequestsLink').onclick=$('vdOpenRequests').onclick=()=>{lobby();refreshRequests();};
    $('vdNewContact').onclick=()=>{lobby();newContacts(true,true)};
    $('vdAllChatsLink').onclick=$('vdReadChats').onclick=$('vdMediaChats').onclick=()=>{lobby();$('vdAll').click()};
    $('vdUnreadChats').onclick=()=>{lobby();$('vdUnread').click()};
    $('vdMsgSounds').onclick=()=>showOwnSection('vdRingSettings');
    $('vdLowMotion').onchange=()=>{try{localStorage.setItem(powerKey,$('vdLowMotion').checked?'1':'0');$('vdPowerStatus').textContent='Saqlandi.'}catch{$('vdPowerStatus').textContent='Saqlanmadi.'}paintPower()};
    paintPower();
    $('vdContactInvite').onclick=()=>contactAction('contact-invite',current);
    $('vdContactAccept').onclick=()=>contactAction('contact-accept',current);
    $('vdContactDeny').onclick=()=>contactAction('contact-deny',current);
    $('vdContactRevoke').onclick=()=>{if(current&&confirm('Suhbat ruxsatini bekor qilasizmi? Yangi xabar va qo‘ng‘iroqlar to‘xtaydi.'))contactAction('contact-revoke',current)};
    $('vdPeerProfile').onclick=()=>profile('peer');$('vdProfileBack').onclick=backProfile;
    $('vdProfileChat').onclick=backProfile;
    $('vdProfileVoice').onclick=()=>{cancelVoice();controls();rtc.start(selected,'audio')};$('vdProfileVideo').onclick=()=>{cancelVoice();controls();rtc.start(selected,'video')};
    $('vdProfileMute').onclick=()=>{if(!selected)return;const id=selected.id;local.muted=isMuted(id)?local.muted.filter(x=>x!==id):[...local.muted,id];saveLocal();$('vdProfileMute').querySelector('span').textContent=isMuted(id)?'Yoqish':'Ovoz';notice(isMuted(id)?'Xabar bildirishnomalari o‘chirildi.':'Bildirishnomalar yoqildi.')};
    for(const b of $('vdShared').querySelectorAll('[data-shared]'))b.onclick=()=>{sharedTab=b.dataset.shared;for(const x of $('vdShared').querySelectorAll('[data-shared]'))x.setAttribute('aria-pressed',String(x===b));sharedList()};
    $('vdSharedOlder').onclick=async()=>{await $('vdOlder').onclick();sharedList()};
    $('vdProfileForm').onsubmit=async e=>{e.preventDefault();$('vdSaveProfile').disabled=true;try{const result=await request('profile-save',{details:{bio:$('vdBio').value,handle:$('vdHandle').value,phone:$('vdPhone').value,birthday:$('vdBirthday').value,showPhone:$('vdShowPhone').checked,showBirthday:$('vdShowBirthday').checked}});if(view==='profile'&&profileMode==='own')paintProfile(result.profile);notice('Profil saqlandi.')}catch(e){notice(e.message)}finally{$('vdSaveProfile').disabled=false}};

    $('vdPhoto').onclick=()=>$('vdPhotoFile').click();
    $('vdPhotoFile').onchange=async()=>{
      const file=$('vdPhotoFile').files[0];$('vdPhotoFile').value='';if(!file)return;
      $('vdPhoto').disabled=true;
      try{const avatar=await profilePicture(file);const result=await request('avatar',{avatar});setMyPhoto(result.avatar);notice('Profil rasmi saqlandi.')}catch(e){notice(e.message)}finally{$('vdPhoto').disabled=!online}
    };
    $('vdRemovePhoto').onclick=async()=>{try{await request('avatar',{avatar:null});setMyPhoto(null)}catch(e){notice(e.message)}};
    $('vdCopy').onclick=()=>copy(pretty(device.id),notice);
    $('vdInvite').onclick=()=>copy(location.origin+'/sayt/call#'+device.id,notice);
    $('vdFind').onsubmit=e=>{e.preventDefault();findByIdentifier($('vdWho').value)};
    $('vdBack').onclick=lobby;
    const back=$('wBack'),original=back.onclick;
    back.onclick=()=>view==='profile'?backProfile():!$('vdNewContactPanel').hidden?newContacts(false):selected?lobby():original();
    $('vdVoice').onclick=()=>{cancelVoice();controls();rtc.start(selected,'audio')};
    $('vdVideo').onclick=()=>{cancelVoice();controls();rtc.start(selected,'video')};
    $('vdOlder').onclick=async()=>{
      const turn=version;$('vdOlder').disabled=true;
      try{
        const data=await request('older',{to:current,part:older});
        if(turn===version){older=data.older;await render(data.items,false,true,data.older==null?0:data.older+1)}
      }catch(e){notice(e.message)}finally{$('vdOlder').disabled=false}
    };
    async function sendContent(text,file=null){
      const to=current,turn=version,secret=keys;
      if((!text&&!file)||!secret||!online||sending||permission!=='allowed')return false;
      if(file&&(!file.size||file.size>maxFile))return false;
      sending=true;controls();
      try{
        let result;
        if(file){
          const fileId=crypto.randomUUID();text=typed('file',{name:file.name.slice(0,180),size:file.size,mime:videoTypes.has(file.type)||audioTypes.has(file.type)?file.type:'',fileId});
          const packet=await secret.seal(text);
          if(turn!==version)return false;
          let started=false;
          try{
            started=true;const total=Math.ceil(file.size/chunkSize),{count}=await fileRequest('file-start',{to,packet,size:file.size});
            if(count!==total)throw Error('Fayl hajmi mos kelmadi.');
            const active=()=>turn===version&&permission==='allowed'&&!stopped;
            await transferChunks(count,async(index,running)=>{
              const data=await file.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer();
              const encrypted=await secret.sealBytes(data,fileBinding(fileId,index));
              await retryChunk(()=>fileRequest('file-part',{to,nonce:packet.nonce,index,file:encrypted}),running);
            },p=>notice('Fayl yuborilmoqda · '+p+'%'),active);
            if(!active())throw Error('Suhbat o‘zgardi.');
            result=await fileRequest('file-finish',{to,nonce:packet.nonce});started=false;
          }catch(e){if(started)await fileRequest('file-abort',{to,nonce:packet.nonce}).catch(()=>{});throw e}
        }else{
          const packet=await secret.seal(text);if(turn!==version)return false;result=await request('send',{to,packet});
        }
        if(turn===version)await render([result.packet]);
        return true;
      }catch(e){notice(e.message);return false}
      finally{sending=false;controls()}
    }
    for(const value of stickers){
      const b=document.createElement('button');b.type='button';b.textContent=value;b.setAttribute('aria-label','Stiker '+value);
      b.onclick=async()=>{if(await sendContent(typed('sticker',{value})))$('vdStickers').hidden=true};$('vdStickers').append(b);
    }
    $('vdSticker').onclick=()=>$('vdStickers').hidden=!$('vdStickers').hidden;
    $('vdAttach').onclick=()=>{fileTarget={to:current,turn:version};$('vdFile').click()};
    $('vdFile').onchange=async()=>{
      const file=$('vdFile').files[0],target=fileTarget;$('vdFile').value='';fileTarget=null;
      if(!file||target?.turn!==version||target.to!==current)return;
      if(!file.size||file.size>maxFile)return notice('Fayl hajmi 200 MB dan oshmasligi kerak.');
      notice('Fayl yuborilmoqda…');
      if(await sendContent(null,file))notice('Fayl yuborildi.');
    };
    $('vdHistory').addEventListener('scroll',queueReadReceipt,{passive:true});
    document.addEventListener('visibilitychange',queueReadReceipt);
    $('vdText').oninput=()=>paintComposer(voiceDraft,!online||sending||!selected||permission!=='allowed');
    $('vdVoiceStop').onclick=()=>{if(voiceDraft?.recorder?.state==='recording'){voiceDraft.recorder.stop();$('vdRecordStatus').textContent='Tayyorlanmoqda…';controls()}};
    $('vdRecord').onclick=async()=>{
      if(voiceDraft||!online||sending||permission!=='allowed'||!selected)return;
      if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return notice('Bu brauzer ovoz yozishni qo‘llamaydi.');
      const draft=voiceDraft={turn:version,to:current,parts:[],bytes:0};
      $('vdStickers').hidden=true;$('vdRecordStatus').textContent='Mikrofonga ruxsat…';controls();
      try{
        const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:{ideal:1}}});
        if(voiceDraft!==draft||draft.turn!==version||permission!=='allowed'){
          stream.getTracks().forEach(track=>track.stop());return;
        }
        draft.stream=stream;
        const mimeType=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'].find(v=>MediaRecorder.isTypeSupported(v));
        const recorder=draft.recorder=new MediaRecorder(stream,mimeType?{mimeType}:undefined);
        recorder.ondataavailable=event=>{
          if(voiceDraft===draft&&event.data.size){
            draft.bytes+=event.data.size;
            if(draft.bytes>maxFile){cancelVoice();controls();notice('Ovozli xabar juda katta.');return}
            draft.parts.push(event.data);
          }
        };
        recorder.onerror=()=>{if(voiceDraft===draft){cancelVoice();controls();notice('Ovozni yozib bo‘lmadi.')}};
        recorder.onstop=()=>{
          clearTimeout(draft.timer);clearInterval(draft.clock);stream.getTracks().forEach(track=>track.stop());
          if(voiceDraft!==draft||draft.turn!==version)return;
          const type=(recorder.mimeType||draft.parts[0]?.type||'').split(';')[0];
          if(!draft.parts.length||!audioTypes.has(type)){cancelVoice();controls();return notice('Ovozli xabarni saqlab bo‘lmadi.')}
          const ext=type==='audio/mp4'?'m4a':type.split('/')[1];
          draft.file=new File(draft.parts,'Ovozli-xabar-'+Date.now()+'.'+ext,{type});
          draft.parts=[];
          draft.url=URL.createObjectURL(draft.file);
          const preview=$('vdVoicePreview');preview.src=draft.url;preview.hidden=false;
          $('vdRecordStatus').textContent='Ovozni tekshiring';controls();
        };
        recorder.start(1000);
        draft.timer=setTimeout(()=>{if(recorder.state==='recording')recorder.stop()},300000);
        const startedAt=Date.now();$('vdRecordTime').textContent='0:00';
        draft.clock=setInterval(()=>{if(voiceDraft===draft)$('vdRecordTime').textContent=recordingClock(Date.now()-startedAt)},250);
        $('vdRecordStatus').textContent='Ovoz yozilmoqda';controls();
      }catch{if(voiceDraft===draft){cancelVoice();controls();notice('Mikrofonga ruxsat bering yoki qayta urinib ko‘ring.')}}
    };
    $('vdVoiceCancel').onclick=()=>{cancelVoice();controls()};
    $('vdVoiceSend').onclick=async()=>{
      const draft=voiceDraft;
      if(!draft?.file||draft.turn!==version||draft.to!==current||permission!=='allowed')return;
      const file=draft.file;cancelVoice();controls();
      if(await sendContent(null,file))notice('Ovozli xabar yuborildi.');
    };
    $('vdWrite').onsubmit=async event=>{
      event.preventDefault();
      const input=$('vdText'),text=input.value.trim(),turn=version;
      if(await sendContent(text)&&turn===version&&input.value.trim()===text){input.value='';controls()}
    };
    window.addEventListener('hashchange',()=>{if(location.hash==='#settings')profile('own','vdSettingsMenu');else if(location.hash)show(location.hash);else lobby()});
  }
  let first=true;
  async function receive(q){
    if(q.seq){
      const waiting=pending.get(q.seq);
      if(waiting){pending.delete(q.seq);clearTimeout(waiting.timer);q.error?waiting.reject(Error(q.error)):waiting.resolve(q.result)}
    }else if(q.event==='ready'){
      online=true;delay=900;status('Tarmoqda');
      if(page){
        refreshRequests();
        myName=q.me.name||'V';setMyPhoto(q.me.avatar||null);
        refresh();
        request('settings-get').then(({settings})=>{userPrefs=settings;prefsReady=true;paintUserPrefs()}).catch(()=>{});
        if(location.hash==='#settings'&&first)profile('own','vdSettingsMenu');
        else if(current)show(current);
        else if(first&&validCode(pendingPeer))show(pendingPeer);
      }
      first=false;
    }else if(q.event==='settings-changed'){userPrefs=q.settings;prefsReady=true;paintUserPrefs();
    }else if(q.event==='contact-request'){
      notice('Yangi suhbat so‘rovi: '+String(q.peer?.name||'Vibe'),q.peer);
      rtc.tones.start('message');
      if(page){refreshRequests();if(current===q.peer?.id)show(current);}
    }else if(q.event==='contact-change'){
      if(page){refreshRequests();if(current&&current===q.peer?.id)show(current);}
    }else if(q.event==='read-receipt'&&page){
      if(q.peer===current&&q.receipt&&(!peerReceipt||q.receipt.at>=peerReceipt.at)){peerReceipt=q.receipt;paintReadReceipts();}
    }else if(q.event==='message'){
      const id=q.peer.id,unread=!(id===current&&view==='thread')&&q.packet.from!==device.id;
      contacts.set(id,{...contacts.get(id),...q.peer,at:Math.max(contacts.get(id)?.at||0,q.packet.at),unread});people();updatePreview(q.peer,q.packet);if(id===current&&view==='thread')readMark(id,q.packet.at);
      if(q.packet.from!==device.id&&!isMuted(id)&&rtc.tones.preferences().messages)rtc.tones.start('message');
      if(id===current){
        if(selected.avatar!==q.peer.avatar){selected.avatar=q.peer.avatar;availability()}
        if(selected.emoji!==q.peer.emoji){
          selected.emoji=q.peer.emoji;
          showName($('vdName'),selected.name,selected.emoji);
        }
        await render([q.packet]);
      }
      else if(unread&&!isMuted(id)&&rtc.tones.preferences().messages){
        notice('Yangi shaxsiy xabar',q.peer);
      }
    }else if(q.event==='avatar'&&page){
      if(q.id===device.id)setMyPhoto(q.avatar);
      if(contacts.has(q.id)){contacts.get(q.id).avatar=q.avatar;people()}
      if(selected?.id===q.id){selected.avatar=q.avatar;availability();if(profileMode==='peer')avatarView($('vdProfileAvatar'),q.avatar,selected.name?.[0]||'V')}
    }else if(q.event==='presence'){
      if(selected?.id===q.id){selected.online=q.online;availability()}
    }else {if(q.event==='ring'&&voiceDraft){cancelVoice();controls();}await rtc.incoming(q);}
  }
  function reconnect(){
    if(stopped)return;
    clearTimeout(retry);retry=setTimeout(connect,delay);delay=Math.min(30000,delay*2);
  }
  function disconnect(){
    online=false;clearTimeout(receiptTimer);receiptInFlight=null;cancelVoice();
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Aloqa uzildi.'))}
    pending.clear();rtc.disconnect();status('Qayta ulanmoqda…');
  }
  function clearPrivateView(){
    cancelVoice();stopped=true;clearTimeout(retry);version++;selected=null;permission='none';keys=null;current='';
    contacts.clear();packets.clear();historyEntries=[];profileTurn++;profileMode='';tip.hidden=true;
    if(page){
      $('vdHistory').style.removeProperty('--vd-wallpaper');$('vdHistory').dataset.chatWallpaper='false';
      newContacts(false);setChatSearch(false);$('vdMine').textContent='—';$('vdName').textContent='';avatarView($('vdMyAvatar'),null);avatarView($('vdPeerAvatar'),null);$('vdRemovePhoto').hidden=true;$('vdPhotoFile').value='';
      $('vdWho').value='';$('vdText').value='';$('vdStickers').hidden=true;$('vdFile').value='';fileTarget=null;
      $('vdMessages').replaceChildren();$('vdPeople').replaceChildren();
      for(const id of ['vdProfileName','vdProfileStatus','vdProfileBio','vdProfileHandle','vdProfilePhone','vdProfileBirthday','vdProfileId'])$(id).textContent='';for(const id of ['vdBio','vdHandle','vdPhone','vdBirthday','vdSearch'])$(id).value='';$('vdShowPhone').checked=$('vdShowBirthday').checked=false;avatarView($('vdProfileAvatar'),null);$('vdSharedItems').replaceChildren();setView('lobby');
    }
  }
  function expired(){
    clearPrivateView();
    if(page)location.reload();
  }
  async function connect(){
    try{
      const r=await fetch('/api/vibe-chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({initData:account.initData,action:'connect',publicKey:device.publicKey})});
      const data=await r.json();
      if(!r.ok||!data.ticket){
        if(r.status===401)return expired();
        if(r.status<500)clearPrivateView();
        throw Error(data.error||'Qayta kiring.');
      }
      if(stopped)return;
      const socket=ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/site-direct');
      socket.binaryType='arraybuffer';
      socket.onopen=()=>socket.send(JSON.stringify({ticket:data.ticket}));
      socket.onmessage=e=>{
        if(socket!==ws||stopped)return;
        if(e.data instanceof ArrayBuffer)return rtc.frame(e.data);
        receive(JSON.parse(e.data)).catch(()=>notice('Xabarni ochib bo‘lmadi.'));
      };
      socket.onclose=e=>{
        if(socket!==ws||stopped)return;
        disconnect();
        if(e.code===4001){clearPrivateView();status('Saytga qayta kiring.');return}
        reconnect();
      };
    }catch(e){status(e.message);reconnect()}
  }
  // The website toolbar owns the session channel, including on pages with no chat.
  function leave(){
    clearPrivateView();disconnect();ws?.close();
    clearTimeout(receiptTimer);document.removeEventListener('visibilitychange',queueReadReceipt);if(page&&$('vdHistory'))$('vdHistory').removeEventListener('scroll',queueReadReceipt);
    window.removeEventListener('resize',fitProfile);
    window.visualViewport?.removeEventListener('resize',fitProfile);
    window.visualViewport?.removeEventListener('scroll',fitProfile);
    window.removeEventListener('site-session-end',leave);
    window.removeEventListener('pagehide',leave);
  }
  window.addEventListener('site-session-end',leave);
  window.addEventListener('pagehide',leave);
  await connect();
}


