/**
 * ARCTIC CHAT v2 — End-to-End Encryption (E2EE) Engine
 *
 * Cryptography:
 * - Identity Keypair: ECDH P-256 (per user)
 * - Key Backup Protection: PBKDF2-SHA256 (310,000 iterations) + AES-256-GCM
 * - Per-Chat Room Key: Random 256-bit AES-GCM key (for both DMs and Groups)
 * - Room Key Wrapping: Fresh ephemeral ECDH P-256 + HKDF-SHA256 + AES-256-GCM
 * - Message Payload: AES-256-GCM with AAD bound to chatId
 */

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();

const PBKDF2_ITERATIONS = 310_000;
const E2EE_MSG_PREFIX = 'e2ee:v1:';
const KEY_WRAP_PREFIX = 'w1:';
const PRIV_BACKUP_PREFIX = 'pk1:';

export function safeRandomUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function encodeUtf8(str: string): Uint8Array<ArrayBuffer> {
  const encoded = ENCODER.encode(str);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(buf);
  return buf;
}

export interface GeneratedIdentity {
  publicKeyB64: string;
  privateKeyPkcs8: Uint8Array<ArrayBuffer>;
}

/**
 * Generate a fresh ECDH P-256 identity keypair for a user.
 */
export async function generateIdentityKeyPair(): Promise<GeneratedIdentity> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);

  return {
    publicKeyB64: toBase64(new Uint8Array(spki)),
    privateKeyPkcs8: new Uint8Array(pkcs8.slice(0)),
  };
}

export async function importPublicKey(publicKeyB64: string): Promise<CryptoKey> {
  const spki = fromBase64(publicKeyB64);
  return crypto.subtle.importKey(
    'spki',
    spki,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

export async function importPrivateKey(
  pkcs8: Uint8Array<ArrayBuffer>,
  extractable = false
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'ECDH', namedCurve: 'P-256' },
    extractable,
    ['deriveBits']
  );
}

export async function fingerprintPublicKey(publicKeyB64: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', fromBase64(publicKeyB64));
  const bytes = new Uint8Array(digest).slice(0, 8);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

async function derivePinAesKey(
  pin: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encodeUtf8(pin),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt user's private key with their personal PIN for cross-device backup.
 */
export async function encryptPrivateKeyWithPin(
  privateKeyPkcs8: Uint8Array<ArrayBuffer>,
  pin: string
): Promise<{ encryptedPrivateKey: string; keySaltB64: string }> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const aesKey = await derivePinAesKey(pin, salt);

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encodeUtf8('arctic:e2ee:privkey:v1'),
    },
    aesKey,
    privateKeyPkcs8
  );

  return {
    encryptedPrivateKey: `${PRIV_BACKUP_PREFIX}${toBase64(iv)}:${toBase64(new Uint8Array(ciphertext))}`,
    keySaltB64: toBase64(salt),
  };
}

/**
 * Decrypt user's private key backup using their personal PIN.
 */
export async function decryptPrivateKeyWithPin(
  encryptedPrivateKey: string,
  keySaltB64: string,
  pin: string
): Promise<Uint8Array<ArrayBuffer>> {
  if (!encryptedPrivateKey.startsWith(PRIV_BACKUP_PREFIX)) {
    throw new Error('Invalid private key backup format');
  }

  const parts = encryptedPrivateKey.slice(PRIV_BACKUP_PREFIX.length).split(':');
  if (parts.length !== 2) {
    throw new Error('Corrupted private key backup');
  }

  const [ivB64, ctB64] = parts;
  const salt = fromBase64(keySaltB64);
  const iv = fromBase64(ivB64);
  const ct = fromBase64(ctB64);
  const aesKey = await derivePinAesKey(pin, salt);

  try {
    const plain = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encodeUtf8('arctic:e2ee:privkey:v1'),
      },
      aesKey,
      ct
    );
    return new Uint8Array(plain.slice(0));
  } catch {
    throw new Error('Incorrect encryption PIN');
  }
}

/**
 * Generate a fresh 256-bit room key for a DM or Group.
 */
export function generateRawChatKey(): Uint8Array<ArrayBuffer> {
  return randomBytes(32);
}

export async function importChatAesKey(
  rawKey: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    rawKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function deriveWrapKeyFromECDH(
  privateKey: CryptoKey,
  publicKey: CryptoKey,
  chatId: string,
  recipientUserId: string
): Promise<CryptoKey> {
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256
  );

  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    sharedBits,
    'HKDF',
    false,
    ['deriveKey']
  );

  const info = encodeUtf8(`arctic:wrap:v1:${chatId}:${recipientUserId}`);
  const emptySalt = new Uint8Array(new ArrayBuffer(32));

  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: emptySalt,
      info,
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Wrap a 32-byte room key for a recipient's public key using ephemeral ECDH + HKDF + AES-GCM.
 */
export async function wrapChatKeyForUser(
  rawChatKey: Uint8Array<ArrayBuffer>,
  recipientPublicKeyB64: string,
  chatId: string,
  recipientUserId: string
): Promise<string> {
  const recipientPub = await importPublicKey(recipientPublicKeyB64);
  const ephemeral = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );

  const wrapKey = await deriveWrapKeyFromECDH(
    ephemeral.privateKey,
    recipientPub,
    chatId,
    recipientUserId
  );

  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encodeUtf8(`arctic:wrap:v1:${chatId}:${recipientUserId}`),
    },
    wrapKey,
    rawChatKey
  );

  const ephPubSpki = await crypto.subtle.exportKey('spki', ephemeral.publicKey);
  return `${KEY_WRAP_PREFIX}${toBase64(new Uint8Array(ephPubSpki))}:${toBase64(iv)}:${toBase64(new Uint8Array(ct))}`;
}

/**
 * Unwrap a room key using the current user's identity private key.
 */
export async function unwrapChatKey(
  wrapped: string,
  identityPrivateKey: CryptoKey,
  chatId: string,
  recipientUserId: string
): Promise<Uint8Array<ArrayBuffer>> {
  if (!wrapped.startsWith(KEY_WRAP_PREFIX)) {
    throw new Error('Unsupported wrapped chat key format');
  }

  const parts = wrapped.slice(KEY_WRAP_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed wrapped chat key');
  }

  const [ephPubB64, ivB64, ctB64] = parts;
  const ephPub = await importPublicKey(ephPubB64);
  const wrapKey = await deriveWrapKeyFromECDH(
    identityPrivateKey,
    ephPub,
    chatId,
    recipientUserId
  );

  const plain = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: fromBase64(ivB64),
      additionalData: encodeUtf8(`arctic:wrap:v1:${chatId}:${recipientUserId}`),
    },
    wrapKey,
    fromBase64(ctB64)
  );

  return new Uint8Array(plain.slice(0));
}

export function isE2EEPayload(text: string): boolean {
  return text.startsWith(E2EE_MSG_PREFIX);
}

/**
 * Encrypt a plaintext chat message with the room's AES-256-GCM key.
 */
export async function encryptChatMessage(
  plaintext: string,
  chatKey: CryptoKey,
  chatId: string,
  keyVersion = 1
): Promise<string> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encodeUtf8(`arctic:msg:v1:${chatId}`),
    },
    chatKey,
    encodeUtf8(plaintext)
  );

  return `${E2EE_MSG_PREFIX}${keyVersion}:${toBase64(iv)}:${toBase64(new Uint8Array(ct))}`;
}

export interface DecryptResult {
  text: string;
  encrypted: boolean;
  locked?: boolean;
  failed?: boolean;
}

/**
 * Decrypt a chat message payload.
 * Supports `e2ee:v1:<version>:<iv>:<ct>`, legacy `enc:...`, and legacy plaintext.
 */
export async function decryptChatMessage(
  payload: string,
  getChatKeyForVersion: (version: number) => Promise<CryptoKey | null>,
  chatId: string,
  legacyDecrypt?: (encrypted: string) => Promise<string>
): Promise<DecryptResult> {
  if (!payload) {
    return { text: '', encrypted: false };
  }

  if (payload.startsWith(E2EE_MSG_PREFIX)) {
    const rest = payload.slice(E2EE_MSG_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 3) {
      return { text: '[Corrupted encrypted message]', encrypted: true, failed: true };
    }

    const [verStr, ivB64, ctB64] = parts;
    const version = Number(verStr);
    if (!Number.isInteger(version) || version < 1) {
      return { text: '[Invalid key version]', encrypted: true, failed: true };
    }

    const key = await getChatKeyForVersion(version);
    if (!key) {
      return {
        text: '🔒 Encrypted message (unlock PIN or wait for key share)',
        encrypted: true,
        locked: true,
      };
    }

    try {
      const plain = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: fromBase64(ivB64),
          additionalData: encodeUtf8(`arctic:msg:v1:${chatId}`),
        },
        key,
        fromBase64(ctB64)
      );
      return { text: DECODER.decode(plain), encrypted: true };
    } catch {
      return { text: '[Decryption failed]', encrypted: true, failed: true };
    }
  }

  if (payload.startsWith('enc:')) {
    return {
      text: legacyDecrypt ? await legacyDecrypt(payload) : '[Legacy encrypted message]',
      encrypted: true,
    };
  }

  return { text: payload, encrypted: false };
}
