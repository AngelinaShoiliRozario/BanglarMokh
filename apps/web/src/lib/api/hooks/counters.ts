import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/lib/session';
import { meApi } from '../endpoints';

export const countersKey = ['counters'] as const;

/** Numbers for the red badges (bell, chats, friend requests). Refreshed every 30 seconds while the app is open. */
export function useCounters() {
  const status = useSession((s) => s.status);
  return useQuery({
    queryKey: countersKey,
    queryFn: () => meApi.counters(),
    enabled: status === 'authenticated',
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
}
