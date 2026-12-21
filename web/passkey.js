// Use the browser's WebAuthn API without collecting fingerprints or PINs.
const buffer=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const base64=value=>btoa(String.fromCharCode(...new Uint8Array(value))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export const passkeySupported=()=>!!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials?.create&&navigator.credentials?.get);
function optionsFor(options,register){
  const parsed={...options,challenge:buffer(options.challenge)};
  if(register){parsed.user={...options.user,id:buffer(options.user.id)};parsed.excludeCredentials=(options.excludeCredentials||[]).map(x=>({...x,id:buffer(x.id)}));}
  else parsed.allowCredentials=(options.allowCredentials||[]).map(x=>({...x,id:buffer(x.id)}));
  return parsed;
}
function credentialJSON(c,register){
  if(!c)throw Error('Kirish bekor qilindi.');
  const r=c.response;
  const response={clientDataJSON:base64(r.clientDataJSON)};
  if(register){response.attestationObject=base64(r.attestationObject);response.transports=r.getTransports?.()||[];}
  else {response.authenticatorData=base64(r.authenticatorData);response.signature=base64(r.signature);response.userHandle=r.userHandle?base64(r.userHandle):null;}
  return {id:c.id,rawId:base64(c.rawId),type:c.type,response,clientExtensionResults:c.getClientExtensionResults(),authenticatorAttachment:c.authenticatorAttachment||undefined};
}
export async function usePasskey(post,{register=false,key}={}){
  if(!passkeySupported())throw Error('Bu brauzer kirish kalitini qo‘llamaydi. Chrome yoki Safari orqali kiring.');
  const {flow,options}=await post('/api/site/'+(register?'passkey-register':'passkey-login'),key?{key}:{});
  let credential;
  try{credential=await navigator.credentials[register?'create':'get']({publicKey:optionsFor(options,register)});}
  catch(e){if(e.name==='NotAllowedError'||e.name==='AbortError')throw Error('Kirish tasdiqlanmadi yoki bekor qilindi. Qayta urinib ko‘ring.');throw Error('Qurilmangizda ekran qulfi yoki kirish kaliti sozlamasini tekshiring.');}
  return post('/api/site/passkey-finish',{flow,response:credentialJSON(credential,register)});
}
