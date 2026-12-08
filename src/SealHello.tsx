import { useState } from 'react';
import { calm } from './seal';

const GREETED = 'margin-seal-hello';
const greeted = () => {
  try {
    return localStorage.getItem(GREETED) === '1';
  } catch {
    return true;
  }
};
/** Ceal only says hello once per browser; starting or declining the tour both count. */
export const markGreeted = () => {
  try {
    localStorage.setItem(GREETED, '1');
  } catch {
    /* Convenience only. */
  }
};

/** On a first visit, Ceal pops up on Home and offers the tour. */
export function SealHello({ start }: { start: () => void }) {
  const [shown, setShown] = useState(() => !greeted()),
    [leaving, setLeaving] = useState(false);
  if (!shown)
    return (
      <button className="text-button demo-link" onClick={start}>
        Try the synthetic demo
      </button>
    );
  return (
    <section className={`seal-hello${leaving ? ' leaving' : ''}`} aria-label="Tour guide">
      <div className="seal seal-hello-figure" aria-hidden="true">
        <span className="seal-art" />
      </div>
      <div className="seal-hello-bubble">
        <p>
          <strong>Hi, I’m Ceal!</strong> I’ll show you how to file a quote from a practice interview.
        </p>
        <div className="seal-hello-actions">
          <button
            className="text-button"
            onClick={() => {
              markGreeted();
              start();
            }}
          >
            Try the synthetic demo
          </button>
          <button
            className="text-button"
            onClick={() => {
              markGreeted();
              setLeaving(true);
              setTimeout(() => setShown(false), calm() ? 0 : 700);
            }}
          >
            No thanks
          </button>
        </div>
      </div>
    </section>
  );
}
