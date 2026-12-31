// 3Dimeno Auth Module — Firebase Auth (Web + Capacitor) with Guest Mode Fallback

// Firebase Web app configuration for 3Dimeno (project: dimeno-9c7de)
// For Capacitor Android APK builds, also add an Android app in this project and place google-services.json in android/app/.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCIA_mmnoc0hRZxnLAXpIV6JTym7Gyob3w',
  authDomain: 'dimeno-9c7de.firebaseapp.com',
  projectId: 'dimeno-9c7de',
  storageBucket: 'dimeno-9c7de.firebasestorage.app',
  messagingSenderId: '315712414719',
  appId: '1:315712414719:web:cfff8d14e0ed0d71457dca',
  measurementId: 'G-QH444LJTT6'
};

const STORAGE_KEY_USER = '3dimeno_user';
const isConfigured = !FIREBASE_CONFIG.apiKey.startsWith('TODO_');

let firebaseApp = null;
let firebaseAuth = null;
let authSDK = null;
let currentUser = null;
const listeners = new Set();

function emit(user) {
  currentUser = user;
  if (user) {
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));
  } else {
    localStorage.removeItem(STORAGE_KEY_USER);
  }
  listeners.forEach((cb) => cb(user));
}

function normalizeUser(user, provider = 'google') {
  if (!user) return null;
  return {
    uid: user.uid,
    displayName: user.displayName || 'Creator',
    email: user.email || '',
    photoURL: user.photoURL || '',
    isGuest: provider === 'guest'
  };
}

export function onAuthChange(callback) {
  listeners.add(callback);
  callback(currentUser);
  return () => listeners.delete(callback);
}

export function getCurrentUser() {
  return currentUser;
}

export async function initAuth() {
  // Restore cached session immediately for instant splash transition
  try {
    const cached = localStorage.getItem(STORAGE_KEY_USER);
    if (cached) {
      currentUser = JSON.parse(cached);
    }
  } catch {
    currentUser = null;
  }

  if (!isConfigured) {
    // Firebase placeholder mode: keep cached guest/demo user without blocking startup
    return currentUser;
  }

  try {
    // Dynamic ES module import so offline / mid-range devices stay fast when unconfigured
    const [{ initializeApp }, authMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js')
    ]);
    firebaseApp = initializeApp(FIREBASE_CONFIG);
    firebaseAuth = authMod.getAuth(firebaseApp);
    authSDK = authMod;

    // Handle mobile redirect result if coming back from signInWithRedirect
    try {
      const redirectResult = await authSDK.getRedirectResult(firebaseAuth);
      if (redirectResult?.user) {
        emit(normalizeUser(redirectResult.user, 'google'));
      }
    } catch (e) {
      console.warn('[Auth] Redirect result check skipped:', e?.message);
    }

    return new Promise((resolve) => {
      const unsub = authSDK.onAuthStateChanged(firebaseAuth, (fbUser) => {
        if (fbUser) {
          emit(normalizeUser(fbUser, 'google'));
        } else if (currentUser && !currentUser.isGuest) {
          emit(null);
        }
        unsub();
        resolve(currentUser);
      });
    });
  } catch (err) {
    console.warn('[Auth] Firebase init failed, falling back to local session:', err?.message);
    return currentUser;
  }
}

export async function signInWithGoogle() {
  // 1. Native Capacitor APK path
  if (window.Capacitor?.isNativePlatform?.()) {
    // TODO: Install @capacitor-firebase/authentication or @codetrix-studio/capacitor-google-auth
    // and replace the stub below:
    //   const result = await FirebaseAuthentication.signInWithGoogle();
    //   const credential = authSDK.GoogleAuthProvider.credential(result.credential?.idToken);
    //   const userCred = await authSDK.signInWithCredential(firebaseAuth, credential);
    //   emit(normalizeUser(userCred.user, 'google'));
    console.info('[Auth] Native Capacitor Google Sign-In hook invoked (add plugin + google-services.json).');
  }

  // 2. Web / PWA path with real Firebase config
  if (isConfigured && firebaseAuth && authSDK) {
    const provider = new authSDK.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const result = await authSDK.signInWithPopup(firebaseAuth, provider);
      const user = normalizeUser(result.user, 'google');
      emit(user);
      return user;
    } catch (popupErr) {
      // Automatic fallback to signInWithRedirect on strict mobile browsers / popup blockers
      if (
        popupErr?.code === 'auth/popup-blocked' ||
        popupErr?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await authSDK.signInWithRedirect(firebaseAuth, provider);
        return null;
      }
      throw popupErr;
    }
  }

  // 3. Offline / placeholder preview mode so UI flow works end-to-end
  const demoUser = {
    uid: 'demo-google-user',
    displayName: 'Alex Rivera',
    email: 'creator@3dimeno.app',
    photoURL: '',
    isGuest: false
  };
  emit(demoUser);
  return demoUser;
}

export function continueAsGuest() {
  const guestUser = {
    uid: 'guest-local',
    displayName: 'Guest Creator',
    email: 'Offline mode',
    photoURL: '',
    isGuest: true
  };
  emit(guestUser);
  return guestUser;
}

export async function signOutUser() {
  if (isConfigured && firebaseAuth && authSDK) {
    try {
      await authSDK.signOut(firebaseAuth);
    } catch (e) {
      console.warn('[Auth] Sign out error:', e?.message);
    }
  }
  emit(null);
}
