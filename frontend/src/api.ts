export interface Note { id: number; title: string; content: string; tags: string[]; updatedAt: string }
export type Draft = { id?: number; title: string; content: string; tags: string };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem("token");
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
  });
  if (res.status === 401 && token) {
    localStorage.removeItem("token");
    location.reload();
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Request failed (${res.status}). Check that the API is running.`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  auth: (mode: "login" | "register", email: string, password: string) =>
    request<{ token: string }>(`/api/auth/${mode}`, { method: "POST", body: JSON.stringify({ email, password }) }),
  list: (q: string, tag: string, signal?: AbortSignal) =>
    request<Note[]>(`/api/notes?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}`, { signal }),
  save: ({ id, title, content, tags }: Draft) =>
    request<Note>(id ? `/api/notes/${id}` : "/api/notes", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify({ title, content, tags: tags.split(",") }),
    }),
  remove: (id: number) => request<void>(`/api/notes/${id}`, { method: "DELETE" }),
};
