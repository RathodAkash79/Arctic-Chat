'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { X, Users, Shield, Lock, UserPlus, UserMinus, RefreshCw, LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';
import { useGroupActions } from '@/hooks/useGroupActions';
import type { StoredIdentity } from '@/lib/e2eeStorage';
import type { ChatListItem, User } from '@/types';

interface InfoPanelProps {
  chat: ChatListItem;
  currentUser: User;
  identity: StoredIdentity | null;
}

export function InfoPanel({ chat, currentUser, identity }: InfoPanelProps) {
  const router = useRouter();
  const supabase = createClient();
  const setRightPanelOpen = useUIStore((s) => s.setRightPanelOpen);
  const onlineUserIds = useUIStore((s) => s.onlineUserIds);
  const { addMember, removeMemberAndRotate, rotateGroupKey, leaveGroup } =
    useGroupActions(currentUser, identity);

  const [showAddPicker, setShowAddPicker] = useState(false);
  const [candidates, setCandidates] = useState<User[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const me = chat.participants.find((p) => p.user_id === currentUser.id);
  const isOwner = me?.group_role === 'owner';
  const isGroupAdmin = me?.group_role === 'owner' || me?.group_role === 'admin';

  useEffect(() => {
    if (!showAddPicker || chat.type !== 'group') return;
    const memberIds = new Set(chat.participants.map((p) => p.user_id));
    supabase
      .from('users')
      .select('*')
      .eq('status', 'active')
      .order('display_name')
      .then(({ data }) => {
        const available = ((data || []) as User[]).filter((u) => !memberIds.has(u.id));
        setCandidates(available);
      });
  }, [showAddPicker, chat.type, chat.participants, supabase]);

  const title =
    chat.type === 'dm'
      ? chat.dm_user?.display_name || chat.dm_user?.email || 'Direct Message'
      : chat.name || 'Group Chat';

  const handleAdd = async (u: User) => {
    setErrMsg('');
    setStatusMsg('');
    try {
      await addMember.mutateAsync({ chat, targetUser: u });
      setStatusMsg(
        u.public_key
          ? `Added ${u.display_name} and shared encryption key.`
          : `Added ${u.display_name} (key will auto-sync when they set up their PIN).`
      );
      setShowAddPicker(false);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to add member.');
    }
  };

  const handleRemove = async (userId: string, name: string) => {
    setErrMsg('');
    setStatusMsg('');
    try {
      await removeMemberAndRotate.mutateAsync({ chat, targetUserId: userId });
      setStatusMsg(`Removed ${name} and rotated the group encryption key.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to remove member.');
    }
  };

  const handleRotate = async () => {
    setErrMsg('');
    setStatusMsg('');
    try {
      await rotateGroupKey.mutateAsync(chat);
      setStatusMsg('Group encryption key rotated.');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to rotate key.');
    }
  };

  const handleLeave = async () => {
    setErrMsg('');
    try {
      await leaveGroup.mutateAsync(chat);
      setRightPanelOpen(false);
      router.push('/');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to leave group.');
    }
  };

  return (
    <aside className="fixed inset-0 z-40 flex h-full w-full flex-col border-l border-[var(--border-color)] bg-[var(--bg-secondary)] md:static md:w-80">
      <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3">
        <span className="text-sm font-semibold">Chat Info</span>
        <button
          onClick={() => setRightPanelOpen(false)}
          className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-[var(--accent)]/20 text-xl font-bold text-[var(--accent)]">
            {title[0]?.toUpperCase() || '#'}
          </div>
          <h3 className="text-base font-semibold">{title}</h3>
          {chat.description && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">{chat.description}</p>
          )}
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400">
            <Lock size={11} />
            E2EE Active • Key v{chat.key_version || 1}
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-lg bg-[var(--accent)]/15 px-3 py-2 text-xs text-[var(--accent)]">
            {statusMsg}
          </div>
        )}
        {errMsg && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {errMsg}
          </div>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <Users size={13} />
              Participants ({chat.participants.length})
            </div>
            {chat.type === 'group' && isGroupAdmin && (
              <button
                onClick={() => setShowAddPicker(!showAddPicker)}
                className="flex items-center gap-1 rounded-lg bg-[var(--bg-tertiary)] px-2 py-1 text-[11px] font-medium text-[var(--accent)] hover:opacity-90"
              >
                <UserPlus size={12} />
                Add
              </button>
            )}
          </div>

          {showAddPicker && (
            <div className="mb-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-2">
              {candidates.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-[var(--text-muted)]">
                  No more teammates to add.
                </p>
              ) : (
                candidates.map((u) => (
                  <button
                    key={u.id}
                    disabled={addMember.isPending}
                    onClick={() => handleAdd(u)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[var(--bg-tertiary)]"
                  >
                    <span className="truncate font-medium">{u.display_name}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">
                      {u.public_key ? 'E2EE' : 'No PIN'}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          <div className="space-y-1.5">
            {chat.participants.map((p) => {
              const online = onlineUserIds.includes(p.user_id);
              const name = p.user?.display_name || p.user?.email || 'Member';
              const canRemove =
                chat.type === 'group' &&
                p.user_id !== currentUser.id &&
                p.group_role !== 'owner' &&
                (isOwner || (isGroupAdmin && p.group_role === 'member'));

              return (
                <div
                  key={p.user_id}
                  className="flex items-center justify-between rounded-lg bg-[var(--bg-tertiary)] px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        online ? 'bg-emerald-500' : 'bg-[var(--text-muted)]'
                      }`}
                    />
                    <div className="min-w-0">
                      <p className="truncate font-medium">{name}</p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {p.encrypted_chat_key ? 'Key synced' : 'Key pending'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {p.group_role !== 'member' && (
                      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[var(--accent)]">
                        <Shield size={10} />
                        {p.group_role}
                      </span>
                    )}
                    {canRemove && (
                      <button
                        onClick={() => handleRemove(p.user_id, name)}
                        disabled={removeMemberAndRotate.isPending}
                        title="Remove & rotate key"
                        className="rounded p-1 text-[var(--text-muted)] hover:text-red-400"
                      >
                        <UserMinus size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {chat.type === 'group' && (
          <div className="space-y-2 border-t border-[var(--border-color)] pt-4">
            {isGroupAdmin && (
              <button
                onClick={handleRotate}
                disabled={rotateGroupKey.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] py-2 text-xs font-medium hover:border-[var(--accent)] disabled:opacity-50"
              >
                <RefreshCw size={13} />
                {rotateGroupKey.isPending ? 'Rotating Key...' : 'Rotate Group Encryption Key'}
              </button>
            )}
            {!isOwner && (
              <button
                onClick={handleLeave}
                disabled={leaveGroup.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/30 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10"
              >
                <LogOut size={13} />
                Leave Group
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
