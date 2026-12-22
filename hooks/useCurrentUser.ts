'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { User } from '@/types';

export function useCurrentUser() {
  const supabase = createClient();
  const router = useRouter();
  const queryClient = useQueryClient();

  const query = useQuery<User | null>({
    queryKey: ['currentUser'],
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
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
  });

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
    router.push('/auth/login');
  };

  return {
    currentUser: query.data ?? null,
    isLoading: query.isLoading,
    refetchUser: query.refetch,
    signOut,
  };
}
