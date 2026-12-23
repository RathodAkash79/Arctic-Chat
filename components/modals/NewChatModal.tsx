'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { X, Search } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { useE2EEContext } from '@/components/providers/E2EEProvider';
import { useChats } from '@/hooks/useChats';
import type { User } from '@/types';

export function NewChatModal({ currentUser }: { currentUser: User | null }) {
  const router = useRouter();
  const supabase = createClient();
  const isOpen = useUIStore((s) => s.isNewChatOpen);
  const setOpen = useUIStore((s) => s.setNewChatOpen);
  const { identity } = useE2EEContext();
  const { createDM } = useChats(currentUser?.id, { identity });

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    setLoading(true);
    setError('');
    supabase
      .from('users')
      .select('*')
      .neq('id', currentUser.id)
      .eq('status', 'active')
      .order('display_name')
      .then(({ data, error: fetchErr }) => {
        if (fetchErr) {
          setError(fetchErr.message);
        } else {
          setUsers((data || []) as User[]);
        }
        setLoading(false);
      });
  }, [isOpen, currentUser, supabase]);

  if (!isOpen) return null;

  const filtered = users.filter((u) => {
    const q = query.toLowerCase();
    return (
      u.display_name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q)
    );
  });

  const handleSelect = async (u: User) => {
    setError('');
    try {
      const chatId = await createDM.mutateAsync(u);
      setOpen(false);
      router.push(`/${chatId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start DM.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">New Direct Message</h3>
          <button onClick={() => setOpen(false)} className="text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        <div className="mb-3 flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2">
          <Search size={15} className="text-[var(--text-muted)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search teammate..."
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <div className="max-h-72 space-y-1 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">Loading teammates...</p>
          ) : filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">No teammates found.</p>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                disabled={createDM.isPending}
                onClick={() => handleSelect(u)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-tertiary)] disabled:opacity-50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/20 text-xs font-bold text-[var(--accent)]">
                    {u.display_name[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{u.display_name}</p>
                    <p className="truncate text-xs text-[var(--text-muted)]">{u.email}</p>
                  </div>
                </div>
                <span className="shrink-0 text-[10px] font-medium text-[var(--text-muted)]">
                  {u.public_key ? '🔒 E2EE' : 'No PIN yet'}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
