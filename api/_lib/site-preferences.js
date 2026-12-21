import {prepareRegistration} from '../profile.js';
import {validatePatch} from '../../web/preference-model.js';

// This namespace belongs to the website only. Profile edits here must never
// update members/, the Telegram profile, or the legacy public directory.
export function createSitePreferences(open=prepareRegistration){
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
    if(!['get','save'].includes(action))return fail(400,'Noma’lum amal.');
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
      let settings;
      if(action==='save'){
        if(!(await store.get('members/'+viewer.id))?.birthDate)return fail(403,'Ro‘yxatdan o‘tishni yakunlang.');
        settings=await save(store,key,patch,req.siteActive);
      }else settings=await store.get(key)||{};
      if(!settings||!req.siteActive())return fail(401,'Saytga qayta kiring.');
      return res.json({ok:true,settings});
    }catch{return fail(503,'Sozlamalar xizmati javob bermadi. Qayta urinib ko‘ring.')}
  };
}
