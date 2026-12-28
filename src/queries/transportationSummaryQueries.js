import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { transportationSummaryApi } from "@/api/transportationSummaryApi";

export const transportationSummaryKeys = {
  all: ["transportation-summaries"],
  byDate: (date) => [...transportationSummaryKeys.all, date],
  byRange: (startDate, endDate) => [
    ...transportationSummaryKeys.all,
    "range",
    startDate,
    endDate,
  ],
};

export function useTransportationSummaries(date) {
  return useQuery({
    queryKey: transportationSummaryKeys.byDate(date),
    queryFn: () => transportationSummaryApi.list({ date }),
    enabled: !!date,
  });
}

export function useTransportationSummariesInRange(startDate, endDate) {
  const ordered = Boolean(startDate && endDate && startDate <= endDate);
  return useQuery({
    queryKey: transportationSummaryKeys.byRange(startDate, endDate),
    queryFn: () => transportationSummaryApi.list({ startDate, endDate }),
    enabled: ordered,
  });
}

export function useCreateTransportationSummary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => transportationSummaryApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: transportationSummaryKeys.all,
      });
    },
  });
}

export function useUpdateTransportationSummary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => transportationSummaryApi.update(id, data),
    onMutate: async ({ id, data, date, queryKey: requestedKey }) => {
      const queryKey = requestedKey ?? transportationSummaryKeys.byDate(date);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (current) => {
        if (!Array.isArray(current)) return current;
        return current.map((row) => (row.id === id ? { ...row, ...data } : row));
      });
      return { previous, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
    onSuccess: (result, { date, queryKey: requestedKey }) => {
      if (!result?.id) return;
      const queryKey = requestedKey ?? transportationSummaryKeys.byDate(date);
      queryClient.setQueryData(queryKey, (current) => {
        if (!Array.isArray(current)) return current;
        return current.map((row) => (row.id === result.id ? { ...row, ...result } : row));
      });
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: transportationSummaryKeys.all,
      }),
  });
}

export function useDeleteTransportationSummary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, requestAction }) => transportationSummaryApi.remove(id, requestAction),
    onMutate: async ({ id, queryKey }) => {
      if (!queryKey) return {};
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (current) => {
        if (!Array.isArray(current)) return current;
        return current.filter((row) => row.id !== id);
      });
      return { previous, queryKey };
    },
    onError: (_error, _variables, context) => {
      if (context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previous);
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: transportationSummaryKeys.all,
        }),
        queryClient.invalidateQueries({
          queryKey: ["transportation-requests"],
        }),
      ]),
  });
}
