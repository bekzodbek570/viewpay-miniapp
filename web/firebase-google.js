import {initializeApp,initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,signOut} from './firebase-sdk.js';

export function initGoogleSignIn(config){
  const app=initializeApp(config,'vibego-google');
  const auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
  let pending=false;
  return async function verifyGoogle(){
    if(pending)throw Error('Google oynasi allaqachon ochilgan.');
    pending=true;
    try{
      const provider=new GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      const result=await signInWithPopup(auth,provider);
      return await result.user.getIdToken();
    }catch(error){
      if(error?.code==='auth/popup-closed-by-user'||error?.code==='auth/cancelled-popup-request')throw Error('Google kirishi bekor qilindi.');
      if(error?.code==='auth/popup-blocked')throw Error('Brauzer Google oynasini blokladi. Chrome yoki Safari orqali qayta oching.');
      if(error?.code==='auth/network-request-failed')throw Error('Google bilan aloqa uzildi. Internetni tekshiring.');
      throw Error('Google orqali kirib bo‘lmadi. Qayta urinib ko‘ring.');
    }finally{
      pending=false;
      try{await signOut(auth)}catch{}
    }
  };
}
