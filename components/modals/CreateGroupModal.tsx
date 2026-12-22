'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { X, Check } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { useChats } from '@/hooks/useChats';
import type { User } from '@/types';

export function CreateGroupModal({ currentUser }: { currentUser: User | null }) {
  const router = useRouter();
  const supabase = createClient();
  const isOpen = useUIStore((s) => s.isNewGroupOpen);
  const setOpen = useUIStore((s) => s.setNewGroupOpen);
  const { createGroup } = useChats(currentUser?.id);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen || !currentUser) return;
    supabase
      .from('users')
      .select('*')
      .neq('id', currentUser.id)
      .eq('status', 'active')
      .order('display_name')
      .then(({ data }) => setUsers((data || []) as User[]));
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
          {users.map((u) => {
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
                <span>{u.display_name}</span>
                {active && <Check size={15} className="text-[var(--accent)]" />}
              </button>
            );
          })}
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
