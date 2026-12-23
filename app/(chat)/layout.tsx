'use client';

import { useEffect, type ReactNode } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useE2EE } from '@/hooks/useE2EE';
import { useChats } from '@/hooks/useChats';
import { usePresence } from '@/hooks/usePresence';
import { useUIStore } from '@/store/useUIStore';
import { E2EEProvider } from '@/components/providers/E2EEProvider';
import { Sidebar } from '@/components/chat/Sidebar';
import { NewChatModal } from '@/components/modals/NewChatModal';
import { CreateGroupModal } from '@/components/modals/CreateGroupModal';
import { SettingsModal } from '@/components/modals/SettingsModal';
import { E2EEGateModal } from '@/components/modals/E2EEGateModal';

export default function ChatLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ chatId?: string }>();
  const router = useRouter();
  const chatId = params?.chatId ?? null;

  const { currentUser, isLoading, error, refetchUser, signOut } = useCurrentUser();
  const e2ee = useE2EE(currentUser, refetchUser);
  const { chats, togglePin } = useChats(currentUser?.id, {
    subscribe: true,
    identity: e2ee.identity,
  });
  usePresence(currentUser?.id);

  const setActiveChatId = useUIStore((s) => s.setActiveChatId);
  useEffect(() => {
    setActiveChatId(chatId);
  }, [chatId, setActiveChatId]);

  useEffect(() => {
    if (!isLoading && !error && !currentUser) {
      router.replace('/auth/setup-profile');
    }
  }, [isLoading, error, currentUser, router]);

  if (isLoading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[var(--bg-primary)] text-sm text-[var(--text-muted)]">
        Loading Arctic Chat...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-[var(--bg-primary)] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-red-500/30 bg-[var(--bg-secondary)] p-6 space-y-3">
          <h2 className="text-base font-semibold text-red-400">Unable to load your profile</h2>
          <p className="text-xs text-[var(--text-secondary)]">{error.message}</p>
          <div className="flex gap-2 justify-center pt-2">
            <button
              onClick={() => refetchUser()}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white"
            >
              Retry
            </button>
            <button
              onClick={signOut}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[var(--bg-primary)] text-sm text-[var(--text-muted)]">
        Redirecting to profile setup...
      </div>
    );
  }

  return (
    <E2EEProvider value={e2ee}>
      <div className="flex h-full min-h-0 w-full overflow-hidden bg-[var(--bg-primary)]">
        {/* On mobile: show sidebar only when no chatId is selected */}
        <div className={`${chatId ? 'hidden md:flex' : 'flex w-full md:w-auto'} h-full min-h-0`}>
          <Sidebar
            currentUser={currentUser}
            chats={chats}
            onSignOut={signOut}
            onTogglePin={(id, pinned) => togglePin.mutate({ chatId: id, pinned })}
          />
        </div>

        {/* Main content */}
        <main className={`${chatId ? 'flex' : 'hidden md:flex'} h-full min-h-0 min-w-0 flex-1 overflow-hidden`}>
          {children}
        </main>

        <NewChatModal currentUser={currentUser} />
        <CreateGroupModal currentUser={currentUser} />
        <SettingsModal currentUser={currentUser} onProfileUpdated={() => refetchUser()} />
        <E2EEGateModal onSignOut={signOut} />
      </div>
    </E2EEProvider>
  );
}
