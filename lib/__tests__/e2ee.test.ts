import { describe, it, expect } from 'vitest';
import {
  generateIdentityKeyPair,
  importPublicKey,
  importPrivateKey,
  encryptPrivateKeyWithPin,
  decryptPrivateKeyWithPin,
  generateRawChatKey,
  importChatAesKey,
  wrapChatKeyForUser,
  unwrapChatKey,
  encryptChatMessage,
  decryptChatMessage,
  fingerprintPublicKey,
} from '../e2ee';

describe('E2EE crypto engine', () => {
  it('backs up and restores private key using user PIN', async () => {
    const identity = await generateIdentityKeyPair();
    const { encryptedPrivateKey, keySaltB64 } = await encryptPrivateKeyWithPin(
      identity.privateKeyPkcs8,
      '123456'
    );

    expect(encryptedPrivateKey.startsWith('pk1:')).toBe(true);

    const restored = await decryptPrivateKeyWithPin(
      encryptedPrivateKey,
      keySaltB64,
      '123456'
    );
    expect(restored).toEqual(identity.privateKeyPkcs8);

    await expect(
      decryptPrivateKeyWithPin(encryptedPrivateKey, keySaltB64, 'wrong-pin')
    ).rejects.toThrow('Incorrect encryption PIN');
  });

  it('wraps/unwraps per-chat room key for DM & Group participants and isolates chatIds', async () => {
    const alice = await generateIdentityKeyPair();
    const bob = await generateIdentityKeyPair();
    const eve = await generateIdentityKeyPair();

    const chatId = '11111111-1111-4111-8111-111111111111';
    const rawChatKey = generateRawChatKey();

    const wrappedForAlice = await wrapChatKeyForUser(
      rawChatKey,
      alice.publicKeyB64,
      chatId,
      'alice-id'
    );
    const wrappedForBob = await wrapChatKeyForUser(
      rawChatKey,
      bob.publicKeyB64,
      chatId,
      'bob-id'
    );

    const alicePriv = await importPrivateKey(alice.privateKeyPkcs8);
    const bobPriv = await importPrivateKey(bob.privateKeyPkcs8);
    const evePriv = await importPrivateKey(eve.privateKeyPkcs8);

    const unwrappedAlice = await unwrapChatKey(wrappedForAlice, alicePriv, chatId, 'alice-id');
    const unwrappedBob = await unwrapChatKey(wrappedForBob, bobPriv, chatId, 'bob-id');
    expect(unwrappedAlice).toEqual(rawChatKey);
    expect(unwrappedBob).toEqual(rawChatKey);

    // Eve cannot unwrap Bob's wrapped key
    await expect(
      unwrapChatKey(wrappedForBob, evePriv, chatId, 'bob-id')
    ).rejects.toThrow();

    // Message encrypted by Alice decrypts for Bob
    const aliceAes = await importChatAesKey(unwrappedAlice);
    const bobAes = await importChatAesKey(unwrappedBob);

    const ciphertext = await encryptChatMessage('Top secret Arctic Chat message', aliceAes, chatId, 1);
    expect(ciphertext.startsWith('e2ee:v1:1:')).toBe(true);

    const decrypted = await decryptChatMessage(ciphertext, async () => bobAes, chatId);
    expect(decrypted).toEqual({
      text: 'Top secret Arctic Chat message',
      encrypted: true,
    });

    // Cross-chat replay fails due to AAD bound to chatId
    const crossChat = await decryptChatMessage(
      ciphertext,
      async () => bobAes,
      '22222222-2222-4222-8222-222222222222'
    );
    expect(crossChat.failed).toBe(true);
  });

  it('produces consistent public key fingerprints', async () => {
    const id = await generateIdentityKeyPair();
    await importPublicKey(id.publicKeyB64);
    const fp1 = await fingerprintPublicKey(id.publicKeyB64);
    const fp2 = await fingerprintPublicKey(id.publicKeyB64);
    expect(fp1).toBe(fp2);
    expect(fp1).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });
});
