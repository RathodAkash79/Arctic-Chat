'use client';

import { useState, useEffect } from 'react';
import { X, Lock } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { useE2EEContext } from '@/components/providers/E2EEProvider';
import type { Theme, User } from '@/types';

interface SettingsModalProps {
  currentUser: User | null;
  onProfileUpdated: () => void;
}

export function SettingsModal({ currentUser, onProfileUpdated }: SettingsModalProps) {
  const supabase = createClient();
  const isOpen = useUIStore((s) => s.isSettingsOpen);
  const setOpen = useUIStore((s) => s.setSettingsOpen);
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const { fingerprint, changePin, lockDevice } = useE2EEContext();

  const [displayName, setDisplayName] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [feedback, setFeedback] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (currentUser) setDisplayName(currentUser.display_name);
    setCurrentPin('');
    setNewPin('');
    setStatusMsg('');
    setErrorMsg('');
  }, [currentUser, isOpen]);

  if (!isOpen || !currentUser) return null;

  const saveProfile = async () => {
    if (!displayName.trim()) return;
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    const { error } = await supabase
      .from('users')
      .update({ display_name: displayName.trim() })
      .eq('id', currentUser.id);
    setSaving(false);
    if (error) {
      setErrorMsg(error.message);
    } else {
      onProfileUpdated();
      setStatusMsg('Profile saved.');
    }
  };

  const sendPasswordReset = async () => {
    setErrorMsg('');
    setStatusMsg('');
    const { error } = await supabase.auth.resetPasswordForEmail(currentUser.email, {
      redirectTo: `${window.location.origin}/auth/reset-password`,
    });
    if (error) {
      setErrorMsg(error.message);
    } else {
      setStatusMsg('Password reset link sent to your email.');
    }
  };

  const handleChangePin = async () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await changePin(currentPin, newPin);
      setCurrentPin('');
      setNewPin('');
      setStatusMsg('Encryption PIN updated without losing existing chat keys.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to change PIN.');
    }
  };

  const handleLock = async () => {
    await lockDevice();
    setOpen(false);
  };

  const sendFeedback = async () => {
    if (!feedback.trim()) return;
    setErrorMsg('');
    setStatusMsg('');
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: feedback.trim() }),
    });
    const data = await res.json();
    if (res.ok) {
      setFeedback('');
      setStatusMsg('Feedback sent. Thank you!');
    } else {
      setErrorMsg(data.error || 'Failed to submit feedback.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-md space-y-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-5 shadow-2xl max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Settings</h3>
          <button onClick={() => setOpen(false)} className="text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        {statusMsg && (
          <div className="rounded-lg bg-[var(--accent)]/15 px-3 py-2 text-xs text-[var(--accent)]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}

        {/* Profile */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-[var(--text-muted)]">
            Display Name
          </label>
          <div className="flex gap-2">
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
            />
            <button
              onClick={saveProfile}
              disabled={saving}
              className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        {/* Security */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-[var(--text-muted)]">
            Account Security
          </label>
          <button
            onClick={sendPasswordReset}
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] py-2 text-xs font-semibold hover:border-[var(--accent)]"
          >
            Send Password Reset Email
          </button>
        </div>

        {/* Theme */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-[var(--text-muted)]">
            Theme
          </label>
          <div className="flex gap-2">
            {(['dark', 'light', 'system'] as Theme[]).map((t) => (
              <button
                key={t}
                onClick={() => setTheme(t)}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium capitalize ${
                  theme === t
                    ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-tertiary)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* End-to-End Encryption */}
        <div className="space-y-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold uppercase text-emerald-400">
              <Lock size={12} />
              End-to-End Encryption
            </span>
            {fingerprint && (
              <span className="font-mono text-[10px] text-[var(--text-muted)]">
                {fingerprint}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              placeholder="Current PIN"
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2.5 py-1.5 text-xs outline-none"
            />
            <input
              type="password"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="New PIN (6+ chars)"
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2.5 py-1.5 text-xs outline-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleChangePin}
              disabled={!currentPin || newPin.trim().length < 6}
              className="flex-1 rounded-lg bg-[var(--bg-tertiary)] py-1.5 text-xs font-semibold hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
            >
              Change PIN
            </button>
            <button
              onClick={handleLock}
              className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-amber-400"
            >
              Lock Device
            </button>
          </div>
        </div>

        {/* Feedback */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-[var(--text-muted)]">
            Send Feedback
          </label>
          <textarea
            rows={2}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Report a bug or suggest a feature..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
          />
          <button
            onClick={sendFeedback}
            className="w-full rounded-lg bg-[var(--bg-tertiary)] py-2 text-xs font-semibold hover:bg-[var(--accent)] hover:text-white"
          >
            Submit Feedback
          </button>
        </div>
      </div>
    </div>
  );
}
