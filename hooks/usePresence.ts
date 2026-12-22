'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useUIStore } from '@/store/useUIStore';

export function usePresence(userId?: string) {
  const supabase = createClient();
  const setOnlineUserIds = useUIStore((s) => s.setOnlineUserIds);

  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel('arctic-online-presence', {
      config: { presence: { key: userId } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(Object.keys(state));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ online_at: new Date().toISOString() });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, setOnlineUserIds, supabase]);
}
