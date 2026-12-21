// Device keys stay in IndexedDB. Only the public key and encrypted packets travel.
const curve={name:'ECDH',namedCurve:'P-256'};
const bytes=s=>new TextEncoder().encode(s);
const encode=b=>{const data=new Uint8Array(b);let raw='';for(let i=0;i<data.length;i+=16384)raw+=String.fromCharCode(...data.subarray(i,i+16384));return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')};
const decode=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const alphabet='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const validCode=s=>typeof s==='string'&&/^[0-9A-HJKMNP-TV-Z]{16}$/.test(s);
export const pretty=code=>code.match(/.{4}/g).join('-');
export const parseCode=input=>input.trim().split('#').pop().toUpperCase().replace(/[-\s]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1');
export async function identity(publicKey,subtle=crypto.subtle){
  if(typeof publicKey!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(publicKey))throw Error('Kalit noto‘g‘ri.');
  const raw=decode(publicKey);
  if(encode(raw)!==publicKey)throw Error('Kalit noto‘g‘ri.');
  const key=await subtle.importKey('raw',raw,curve,false,[]);
  const digest=new Uint8Array(await subtle.digest('SHA-256',raw));
  let id='',bits=0,n=0;
  for(const value of digest.slice(0,10)){
    n=(n<<8)|value;bits+=8;
    while(bits>=5){bits-=5;id+=alphabet[(n>>>bits)&31]}
  }
  return {id,key};
}
export async function generateDevice(){
  const pair=await crypto.subtle.generateKey(curve,false,['deriveBits']);
  const publicKey=encode(await crypto.subtle.exportKey('raw',pair.publicKey));
  const {id}=await identity(publicKey);
  return {id,publicKey,secret:pair.privateKey};
}
export async function deviceFor(account,create){
  if(!globalThis.crypto?.subtle||!globalThis.indexedDB)throw Error('Shaxsiy chat uchun zamonaviy brauzer kerak.');
  const db=await new Promise((ok,fail)=>{
    const req=indexedDB.open('vibe.direct.devices',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('keys');
    req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
  });
  const access=value=>new Promise((ok,fail)=>{
    const tx=db.transaction('keys',value?'readwrite':'readonly');
    const keys=tx.objectStore('keys'),req=value?keys.add(value,String(account)):keys.get(String(account));
    tx.oncomplete=()=>ok(req.result);tx.onabort=()=>fail(tx.error||req.error);
  });
  try{
    let device=await access();
    if(!device&&create){
      device=await generateDevice();
      try{await access(device)}catch(e){
        // Another tab can create the same device while generateKey is running.
        const existing=await access();if(!existing)throw e;device=existing;
      }
    }
    return device;
  }finally{db.close()}
}
async function pairKeys(device,peer,usage){
  const {id,key}=await identity(peer.publicKey);
  if(id!==peer.id||id===device.id)throw Error('Suhbatdosh kaliti Vibe ID bilan mos kelmadi.');
  const shared=await crypto.subtle.deriveBits({name:'ECDH',public:key},device.secret,256);
  const base=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey']);
  const party=[device.id,peer.id].sort().join('/');
  const derive=sender=>crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:bytes(party),info:bytes(usage+sender)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const [sendKey,receiveKey]=await Promise.all([derive(device.id),derive(peer.id)]);
  return {party,sendKey,receiveKey};
}
export async function channelKeys(device,peer){
  const {party,sendKey,receiveKey}=await pairKeys(device,peer,'VibeGo/direct/v1/');
  const params=(iv,from,nonce,binding)=>({name:'AES-GCM',iv,additionalData:bytes(party+'/'+from+'/'+nonce+(binding?'/'+binding:''))});
  async function sealBytes(message,binding){
      const nonce=crypto.randomUUID(),iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt(params(iv,device.id,nonce,binding),sendKey,message);
      return {nonce,iv:encode(iv),box:encode(cipher)};
  }
  async function readBytes(packet,binding){
      const {from,nonce,iv,box}=packet;
      if(from!==device.id&&from!==peer.id)throw Error('Xabar bu suhbatga tegishli emas.');
      const text=await crypto.subtle.decrypt(params(decode(iv),from,nonce,binding),from===device.id?sendKey:receiveKey,decode(box));
      return text;
  }
  return {sealBytes,readBytes,seal:message=>sealBytes(bytes(message)),read:async packet=>new TextDecoder().decode(await readBytes(packet))};
}

// A relayed call has separate, direction-specific keys, bound to one call.
// Each frame authenticates its type and sequence number before playback.
export async function mediaKeys(device,peer,call){
  const {sendKey,receiveKey}=await pairKeys(device,peer,'VibeGo/media/v1/'+call+'/');
  const salt=crypto.getRandomValues(new Uint8Array(8));
  let counter=0;
  const params=header=>({name:'AES-GCM',iv:header.subarray(1),additionalData:header});
  return {
    async encode(kind,content){
      const header=new Uint8Array(13);
      header[0]=kind;header.set(salt,1);
      new DataView(header.buffer).setUint32(9,++counter);
      const box=await crypto.subtle.encrypt(params(header),sendKey,content);
      const frame=new Uint8Array(header.length+box.byteLength);
      frame.set(header);frame.set(new Uint8Array(box),13);
      return frame;
    },
    async decode(data){
      const frame=new Uint8Array(data),header=frame.subarray(0,13);
      const content=await crypto.subtle.decrypt(params(header),receiveKey,frame.subarray(13));
      return {kind:header[0],seq:new DataView(header.buffer,header.byteOffset,13).getUint32(9),content};
    }
  };
}
