const BASE = import.meta.env.VITE_API_URL ?? "/api";
const TOKEN_KEY = "enotary.token";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class RequestError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, payload: { error?: { message?: string; details?: Array<{ path: string; message: string }> } } | null) {
    super(payload?.error?.message ?? "Something went wrong.");
    this.status = status;
    this.fieldErrors = Object.fromEntries(
      (payload?.error?.details ?? []).map((d) => [d.path, d.message]),
    );
  }
}

export async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!options.form) headers["Content-Type"] = "application/json";

  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) throw new RequestError(response.status, payload);
  return payload as T;
}

export const api = {
  register: (body: unknown) => request("/auth/register", { method: "POST", body }),
  login: (body: unknown) => request("/auth/login", { method: "POST", body }),
  me: () => request("/auth/me"),
  services: () => request("/services"),
  createRequest: (body: unknown) => request("/requests", { method: "POST", body }),
  myRequests: () => request("/requests/mine"),
  queue: () => request("/requests/queue"),
  getRequest: (id: number | string) => request(`/requests/${id}`),
  uploadDocument: (id: number, form: FormData) =>
    request(`/requests/${id}/documents`, { method: "POST", form }),
  submit: (id: number) => request(`/requests/${id}/submit`, { method: "POST" }),
  cancel: (id: number) => request(`/requests/${id}/cancel`, { method: "POST" }),
  approve: (id: number, note?: string) =>
    request(`/requests/${id}/approve`, { method: "POST", body: { note } }),
  reject: (id: number, note: string) =>
    request(`/requests/${id}/reject`, { method: "POST", body: { note } }),
  startPayment: (requestId: number) =>
    request("/payments/start", { method: "POST", body: { requestId } }),
  completeMockPayment: (requestId: number) =>
    request("/payments/mock/complete", { method: "POST", body: { requestId } }),
};
