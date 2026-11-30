import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { transportationSummaryApi } from "@/api/transportationSummaryApi";

export const transportationSummaryKeys = {
  all: ["transportation-summaries"],
  byDate: (date) => [...transportationSummaryKeys.all, date],
};

export function useTransportationSummaries(date) {
  return useQuery({
    queryKey: transportationSummaryKeys.byDate(date),
    queryFn: () => transportationSummaryApi.list({ date }),
    enabled: !!date,
  });
}

export function useCreateTransportationSummary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data) => transportationSummaryApi.create(data),
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({
        queryKey: transportationSummaryKeys.byDate(variables?.date),
      });
    },
  });
}

export function useUpdateTransportationSummary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => transportationSummaryApi.update(id, data),
    onMutate: async ({ id, data, date }) => {
      const queryKey = transportationSummaryKeys.byDate(date);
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
    onSuccess: (result, { date }) => {
      if (!result?.id) return;
      queryClient.setQueryData(transportationSummaryKeys.byDate(date), (current) => {
        if (!Array.isArray(current)) return current;
        return current.map((row) => (row.id === result.id ? { ...row, ...result } : row));
      });
    },
    onSettled: (_result, _error, variables) =>
      queryClient.invalidateQueries({
        queryKey: transportationSummaryKeys.byDate(variables?.date),
      }),
  });
}
