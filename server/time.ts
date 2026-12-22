import type { Settings } from './settings.ts';

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000; // India has no daylight saving, so a fixed offset is exact
const BUSINESS_DAY_START_MS = 8 * 3_600_000; // a business day runs 08:00 → 07:59 next morning

export type OrderType = 'table';

/** Business day ('YYYY-MM-DD') an instant belongs to. 01:00 on the 30th → '…-29'. */
export function businessDay(ms: number): string {
  return new Date(ms + IST_OFFSET_MS - BUSINESS_DAY_START_MS).toISOString().slice(0, 10);
}

/** [start, end) instants of a business day, for "today's sales" and reports. */
export function businessDayRange(day: string): [number, number] {
  const start = Date.parse(`${day}T08:00:00+05:30`);
  return [start, start + DAY_MS];
}

/** '01:45' → '1:45 AM', for customers. */
export function to12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const minuteOfDayIST = (ms: number) => Math.floor(((ms + IST_OFFSET_MS) % DAY_MS) / 60_000);
export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
// [from, to) window that may cross midnight, e.g. 08:00 → 01:45.
export const inWindow = (t: number, from: string, to: string) => {
  const a = toMinutes(from);
  const b = toMinutes(to);
  return a < b ? t >= a && t < b : t >= a || t < b; // the same time twice = all day
};

/** When ordering opens next, for the closed strip: "at 8:00 AM", "tomorrow at 8:00 AM" or "on Monday at 8:00 AM". */
export function nextOpening(ms: number, s: Settings): string {
  const today = Math.floor((ms + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS; // midnight in India
  const opens = [0, 1, 2]
    .map((d) => today + d * DAY_MS + toMinutes(s.openTime) * 60_000)
    .find((t) => t > ms && new Date(businessDay(t)).getUTCDay() !== s.weeklyOffDay)!;
  const days = Math.floor((opens - today) / DAY_MS);
  const day = new Date(opens).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' });
  return `${['', 'tomorrow ', `on ${day} `][days]}at ${to12h(s.openTime)}`;
}

/** null if an order can be placed now, otherwise the reason to show the customer. */
export function orderingClosedReason(ms: number, s: Settings): string | null {
  if (!s.acceptingOrders) return 'We are not taking orders right now.';
  if (new Date(businessDay(ms)).getUTCDay() === s.weeklyOffDay) return 'We are closed today.';
  if (!inWindow(minuteOfDayIST(ms), s.openTime, s.lastOrderTime))
    return `We take orders from ${to12h(s.openTime)} to ${to12h(s.lastOrderTime)}.`;
  return null;
}
