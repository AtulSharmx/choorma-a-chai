// One shared ding. Browsers only allow sound after the user has tapped the page,
// so unlockSound() must be called inside a tap (e.g. "Place order").
const ding = typeof Audio === 'undefined' ? null : new Audio('/ding.wav');
let unlocked = false;

export const soundUnlocked = () => unlocked;

export function unlockSound() {
  if (unlocked || !ding) return;
  ding.muted = true;
  ding.play().then(
    () => {
      ding.pause();
      ding.currentTime = 0;
      ding.muted = false;
      unlocked = true;
    },
    () => {},
  );
}

/** Rejects when the browser blocks sound (nobody has tapped the page yet). */
export async function playDing(times = 1) {
  if (!ding) return;
  for (let i = 0; i < times; i++) {
    ding.currentTime = 0;
    await ding.play();
    unlocked = true;
    if (i < times - 1) await new Promise((r) => setTimeout(r, 1300));
  }
}
