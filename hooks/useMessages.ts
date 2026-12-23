'use client';

import { useEffect, useCallback, useRef } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { decryptMessage as decryptLegacyPassphrase } from '@/lib/crypto';
import {
  encryptChatMessage,
  decryptChatMessage,
  safeRandomUUID,
} from '@/lib/e2ee';
import {
  resolveActiveChatKey,
  resolveChatKeyForVersion,
  syncChatRoomKeys,
} from '@/lib/chatKeys';
import type { StoredIdentity } from '@/lib/e2eeStorage';
import { useUIStore } from '@/store/useUIStore';
import type { ChatListItem, Message, MentionedUser, User } from '@/types';

const PAGE_SIZE = 30;

export function useMessages(
  chat: ChatListItem | null,
  currentUser: User | null,
  identity: StoredIdentity | null
) {
  const supabase = createClient();
  const queryClient = useQueryClient();
  const setTypingForChat = useUIStore((s) => s.setTypingForChat);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const chatId = chat?.id ?? null;
  const myParticipant = chat?.participants.find((p) => p.user_id === currentUser?.id);
  const myEncryptedChatKey = myParticipant?.encrypted_chat_key ?? null;
  const activeKeyVersion = myParticipant?.key_version || chat?.key_version || 1;

  const queryKey = ['messages', chatId];

  const getKeyForVersion = useCallback(
    async (version: number): Promise<CryptoKey | null> => {
      if (!chat || !currentUser || !identity) return null;
      return resolveChatKeyForVersion(supabase, chat, currentUser.id, identity, version);
    },
    [chat, currentUser, identity, supabase]
  );

  const decryptBatch = useCallback(
    async (rows: Message[]): Promise<Message[]> => {
      if (!chatId) return rows;
      return Promise.all(
        rows.map(async (m) => {
          if (m.is_deleted) return { ...m, text: '[deleted]' };
          const res = await decryptChatMessage(
            m.text,
            getKeyForVersion,
            chatId,
            decryptLegacyPassphrase
          );
          return { ...m, text: res.text };
        })
      );
    },
    [chatId, getKeyForVersion]
  );

  const messagesQuery = useInfiniteQuery<
    Message[],
    Error,
    InfiniteData<Message[]>,
    (string | null)[],
    string | null
  >({
    queryKey,
    enabled: Boolean(chatId),
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      if (!chatId) return [];

      let q = supabase
        .from('messages')
        .select('*, sender:users!sender_id(id, display_name, pfp_url, role, role_weight)')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);

      if (pageParam) {
        q = q.lt('created_at', pageParam);
      }

      const { data, error } = await q;
      if (error) throw error;

      const decrypted = await decryptBatch((data || []) as Message[]);
      return decrypted.reverse();
    },
    getNextPageParam: (lastPage) => {
      if (lastPage.length < PAGE_SIZE) return undefined;
      return lastPage[0]?.created_at ?? undefined;
    },
  });

  // Re-decrypt messages whenever identity unlocks or our encrypted_chat_key arrives/rotates
  useEffect(() => {
    if (!chatId) return;
    queryClient.invalidateQueries({ queryKey: ['messages', chatId] });
  }, [chatId, identity?.publicKeyB64, myEncryptedChatKey, activeKeyVersion, queryClient]);

  // Also ensure peers receive room keys when viewing this chat
  useEffect(() => {
    if (!chat || !currentUser || !identity) return;
    syncChatRoomKeys(supabase, chat, currentUser.id, identity).then((synced) => {
      if (synced) {
        queryClient.invalidateQueries({ queryKey: ['chats', currentUser.id] });
      }
    });
  }, [chat, currentUser, identity, queryClient, supabase]);

  // Realtime INSERT/UPDATE + participant key changes + Typing broadcast
  useEffect(() => {
    if (!chatId || !currentUser) return;

    const topic = `room:${chatId}`;
    let cancelled = false;

    const init = async () => {
      try {
        const existing = supabase
          .getChannels()
          .filter((c) => c.topic === `realtime:${topic}`);
        for (const ch of existing) {
          await supabase.removeChannel(ch);
        }
        if (cancelled) return;

        const channel = supabase
          .channel(topic)
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'messages',
              filter: `chat_id=eq.${chatId}`,
            },
            async (payload) => {
              const raw = payload.new as Message;
              let decryptedText = '[deleted]';
              if (!raw.is_deleted) {
                const dec = await decryptChatMessage(
                  raw.text,
                  getKeyForVersion,
                  chatId,
                  decryptLegacyPassphrase
                );
                decryptedText = dec.text;
              }
              const { data: sender } = await supabase
                .from('users')
                .select('id, display_name, pfp_url, role, role_weight')
                .eq('id', raw.sender_id)
                .maybeSingle();

              const incoming: Message = {
                ...raw,
                text: decryptedText,
                sender: (sender as User) || undefined,
              };

              queryClient.setQueryData<InfiniteData<Message[]>>(queryKey, (old) => {
                if (!old) return old;
                const exists = old.pages.some((p) => p.some((m) => m.id === incoming.id));
                if (exists) {
                  return {
                    ...old,
                    pages: old.pages.map((p) =>
                      p.map((m) => (m.id === incoming.id ? incoming : m))
                    ),
                  };
                }
                const pages = [...old.pages];
                const lastIdx = pages.length - 1;
                pages[lastIdx] = [...pages[lastIdx], incoming];
                return { ...old, pages };
              });
            }
          )
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'messages',
              filter: `chat_id=eq.${chatId}`,
            },
            async (payload) => {
              const raw = payload.new as Message;
              let decryptedText = '[deleted]';
              if (!raw.is_deleted) {
                const dec = await decryptChatMessage(
                  raw.text,
                  getKeyForVersion,
                  chatId,
                  decryptLegacyPassphrase
                );
                decryptedText = dec.text;
              }
              queryClient.setQueryData<InfiniteData<Message[]>>(queryKey, (old) => {
                if (!old) return old;
                return {
                  ...old,
                  pages: old.pages.map((p) =>
                    p.map((m) =>
                      m.id === raw.id
                        ? { ...m, ...raw, text: decryptedText }
                        : m
                    )
                  ),
                };
              });
            }
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'chat_participants',
              filter: `chat_id=eq.${chatId}`,
            },
            () => {
              queryClient.invalidateQueries({ queryKey: ['chats', currentUser.id] });
            }
          )
          .on('broadcast', { event: 'typing' }, ({ payload }) => {
            const senderId = payload?.userId as string | undefined;
            const isTyping = Boolean(payload?.isTyping);
            if (!senderId || senderId === currentUser.id) return;

            const prev = useUIStore.getState().typingByChat[chatId] || [];
            const next = isTyping
              ? Array.from(new Set([...prev, senderId]))
              : prev.filter((id) => id !== senderId);
            setTypingForChat(chatId, next);
          })
          .subscribe();

        channelRef.current = channel;
      } catch (err) {
        console.warn('[useMessages] Realtime subscription skipped:', err);
      }
    };

    init();

    return () => {
      cancelled = true;
      setTypingForChat(chatId, []);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, currentUser?.id, getKeyForVersion]);

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (!chatId || !currentUser || !channelRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: currentUser.id, isTyping },
      });

      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (isTyping) {
        typingTimerRef.current = setTimeout(() => {
          channelRef.current?.send({
            type: 'broadcast',
            event: 'typing',
            payload: { userId: currentUser.id, isTyping: false },
          });
        }, 3000);
      }
    },
    [chatId, currentUser]
  );

  const sendMessage = useMutation({
    mutationFn: async ({
      text,
      replyToId,
      mentions,
      isDisappearing = false,
    }: {
      text: string;
      replyToId?: string | null;
      mentions?: MentionedUser[];
      isDisappearing?: boolean;
    }) => {
      if (!chat || !chatId || !currentUser) throw new Error('No active chat');
      if (!identity) {
        throw new Error('Unlock your E2EE PIN before sending messages.');
      }

      const chatKey = await resolveActiveChatKey(chat, currentUser.id, identity);
      if (!chatKey) {
        throw new Error(
          'Waiting for room encryption key. Ask a member to open the chat to share the key.'
        );
      }

      const id = safeRandomUUID();
      const encrypted = await encryptChatMessage(text, chatKey, chatId, activeKeyVersion);
      const encryptedPreview = await encryptChatMessage(
        text.slice(0, 120),
        chatKey,
        chatId,
        activeKeyVersion
      );
      const now = new Date().toISOString();
      const expiresAt = isDisappearing
        ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        : null;

      // Optimistic append (plaintext locally, ciphertext never leaves client)
      const optimistic: Message = {
        id,
        chat_id: chatId,
        sender_id: currentUser.id,
        text,
        media_url: null,
        is_disappearing: isDisappearing,
        expires_at: expiresAt,
        is_deleted: false,
        edited_at: null,
        reply_to_id: replyToId ?? null,
        mentions: mentions ?? [],
        is_system: false,
        created_at: now,
        sender: currentUser,
        is_pending: true,
      };

      queryClient.setQueryData<InfiniteData<Message[]>>(queryKey, (old) => {
        if (!old) return { pages: [[optimistic]], pageParams: [null] };
        const pages = [...old.pages];
        const lastIdx = pages.length - 1;
        pages[lastIdx] = [...pages[lastIdx], optimistic];
        return { ...old, pages };
      });

      const { error } = await supabase.from('messages').insert({
        id,
        chat_id: chatId,
        sender_id: currentUser.id,
        text: encrypted,
        is_disappearing: isDisappearing,
        expires_at: expiresAt,
        reply_to_id: replyToId ?? null,
        mentions: mentions ?? [],
      });

      if (error) {
        queryClient.setQueryData<InfiniteData<Message[]>>(queryKey, (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((p) =>
              p.map((m) => (m.id === id ? { ...m, is_pending: false, is_failed: true } : m))
            ),
          };
        });
        throw error;
      }

      await supabase
        .from('chats')
        .update({ last_message: encryptedPreview, last_message_time: now })
        .eq('id', chatId);

      queryClient.invalidateQueries({ queryKey: ['chats', currentUser.id] });
    },
  });

  const editMessage = useMutation({
    mutationFn: async ({ messageId, newText }: { messageId: string; newText: string }) => {
      if (!chat || !chatId || !currentUser || !identity) {
        throw new Error('Unlock your E2EE PIN first.');
      }
      const chatKey = await resolveActiveChatKey(chat, currentUser.id, identity);
      if (!chatKey) {
        throw new Error('Room encryption key not ready.');
      }
      const encrypted = await encryptChatMessage(newText, chatKey, chatId, activeKeyVersion);
      const { error } = await supabase
        .from('messages')
        .update({ text: encrypted, edited_at: new Date().toISOString() })
        .eq('id', messageId);
      if (error) throw error;
    },
  });

  const deleteMessage = useMutation({
    mutationFn: async (messageId: string) => {
      const { error } = await supabase
        .from('messages')
        .update({ is_deleted: true, text: '[deleted]' })
        .eq('id', messageId);
      if (error) throw error;
    },
  });

  const flatMessages = messagesQuery.data?.pages.flat() ?? [];

  return {
    messages: flatMessages,
    isLoading: messagesQuery.isLoading,
    hasMore: Boolean(messagesQuery.hasNextPage),
    isFetchingMore: messagesQuery.isFetchingNextPage,
    fetchMore: messagesQuery.fetchNextPage,
    isRoomKeyReady: Boolean(identity && myEncryptedChatKey),
    sendMessage,
    editMessage,
    deleteMessage,
    sendTyping,
  };
}
