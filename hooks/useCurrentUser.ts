'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { clearDeviceIdentityKey } from '@/lib/e2eeStorage';
import type { User } from '@/types';

export function useCurrentUser() {
  const supabase = createClient();
  const queryClient = useQueryClient();

  const query = useQuery<User | null>({
    queryKey: ['currentUser'],
    queryFn: async () => {
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser();
      if (authErr) throw authErr;
      if (!user) return null;

      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (error) throw error;
      return data as User | null;
    },
    staleTime: 60_000,
    retry: 1,
  });

  const signOut = async () => {
    await clearDeviceIdentityKey();
    await supabase.auth.signOut();
    queryClient.clear();
    window.location.assign('/auth/login');
  };

  return {
    currentUser: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    refetchUser: query.refetch,
    signOut,
  };
}
