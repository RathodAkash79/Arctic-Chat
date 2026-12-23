'use client';

import { useParams } from 'next/navigation';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useChats } from '@/hooks/useChats';
import { useE2EEContext } from '@/components/providers/E2EEProvider';
import { useUIStore } from '@/store/useUIStore';
import { ChatRoom } from '@/components/chat/ChatRoom';
import { InfoPanel } from '@/components/chat/InfoPanel';

export default function ChatPage() {
  const { chatId } = useParams<{ chatId: string }>();
  const { currentUser, isLoading: loadingUser } = useCurrentUser();
  const { identity } = useE2EEContext();
  const { chats, isLoading: loadingChats } = useChats(currentUser?.id, { identity });
  const isRightPanelOpen = useUIStore((s) => s.isRightPanelOpen);

  if (loadingUser || loadingChats) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-[var(--text-muted)]">
        Loading chat...
      </div>
    );
  }

  const chat = chats.find((c) => c.id === chatId);
  if (!chat || !currentUser) {
    return (
      <div className="flex h-full w-full items-center justify-center text-xs text-[var(--text-muted)]">
        Chat not found or access denied.
      </div>
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden">
      <ChatRoom chat={chat} currentUser={currentUser} identity={identity} />
      {isRightPanelOpen && (
        <InfoPanel chat={chat} currentUser={currentUser} identity={identity} />
      )}
    </div>
  );
}
