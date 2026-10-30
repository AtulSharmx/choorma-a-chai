import { api } from './api.ts';

// Web Push for "your order is ready". Needs HTTPS (or localhost). On iPhone it only works once the
// site is added to the Home Screen; the in-page alarm and the token screen cover everyone else.

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let key: Promise<string | null> | undefined;
export const pushKey = () => (key ??= api<{ key: string | null }>('/push/key').then((r) => r.key, () => null));

const toBytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const save = (sub: PushSubscription) => api('/push/subscribe', { subscription: sub.toJSON() });

/** Already subscribed on this browser? Then quietly re-link it to this phone's latest order. */
export async function refreshPush(): Promise<boolean> {
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  if (sub) await save(sub).catch(() => {});
  return !!sub;
}

/** Call from a tap: asks the browser's permission first, while the tap still counts. */
export async function enablePush(): Promise<boolean> {
  const permission = await Notification.requestPermission();
  const publicKey = await pushKey();
  if (permission !== 'granted' || !publicKey) return false;
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) }));
  await save(sub);
  return true;
}
