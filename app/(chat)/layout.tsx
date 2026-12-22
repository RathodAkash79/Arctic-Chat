'use client';

import { useEffect, type ReactNode } from 'react';
import { useParams } from 'next/navigation';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useChats } from '@/hooks/useChats';
import { usePresence } from '@/hooks/usePresence';
import { useUIStore } from '@/store/useUIStore';
import { Sidebar } from '@/components/chat/Sidebar';
import { NewChatModal } from '@/components/modals/NewChatModal';
import { CreateGroupModal } from '@/components/modals/CreateGroupModal';
import { SettingsModal } from '@/components/modals/SettingsModal';

export default function ChatLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ chatId?: string }>();
  const chatId = params?.chatId ?? null;

  const { currentUser, refetchUser, signOut } = useCurrentUser();
  const { chats, togglePin } = useChats(currentUser?.id);
  usePresence(currentUser?.id);

  const setActiveChatId = useUIStore((s) => s.setActiveChatId);
  useEffect(() => {
    setActiveChatId(chatId);
  }, [chatId, setActiveChatId]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-primary)]">
      {/* On mobile: show sidebar only when no chatId is selected */}
      <div className={`${chatId ? 'hidden md:flex' : 'flex w-full md:w-auto'} h-full`}>
        <Sidebar
          currentUser={currentUser}
          chats={chats}
          onSignOut={signOut}
          onTogglePin={(id, pinned) => togglePin.mutate({ chatId: id, pinned })}
        />
      </div>

      {/* Main content */}
      <main className={`${chatId ? 'flex' : 'hidden md:flex'} h-full flex-1 overflow-hidden`}>
        {children}
      </main>

      <NewChatModal currentUser={currentUser} />
      <CreateGroupModal currentUser={currentUser} />
      <SettingsModal currentUser={currentUser} onProfileUpdated={() => refetchUser()} />
    </div>
  );
}
