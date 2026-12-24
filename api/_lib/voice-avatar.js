import sharp from 'sharp';
const ownId=/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/;
export function createVoiceAvatar(open){
 let pending=0;
 return async function avatarFor(id){
  if(!ownId.test(id)||pending>=4)return null;pending++;
  try{
   const {store}=await open(),saved=await store.get('members/'+id);
   const raw=saved?.photo_url;
   // Only an uploaded own profile photo. Never read verification files, follow URLs, or expose a private full-size image.
   if(typeof raw!=='string'||raw.length>300000)return null;
   const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
   if(!m||m[2].length%4)return null;const bytes=Buffer.from(m[2],'base64');
   if(bytes.toString('base64')!==m[2])return null;
   const image=sharp(bytes,{limitInputPixels:1080*1080,failOn:'warning',animated:false});
   const meta=await image.metadata();
   if(meta.format!==m[1]||meta.width>1080||meta.height>1080||(meta.pages||1)!==1)return null;
   const small=await image.rotate().resize(128,128,{fit:'cover'}).jpeg({quality:68}).toBuffer();
   const result='data:image/jpeg;base64,'+small.toString('base64');return result.length<=20000?result:null;
  }finally{pending--;}
 };
}
