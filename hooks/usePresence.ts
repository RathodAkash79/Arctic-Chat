'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';

let presenceSeq = 0;

export function usePresence(userId?: string) {
  const supabase = createClient();
  const setOnlineUserIds = useUIStore((s) => s.setOnlineUserIds);

  useEffect(() => {
    if (!userId) return;

    const topic = 'arctic-online-presence';
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    const mySeq = ++presenceSeq;

    const init = async () => {
      try {
        // Clean up any stale channel with same topic before attaching callbacks
        const existing = supabase
          .getChannels()
          .filter((c) => c.topic === `realtime:${topic}`);
        for (const ch of existing) {
          await supabase.removeChannel(ch);
        }
        if (cancelled || mySeq !== presenceSeq) return;

        channel = supabase.channel(topic, {
          config: { presence: { key: userId } },
        });

        channel
          .on('presence', { event: 'sync' }, () => {
            if (!channel) return;
            const state = channel.presenceState();
            setOnlineUserIds(Object.keys(state));
          })
          .subscribe(async (status) => {
            if (status === 'SUBSCRIBED' && channel && !cancelled) {
              try {
                await channel.track({ online_at: new Date().toISOString() });
              } catch (err) {
                console.warn('[usePresence] track failed:', err);
              }
            }
          });
      } catch (err) {
        console.warn('[usePresence] subscribe skipped:', err);
      }
    };

    init();

    return () => {
      cancelled = true;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [userId, setOnlineUserIds, supabase]);
}
