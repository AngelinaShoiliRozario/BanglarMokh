import type { Booking, CreateBookingBody, CreateServiceBody, UpdateServiceBody } from '@banglarmokh/contracts';
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { bookingsApi, servicesApi, type Page, type ServiceFilter } from '../endpoints';

/** Every key starts with "services" or "bookings", so one call can refresh a whole group. */
export const serviceKeys = {
  list: (f: ServiceFilter) => ['services', 'list', f] as const,
  bookings: (role: 'customer' | 'provider') => ['bookings', role] as const,
};

type BookingPages = InfiniteData<Page<Booking>>;

export function useServices(filter: ServiceFilter) {
  return useInfiniteQuery({
    queryKey: serviceKeys.list(filter),
    queryFn: ({ pageParam }) => servicesApi.list({ ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

const refreshServices = (qc: QueryClient) => qc.invalidateQueries({ queryKey: ['services', 'list'] });

export function useCreateService() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (body: CreateServiceBody) => servicesApi.create(body), onSuccess: () => void refreshServices(qc) });
}

export function useUpdateService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateServiceBody }) => servicesApi.update(id, body),
    onSuccess: () => void refreshServices(qc),
  });
}

export function useDeleteService() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => servicesApi.remove(id), onSuccess: () => void refreshServices(qc) });
}

export function useBookService() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CreateBookingBody }) => servicesApi.book(id, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['bookings'] }),
  });
}

export function useContactService() {
  return useMutation({ mutationFn: (id: string) => servicesApi.contact(id) });
}

export function useBookings(role: 'customer' | 'provider') {
  return useInfiniteQuery({
    queryKey: serviceKeys.bookings(role),
    queryFn: ({ pageParam }) => bookingsApi.list(role, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Puts the changed booking into both lists (customer and provider view) without waiting for the server again. */
function replaceBooking(qc: QueryClient, b: Booking): void {
  qc.setQueriesData<BookingPages>({ queryKey: ['bookings'] }, (old) =>
    old && { ...old, pages: old.pages.map((pg) => ({ ...pg, items: pg.items.map((x) => (x.id === b.id ? b : x)) })) },
  );
}

export function useSetBookingStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'accepted' | 'declined' | 'completed' | 'cancelled' }) => bookingsApi.setStatus(id, status),
    onSuccess: (b) => {
      replaceBooking(qc, b);
      void refreshServices(qc); // finished jobs change the numbers on the service card
    },
  });
}

export function useRateBooking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, rating }: { id: string; rating: number }) => bookingsApi.rate(id, rating),
    onSuccess: (b) => {
      replaceBooking(qc, b);
      void refreshServices(qc);
    },
  });
}

export function useContactBooking() {
  return useMutation({ mutationFn: (id: string) => bookingsApi.contact(id) });
}
