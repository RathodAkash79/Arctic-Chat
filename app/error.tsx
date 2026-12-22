'use client';

import { useEffect, useState } from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    console.error('[App Error]', error);
  }, [error]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/auth/login');
    }
  };

  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-primary)] p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-500/30 bg-[var(--bg-secondary)] p-6 text-center shadow-xl">
        <h2 className="text-lg font-semibold text-red-400">Something went wrong</h2>
        <p className="break-words rounded-lg bg-[var(--bg-tertiary)] p-3 text-left font-mono text-xs text-[var(--text-secondary)]">
          {error.message || 'An unexpected error occurred.'}
          {error.digest ? `\n\nDigest: ${error.digest}` : ''}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <button
            onClick={() => reset()}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
          >
            Try again
          </button>
          <button
            onClick={() => window.location.assign('/')}
            className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
          >
            Reload home
          </button>
          <button
            onClick={handleSignOut}
            disabled={signingOut}
            className="rounded-lg border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-400 disabled:opacity-50"
          >
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );
}
