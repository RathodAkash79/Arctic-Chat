/**
 * ARCTIC CHAT v2 — Client-Side Encryption (AES-256-GCM)
 *
 * Uses Web Crypto API with PBKDF2-derived 256-bit key.
 * Passphrase is stored only in localStorage (never sent to server).
 */

const STORAGE_KEY = 'arctic_chat_passphrase';
const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

let cachedKey: CryptoKey | null = null;
let cachedPassphrase: string | null = null;

async function deriveKey(passphrase: string): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    ENCODER.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const salt = ENCODER.encode('arctic-chat-v2-salt');

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function getKey(passphrase: string): Promise<CryptoKey> {
  if (cachedKey && cachedPassphrase === passphrase) return cachedKey;
  cachedKey = await deriveKey(passphrase);
  cachedPassphrase = passphrase;
  return cachedKey;
}

export function getPassphrase(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(STORAGE_KEY);
}

export function setPassphrase(passphrase: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, passphrase);
  cachedKey = null;
  cachedPassphrase = null;
}

export function clearPassphrase(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
  cachedKey = null;
  cachedPassphrase = null;
}

export function hasPassphrase(): boolean {
  return Boolean(getPassphrase());
}

export async function encryptMessage(plaintext: string): Promise<string> {
  const passphrase = getPassphrase();
  if (!passphrase) return plaintext;

  const key = await getKey(passphrase);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = ENCODER.encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );

  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(ciphertext), iv.length);

  let binary = '';
  for (let i = 0; i < combined.length; i++) {
    binary += String.fromCharCode(combined[i]);
  }
  return 'enc:' + btoa(binary);
}

export async function decryptMessage(payload: string): Promise<string> {
  if (!payload.startsWith('enc:')) return payload;

  const passphrase = getPassphrase();
  if (!passphrase) return '[Encrypted — set passphrase in Settings]';

  try {
    const key = await getKey(passphrase);
    const data = Uint8Array.from(atob(payload.slice(4)), (c) => c.charCodeAt(0));
    const iv = data.slice(0, 12);
    const ciphertext = data.slice(12);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );

    return DECODER.decode(decrypted);
  } catch {
    return '[Decryption Failed]';
  }
}
