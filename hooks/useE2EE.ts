'use client';

import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import {
  generateIdentityKeyPair,
  encryptPrivateKeyWithPin,
  decryptPrivateKeyWithPin,
  importPrivateKey,
  fingerprintPublicKey,
} from '@/lib/e2ee';
import {
  loadDeviceIdentityKey,
  saveDeviceIdentityKey,
  clearDeviceIdentityKey,
  type StoredIdentity,
} from '@/lib/e2eeStorage';
import type { User } from '@/types';

export type E2EEStatus = 'loading' | 'needs_setup' | 'needs_unlock' | 'unlocked';

export function useE2EE(
  currentUser: User | null,
  onUserUpdated: () => Promise<unknown>
) {
  const supabase = createClient();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<E2EEStatus>('loading');
  const [identity, setIdentity] = useState<StoredIdentity | null>(null);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [error, setError] = useState<string>('');

  const refreshState = useCallback(async () => {
    if (!currentUser) {
      setStatus('loading');
      setIdentity(null);
      setFingerprint(null);
      return;
    }

    setError('');
    try {
      const { data: backup, error: backupErr } = await supabase
        .from('user_key_backups')
        .select('encrypted_private_key, key_salt')
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (backupErr) {
        setError(backupErr.message);
        setStatus('needs_unlock');
        return;
      }

      if (!currentUser.public_key || !backup) {
        setIdentity(null);
        setFingerprint(null);
        setStatus('needs_setup');
        return;
      }

      const local = await loadDeviceIdentityKey(currentUser.id, currentUser.public_key);
      if (local) {
        setIdentity(local);
        setFingerprint(await fingerprintPublicKey(local.publicKeyB64));
        setStatus('unlocked');
      } else {
        setIdentity(null);
        setFingerprint(await fingerprintPublicKey(currentUser.public_key));
        setStatus('needs_unlock');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize encryption.');
    }
  }, [currentUser, supabase]);

  useEffect(() => {
    refreshState();
  }, [refreshState]);

  const setupPin = useCallback(
    async (pin: string) => {
      if (!currentUser) throw new Error('Not signed in');
      if (pin.trim().length < 6) {
        throw new Error('Encryption PIN must be at least 6 characters.');
      }

      const generated = await generateIdentityKeyPair();
      const { encryptedPrivateKey, keySaltB64 } = await encryptPrivateKeyWithPin(
        generated.privateKeyPkcs8,
        pin
      );

      const { error: backupErr } = await supabase
        .from('user_key_backups')
        .upsert({
          user_id: currentUser.id,
          encrypted_private_key: encryptedPrivateKey,
          key_salt: keySaltB64,
          updated_at: new Date().toISOString(),
        });

      if (backupErr) throw new Error(backupErr.message);

      const { error: userErr } = await supabase
        .from('users')
        .update({ public_key: generated.publicKeyB64 })
        .eq('id', currentUser.id);

      if (userErr) throw new Error(userErr.message);

      const nonExtractablePriv = await importPrivateKey(generated.privateKeyPkcs8, false);
      const stored: StoredIdentity = {
        userId: currentUser.id,
        publicKeyB64: generated.publicKeyB64,
        privateKey: nonExtractablePriv,
      };

      await saveDeviceIdentityKey(stored);
      setIdentity(stored);
      setFingerprint(await fingerprintPublicKey(generated.publicKeyB64));
      setStatus('unlocked');

      await onUserUpdated();
      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    },
    [currentUser, onUserUpdated, queryClient, supabase]
  );

  const unlockWithPin = useCallback(
    async (pin: string) => {
      if (!currentUser || !currentUser.public_key) {
        throw new Error('Encryption setup is incomplete.');
      }

      const { data: backup, error: backupErr } = await supabase
        .from('user_key_backups')
        .select('encrypted_private_key, key_salt')
        .eq('user_id', currentUser.id)
        .single();

      if (backupErr || !backup) {
        throw new Error('Key backup not found.');
      }

      const pkcs8 = await decryptPrivateKeyWithPin(
        backup.encrypted_private_key,
        backup.key_salt,
        pin
      );

      const nonExtractablePriv = await importPrivateKey(pkcs8, false);
      const stored: StoredIdentity = {
        userId: currentUser.id,
        publicKeyB64: currentUser.public_key,
        privateKey: nonExtractablePriv,
      };

      await saveDeviceIdentityKey(stored);
      setIdentity(stored);
      setFingerprint(await fingerprintPublicKey(currentUser.public_key));
      setStatus('unlocked');

      queryClient.invalidateQueries({ queryKey: ['chats'] });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    },
    [currentUser, queryClient, supabase]
  );

  const changePin = useCallback(
    async (currentPin: string, newPin: string) => {
      if (!currentUser) throw new Error('Not signed in');
      if (newPin.trim().length < 6) {
        throw new Error('New PIN must be at least 6 characters.');
      }

      const { data: backup, error: backupErr } = await supabase
        .from('user_key_backups')
        .select('encrypted_private_key, key_salt')
        .eq('user_id', currentUser.id)
        .single();

      if (backupErr || !backup) throw new Error('Key backup not found.');

      const pkcs8 = await decryptPrivateKeyWithPin(
        backup.encrypted_private_key,
        backup.key_salt,
        currentPin
      );

      const { encryptedPrivateKey, keySaltB64 } = await encryptPrivateKeyWithPin(
        pkcs8,
        newPin
      );

      const { error: updateErr } = await supabase
        .from('user_key_backups')
        .update({
          encrypted_private_key: encryptedPrivateKey,
          key_salt: keySaltB64,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', currentUser.id);

      if (updateErr) throw new Error(updateErr.message);
    },
    [currentUser, supabase]
  );

  const resetKeysWithNewPin = useCallback(
    async (newPin: string) => {
      if (!currentUser) throw new Error('Not signed in');
      await clearDeviceIdentityKey(currentUser.id);
      await supabase.rpc('reset_my_participant_keys');
      await setupPin(newPin);
    },
    [currentUser, setupPin, supabase]
  );

  const lockDevice = useCallback(async () => {
    if (!currentUser) return;
    await clearDeviceIdentityKey(currentUser.id);
    setIdentity(null);
    setStatus('needs_unlock');
    queryClient.invalidateQueries({ queryKey: ['chats'] });
    queryClient.invalidateQueries({ queryKey: ['messages'] });
  }, [currentUser, queryClient]);

  return {
    status,
    identity,
    fingerprint,
    error,
    setupPin,
    unlockWithPin,
    changePin,
    resetKeysWithNewPin,
    lockDevice,
    refreshState,
  };
}
