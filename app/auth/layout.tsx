import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-primary)] px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 shadow-xl sm:p-8">
        <div className="mb-6 flex items-center gap-3">
          <img src="/icon.svg" alt="Arctic Chat" className="h-9 w-9" />
          <div>
            <h1 className="text-lg font-bold tracking-tight">Arctic Chat</h1>
            <p className="text-xs text-[var(--text-muted)]">Secure team communication</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
