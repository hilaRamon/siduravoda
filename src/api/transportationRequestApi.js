import { apiRequest } from "@/api/base44Client";

function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

const BASE = "/api/transportation-requests";

export const transportationRequestApi = {
  listPending() {
    return apiRequest(`${BASE}/pending`);
  },

  list(filters = {}) {
    return apiRequest(`${BASE}${buildQuery(filters)}`);
  },

  get(id) {
    return apiRequest(`${BASE}/${id}`);
  },

  complete(id, transportations) {
    return apiRequest(`${BASE}/${id}/complete`, {
      method: "POST",
      body: JSON.stringify({ transportations }),
    });
  },

  reopen(id) {
    return apiRequest(`${BASE}/${id}/reopen`, { method: "POST" });
  },

  cancel(id) {
    return apiRequest(`${BASE}/${id}/cancel`, { method: "POST" });
  },
};
