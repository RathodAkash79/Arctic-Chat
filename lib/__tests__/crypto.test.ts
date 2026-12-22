import { describe, it, expect, beforeEach } from 'vitest';
import {
  encryptMessage,
  decryptMessage,
  setPassphrase,
  clearPassphrase,
} from '../crypto';

describe('crypto helpers', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', { value: {}, writable: true });
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
      writable: true,
    });
    clearPassphrase();
  });

  it('returns plaintext when no passphrase is set', async () => {
    const msg = 'hello arctic';
    expect(await encryptMessage(msg)).toBe(msg);
    expect(await decryptMessage(msg)).toBe(msg);
  });

  it('encrypts and decrypts roundtrip with passphrase', async () => {
    setPassphrase('super-secret-passphrase');
    const cipher = await encryptMessage('secret payload');
    expect(cipher.startsWith('enc:')).toBe(true);
    expect(await decryptMessage(cipher)).toBe('secret payload');
  });
});
