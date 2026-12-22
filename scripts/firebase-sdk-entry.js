// Bundle local Firebase browser SDK so opening VibeGo does not depend on a CDN.
export {initializeApp} from 'firebase/app';
export {initializeAuth,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,signInWithPopup,signOut} from 'firebase/auth';
