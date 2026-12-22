import { useEffect, useRef, type MouseEvent, type SyntheticEvent } from 'react';

/**
 * True for a moment after a screen or sheet opens. The second tap of a double tap lands on whatever just opened
 * under the finger: it must never place an order or add an item.
 */
export function useJustOpened(ms = 600) {
  const at = useRef(performance.now());
  return () => performance.now() - at.current < ms;
}

/**
 * A native <dialog> (focus trap, Esc and the phone's Back button come with it) that also leaves smoothly:
 * [data-closing] plays its way out in the CSS, and only then does it close. With reduced motion it closes at once.
 */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const close = () => {
    const d = ref.current;
    if (!d?.open || 'closing' in d.dataset) return;
    d.dataset.closing = '';
    const done = () => d.close();
    Promise.all(d.getAnimations().map((a) => a.finished)).then(done, done);
  };
  // A tap outside: pressed and let go there. The dialog's own padding is inside, and so is a text selection that ends outside.
  const pressedOutside = useRef(false);
  const isOutside = (e: MouseEvent) => {
    if (e.target !== ref.current) return false;
    const r = ref.current.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  return {
    close,
    props: {
      ref,
      // React passes a nested dialog's close and Esc up to this one: those aren't ours.
      onClose: (e: SyntheticEvent) => e.target === e.currentTarget && onClose(),
      onCancel: (e: SyntheticEvent) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        close();
      },
      onPointerDown: (e: MouseEvent) => void (pressedOutside.current = isOutside(e)),
      onClick: (e: MouseEvent) => pressedOutside.current && isOutside(e) && close(),
    },
  };
}
