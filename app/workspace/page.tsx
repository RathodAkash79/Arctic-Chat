'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { Task, TaskStatus } from '@/types';

const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'in_review', label: 'In Review' },
  { value: 'completed', label: 'Completed' },
];

export default function WorkspacePage() {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const { currentUser } = useCurrentUser();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetWeight, setTargetWeight] = useState(20);

  const tasksQuery = useQuery<Task[]>({
    queryKey: ['tasks'],
    enabled: Boolean(currentUser),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('*, assigner:users!assigned_by(id, display_name)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as Task[];
    },
  });

  const createTask = useMutation({
    mutationFn: async () => {
      if (!currentUser || !title.trim()) return;
      const { error } = await supabase.from('tasks').insert({
        title: title.trim(),
        description: description.trim() || null,
        assigned_by: currentUser.id,
        target_role_weight: targetWeight,
        status: 'pending',
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setTitle('');
      setDescription('');
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: TaskStatus }) => {
      const { error } = await supabase
        .from('tasks')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  });

  const deleteTask = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('tasks').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tasks'] }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createTask.mutate();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--bg-primary)]">
      <header className="shrink-0 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <Link href="/" className="rounded-lg p-1.5 hover:bg-[var(--bg-tertiary)]">
            <ArrowLeft size={18} />
          </Link>
          <h1 className="text-base font-semibold">Workspace Task Board</h1>
        </div>
      </header>

      <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto p-4 space-y-6">
        {(tasksQuery.error || createTask.error || updateStatus.error || deleteTask.error) && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-400">
            {((tasksQuery.error || createTask.error || updateStatus.error || deleteTask.error) as Error).message}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New task title..."
              className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
            />
            <select
              value={targetWeight}
              onChange={(e) => setTargetWeight(Number(e.target.value))}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-sm outline-none"
            >
              <option value={20}>Trial Staff+</option>
              <option value={50}>Staff+</option>
              <option value={80}>Developer+</option>
              <option value={100}>Management+</option>
            </select>
            <button
              type="submit"
              disabled={createTask.isPending}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus size={16} />
              Add Task
            </button>
          </div>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-xs outline-none"
          />
        </form>

        <div className="space-y-3">
          {(tasksQuery.data || []).map((task) => {
            const canDelete =
              currentUser &&
              (task.assigned_by === currentUser.id || currentUser.role_weight >= 80);

            return (
              <div
                key={task.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold">{task.title}</h3>
                  {task.description && (
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {task.description}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    By {task.assigner?.display_name || 'Staff'} • Weight ≥ {task.target_role_weight}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={task.status}
                    onChange={(e) =>
                      updateStatus.mutate({ id: task.id, status: e.target.value as TaskStatus })
                    }
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-2.5 py-1.5 text-xs outline-none"
                  >
                    {STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  {canDelete && (
                    <button
                      onClick={() => deleteTask.mutate(task.id)}
                      className="rounded-lg p-2 text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)] hover:text-red-400"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
