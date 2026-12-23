import {choices} from '../../web/name-emoji.js';
import {prepareRegistration} from '../profile.js';
import {validatePatch,premiumAccents} from '../../web/preference-model.js';

// This namespace belongs to the website only. Profile edits here must never
// update members/, the Telegram profile, or the legacy public directory.
export function createSitePreferences(open=prepareRegistration,membership=async()=>({active:false,until:0,isAdmin:false,ownerDesign:false,membershipTier:'free'}),nameEmoji=null){
  const writes=new Map();
  async function save(store,key,changes,active){
    const previous=writes.get(key)||Promise.resolve();
    const update=previous.catch(()=>{}).then(async()=>{
      const record=await store.get(key)||{};
      if(!active())return null;
      const next={...record,...changes};
      if(next.first)next.first=next.first.trim();
      if(next.last)next.last=next.last.trim();
      if(next.hidden&&next.quick)next.hidden=next.hidden.filter(id=>!next.quick.includes(id));
      if(!await store.put(key,next,true))throw Error('Storage unavailable');
      return next;
    });
    writes.set(key,update);
    try{return await update}finally{if(writes.get(key)===update)writes.delete(key)}
  }
  return async function preferences(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    const viewer=req.siteViewer;
    if(!viewer?.id||!req.siteActive?.())return fail(403,'Avval saytga kiring.');
    const {action,patch}=req.body||{};
    if(!['get','save','emoji'].includes(action))return fail(400,'Noma’lum amal.');
    if(action==='save'){
      if(!validatePatch(patch))return fail(400,'Ism, rasm yoki menyu sozlamalarini tekshiring.');
      if(patch.photo){
        const encoded=patch.photo.slice('data:image/jpeg;base64,'.length);
        const file=Buffer.from(encoded,'base64');
        if(file.length<50||file.toString('base64')!==encoded||file.at(-2)!==255||file.at(-1)!==217)
          return fail(400,'Rasmni qayta tanlang.');
      }
    }
    const key='website/preferences/'+viewer.id;
    try{
      const {store}=await open();
      const premiumPromise=membership(viewer.id,req).then(value=>({
        ...value,isAdmin:value?.isAdmin===true,ownerDesign:value?.ownerDesign===true&&value?.active===true&&value?.ownerPremium===true,
        membershipTier:value?.isAdmin===true&&value?.active===true&&value?.ownerPremium===true?'owner':value?.active===true?'premium':'free',
      })).catch(()=>({active:false,until:0,isAdmin:false,ownerDesign:false,membershipTier:'free'}));
      const [premium,initialSettings]=action==='get'?await Promise.all([premiumPromise,store.get(key)]):[await premiumPromise,null];
      if(action==='emoji'){
        if(!nameEmoji||!premium.active)return fail(403,'Emoji tanlash uchun faol Premium kerak.');
        const {emoji}=req.body;
        if(emoji!==null&&!choices.has(emoji))return fail(400,'Ro‘yxatdan emoji tanlang.');
        if(!(await store.get('members/'+viewer.id))?.birthDate)return fail(403,'Ro‘yxatdan o‘ting.');
        if(!await nameEmoji.set(viewer.id,emoji,req.siteActive,req))return fail(403,'Premium holatini qayta tekshiring.');
        if(!req.siteActive())return fail(401,'Saytga qayta kiring.');
        return res.json({ok:true,emoji,premium});
      }
      if(action==='save'&&premiumAccents.includes(patch.accent)&&!premium.active)
        return fail(403,'Bu rang uchun Premium kerak.');
      let settings;
      if(action==='save'){
        if(!(await store.get('members/'+viewer.id))?.birthDate)return fail(403,'Ro‘yxatdan o‘tishni yakunlang.');
        settings=await save(store,key,patch,req.siteActive);
      }else settings=initialSettings||{};
      if(!settings||!req.siteActive())return fail(401,'Saytga qayta kiring.');
      if(!premium.active&&premiumAccents.includes(settings.accent))settings={...settings,accent:'gold'};
      const emoji=premium.active&&nameEmoji?await nameEmoji.get(viewer.id,req):null;
      if(!req.siteActive())return fail(401,'Saytga qayta kiring.');
      return res.json({ok:true,settings,premium,emoji});
    }catch{return fail(503,'Sozlamalar xizmati javob bermadi. Qayta urinib ko‘ring.')}
  };
}


