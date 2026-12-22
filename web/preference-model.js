import {websiteServices,websiteOnlyServices} from './catalog.js';
import {validName} from './birth-date.js';

export const premiumAccents=['aurora','sapphire','pearl'];
export const accents={
  gold:['Oltin','#ffcf80','#935408'],
  sky:['Moviy','#81c4ff','#1262ab'],
  mint:['Zumrad','#61e0b5','#007458'],
  lilac:['Binafsha','#bdabff','#6540ba'],
  rose:['Pushti','#ff9fc4','#b12b67'],
  coral:['Marjon','#ffaa8b','#ab4325'],
  aurora:['Qutb yog‘dusi','#b2f48d','#357017'],
  sapphire:['Safir','#83ebff','#006582'],
  pearl:['Atirgul oltini','#f2bfca','#9b395b'],
};
export const schemes={samarqand:'Samarqand',navy:'To‘q ko‘k',light:'Yorug‘',black:'Qora'};
export const layouts={grid:'Katak',large:'Yirik',list:'Ro‘yxat'};
export const serviceNames=new Map(websiteServices.map(([key,name])=>[key,name]));
// The order of the icons in the existing website sprite.
export const icons='ai talaba tv music life videos translator dictionary school books weather namoz games guide suhbat nearby dating call usta rank serials stories reels settings'.split(' ');
export const orderFor=list=>{
  const prior=Array.isArray(list)?list:[];
  const newKeys=websiteOnlyServices.map(s=>s[0]).filter(key=>!prior.includes(key));
  return [...new Set([...newKeys,...prior,...icons,...serviceNames.keys()])].filter(key=>serviceNames.has(key));
};
export const defaults=()=>({scheme:'samarqand',accent:'gold',layout:'grid',hero:true,order:orderFor([]),hidden:[],quick:['ai','talaba','tv','music']});
export const isList=v=>Array.isArray(v)&&v.length<=serviceNames.size&&new Set(v).size===v.length&&v.every(key=>serviceNames.has(key));
export const validQuick=v=>isList(v)&&v.length===4;
export const validPhoto=s=>s===null||(typeof s==='string'&&s.length<175000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s));
export function validatePatch(patch){
  if(!patch||Array.isArray(patch)||typeof patch!=='object'||!Object.keys(patch).length)return false;
  const choice=set=>v=>typeof v==='string'&&Object.hasOwn(set,v);
  const fields={
    first:validName,last:v=>v===''||validName(v),photo:validPhoto,
    scheme:choice(schemes),accent:choice(accents),layout:choice(layouts),hero:v=>typeof v==='boolean',
    quick:validQuick,order:v=>isList(v)&&(v.length===serviceNames.size||(v.length===serviceNames.size-['ramadan','live'].filter(k=>!v.includes(k)).length)||(v.length===serviceNames.size-websiteOnlyServices.length&&websiteOnlyServices.every(s=>!v.includes(s[0])))),hidden:isList,saved:isList,
  };
  return Object.entries(patch).every(([key,v])=>Object.hasOwn(fields,key)&&fields[key](v));
}
