import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { load, save } from '../storage.ts';

const phone = () => matchMedia('(max-width: 700px)');
const OPEN_W = 232; // same as --side-w in admin.css
const railW = () => (phone().matches ? 0 : 64); // a phone has no rail: closed, the drawer is off screen
const MOVE_PX = 8; // moved less than this: a click, not a slide
const SLIDE_PX = 30; // how far a slide must go to count
const SWIPE_PX = 40; // same for a two-finger swipe on a touchpad

/** Where a sideways slide leaves the sidebar: right opens it, left closes it, a small nudge changes nothing. */
export const afterSlide = (collapsed: boolean, dx: number) => (dx >= SLIDE_PX ? false : dx <= -SLIDE_PX ? true : collapsed);

/**
 * The sidebar opens and closes with one click anywhere that isn't a link or button, by sliding it
 * with a finger or the mouse, or with a two-finger swipe on a touchpad. On a phone it opens over the page.
 */
export function useSidebar() {
  const [collapsed, setState] = useState(() => phone().matches || load('sidebarCollapsed', false));
  const setCollapsed = (v: boolean) => {
    setState(v);
    save('sidebarCollapsed', v);
  };
  const rootRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const justSlid = useRef(false);

  useEffect(() => {
    const nav = navRef.current!;
    // Touchpad swipe: fingers to the right open it, to the left close it. preventDefault stops the browser's "back".
    let sum = 0;
    let quiet = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      sum += e.deltaX;
      clearTimeout(quiet);
      quiet = window.setTimeout(() => (sum = 0), 200);
      if (Math.abs(sum) >= SWIPE_PX) setCollapsed(sum > 0);
    };
    nav.addEventListener('wheel', onWheel, { passive: false });
    // A window narrowed to phone width shouldn't end up covered by the sidebar. This isn't the owner's choice, so it isn't saved.
    const onResize = (e: MediaQueryListEvent) => setState(e.matches || load('sidebarCollapsed', false));
    phone().addEventListener('change', onResize);
    // The menu button in a phone's header (SideButton).
    const onOpen = () => setState(false);
    addEventListener('open-sidebar', onOpen);
    return () => {
      nav.removeEventListener('wheel', onWheel);
      phone().removeEventListener('change', onResize);
      removeEventListener('open-sidebar', onOpen);
    };
  }, []);

  const navProps = {
    ref: navRef,
    onPointerDown(down: ReactPointerEvent<HTMLElement>) {
      if (down.button !== 0) return;
      const { clientX: x, clientY: y } = down;
      const startW = navRef.current!.offsetWidth;
      let moved = false;

      // On the window, not the sidebar: the release often happens outside it, and a missed release would leave it stuck to the mouse.
      const end = (dx: number) => {
        removeEventListener('pointermove', onMove);
        removeEventListener('pointerup', onUp);
        removeEventListener('pointercancel', onCancel);
        removeEventListener('blur', onCancel);
        const root = rootRef.current;
        if (!moved || !root) return;
        justSlid.current = true; // the click the browser sends after a slide isn't a click
        setTimeout(() => (justSlid.current = false), 50);
        const next = afterSlide(collapsed, dx);
        root.classList.remove('side-dragging');
        root.style.removeProperty('--side-w');
        root.classList.toggle('collapsed', next); // React won't rewrite the class if the state ends up the same
        setCollapsed(next);
      };
      const onUp = (e: PointerEvent) => end(e.clientX - x);
      const onCancel = () => end(0);
      const onMove = (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.buttons === 0) return end(0); // released where the browser couldn't tell us
        const dx = e.clientX - x;
        const root = rootRef.current!;
        if (!moved) {
          if (Math.abs(dx) < MOVE_PX || Math.abs(dx) < Math.abs(e.clientY - y)) return;
          moved = true;
          root.classList.add('side-dragging');
        }
        const w = Math.min(OPEN_W, Math.max(railW(), startW + dx));
        root.style.setProperty('--side-w', `${w}px`);
        root.classList.toggle('collapsed', w < (OPEN_W + railW()) / 2);
      };
      addEventListener('pointermove', onMove);
      addEventListener('pointerup', onUp);
      addEventListener('pointercancel', onCancel);
      addEventListener('blur', onCancel);
    },
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (justSlid.current) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const target = e.target as Element;
      if (target.closest('a')) {
        if (phone().matches) setCollapsed(true); // on a phone, get out of the way of the page it opens
      } else if (!target.closest('button')) {
        setCollapsed(!collapsed);
      }
    },
    onDragStart(e: DragEvent<HTMLElement>) {
      e.preventDefault(); // a link dragged by the browser would interrupt the slide
    },
  };

  return { collapsed, setCollapsed, rootRef, navProps };
}
