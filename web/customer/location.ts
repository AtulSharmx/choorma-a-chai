import { useState } from 'react';
import { distanceM } from '../../server/geo.ts';
import type { Status } from './cart.ts';
import { judgeFix } from './flow.ts';

// "Use my current location": a real, fresh reading from the phone's GPS (never an old saved one),
// checked against the delivery area. The server checks the distance again when the order is placed.

type Fix = { lat: number; lng: number; accuracy: number }; // accuracy: ± metres
export type Located =
  | { state: 'idle' }
  | { state: 'checking'; accuracy?: number }
  | ({ state: 'ok' | 'far' | 'weak'; distance: number } & Fix)
  | { state: 'blocked' | 'failed'; message: string };

const LISTEN_MS = 10_000; // keep listening this long for a better reading
const GOOD_ENOUGH_M = 30; // stop early once the reading is this exact

/** Watches the GPS for up to 10 s and keeps the most exact reading. */
function findMe(onProgress: (accuracy: number) => void): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext || !navigator.geolocation) return reject(new Error('unsupported'));
    let best: Fix | null = null;
    const stop = () => {
      navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
    };
    const finish = () => {
      stop();
      best ? resolve(best) : reject(new Error('unavailable'));
    };
    const watch = navigator.geolocation.watchPosition(
      (p) => {
        const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) };
        if (!best || fix.accuracy < best.accuracy) best = fix;
        onProgress(best.accuracy);
        if (best.accuracy <= GOOD_ENOUGH_M) finish();
      },
      (e) => {
        if (e.code !== e.PERMISSION_DENIED) return; // timeouts etc.: keep waiting for the timer
        stop();
        reject(new Error('denied'));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: LISTEN_MS },
    );
    const timer = setTimeout(finish, LISTEN_MS);
  });
}

const FAILED: Record<string, Located> = {
  denied: {
    state: 'blocked',
    message: 'Location is blocked for this site. To allow it, tap the lock icon next to the web address, then Permissions, then Location: Allow.',
  },
  unsupported: { state: 'failed', message: "This page can't use your phone's location." },
  unavailable: { state: 'failed', message: "Couldn't find your location. Turn on Location (GPS) and try again." },
};

/** The delivery-area check, shared by the menu strip and the checkout. */
export function useDeliveryCheck(delivery?: Status['delivery']) {
  const [located, setLocated] = useState<Located>({ state: 'idle' });
  function locate() {
    if (!delivery || located.state === 'checking') return;
    setLocated({ state: 'checking' });
    findMe((accuracy) => setLocated({ state: 'checking', accuracy })).then(
      (fix) => {
        const distance = distanceM(fix, delivery.cafe);
        setLocated({ state: judgeFix(distance, fix.accuracy, delivery.radiusM), distance, ...fix });
      },
      (e: Error) => setLocated(FAILED[e.message] ?? FAILED.unavailable),
    );
  }
  return { located, locate };
}
