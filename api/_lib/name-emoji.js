import {choices} from '../../web/name-emoji.js';

// Read only the chosen emoji for public bylines. The user's private website
// name and avatar are never loaded when resolving a post or a chat contact.
export function createNameEmoji(open,membership){
  const cache=new Map(),writes=new Map();
  const bucket=id=>'website/name-emoji/'+String(id).slice(-1);
  function entries(key){
    const old=cache.get(key);
    if(old&&old.expires>Date.now())return old.pending;
    const pending=open().then(({store})=>store.get(key)).then(data=>data||{});
    cache.set(key,{pending,expires:Date.now()+60000});
    pending.catch(()=>{if(cache.get(key)?.pending===pending)cache.delete(key)});
    return pending;
  }
  async function get(id,req){
    if(!id)return null;
    try{
      const emoji=(await entries(bucket(id)))[id];
      return choices.has(emoji)&&(await membership(id,req)).active?emoji:null;
    }catch{return null}
  }
  async function set(id,emoji,valid,req){
    if(!id||(emoji!==null&&!choices.has(emoji)))return false;
    const key=bucket(id),previous=writes.get(key)||Promise.resolve();
    const update=previous.catch(()=>{}).then(async()=>{
      const {store}=await open();
      const names={...await store.get(key)};
      if(emoji===null)delete names[id];else names[id]=emoji;
      if(!(await membership(id,req)).active||!valid())return false;
      try{
        if(!await store.put(key,names,true))throw Error('Name emoji save unavailable');
        return true;
      }finally{cache.delete(key)}
    });
    writes.set(key,update);
    try{return await update}finally{if(writes.get(key)===update)writes.delete(key)}
  }
  return {get,set};
}

