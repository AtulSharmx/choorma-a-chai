export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Relative URLs only, so the same build works on localhost, the LAN IP and the real domain.
export async function api<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(
    '/api' + path,
    body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status);
  return data;
}
