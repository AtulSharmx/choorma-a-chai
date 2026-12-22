export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Live updates. Closed as soon as the page is left: the browser keeps left pages alive for its Back button,
 * and on a plain connection only six can be open at once, after which the whole site stalls. main.tsx reloads a page that comes back.
 */
export function liveEvents(url: string) {
  const events = new EventSource(url);
  addEventListener('pagehide', () => events.close(), { once: true });
  return events;
}

/**
 * An order's status: live, and checked again every 5 seconds and when the phone wakes up,
 * because a live connection can die without anyone noticing when the network changes, and some networks block it.
 */
export function watchOrder(id: string, onStatus: (status: string) => void) {
  const events = liveEvents(`/api/orders/${id}/events`); // reconnects by itself
  let news = 0; // a slow answer must not undo something newer
  const tell = (status: string) => {
    news++;
    onStatus(status);
  };
  events.onmessage = (e) => tell(JSON.parse(e.data).status);
  const check = () => {
    const asked = news;
    api<{ status: string }>(`/orders/${id}`).then((o) => asked === news && tell(o.status), () => {});
  };
  const onWake = () => {
    if (document.visibilityState === 'visible') check();
  };
  check(); // knowing where it starts is what makes a later change noticeable
  const timer = setInterval(() => {
    if (!document.hidden) check();
  }, 5_000);
  document.addEventListener('visibilitychange', onWake);
  return () => {
    events.close();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onWake);
  };
}

// Relative URLs only, so the same build works on localhost, the LAN IP and the real domain.
export async function api<T>(path: string, body?: object): Promise<T> {
  const res = await fetch(
    '/api' + path,
    body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  ).catch(() => {
    throw new ApiError('No internet connection. Check it and try again.', 0);
  });
  if (res.status === 401) dispatchEvent(new Event('session-ended')); // the dashboard goes back to its login
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'Something went wrong. Please try again.', res.status);
  return data;
}
