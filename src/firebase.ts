import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  collection,
  query,
  orderBy,
  limit,
  getDocs,
  setDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { ObservationRecord } from './types/orbital';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogleOperator(): Promise<User> {
  const res = await signInWithPopup(auth, googleProvider);
  if (res.user) {
    const profilePath = `users/${res.user.uid}`;
    try {
      await setDoc(
        doc(db, 'users', res.user.uid),
        {
          uid: res.user.uid,
          displayName: (res.user.displayName || 'Operator').slice(0, 120),
          email: (res.user.email || '').slice(0, 180),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      // Non-blocking if user profile already exists with immutable createdAt
      console.warn('Profile sync note:', error instanceof Error ? error.message : error);
      void profilePath;
    }
  }
  return res.user;
}

export async function signOutOperator(): Promise<void> {
  await signOut(auth);
}

const LOCAL_STORAGE_KEY = 'orbital_resq_local_records_v1';

export function loadLocalRecords(): ObservationRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalRecord(rec: ObservationRecord): ObservationRecord[] {
  const existing = loadLocalRecords().filter((r) => r.id !== rec.id);
  const next = [rec, ...existing].slice(0, 40);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function deleteLocalRecord(id: string): ObservationRecord[] {
  const next = loadLocalRecords().filter((r) => r.id !== id);
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export async function fetchCloudRecords(uid: string): Promise<ObservationRecord[]> {
  const path = `users/${uid}/records`;
  try {
    const q = query(collection(db, 'users', uid, 'records'), orderBy('createdAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        ownerId: String(data.ownerId || uid),
        targetName: String(data.targetName || 'Unknown Target'),
        regionLabel: String(data.regionLabel || ''),
        city: String(data.city || data.targetName || ''),
        country: String(data.country || ''),
        lat: Number(data.lat) || 0,
        lng: Number(data.lng) || 0,
        observedIso: String(data.observedIso || ''),
        windSpeedKmh: Number(data.windSpeedKmh) || 0,
        windGustsKmh: Number(data.windGustsKmh) || 0,
        temperatureC: Number(data.temperatureC) || 0,
        humidityPct: Number(data.humidityPct) || 0,
        fireRiskScore: Number(data.fireRiskScore) || 0,
        fireRiskTier: (data.fireRiskTier || 'LOW') as ObservationRecord['fireRiskTier'],
        rainfallTotalMm: Number(data.rainfallTotalMm) || 0,
        floodPossibilityPct: Number(data.floodPossibilityPct) || 0,
        disasterPossibilityPct: Number(data.disasterPossibilityPct) || 0,
        nearestQuakeMag: Number(data.nearestQuakeMag ?? -1),
        nearestQuakeKm: Number(data.nearestQuakeKm ?? -1),
        nearestVolcanoKm: Number(data.nearestVolcanoKm ?? -1),
        nearbyFireCount: Number(data.nearbyFireCount ?? 0),
        operatorNote: String(data.operatorNote || ''),
        hasImageAnalysis: Boolean(data.hasImageAnalysis),
        storageMode: 'cloud',
        createdAtIso: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : String(data.observedIso || ''),
        updatedAtIso: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : String(data.observedIso || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudRecord(uid: string, rec: ObservationRecord): Promise<void> {
  const recordId = rec.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const path = `users/${uid}/records/${recordId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'records', recordId), {
      ownerId: uid,
      targetName: rec.targetName.slice(0, 160),
      regionLabel: rec.regionLabel.slice(0, 180),
      lat: rec.lat,
      lng: rec.lng,
      observedIso: rec.observedIso.slice(0, 40),
      windSpeedKmh: rec.windSpeedKmh,
      windGustsKmh: rec.windGustsKmh,
      temperatureC: rec.temperatureC,
      humidityPct: rec.humidityPct,
      fireRiskScore: rec.fireRiskScore,
      fireRiskTier: rec.fireRiskTier,
      rainfallTotalMm: rec.rainfallTotalMm,
      floodPossibilityPct: rec.floodPossibilityPct,
      disasterPossibilityPct: rec.disasterPossibilityPct,
      nearestQuakeMag: rec.nearestQuakeMag,
      nearestQuakeKm: rec.nearestQuakeKm,
      nearestVolcanoKm: rec.nearestVolcanoKm,
      nearbyFireCount: rec.nearbyFireCount,
      operatorNote: rec.operatorNote.slice(0, 600),
      hasImageAnalysis: rec.hasImageAnalysis,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudRecord(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/records/${recordId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'records', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
