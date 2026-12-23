'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, UserPlus, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import {
  ROLE_WEIGHTS,
  type FeedbackEntry,
  type User,
  type UserRole,
  type UserStatus,
  type WhitelistEntry,
} from '@/types';

export default function AdminPage() {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const [newEmail, setNewEmail] = useState('');
  const [msg, setMsg] = useState('');

  const usersQuery = useQuery<User[]>({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const { data, error } = await supabase.from('users').select('*').order('created_at');
      if (error) throw error;
      return (data || []) as User[];
    },
  });

  const whitelistQuery = useQuery<WhitelistEntry[]>({
    queryKey: ['admin-whitelist'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('whitelist')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as WhitelistEntry[];
    },
  });

  const feedbackQuery = useQuery<FeedbackEntry[]>({
    queryKey: ['admin-feedback'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('feedback')
        .select('*, user:users(id, display_name, email)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as FeedbackEntry[];
    },
  });

  const addWhitelist = useMutation({
    mutationFn: async (email: string) => {
      const res = await fetch('/api/auth/whitelist-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add');
    },
    onSuccess: () => {
      setNewEmail('');
      setMsg('Email whitelisted.');
      queryClient.invalidateQueries({ queryKey: ['admin-whitelist'] });
    },
    onError: (e: Error) => setMsg(e.message),
  });

  const removeWhitelist = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('whitelist').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-whitelist'] }),
    onError: (e: Error) => setMsg(e.message),
  });

  const updateUser = useMutation({
    mutationFn: async ({
      id,
      role,
      status,
    }: {
      id: string;
      role?: UserRole;
      status?: UserStatus;
    }) => {
      const patch: Record<string, unknown> = {};
      if (role) {
        patch.role = role;
        patch.role_weight = ROLE_WEIGHTS[role];
      }
      if (status) patch.status = status;

      const { error } = await supabase.from('users').update(patch).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
    onError: (e: Error) => setMsg(e.message),
  });

  const handleWhitelistSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    addWhitelist.mutate(newEmail.trim());
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg-primary)]">
      <header className="shrink-0 flex items-center gap-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" className="rounded-lg p-1.5 hover:bg-[var(--bg-tertiary)]">
          <ArrowLeft size={18} />
        </Link>
        <h1 className="text-base font-semibold">Admin Control Panel</h1>
      </header>

      <div className="mx-auto w-full max-w-5xl flex-1 overflow-y-auto p-4 space-y-6">
        {msg && (
          <div className="rounded-xl bg-[var(--accent)]/15 px-4 py-2 text-xs text-[var(--accent)]">
            {msg}
          </div>
        )}

        {/* Whitelist */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 space-y-3">
          <h2 className="text-sm font-semibold">Email Whitelist</h2>
          <form onSubmit={handleWhitelistSubmit} className="flex gap-2">
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="teammate@arcticnodes.io"
              className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
            >
              <UserPlus size={14} />
              Authorize
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            {(whitelistQuery.data || []).map((w) => (
              <span
                key={w.id}
                className="flex items-center gap-2 rounded-full bg-[var(--bg-tertiary)] px-3 py-1 text-xs"
              >
                {w.email}
                <button
                  onClick={() => removeWhitelist.mutate(w.id)}
                  className="text-[var(--text-muted)] hover:text-red-400"
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
          </div>
        </section>

        {/* Users */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 space-y-3">
          <h2 className="text-sm font-semibold">Team Members ({usersQuery.data?.length || 0})</h2>
          <div className="space-y-2">
            {(usersQuery.data || []).map((u) => (
              <div
                key={u.id}
                className="flex flex-col justify-between gap-2 rounded-xl bg-[var(--bg-tertiary)] px-3 py-2.5 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{u.display_name}</p>
                  <p className="truncate text-xs text-[var(--text-muted)]">{u.email}</p>
                </div>
                <div className="flex gap-2">
                  <select
                    value={u.role}
                    onChange={(e) =>
                      updateUser.mutate({ id: u.id, role: e.target.value as UserRole })
                    }
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2.5 py-1 text-xs"
                  >
                    {Object.keys(ROLE_WEIGHTS).map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <select
                    value={u.status}
                    onChange={(e) =>
                      updateUser.mutate({ id: u.id, status: e.target.value as UserStatus })
                    }
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2.5 py-1 text-xs"
                  >
                    <option value="active">active</option>
                    <option value="timeout">timeout</option>
                    <option value="banned">banned</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Feedback */}
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 space-y-3">
          <h2 className="text-sm font-semibold">Feedback ({feedbackQuery.data?.length || 0})</h2>
          <div className="space-y-2">
            {(feedbackQuery.data || []).map((f) => (
              <div
                key={f.id}
                className="rounded-xl bg-[var(--bg-tertiary)] p-3 text-xs space-y-1"
              >
                <p className="font-semibold text-[var(--accent)]">
                  {f.user?.display_name || f.user?.email || f.user_id}
                </p>
                <p className="text-[var(--text-primary)]">{f.message}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
