import { useEffect, useState, type AnchorHTMLAttributes } from 'react';
import { flushSync } from 'react-dom';

// Tiny router: real URLs, so the phone's back button and reloads behave.
/** `together`: state to change in the same step as the screen, so the old screen is never seen without its content. */
export function navigate(to: string, { replace = false, together }: { replace?: boolean; together?: () => void } = {}) {
  const go = () => {
    // `from` lets a back arrow step back (keeping the place on the page) instead of opening the page again.
    history[replace ? 'replaceState' : 'pushState'](replace ? history.state : { from: location.pathname }, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
    together?.();
    scrollTo({ top: 0, behavior: 'instant' });
  };
  // Customer screens fade into each other where the browser can (styles.css, "Between screens"). The dashboard
  // switches at once: staff do it all day.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || calm || location.pathname.startsWith('/admin')) return go();
  document.startViewTransition(() => flushSync(go)).ready.catch(() => {}); // skipped (e.g. tab in the background): fine
}

export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    addEventListener('popstate', update);
    return () => removeEventListener('popstate', update);
  }, []);
  return path;
}

/** `back`: an arrow back to `to`. */
export function Link({ to, back, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; back?: boolean }) {
  return (
    <a
      href={to}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        if (back && history.state?.from === to) return history.back();
        navigate(to);
      }}
      {...props}
    />
  );
}
