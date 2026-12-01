import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { friendsApi } from '../endpoints';
import { countersKey } from './counters';

export const friendKeys = {
  list: ['friends', 'list'] as const,
  requests: ['friends', 'requests'] as const,
  suggestions: ['friends', 'suggestions'] as const,
};

export function useFriends() {
  return useQuery({ queryKey: friendKeys.list, queryFn: () => friendsApi.list(), refetchInterval: 30_000 });
}
export function useFriendRequests() {
  return useQuery({ queryKey: friendKeys.requests, queryFn: () => friendsApi.requests(), refetchInterval: 30_000 });
}
export function useSuggestions() {
  return useQuery({ queryKey: friendKeys.suggestions, queryFn: () => friendsApi.suggestions() });
}

/** After any friendship change: lists, profiles, counters and chats can all look different. */
function useRefreshSocial() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['friends'] });
    void qc.invalidateQueries({ queryKey: ['profile'] });
    void qc.invalidateQueries({ queryKey: countersKey });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };
}

export function useSendFriendRequest() {
  const refresh = useRefreshSocial();
  return useMutation({ mutationFn: (userId: string) => friendsApi.send(userId), onSuccess: refresh });
}
export function useAcceptRequest() {
  const refresh = useRefreshSocial();
  return useMutation({ mutationFn: (requestId: string) => friendsApi.accept(requestId), onSuccess: refresh });
}
export function useDeclineRequest() {
  const refresh = useRefreshSocial();
  return useMutation({ mutationFn: (requestId: string) => friendsApi.decline(requestId), onSuccess: refresh });
}
export function useCancelRequest() {
  const refresh = useRefreshSocial();
  return useMutation({ mutationFn: (requestId: string) => friendsApi.cancel(requestId), onSuccess: refresh });
}
export function useUnfriend() {
  const refresh = useRefreshSocial();
  return useMutation({ mutationFn: (userId: string) => friendsApi.unfriend(userId), onSuccess: refresh });
}
