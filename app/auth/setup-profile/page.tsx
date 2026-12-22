'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function SetupProfilePage() {
  const router = useRouter();
  const supabase = createClient();
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setError('');
    setLoading(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user?.email) {
        router.push('/auth/login');
        return;
      }

      const { error: insertErr } = await supabase.from('users').upsert({
        id: user.id,
        email: user.email.toLowerCase(),
        display_name: displayName.trim(),
        pfp_url: '',
        role: 'staff',
        role_weight: 50,
        status: 'active',
      });

      if (insertErr) {
        setError(insertErr.message);
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Failed to save profile.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h2 className="text-xl font-semibold">Complete your profile</h2>
      <p className="text-xs text-[var(--text-secondary)]">
        Choose how your teammates will see you.
      </p>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
          Display Name
        </label>
        <input
          type="text"
          required
          minLength={2}
          maxLength={40}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="e.g. Akash"
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {loading ? 'Saving...' : 'Continue to Arctic Chat'}
      </button>
    </form>
  );
}
