import { useEffect, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { useDialog } from '../customer/dialog.ts';
import { AlertIcon, CheckIcon, CloseIcon, MenuIcon } from '../icons.tsx';

/** Every screen starts with this: title on the left, that screen's controls on the right. */
export const PageHead = ({
  title,
  sub,
  children,
  ref,
}: {
  title: string;
  sub?: string;
  children?: ReactNode;
  ref?: Ref<HTMLElement>;
}) => (
  <header className="topbar" ref={ref}>
    {/* Phone only (CSS): opens the sidebar. */}
    <button className="icon-button side-open" aria-label="Open the menu" onClick={() => dispatchEvent(new Event('open-sidebar'))}>
      <MenuIcon />
    </button>
    <div className="topbar-title">
      <h1>{title}</h1>
      {sub && <p className="muted">{sub}</p>}
    </div>
    {children && <div className="topbar-controls">{children}</div>}
  </header>
);

/** Until a screen's data arrives: a quiet line, or what went wrong and a way to try again. */
export const Loading = ({ error, retry }: { error: string; retry: () => void }) =>
  error ? (
    <p className="banner off" role="alert">
      {error}
      <button onClick={retry}>Try again</button>
    </p>
  ) : (
    <p className="loading" role="status">
      Loading…
    </p>
  );

/** Only the newest request counts: a slow older answer never replaces a newer one. */
export function useLatest() {
  const last = useRef(0);
  return <T,>(p: Promise<T>, ok: (v: T) => void, fail: (message: string) => void) => {
    const id = ++last.current;
    return p.then(
      (v) => {
        if (id === last.current) ok(v);
      },
      (e) => {
        if (id === last.current) fail(e.message);
      },
    );
  };
}

/** "Saved", or why not, in view wherever the page is scrolled to. An error stays until it's closed or the next try. */
export function useToast() {
  const [t, setT] = useState({ text: '', bad: false, show: false });
  const timer = useRef(0);
  const hide = () => {
    clearTimeout(timer.current);
    setT((x) => ({ ...x, show: false })); // the words stay while it slides away
  };
  const say = (text: string, bad = false) => {
    clearTimeout(timer.current);
    setT({ text, bad, show: true });
    timer.current = window.setTimeout(hide, bad ? 12_000 : 4_000);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  /** Runs a save, says how it went, and answers whether it worked. */
  const run = (p: Promise<unknown>, done?: string) =>
    p.then(
      () => {
        if (done) say(done);
        else hide();
        return true;
      },
      (e) => {
        say(e.message, true);
        return false;
      },
    );
  const toast = (
    <div className={`toast${t.show ? ' show' : ''}${t.bad ? ' bad' : ''}`} role={t.bad ? 'alert' : 'status'}>
      {t.bad ? <AlertIcon size={20} /> : <CheckIcon size={20} />}
      <p>{t.text}</p>
      <button className="icon-button" aria-label="Close" tabIndex={t.show ? 0 : -1} onClick={hide}>
        <CloseIcon />
      </button>
    </div>
  );
  return { say, run, toast };
}

type Question = {
  title: string;
  text?: string;
  action: string; // the button that does it: "Delete coupon"
  keep?: string; // the button that doesn't
  danger?: boolean;
  input?: { label: string; value?: string };
};

/** "Are you sure?" and "What's the name?" in the dashboard's own style. Answers null when the person backs out. */
export function useAsk() {
  const [q, setQ] = useState<Question & { answer: (v: string | null) => void }>();
  const ask = (question: Question) => new Promise<string | null>((answer) => setQ({ ...question, answer }));
  const dialog = q && (
    <AskDialog
      q={q}
      onClose={(v) => {
        setQ(undefined);
        q.answer(v);
      }}
    />
  );
  return { ask, dialog };
}

function AskDialog({ q, onClose }: { q: Question; onClose: (v: string | null) => void }) {
  const answer = useRef<string | null>(null);
  const { close, props } = useDialog(() => onClose(answer.current));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = String(new FormData(e.currentTarget).get('answer') ?? 'yes').trim();
    if (!typed) return;
    answer.current = typed;
    close();
  }
  return (
    <dialog {...props} className="ask" aria-labelledby="ask-title">
      <form onSubmit={submit}>
        <h2 id="ask-title">{q.title}</h2>
        {q.text && <p>{q.text}</p>}
        {q.input && (
          <label className="field">
            {q.input.label}
            <input
              name="answer"
              required
              maxLength={40}
              defaultValue={q.input.value}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
        )}
        <div className="ask-buttons">
          <button type="button" onClick={close}>
            {q.keep ?? 'Cancel'}
          </button>
          <button className={q.danger ? 'primary danger' : 'primary'}>{q.action}</button>
        </div>
      </form>
    </dialog>
  );
}
