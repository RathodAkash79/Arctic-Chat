import type { SupabaseClient } from '@supabase/supabase-js';
import {
  generateRawChatKey,
  importChatAesKey,
  unwrapChatKey,
  wrapChatKeyForUser,
} from './e2ee';
import {
  getCachedRoomKey,
  setCachedRoomKey,
  type StoredIdentity,
} from './e2eeStorage';
import type { ChatListItem, ChatParticipant } from '@/types';

const syncedSignatures = new Set<string>();

/**
 * Unwrap and cache the active AES-GCM room key for a chat.
 */
export async function resolveActiveChatKey(
  chat: ChatListItem,
  userId: string,
  identity: StoredIdentity | null
): Promise<CryptoKey | null> {
  if (!identity) return null;

  const me = chat.participants.find((p) => p.user_id === userId);
  if (!me?.encrypted_chat_key) return null;

  const version = me.key_version || chat.key_version || 1;
  const cached = getCachedRoomKey(chat.id, version);
  if (cached) return cached;

  try {
    const raw = await unwrapChatKey(
      me.encrypted_chat_key,
      identity.privateKey,
      chat.id,
      userId
    );
    const aesKey = await importChatAesKey(raw);
    setCachedRoomKey(chat.id, version, aesKey);
    return aesKey;
  } catch (err) {
    console.warn('[chatKeys] Failed to unwrap active key for chat', chat.id, err);
    return null;
  }
}

/**
 * Resolve room AES key for a specific historical key version (checks cache, active row, then backups).
 */
export async function resolveChatKeyForVersion(
  supabase: SupabaseClient,
  chat: ChatListItem,
  userId: string,
  identity: StoredIdentity | null,
  version: number
): Promise<CryptoKey | null> {
  if (!identity) return null;

  const cached = getCachedRoomKey(chat.id, version);
  if (cached) return cached;

  const me = chat.participants.find((p) => p.user_id === userId);
  const activeVersion = me?.key_version || chat.key_version || 1;
  if (version === activeVersion && me?.encrypted_chat_key) {
    return resolveActiveChatKey(chat, userId, identity);
  }

  try {
    const { data, error } = await supabase
      .from('chat_key_backups')
      .select('encrypted_chat_key')
      .eq('chat_id', chat.id)
      .eq('user_id', userId)
      .eq('key_version', version)
      .maybeSingle();

    if (error || !data?.encrypted_chat_key) return null;

    const raw = await unwrapChatKey(
      data.encrypted_chat_key,
      identity.privateKey,
      chat.id,
      userId
    );
    const aesKey = await importChatAesKey(raw);
    setCachedRoomKey(chat.id, version, aesKey);
    return aesKey;
  } catch {
    return null;
  }
}

/**
 * Ensure a newly created chat (or legacy unencrypted chat) has a room key,
 * and deliver wrapped keys to any participants whose public_key is now available.
 */
export async function syncChatRoomKeys(
  supabase: SupabaseClient,
  chat: ChatListItem,
  userId: string,
  identity: StoredIdentity | null
): Promise<boolean> {
  if (!identity) return false;

  const me = chat.participants.find((p) => p.user_id === userId);
  if (!me) return false;

  const hasAnyKey = chat.participants.some((p) => Boolean(p.encrypted_chat_key));
  const pendingWithPubKey = chat.participants.filter(
    (p) =>
      p.user?.public_key &&
      (!p.encrypted_chat_key || p.key_version < (chat.key_version || 1))
  );

  // Case 1: Legacy or newly-created chat with NO keys provisioned yet
  if (!hasAnyKey) {
    const sig = `init:${chat.id}:${chat.participants
      .filter((p) => p.user?.public_key)
      .map((p) => `${p.user_id}:${p.user?.public_key?.slice(0, 12)}`)
      .sort()
      .join(',')}`;

    if (syncedSignatures.has(sig)) return false;
    syncedSignatures.add(sig);

    const rawKey = generateRawChatKey();
    const wrappedKeys: { user_id: string; encrypted_chat_key: string }[] = [];

    for (const p of chat.participants) {
      const pub = p.user_id === userId ? identity.publicKeyB64 : p.user?.public_key;
      if (!pub) continue;
      const wrapped = await wrapChatKeyForUser(rawKey, pub, chat.id, p.user_id);
      wrappedKeys.push({ user_id: p.user_id, encrypted_chat_key: wrapped });
    }

    if (wrappedKeys.length === 0) return false;

    const { error } = await supabase.rpc('distribute_chat_keys', {
      p_chat_id: chat.id,
      p_keys: wrappedKeys,
      p_rotate: false,
    });

    if (error) {
      syncedSignatures.delete(sig);
      console.warn('[chatKeys] init distribute failed:', error.message);
      return false;
    }
    return true;
  }

  // Case 2: I have my wrapped key, and other members now have a public_key but still need their wrapped room key
  if (me.encrypted_chat_key && pendingWithPubKey.length > 0) {
    const sig = `share:${chat.id}:${chat.key_version}:${pendingWithPubKey
      .map((p) => `${p.user_id}:${p.user?.public_key?.slice(0, 12)}`)
      .sort()
      .join(',')}`;

    if (syncedSignatures.has(sig)) return false;
    syncedSignatures.add(sig);

    try {
      const rawKey = await unwrapChatKey(
        me.encrypted_chat_key,
        identity.privateKey,
        chat.id,
        userId
      );

      const wrappedKeys: { user_id: string; encrypted_chat_key: string }[] = [];
      for (const p of pendingWithPubKey) {
        if (!p.user?.public_key) continue;
        const wrapped = await wrapChatKeyForUser(
          rawKey,
          p.user.public_key,
          chat.id,
          p.user_id
        );
        wrappedKeys.push({ user_id: p.user_id, encrypted_chat_key: wrapped });
      }

      if (wrappedKeys.length === 0) return false;

      const { error } = await supabase.rpc('distribute_chat_keys', {
        p_chat_id: chat.id,
        p_keys: wrappedKeys,
        p_rotate: false,
      });

      if (error) {
        syncedSignatures.delete(sig);
        console.warn('[chatKeys] share distribute failed:', error.message);
        return false;
      }
      return true;
    } catch (err) {
      syncedSignatures.delete(sig);
      console.warn('[chatKeys] unwrap for distribution failed:', err);
      return false;
    }
  }

  return false;
}

/**
 * Provision wrapped keys directly after RPC creation for a chatId.
 */
export async function provisionNewChatKeys(
  supabase: SupabaseClient,
  chatId: string,
  userId: string,
  identity: StoredIdentity | null
): Promise<void> {
  if (!identity) return;

  const { data: rows, error } = await supabase
    .from('chat_participants')
    .select('chat_id, user_id, group_role, is_pinned, nickname, encrypted_chat_key, key_version, joined_at, user:users(*)')
    .eq('chat_id', chatId);

  if (error || !rows) return;

  const participants: ChatParticipant[] = (rows as Record<string, unknown>[]).map((r) => ({
    chat_id: String(r.chat_id),
    user_id: String(r.user_id),
    group_role: r.group_role as ChatParticipant['group_role'],
    is_pinned: Boolean(r.is_pinned),
    nickname: (r.nickname as string | null) ?? null,
    encrypted_chat_key: (r.encrypted_chat_key as string | null) ?? null,
    key_version: Number(r.key_version ?? 1),
    joined_at: String(r.joined_at ?? ''),
    user: (Array.isArray(r.user) ? r.user[0] : r.user) as ChatParticipant['user'],
  }));

  const fakeChat: ChatListItem = {
    id: chatId,
    type: 'group',
    name: null,
    description: null,
    pfp_url: null,
    last_message: null,
    last_message_time: null,
    pinned_message_id: null,
    slowmode_seconds: 0,
    key_version: 1,
    created_at: new Date().toISOString(),
    participants,
  };

  await syncChatRoomKeys(supabase, fakeChat, userId, identity);
}
