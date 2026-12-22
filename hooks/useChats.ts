'use client';

import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { decryptMessage } from '@/lib/crypto';
import type { ChatListItem, ChatParticipant, User } from '@/types';

let chatsChannelSeq = 0;

interface UseChatsOptions {
  subscribe?: boolean;
}

export function useChats(currentUserId?: string, options: UseChatsOptions = {}) {
  const { subscribe = false } = options;
  const supabase = createClient();
  const queryClient = useQueryClient();

  const chatsQuery = useQuery<ChatListItem[]>({
    queryKey: ['chats', currentUserId],
    enabled: Boolean(currentUserId),
    queryFn: async () => {
      if (!currentUserId) return [];

      const { data: myRows, error: myErr } = await supabase
        .from('chat_participants')
        .select('chat_id, is_pinned')
        .eq('user_id', currentUserId);

      if (myErr) throw myErr;
      if (!myRows || myRows.length === 0) return [];

      const chatIds = myRows.map((r) => r.chat_id);
      const pinMap = new Map(myRows.map((r) => [r.chat_id, r.is_pinned]));

      const [chatsRes, participantsRes] = await Promise.all([
        supabase
          .from('chats')
          .select('*')
          .in('id', chatIds)
          .order('last_message_time', { ascending: false, nullsFirst: false }),
        supabase
          .from('chat_participants')
          .select('*, user:users(*)')
          .in('chat_id', chatIds),
      ]);

      if (chatsRes.error) throw chatsRes.error;
      if (participantsRes.error) throw participantsRes.error;

      const byChat = new Map<string, ChatParticipant[]>();
      for (const p of (participantsRes.data || []) as ChatParticipant[]) {
        const list = byChat.get(p.chat_id) || [];
        list.push(p);
        byChat.set(p.chat_id, list);
      }

      const resolved = await Promise.all(
        (chatsRes.data || []).map(async (chat) => {
          const participants = byChat.get(chat.id) || [];
          const dmUser =
            chat.type === 'dm'
              ? participants.find((p) => p.user_id !== currentUserId)?.user
              : undefined;
          const lastMessage = chat.last_message
            ? await decryptMessage(chat.last_message)
            : null;
          return {
            ...chat,
            last_message: lastMessage,
            participants,
            dm_user: dmUser,
            is_pinned: pinMap.get(chat.id) ?? false,
          } as ChatListItem;
        })
      );

      return resolved.sort((a, b) => {
        if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
          return a.is_pinned ? -1 : 1;
        }
        const ta = a.last_message_time ? new Date(a.last_message_time).getTime() : 0;
        const tb = b.last_message_time ? new Date(b.last_message_time).getTime() : 0;
        return tb - ta;
      });
    },
  });

  // Realtime chat updates — only mounted once (subscribe: true) with unique topic
  useEffect(() => {
    if (!subscribe || !currentUserId) return;

    const topic = `chats-list-${currentUserId}-${++chatsChannelSeq}`;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    try {
      channel = supabase
        .channel(topic)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chats' },
          () => {
            queryClient.invalidateQueries({ queryKey: ['chats', currentUserId] });
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('[useChats] Realtime subscription skipped:', err);
    }

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [subscribe, currentUserId, queryClient, supabase]);

  const createDM = useMutation({
    mutationFn: async (targetUser: User) => {
      const { data, error } = await supabase.rpc('create_dm_chat', {
        p_target_user_id: targetUser.id,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUserId] });
    },
  });

  const createGroup = useMutation({
    mutationFn: async ({
      name,
      description,
      memberIds,
    }: {
      name: string;
      description?: string;
      memberIds: string[];
    }) => {
      const { data, error } = await supabase.rpc('create_group_chat', {
        p_name: name,
        p_description: description || null,
        p_member_ids: memberIds,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUserId] });
    },
  });

  const togglePin = useMutation({
    mutationFn: async ({ chatId, pinned }: { chatId: string; pinned: boolean }) => {
      if (!currentUserId) return;
      const { error } = await supabase
        .from('chat_participants')
        .update({ is_pinned: !pinned })
        .eq('chat_id', chatId)
        .eq('user_id', currentUserId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUserId] });
    },
  });

  return {
    chats: chatsQuery.data ?? [],
    isLoading: chatsQuery.isLoading,
    error: chatsQuery.error as Error | null,
    createDM,
    createGroup,
    togglePin,
  };
}
