'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { X, Check } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { useE2EEContext } from '@/components/providers/E2EEProvider';
import { useChats } from '@/hooks/useChats';
import type { User } from '@/types';

export function CreateGroupModal({ currentUser }: { currentUser: User | null }) {
  const router = useRouter();
  const supabase = createClient();
  const isOpen = useUIStore((s) => s.isNewGroupOpen);
  const setOpen = useUIStore((s) => s.setNewGroupOpen);
  const { identity } = useE2EEContext();
  const { createGroup } = useChats(currentUser?.id, { identity });

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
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

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedIds.length === 0) return;
    setError('');

    try {
      const chatId = await createGroup.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        memberIds: selectedIds,
      });
      setName('');
      setDescription('');
      setSelectedIds([]);
      setOpen(false);
      router.push(`/${chatId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={() => setOpen(false)}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Create Group</h3>
          <button type="button" onClick={() => setOpen(false)} className="text-[var(--text-muted)]">
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Group name"
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
        />

        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
        />

        <div className="max-h-48 space-y-1 overflow-y-auto">
          {loading ? (
            <p className="py-4 text-center text-xs text-[var(--text-muted)]">Loading teammates...</p>
          ) : users.length === 0 ? (
            <p className="py-4 text-center text-xs text-[var(--text-muted)]">No other active users yet.</p>
          ) : (
            users.map((u) => {
              const active = selectedIds.includes(u.id);
              return (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => toggle(u.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm ${
                    active ? 'bg-[var(--accent)]/15' : 'hover:bg-[var(--bg-tertiary)]'
                  }`}
                >
                  <span className="truncate">{u.display_name}</span>
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {u.public_key ? '🔒 E2EE' : 'No PIN yet'}
                    </span>
                    {active && <Check size={15} className="text-[var(--accent)]" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <button
          type="submit"
          disabled={!name.trim() || selectedIds.length === 0 || createGroup.isPending}
          className="w-full rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white disabled:opacity-40"
        >
          {createGroup.isPending ? 'Creating...' : `Create (${selectedIds.length} selected)`}
        </button>
      </form>
    </div>
  );
}
