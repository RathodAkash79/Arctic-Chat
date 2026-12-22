'use client';

import { useState, useRef, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Info,
  Send,
  Clock,
  Reply,
  Pencil,
  Trash2,
  X,
  Check,
  Paperclip,
} from 'lucide-react';
import { useMessages } from '@/hooks/useMessages';
import { useUIStore } from '@/store/useUIStore';
import type { ChatListItem, Message, User } from '@/types';

interface ChatRoomProps {
  chat: ChatListItem;
  currentUser: User;
}

export function ChatRoom({ chat, currentUser }: ChatRoomProps) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [isDisappearing, setIsDisappearing] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const onlineUserIds = useUIStore((s) => s.onlineUserIds);
  const typingByChat = useUIStore((s) => s.typingByChat);
  const isRightPanelOpen = useUIStore((s) => s.isRightPanelOpen);
  const setRightPanelOpen = useUIStore((s) => s.setRightPanelOpen);

  const {
    messages,
    isLoading,
    hasMore,
    isFetchingMore,
    fetchMore,
    sendMessage,
    editMessage,
    deleteMessage,
    sendTyping,
  } = useMessages(chat.id, currentUser);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, chat.id]);

  const title =
    chat.type === 'dm'
      ? chat.dm_user?.display_name || chat.dm_user?.email || 'Direct Message'
      : chat.name || 'Group Chat';

  const isOnline =
    chat.type === 'dm' && chat.dm_user && onlineUserIds.includes(chat.dm_user.id);
  const typingUsers = typingByChat[chat.id] || [];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;

    if (editingMsg) {
      await editMessage.mutateAsync({ messageId: editingMsg.id, newText: trimmed });
      setEditingMsg(null);
      setInput('');
      return;
    }

    setInput('');
    const replyId = replyTo?.id ?? null;
    setReplyTo(null);
    sendTyping(false);

    await sendMessage.mutateAsync({
      text: trimmed,
      replyToId: replyId,
      isDisappearing,
    });
  };

  const myParticipant = chat.participants.find((p) => p.user_id === currentUser.id);
  const isGroupAdmin =
    myParticipant?.group_role === 'owner' || myParticipant?.group_role === 'admin';

  const msgMap = new Map(messages.map((m) => [m.id, m]));

  return (
    <div className="flex h-full flex-1 flex-col bg-[var(--bg-primary)]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => router.push('/')}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] md:hidden"
            title="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{title}</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              {typingUsers.length > 0
                ? 'Typing...'
                : chat.type === 'dm'
                  ? isOnline
                    ? 'Online'
                    : 'Offline'
                  : `${chat.participants.length} members`}
            </p>
          </div>
        </div>
        <button
          onClick={() => setRightPanelOpen(!isRightPanelOpen)}
          className={`rounded-lg p-2 transition ${
            isRightPanelOpen
              ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
          }`}
          title="Chat info"
        >
          <Info size={18} />
        </button>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2">
        {hasMore && (
          <div className="flex justify-center pb-2">
            <button
              onClick={() => fetchMore()}
              disabled={isFetchingMore}
              className="rounded-full bg-[var(--bg-tertiary)] px-4 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {isFetchingMore ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        )}

        {isLoading ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            Loading messages...
          </p>
        ) : messages.length === 0 ? (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">
            No messages yet. Say hello!
          </p>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.sender_id === currentUser.id;
            const quoted = msg.reply_to_id ? msgMap.get(msg.reply_to_id) : undefined;
            const canModify = (isOwn || isGroupAdmin) && !msg.is_deleted;

            return (
              <div
                key={msg.id}
                className={`group flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
              >
                {!isOwn && chat.type === 'group' && (
                  <span className="mb-0.5 px-1 text-[11px] font-medium text-[var(--text-muted)]">
                    {msg.sender?.display_name || 'User'}
                  </span>
                )}

                <div
                  className={`relative max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%] ${
                    isOwn
                      ? 'bg-[var(--bubble-own)] text-[var(--bubble-own-text)]'
                      : 'bg-[var(--bubble-other)] text-[var(--bubble-other-text)] border border-[var(--border-color)]'
                  } ${msg.is_pending ? 'opacity-70' : ''} ${msg.is_failed ? 'border-red-500' : ''}`}
                >
                  {quoted && (
                    <div className="mb-1.5 rounded-lg bg-black/15 px-2.5 py-1 text-xs opacity-90">
                      <p className="font-semibold">{quoted.sender?.display_name || 'Reply'}</p>
                      <p className="truncate">{quoted.text}</p>
                    </div>
                  )}

                  <p className={`whitespace-pre-wrap break-words ${msg.is_deleted ? 'italic opacity-65' : ''}`}>
                    {msg.is_deleted ? 'This message was deleted' : msg.text}
                  </p>

                  <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] opacity-70">
                    {msg.is_disappearing && <Clock size={10} />}
                    {msg.edited_at && !msg.is_deleted && <span>edited</span>}
                    <span>
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.is_pending && <Clock size={10} className="animate-pulse" />}
                    {!msg.is_pending && !msg.is_failed && isOwn && <Check size={10} />}
                  </div>

                  {/* Quick hover actions */}
                  {!msg.is_deleted && (
                    <div
                      className={`absolute top-1 hidden gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-1 text-[var(--text-secondary)] shadow-md group-hover:flex ${
                        isOwn ? 'right-full mr-1.5' : 'left-full ml-1.5'
                      }`}
                    >
                      <button
                        onClick={() => setReplyTo(msg)}
                        title="Reply"
                        className="rounded p-1 hover:bg-[var(--bg-tertiary)]"
                      >
                        <Reply size={13} />
                      </button>
                      {isOwn && (
                        <button
                          onClick={() => {
                            setEditingMsg(msg);
                            setInput(msg.text);
                          }}
                          title="Edit"
                          className="rounded p-1 hover:bg-[var(--bg-tertiary)]"
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                      {canModify && (
                        <button
                          onClick={() => deleteMessage.mutate(msg.id)}
                          title="Delete"
                          className="rounded p-1 hover:bg-[var(--bg-tertiary)] hover:text-red-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="flex items-center justify-between border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-2 text-xs">
          <div className="min-w-0">
            <span className="font-semibold text-[var(--accent)]">
              {editingMsg ? 'Editing message' : `Replying to ${replyTo?.sender?.display_name || 'message'}`}
            </span>
            <p className="truncate text-[var(--text-muted)]">
              {editingMsg ? editingMsg.text : replyTo?.text}
            </p>
          </div>
          <button
            onClick={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setInput('');
            }}
            className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2.5"
      >
        <button
          type="button"
          disabled
          title="Media uploads are currently disabled"
          className="rounded-lg p-2 text-[var(--text-muted)] opacity-40 cursor-not-allowed"
        >
          <Paperclip size={18} />
        </button>

        <button
          type="button"
          onClick={() => setIsDisappearing(!isDisappearing)}
          title="24h disappearing message"
          className={`rounded-lg p-2 transition ${
            isDisappearing
              ? 'bg-[var(--accent)]/20 text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Clock size={18} />
        </button>

        <input
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            sendTyping(Boolean(e.target.value.trim()));
          }}
          placeholder={editingMsg ? 'Edit your message...' : 'Type a message...'}
          className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />

        <button
          type="submit"
          disabled={!input.trim()}
          className="rounded-xl bg-[var(--accent)] p-2.5 text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
