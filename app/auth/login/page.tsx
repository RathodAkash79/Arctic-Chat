'use client';

import { useState, useEffect, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'banned') {
      supabase.auth.signOut();
      setError('Your account has been suspended.');
    }
  }, [supabase]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInErr) {
        setError(signInErr.message);
        return;
      }

      if (data.user) {
        const { data: profile, error: profileErr } = await supabase
          .from('users')
          .select('id, status')
          .eq('id', data.user.id)
          .maybeSingle();

        if (profileErr) {
          setError(profileErr.message || 'Unable to load your profile.');
          return;
        }

        if (!profile) {
          router.replace('/auth/setup-profile');
          router.refresh();
          return;
        }

        if (profile.status === 'banned') {
          await supabase.auth.signOut();
          setError('Your account has been suspended.');
          return;
        }

        window.location.assign('/');
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h2 className="text-xl font-semibold">Sign in</h2>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
          {error}
        </div>
      )}

      <div>
        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
          Email
        </label>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@arcticnodes.io"
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
        />
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
          Password
        </label>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
      >
        {loading ? 'Signing in...' : 'Sign in'}
      </button>

      <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-secondary)]">
        <Link href="/auth/forgot-password" className="hover:text-[var(--accent)]">
          Forgot password?
        </Link>
        <Link href="/auth/signup" className="hover:text-[var(--accent)]">
          Create account
        </Link>
      </div>
    </form>
  );
}
