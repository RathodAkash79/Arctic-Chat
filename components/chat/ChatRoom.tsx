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
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { useMessages } from '@/hooks/useMessages';
import { useUIStore } from '@/store/useUIStore';
import type { StoredIdentity } from '@/lib/e2eeStorage';
import type { ChatListItem, Message, User } from '@/types';

interface ChatRoomProps {
  chat: ChatListItem;
  currentUser: User;
  identity: StoredIdentity | null;
}

export function ChatRoom({ chat, currentUser, identity }: ChatRoomProps) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [isDisappearing, setIsDisappearing] = useState(false);
  const [actionError, setActionError] = useState('');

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
    isRoomKeyReady,
    sendMessage,
    editMessage,
    deleteMessage,
    sendTyping,
  } = useMessages(chat, currentUser, identity);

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
    setActionError('');

    try {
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
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  };

  const myParticipant = chat.participants.find((p) => p.user_id === currentUser.id);
  const isGroupAdmin =
    myParticipant?.group_role === 'owner' || myParticipant?.group_role === 'admin';

  const msgMap = new Map(messages.map((m) => [m.id, m]));

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[var(--bg-primary)]">
      {/* Header — pinned statically at top */}
      <header className="shrink-0 z-10 flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2.5 sm:px-4 sm:py-3 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => router.push('/')}
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] md:hidden"
            title="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold">{title}</h2>
              {isRoomKeyReady ? (
                <span title={`End-to-End Encrypted (Key v${chat.key_version || 1})`}>
                  <Lock size={12} className="shrink-0 text-emerald-400" />
                </span>
              ) : (
                <span title="Waiting for room encryption key">
                  <ShieldAlert size={12} className="shrink-0 text-amber-400" />
                </span>
              )}
            </div>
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
          className={`shrink-0 rounded-lg p-2 transition ${
            isRightPanelOpen
              ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
          }`}
          title="Chat info"
        >
          <Info size={18} />
        </button>
      </header>

      {/* Pending key banner */}
      {!isRoomKeyReady && (
        <div className="shrink-0 flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-300">
          <ShieldAlert size={14} className="shrink-0" />
          <span>
            {!identity
              ? 'Unlock your Encryption PIN to read and send messages.'
              : 'Waiting for a chat member with the room key to come online and share it with you.'}
          </span>
        </div>
      )}

      {/* Messages — independent scroll area */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 py-3 sm:px-4 sm:py-4 space-y-2.5"
        onClick={() => setSelectedMsgId(null)}
      >
        {hasMore && (
          <div className="flex justify-center pb-2">
            <button
              onClick={(e) => {
                e.stopPropagation();
                fetchMore();
              }}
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
            No messages yet. All messages here are end-to-end encrypted.
          </p>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.sender_id === currentUser.id;
            const quoted = msg.reply_to_id ? msgMap.get(msg.reply_to_id) : undefined;
            const canModify = (isOwn || isGroupAdmin) && !msg.is_deleted;
            const isSelected = selectedMsgId === msg.id;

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
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!msg.is_deleted) {
                      setSelectedMsgId(isSelected ? null : msg.id);
                    }
                  }}
                  className={`relative max-w-[85%] cursor-pointer rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%] ${
                    isOwn
                      ? 'bg-[var(--bubble-own)] text-[var(--bubble-own-text)]'
                      : 'bg-[var(--bubble-other)] text-[var(--bubble-other-text)] border border-[var(--border-color)]'
                  } ${msg.is_pending ? 'opacity-70' : ''} ${msg.is_failed ? 'border-2 border-red-500' : ''}`}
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
                    {msg.is_failed && <span className="text-red-300 font-semibold">Failed</span>}
                    {!msg.is_pending && !msg.is_failed && isOwn && <Check size={10} />}
                  </div>
                </div>

                {/* Touch-friendly & hover-friendly action bar */}
                {!msg.is_deleted && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`mt-1 gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-1 text-[var(--text-secondary)] shadow-md ${
                      isSelected ? 'flex' : 'hidden md:group-hover:flex'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setReplyTo(msg);
                        setSelectedMsgId(null);
                      }}
                      title="Reply"
                      className="rounded px-2 py-1 text-[11px] flex items-center gap-1 hover:bg-[var(--bg-tertiary)]"
                    >
                      <Reply size={12} />
                      Reply
                    </button>
                    {isOwn && (
                      <button
                        onClick={() => {
                          setEditingMsg(msg);
                          setInput(msg.text);
                          setSelectedMsgId(null);
                        }}
                        title="Edit"
                        className="rounded px-2 py-1 text-[11px] flex items-center gap-1 hover:bg-[var(--bg-tertiary)]"
                      >
                        <Pencil size={12} />
                        Edit
                      </button>
                    )}
                    {canModify && (
                      <button
                        onClick={() => {
                          deleteMessage.mutate(msg.id);
                          setSelectedMsgId(null);
                        }}
                        title="Delete"
                        className="rounded px-2 py-1 text-[11px] flex items-center gap-1 hover:bg-[var(--bg-tertiary)] hover:text-red-400"
                      >
                        <Trash2 size={12} />
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error banner */}
      {actionError && (
        <div className="shrink-0 flex items-center justify-between border-t border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-400">
          <span className="truncate pr-2">{actionError}</span>
          <button onClick={() => setActionError('')} className="shrink-0">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {(replyTo || editingMsg) && (
        <div className="shrink-0 flex items-center justify-between border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs sm:px-4">
          <div className="min-w-0 pr-2">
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
            className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Input Bar — pinned flush above keyboard */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 flex w-full items-center gap-1.5 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-3 sm:pt-2.5 sm:pb-[max(0.625rem,env(safe-area-inset-bottom))]"
      >
        <button
          type="button"
          disabled
          title="Media uploads are currently disabled"
          className="hidden sm:inline-flex shrink-0 rounded-lg p-2 text-[var(--text-muted)] opacity-40 cursor-not-allowed"
        >
          <Paperclip size={18} />
        </button>

        <button
          type="button"
          onClick={() => setIsDisappearing(!isDisappearing)}
          title="24h disappearing message"
          className={`shrink-0 rounded-lg p-2 transition ${
            isDisappearing
              ? 'bg-[var(--accent)]/20 text-[var(--accent)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <Clock size={18} />
        </button>

        <input
          value={input}
          disabled={!isRoomKeyReady}
          onFocus={() => setTimeout(() => scrollToBottom('auto'), 120)}
          onChange={(e) => {
            setInput(e.target.value);
            sendTyping(Boolean(e.target.value.trim()));
          }}
          placeholder={
            !isRoomKeyReady
              ? 'Encryption key pending...'
              : editingMsg
                ? 'Edit your message...'
                : 'Type an encrypted message...'
          }
          className="min-w-0 flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-tertiary)] px-3 py-2 text-[15px] leading-snug outline-none focus:border-[var(--accent)] disabled:opacity-50 sm:text-sm"
        />

        <button
          type="submit"
          aria-label="Send message"
          disabled={!input.trim() || !isRoomKeyReady}
          className="shrink-0 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
        >
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
