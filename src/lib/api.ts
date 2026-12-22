const BASE = import.meta.env.VITE_API_URL ?? "/api";
const TOKEN_KEY = "enotary.token";

/** True only in the hosted demo build, which has no server behind it. */
export const isDemo = import.meta.env.VITE_DEMO === "true";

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

async function demo() {
  const backend = await import("../demo/backend");
  return {
    ...backend,
    async run<T>(work: () => Promise<T>): Promise<T> {
      try {
        return await work();
      } catch (error) {
        if (error instanceof backend.DemoError) {
          throw new RequestError(error.status, {
            error: { message: error.message, details: error.details },
          });
        }
        throw error;
      }
    },
  };
}

/** Downloads need the auth header, so a plain link to the API would be refused. */
export async function fetchDocument(id: number): Promise<Blob> {
  if (import.meta.env.VITE_DEMO === "true") {
    const { run, demoFile } = await demo();
    return run(() => demoFile(id, getToken()));
  }
  const response = await fetch(`${BASE}/documents/${id}`, {
    headers: { Authorization: `Bearer ${getToken() ?? ""}` },
  });
  if (!response.ok) throw new RequestError(response.status, await response.json().catch(() => null));
  return response.blob();
}

export async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; form?: FormData } = {},
): Promise<T> {
  if (import.meta.env.VITE_DEMO === "true") {
    const { run, demoRequest } = await demo();
    return run(() => demoRequest<T>(path, options, getToken()));
  }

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
