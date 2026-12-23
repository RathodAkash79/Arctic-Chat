'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  MessageSquarePlus,
  Users,
  Settings,
  Shield,
  Briefcase,
  Pin,
  LogOut,
} from 'lucide-react';
import { useUIStore } from '@/store/useUIStore';
import { ADMIN_MIN_WEIGHT, WORKSPACE_ROLES, type ChatListItem, type User } from '@/types';

interface SidebarProps {
  currentUser: User | null;
  chats: ChatListItem[];
  onSignOut: () => void;
  onTogglePin: (chatId: string, pinned: boolean) => void;
}

export function Sidebar({ currentUser, chats, onSignOut, onTogglePin }: SidebarProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'dms' | 'groups'>('all');

  const activeChatId = useUIStore((s) => s.activeChatId);
  const onlineUserIds = useUIStore((s) => s.onlineUserIds);
  const setNewChatOpen = useUIStore((s) => s.setNewChatOpen);
  const setNewGroupOpen = useUIStore((s) => s.setNewGroupOpen);
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);

  const filteredChats = useMemo(() => {
    return chats.filter((c) => {
      if (tab === 'dms' && c.type !== 'dm') return false;
      if (tab === 'groups' && c.type !== 'group') return false;
      if (!search.trim()) return true;
      const title =
        c.type === 'dm' ? c.dm_user?.display_name || c.dm_user?.email || '' : c.name || '';
      return title.toLowerCase().includes(search.toLowerCase());
    });
  }, [chats, tab, search]);

  const canWorkspace = currentUser && WORKSPACE_ROLES.includes(currentUser.role);
  const canAdmin = currentUser && currentUser.role_weight >= ADMIN_MIN_WEIGHT;

  return (
    <aside className="flex h-full min-h-0 w-full flex-col overflow-hidden border-r border-[var(--border-color)] bg-[var(--bg-secondary)] md:w-80 lg:w-88">
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between border-b border-[var(--border-color)] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/20 text-sm font-bold text-[var(--accent)]">
            {currentUser?.display_name?.[0]?.toUpperCase() || 'A'}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{currentUser?.display_name || 'Loading...'}</p>
            <p className="truncate text-[11px] text-[var(--text-muted)]">{currentUser?.role}</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setNewChatOpen(true)}
            disabled={!currentUser}
            title="New DM"
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <MessageSquarePlus size={18} />
          </button>
          <button
            onClick={() => setNewGroupOpen(true)}
            disabled={!currentUser}
            title="New Group"
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <Users size={18} />
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            disabled={!currentUser}
            title="Settings"
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <Settings size={18} />
          </button>
        </div>
      </div>

      {/* Quick Navigation */}
      {(canWorkspace || canAdmin) && (
        <div className="flex gap-2 border-b border-[var(--border-color)] px-3 py-2">
          {canWorkspace && (
            <Link
              href="/workspace"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-tertiary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-90"
            >
              <Briefcase size={14} />
              Workspace
            </Link>
          )}
          {canAdmin && (
            <Link
              href="/admin"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-tertiary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-90"
            >
              <Shield size={14} />
              Admin
            </Link>
          )}
        </div>
      )}

      {/* Search & Filter Tabs */}
      <div className="space-y-2 p-3">
        <div className="flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2">
          <Search size={15} className="text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
        </div>
        <div className="flex gap-1 rounded-lg bg-[var(--bg-tertiary)] p-1 text-xs">
          {(['all', 'dms', 'groups'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-md py-1 font-medium capitalize transition ${
                tab === t
                  ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Chat List */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 pb-4">
        {filteredChats.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
            No conversations yet. Start a DM or group!
          </p>
        ) : (
          filteredChats.map((chat) => {
            const isDM = chat.type === 'dm';
            const title = isDM
              ? chat.dm_user?.display_name || chat.dm_user?.email || 'Direct Message'
              : chat.name || 'Group Chat';
            const isOnline = isDM && chat.dm_user && onlineUserIds.includes(chat.dm_user.id);
            const isActive = activeChatId === chat.id;

            return (
              <div
                key={chat.id}
                onClick={() => router.push(`/${chat.id}`)}
                className={`group mb-1 flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 transition ${
                  isActive
                    ? 'bg-[var(--accent)]/15 text-[var(--text-primary)]'
                    : 'hover:bg-[var(--bg-tertiary)]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-tertiary)] text-sm font-semibold">
                    {title[0]?.toUpperCase() || '#'}
                    {isOnline && (
                      <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg-secondary)] bg-emerald-500" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-medium">{title}</p>
                      {chat.is_pinned && <Pin size={12} className="shrink-0 text-[var(--accent)]" />}
                    </div>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {chat.last_message || 'No messages yet'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePin(chat.id, Boolean(chat.is_pinned));
                  }}
                  title={chat.is_pinned ? 'Unpin' : 'Pin'}
                  className={`rounded p-1.5 text-[var(--text-muted)] hover:text-[var(--accent)] md:opacity-0 md:group-hover:opacity-100 ${
                    chat.is_pinned ? 'opacity-100 text-[var(--accent)]' : 'opacity-60'
                  }`}
                >
                  <Pin size={14} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Sign Out */}
      <div className="shrink-0 border-t border-[var(--border-color)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-red-400"
        >
          <LogOut size={14} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
