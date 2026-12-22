'use client';

import { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { getPassphrase, setPassphrase, clearPassphrase } from '@/lib/crypto';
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

  const [displayName, setDisplayName] = useState('');
  const [passphraseInput, setPassphraseInput] = useState('');
  const [feedback, setFeedback] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    if (currentUser) setDisplayName(currentUser.display_name);
    setPassphraseInput(getPassphrase() || '');
  }, [currentUser, isOpen]);

  if (!isOpen || !currentUser) return null;

  const saveProfile = async () => {
    if (!displayName.trim()) return;
    const { error } = await supabase
      .from('users')
      .update({ display_name: displayName.trim() })
      .eq('id', currentUser.id);
    if (!error) {
      onProfileUpdated();
      setStatusMsg('Profile saved.');
    }
  };

  const saveEncryption = () => {
    if (passphraseInput.trim()) {
      setPassphrase(passphraseInput.trim());
      setStatusMsg('Encryption passphrase updated.');
    } else {
      clearPassphrase();
      setStatusMsg('Encryption passphrase cleared.');
    }
  };

  const sendFeedback = async () => {
    if (!feedback.trim()) return;
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: feedback.trim() }),
    });
    if (res.ok) {
      setFeedback('');
      setStatusMsg('Feedback sent. Thank you!');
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
              className="rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-white"
            >
              Save
            </button>
          </div>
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

        {/* Encryption */}
        <div className="space-y-2">
          <label className="text-xs font-semibold uppercase text-[var(--text-muted)]">
            Encryption Passphrase (Optional)
          </label>
          <div className="flex gap-2">
            <input
              type="password"
              value={passphraseInput}
              onChange={(e) => setPassphraseInput(e.target.value)}
              placeholder="Shared team passphrase"
              className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
            />
            <button
              onClick={saveEncryption}
              className="rounded-lg bg-[var(--bg-tertiary)] px-3 py-2 text-xs font-semibold hover:bg-[var(--accent)] hover:text-white"
            >
              Apply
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
