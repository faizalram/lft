export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Permintaan gagal (${res.status})`);
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "NotAllowedError") return "Jendela passkey ditutup. Coba lagi.";
    if (e.name === "TypeError" && /fetch|network|load/i.test(e.message)) return "Tidak ada koneksi. Cek internet lalu coba lagi.";
    return e.message;
  }
  return "Ada yang salah. Coba lagi.";
}
