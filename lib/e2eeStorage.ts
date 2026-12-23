/**
 * Local device key storage using IndexedDB (with in-memory fallback).
 * Stores non-extractable CryptoKey objects so raw identity keys are never written to localStorage.
 */

const DB_NAME = 'arctic-chat-e2ee';
const STORE_NAME = 'identity_keys';
const DB_VERSION = 1;

export interface StoredIdentity {
  userId: string;
  publicKeyB64: string;
  privateKey: CryptoKey;
}

const memoryIdentityCache = new Map<string, StoredIdentity>();
const roomAesKeyCache = new Map<string, CryptoKey>();

function roomCacheKey(chatId: string, version: number): string {
  return `${chatId}:${version}`;
}

export function getCachedRoomKey(chatId: string, version: number): CryptoKey | null {
  return roomAesKeyCache.get(roomCacheKey(chatId, version)) ?? null;
}

export function setCachedRoomKey(chatId: string, version: number, key: CryptoKey): void {
  roomAesKeyCache.set(roomCacheKey(chatId, version), key);
}

export function clearRoomKeyCache(chatId?: string): void {
  if (!chatId) {
    roomAesKeyCache.clear();
    return;
  }
  const prefix = `${chatId}:`;
  for (const key of roomAesKeyCache.keys()) {
    if (key.startsWith(prefix)) {
      roomAesKeyCache.delete(key);
    }
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'userId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveDeviceIdentityKey(identity: StoredIdentity): Promise<void> {
  memoryIdentityCache.set(identity.userId, identity);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(identity);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to memory-only cache if IndexedDB is blocked
  }
}

export async function loadDeviceIdentityKey(
  userId: string,
  expectedPublicKeyB64: string | null | undefined
): Promise<StoredIdentity | null> {
  if (!expectedPublicKeyB64) return null;

  const mem = memoryIdentityCache.get(userId);
  if (mem) {
    if (mem.publicKeyB64 === expectedPublicKeyB64) {
      return mem;
    }
    memoryIdentityCache.delete(userId);
  }

  try {
    const db = await openDB();
    const record = await new Promise<StoredIdentity | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(userId);
      req.onsuccess = () => resolve(req.result as StoredIdentity | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (record && record.publicKeyB64 === expectedPublicKeyB64 && record.privateKey) {
      memoryIdentityCache.set(userId, record);
      return record;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearDeviceIdentityKey(userId?: string): Promise<void> {
  clearRoomKeyCache();
  if (userId) {
    memoryIdentityCache.delete(userId);
  } else {
    memoryIdentityCache.clear();
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (userId) {
        store.delete(userId);
      } else {
        store.clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore when IndexedDB is unavailable
  }
}
