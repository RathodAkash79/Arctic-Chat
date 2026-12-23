'use client';

import { useState, type FormEvent } from 'react';
import { Lock, KeyRound, ShieldAlert, LogOut } from 'lucide-react';
import { useE2EEContext } from '@/components/providers/E2EEProvider';

export function E2EEGateModal({ onSignOut }: { onSignOut: () => void }) {
  const {
    status,
    fingerprint,
    error: initError,
    setupPin,
    unlockWithPin,
    resetKeysWithNewPin,
  } = useE2EEContext();

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  if (status !== 'needs_setup' && status !== 'needs_unlock') {
    return null;
  }

  const isSetup = status === 'needs_setup' || resetMode;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');

    if (pin.trim().length < 6) {
      setErr('PIN must be at least 6 characters.');
      return;
    }

    if (isSetup && pin !== confirmPin) {
      setErr('PINs do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (resetMode) {
        await resetKeysWithNewPin(pin);
        setResetMode(false);
      } else if (status === 'needs_setup') {
        await setupPin(pin);
      } else {
        await unlockWithPin(pin);
      }
      setPin('');
      setConfirmPin('');
    } catch (e2eeErr) {
      setErr(e2eeErr instanceof Error ? e2eeErr.message : 'Operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)]">
            {isSetup ? <KeyRound size={20} /> : <Lock size={20} />}
          </div>
          <div>
            <h2 className="text-base font-semibold">
              {resetMode
                ? 'Reset Encryption Keys'
                : status === 'needs_setup'
                  ? 'Set Up End-to-End Encryption'
                  : 'Unlock Your Encrypted Chats'}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {resetMode
                ? 'Creates a new keypair protected by a new PIN.'
                : status === 'needs_setup'
                  ? 'Only senders and receivers can read messages.'
                  : 'Enter your personal Encryption PIN for this device.'}
            </p>
          </div>
        </div>

        {fingerprint && !isSetup && (
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
            Key ID: <span className="font-mono font-semibold text-[var(--text-primary)]">{fingerprint}</span>
          </div>
        )}

        {(err || initError) && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {err || initError}
          </div>
        )}

        {isSetup && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-300">
            <ShieldAlert size={15} className="mt-0.5 shrink-0" />
            <span>
              {resetMode
                ? 'Older messages encrypted with your previous key cannot be decrypted after reset. Teammates will re-share active room keys automatically.'
                : 'Remember this PIN! It backs up your private key so you can unlock chats on a new phone. Admins and servers never see it.'}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              {isSetup ? 'New Encryption PIN (min 6 chars)' : 'Encryption PIN'}
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>

          {isSetup && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Confirm Encryption PIN
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="••••••"
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {submitting
              ? 'Processing...'
              : resetMode
                ? 'Reset Keys & Save PIN'
                : status === 'needs_setup'
                  ? 'Enable E2EE & Continue'
                  : 'Unlock Chats'}
          </button>
        </form>

        <div className="flex items-center justify-between pt-1 text-xs">
          {status === 'needs_unlock' ? (
            <button
              type="button"
              onClick={() => {
                setResetMode(!resetMode);
                setErr('');
                setPin('');
                setConfirmPin('');
              }}
              className="text-[var(--text-muted)] hover:text-amber-400"
            >
              {resetMode ? 'Back to PIN unlock' : 'Forgot PIN? Reset keys'}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-1 text-[var(--text-muted)] hover:text-red-400"
          >
            <LogOut size={12} />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
