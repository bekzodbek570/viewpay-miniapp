import {createHash} from 'node:crypto';
import {Notice} from './direct-messages.js';
import {validCode} from '../../web/direct-keys.js';

const key=owner=>'direct/settings/'+createHash('sha256').update(String(owner)).digest('hex');
export function normalizeDirectSettings(raw={}){
 return {allowCalls:raw?.allowCalls!==false,allowRequests:raw?.allowRequests!==false,
  previews:raw?.previews!==false,lowData:raw?.lowData===true,
  favorites:[...new Set(Array.isArray(raw?.favorites)?raw.favorites.filter(validCode):[])].slice(0,100)};
}
export function createDirectSettings(open){
 const locks=new Map();
 async function get(owner){const {store}=await open();return normalizeDirectSettings(await store.get(key(owner)));}
 async function patch(owner,input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Notice('Sozlamalarni tekshiring.');
  const fields=['allowCalls','allowRequests','previews','lowData','favorites'];
  if(Object.keys(input).some(k=>!fields.includes(k)))throw new Notice('Sozlama mavjud emas.');
  for(const field of fields.slice(0,4))if(field in input&&typeof input[field]!=='boolean')throw new Notice('Sozlama qiymati noto‘g‘ri.');
  if('favorites' in input&&(!Array.isArray(input.favorites)||input.favorites.length>100||input.favorites.some(id=>!validCode(id))))throw new Notice('Papka ro‘yxatini tekshiring.');
  const path=key(owner),prev=locks.get(path)||Promise.resolve();
  const next=prev.catch(()=>{}).then(async()=>{const {store}=await open();const result=normalizeDirectSettings({...await store.get(path),...input});if(!await store.put(path,result,true))throw Error('Settings save failed');return result;});
  locks.set(path,next);try{return await next}finally{if(locks.get(path)===next)locks.delete(path);}
 }
 return {get,patch};
}
