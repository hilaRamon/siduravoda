import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { transportationRequestApi } from "@/api/transportationRequestApi";
import { transportationSummaryKeys } from "@/queries/transportationSummaryQueries";

export const transportationRequestKeys = {
  all: ["transportation-requests"],
  pending: () => [...transportationRequestKeys.all, "pending"],
  list: (filters) => [...transportationRequestKeys.all, "list", filters],
  detail: (id) => [...transportationRequestKeys.all, "detail", id],
};

const PENDING_REFRESH_MS = 60_000;

export function usePendingTransportationRequests() {
  return useQuery({
    queryKey: transportationRequestKeys.pending(),
    queryFn: () => transportationRequestApi.listPending(),
    refetchInterval: PENDING_REFRESH_MS,
  });
}

export function useTransportationRequests(filters, { enabled = true } = {}) {
  return useQuery({
    queryKey: transportationRequestKeys.list(filters),
    queryFn: () => transportationRequestApi.list(filters),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useTransportationRequest(id) {
  return useQuery({
    queryKey: transportationRequestKeys.detail(id),
    queryFn: () => transportationRequestApi.get(id),
    enabled: !!id,
  });
}

export function useCompleteTransportationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, transportations }) =>
      transportationRequestApi.complete(id, transportations),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: transportationRequestKeys.all });
      queryClient.invalidateQueries({ queryKey: transportationSummaryKeys.all });
    },
  });
}

export function useReopenTransportationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }) => transportationRequestApi.reopen(id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: transportationRequestKeys.all }),
  });
}

export function useCancelTransportationRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }) => transportationRequestApi.cancel(id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: transportationRequestKeys.all }),
  });
}
