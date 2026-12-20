import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

interface NativeUpdatePayload {
  updateRequired: boolean;
  mandatory: boolean;
  offline?: boolean;
  currentVersion: string;
  currentBuild: number;
  latestVersion: string;
  latestBuild: number;
  downloadUrl: string;
  notesAr?: string;
  notesEn?: string;
}

interface ShefraDesktopBridge {
  isDesktop?: boolean;
  startBrowserAuth?: () => Promise<{
    ok: boolean;
    idToken?: string;
    accessToken?: string;
    error?: string;
  }>;
  checkForUpdate?: () => Promise<NativeUpdatePayload>;
  openUpdateUrl?: (url: string) => Promise<boolean>;
}

interface ShefraAndroidAuthResult {
  ok: boolean;
  idToken?: string;
  accessToken?: string;
  error?: string;
}

interface ShefraAndroidBridge {
  isAndroid?: () => boolean;
  startBrowserAuth?: () => void;
  checkForUpdate?: () => void;
  openExternal?: (url: string) => void;
}

declare global {
  interface Window {
    shefraDesktop?: ShefraDesktopBridge;
    shefraAndroid?: ShefraAndroidBridge;
    __onShefraAndroidAuth?: (result: ShefraAndroidAuthResult) => void;
    __onShefraAndroidUpdateCheck?: (result: NativeUpdatePayload) => void;
  }
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;
export type OperationType = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export async function signInWithGoogle(): Promise<User> {
  const startBrowserAuth =
    typeof window !== 'undefined' ? window.shefraDesktop?.startBrowserAuth : undefined;

  if (typeof startBrowserAuth === 'function') {
    const res = await startBrowserAuth();
    if (!res.ok || !res.idToken) {
      throw new Error(res.error || 'Desktop browser sign-in cancelled or failed');
    }
    const cred = GoogleAuthProvider.credential(res.idToken, res.accessToken);
    const userCred = await signInWithCredential(auth, cred);
    return userCred.user;
  }

  const startAndroidAuth =
    typeof window !== 'undefined' ? window.shefraAndroid?.startBrowserAuth : undefined;

  if (typeof startAndroidAuth === 'function') {
    const res = await new Promise<ShefraAndroidAuthResult>((resolve) => {
      const timer = setTimeout(() => {
        window.__onShefraAndroidAuth = undefined;
        resolve({ ok: false, error: 'timeout' });
      }, 3 * 60 * 1000);

      window.__onShefraAndroidAuth = (payload) => {
        clearTimeout(timer);
        window.__onShefraAndroidAuth = undefined;
        resolve(payload);
      };

      try {
        startAndroidAuth();
      } catch {
        clearTimeout(timer);
        window.__onShefraAndroidAuth = undefined;
        resolve({ ok: false, error: 'android_bridge_error' });
      }
    });

    if (!res.ok || !res.idToken) {
      throw new Error(res.error || 'Android browser sign-in cancelled or failed');
    }
    const cred = GoogleAuthProvider.credential(res.idToken, res.accessToken);
    const userCred = await signInWithCredential(auth, cred);
    return userCred.user;
  }

  const res = await signInWithPopup(auth, googleProvider);
  return res.user;
}

export async function signInWithGoogleForBrowserBridge(): Promise<{
  idToken: string;
  accessToken?: string;
}> {
  const res = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(res);
  if (!credential?.idToken) {
    throw new Error('Google ID token missing');
  }
  return {
    idToken: credential.idToken,
    accessToken: credential.accessToken,
  };
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

// Run startup connectivity probe once on module load
void testConnection();
