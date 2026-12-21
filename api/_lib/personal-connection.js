import {isIP} from 'node:net';

// This is a private administrator preview. A separate public release must
// be explicitly reviewed and approved; never use caller-supplied country.
const ADMIN_ID='8728511614';
let geo;
async function lookupCountry(ip){
  geo??=import('geoip-country').then(m=>m.default||m);
  return (await geo).lookup(ip)?.country||null;
}
export async function personalConnectionAvailable(req,account,lookup=lookupCountry){
  if(String(account?.initDataUnsafe?.user?.id)!==ADMIN_ID)return false;
  // Railway's edge sets X-Real-IP to the remote network address. Do not
  // trust body country, client language, saved profile country or VPN claims.
  const ip=req.get('x-real-ip');
  if(typeof ip!=='string'||!isIP(ip.trim()))return false;
  try{return (await lookup(ip.trim()))==='RU'}catch{return false}
}
