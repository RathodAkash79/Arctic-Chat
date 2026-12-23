'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import {
  generateRawChatKey,
  unwrapChatKey,
  wrapChatKeyForUser,
} from '@/lib/e2ee';
import { clearRoomKeyCache, type StoredIdentity } from '@/lib/e2eeStorage';
import type { ChatListItem, User } from '@/types';

export function useGroupActions(
  currentUser: User | null,
  identity: StoredIdentity | null
) {
  const supabase = createClient();
  const queryClient = useQueryClient();

  const addMember = useMutation({
    mutationFn: async ({
      chat,
      targetUser,
    }: {
      chat: ChatListItem;
      targetUser: User;
    }) => {
      if (!currentUser || !identity) {
        throw new Error('Unlock your encryption PIN first.');
      }
      const me = chat.participants.find((p) => p.user_id === currentUser.id);
      let wrapped: string | null = null;

      if (me?.encrypted_chat_key && targetUser.public_key) {
        const rawKey = await unwrapChatKey(
          me.encrypted_chat_key,
          identity.privateKey,
          chat.id,
          currentUser.id
        );
        wrapped = await wrapChatKeyForUser(
          rawKey,
          targetUser.public_key,
          chat.id,
          targetUser.id
        );
      }

      const { error } = await supabase.rpc('add_group_member', {
        p_chat_id: chat.id,
        p_user_id: targetUser.id,
        p_encrypted_chat_key: wrapped,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUser?.id] });
    },
  });

  const removeMemberAndRotate = useMutation({
    mutationFn: async ({
      chat,
      targetUserId,
    }: {
      chat: ChatListItem;
      targetUserId: string;
    }) => {
      if (!currentUser || !identity) {
        throw new Error('Unlock your encryption PIN first.');
      }

      const remaining = chat.participants.filter((p) => p.user_id !== targetUserId);
      const freshKey = generateRawChatKey();
      const wrappedKeys: { user_id: string; encrypted_chat_key: string }[] = [];

      for (const p of remaining) {
        const pub = p.user_id === currentUser.id ? identity.publicKeyB64 : p.user?.public_key;
        if (!pub) continue;
        const wrapped = await wrapChatKeyForUser(freshKey, pub, chat.id, p.user_id);
        wrappedKeys.push({ user_id: p.user_id, encrypted_chat_key: wrapped });
      }

      const { error } = await supabase.rpc('remove_group_member_and_rotate', {
        p_chat_id: chat.id,
        p_user_id: targetUserId,
        p_new_keys: wrappedKeys,
      });
      if (error) throw error;

      clearRoomKeyCache(chat.id);
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUser?.id] });
      queryClient.invalidateQueries({ queryKey: ['messages', vars.chat.id] });
    },
  });

  const rotateGroupKey = useMutation({
    mutationFn: async (chat: ChatListItem) => {
      if (!currentUser || !identity) {
        throw new Error('Unlock your encryption PIN first.');
      }

      const freshKey = generateRawChatKey();
      const wrappedKeys: { user_id: string; encrypted_chat_key: string }[] = [];

      for (const p of chat.participants) {
        const pub = p.user_id === currentUser.id ? identity.publicKeyB64 : p.user?.public_key;
        if (!pub) continue;
        const wrapped = await wrapChatKeyForUser(freshKey, pub, chat.id, p.user_id);
        wrappedKeys.push({ user_id: p.user_id, encrypted_chat_key: wrapped });
      }

      const { error } = await supabase.rpc('distribute_chat_keys', {
        p_chat_id: chat.id,
        p_keys: wrappedKeys,
        p_rotate: true,
      });
      if (error) throw error;

      clearRoomKeyCache(chat.id);
    },
    onSuccess: (_, chat) => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUser?.id] });
      queryClient.invalidateQueries({ queryKey: ['messages', chat.id] });
    },
  });

  const leaveGroup = useMutation({
    mutationFn: async (chat: ChatListItem) => {
      if (!currentUser) throw new Error('Not signed in');
      const { error } = await supabase.rpc('remove_group_member_and_rotate', {
        p_chat_id: chat.id,
        p_user_id: currentUser.id,
        p_new_keys: [],
      });
      if (error) throw error;
      clearRoomKeyCache(chat.id);
    },
    onSuccess: (_, chat) => {
      queryClient.invalidateQueries({ queryKey: ['chats', currentUser?.id] });
      queryClient.invalidateQueries({ queryKey: ['messages', chat.id] });
    },
  });

  return {
    addMember,
    removeMemberAndRotate,
    rotateGroupKey,
    leaveGroup,
  };
}
