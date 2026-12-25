import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { PlayerProfile } from './game/types.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

export interface CloudPlayerBackup {
  ownerUid: string;
  playerId: string;
  displayName: string;
  countryCode: string;
  totalTaps: number;
  bestCombo: number;
}

function sanitizeBackupFields(uid: string, profile: PlayerProfile) {
  const cleanId = profile.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (cleanId.length < 8) {
    throw new Error('Invalid player ID for cloud backup.');
  }
  const cleanName = profile.name.trim().replace(/\s+/g, ' ').slice(0, 24) || 'Player';
  const cleanCountry = profile.countryCode.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  if (cleanCountry.length !== 2) {
    throw new Error('Invalid country code for cloud backup.');
  }
  const safeTaps = Math.max(0, Math.min(100000000, Math.floor(profile.totalTaps || 0)));
  const safeCombo = Math.max(1, Math.min(5, Math.floor(profile.bestCombo || 1)));

  return {
    ownerUid: uid,
    playerId: cleanId,
    displayName: cleanName,
    countryCode: cleanCountry,
    totalTaps: safeTaps,
    bestCombo: safeCombo,
  };
}

export async function fetchCloudPlayerBackup(uid: string): Promise<CloudPlayerBackup | null> {
  const path = `players/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'players', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (
      typeof data.playerId !== 'string' ||
      typeof data.displayName !== 'string' ||
      typeof data.countryCode !== 'string'
    ) {
      return null;
    }
    return {
      ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : uid,
      playerId: data.playerId,
      displayName: data.displayName,
      countryCode: data.countryCode,
      totalTaps: typeof data.totalTaps === 'number' ? data.totalTaps : 0,
      bestCombo: typeof data.bestCombo === 'number' ? data.bestCombo : 1,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncCloudPlayerBackup(
  uid: string,
  profile: PlayerProfile
): Promise<void> {
  const path = `players/${uid}`;
  const ref = doc(db, 'players', uid);
  const payload = sanitizeBackupFields(uid, profile);

  let existsAlready = false;
  try {
    const existingSnap = await getDoc(ref);
    existsAlready = existingSnap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (existsAlready) {
    try {
      await updateDoc(ref, {
        playerId: payload.playerId,
        displayName: payload.displayName,
        countryCode: payload.countryCode,
        totalTaps: payload.totalTaps,
        bestCombo: payload.bestCombo,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }
}

export async function signInWithGoogleCloud(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogleCloud(): Promise<void> {
  await signOut(auth);
}
