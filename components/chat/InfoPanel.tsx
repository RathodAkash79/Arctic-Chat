'use client';

import { X, Users, Shield } from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import type { ChatListItem } from '@/types';

export function InfoPanel({ chat }: { chat: ChatListItem }) {
  const setRightPanelOpen = useUIStore((s) => s.setRightPanelOpen);
  const onlineUserIds = useUIStore((s) => s.onlineUserIds);

  const title =
    chat.type === 'dm'
      ? chat.dm_user?.display_name || chat.dm_user?.email || 'Direct Message'
      : chat.name || 'Group Chat';

  return (
    <aside className="fixed inset-0 z-40 flex h-full w-full flex-col border-l border-[var(--border-color)] bg-[var(--bg-secondary)] md:static md:w-72">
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
        </div>

        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            <Users size={13} />
            Participants ({chat.participants.length})
          </div>
          <div className="space-y-1.5">
            {chat.participants.map((p) => {
              const online = onlineUserIds.includes(p.user_id);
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
                    <span className="truncate font-medium">
                      {p.user?.display_name || p.user?.email || 'Member'}
                    </span>
                  </div>
                  {p.group_role !== 'member' && (
                    <span className="flex items-center gap-1 text-[10px] font-semibold uppercase text-[var(--accent)]">
                      <Shield size={10} />
                      {p.group_role}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
