import { useEffect, useId, useRef, useState } from 'react';

interface Props {
  open: boolean;
  /** Signed-in players can turn the dialog off for good; guests can't. */
  signedIn: boolean;
  onClose: (dontShowAgain: boolean) => void;
  onRules: () => void;
}

const VALUES: [string, number][] = [
  ['A', 1],
  ['J', 11],
  ['Q', 12],
  ['K', 13],
];

/**
 * First-visit rules, as a modal. Built on the native <dialog>: focus is
 * trapped inside, Escape or a tap on the backdrop closes it, and focus goes
 * back where it was.
 */
export function WelcomeDialog({ open, signedIn, onClose, onRules }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [dontShow, setDontShow] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      closeRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const close = () => onClose(signedIn && dontShow);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-md border-2 border-ink bg-card p-0 text-ink backdrop:bg-ink/50"
    >
      <div className="flex flex-col gap-4 p-5">
        <div>
          <p className="eyebrow">Welcome</p>
          <h2 id={titleId} className="font-display text-3xl font-extrabold">
            How to play 24
          </h2>
        </div>

        <p className="leading-relaxed">
          You get four cards. Use <strong>each card once</strong>, with <strong>+ − × ÷</strong>, to make{' '}
          <strong className="rounded bg-mark px-1.5">24</strong>.
        </p>

        <div>
          <p className="mb-2 text-sm font-semibold">Picture cards and the ace are numbers too</p>
          <ul className="grid grid-cols-4 gap-2" aria-label="Card values">
            {VALUES.map(([card, value]) => (
              <li
                key={card}
                className="flex flex-col items-center rounded-md border-2 border-ink bg-paper py-2"
              >
                <span className="font-display text-3xl font-extrabold leading-none">{card}</span>
                <span className="mt-1 text-sm font-bold">= {value}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-md bg-tile px-3 py-2 text-sm">
          <p className="font-semibold">Example: 2, 3, 4, 6</p>
          <p className="font-display text-lg font-bold">4 × 6 × (3 − 2) = 24</p>
        </div>

        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed">
          <li>
            <strong>Buzz in</strong> as soon as you see it. You then have 5 seconds to touch a card and 10 to finish.
          </li>
          <li>
            Think it can’t be done? Call <strong>No solution</strong>. Some hands really are impossible.
          </li>
          <li>A wrong buzz or call gives a point to everyone else still in the hand.</li>
          <li>A match is 13 hands. Most points wins.</li>
        </ul>

        {signedIn ? (
          <label className="flex min-h-[44px] items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5 accent-ink"
              checked={dontShow}
              onChange={(e) => setDontShow(e.target.checked)}
            />
            Don’t show this again
          </label>
        ) : (
          <p className="text-xs text-muted">Sign in to stop seeing this each visit.</p>
        )}

        <div className="flex flex-col gap-2">
          <button ref={closeRef} type="button" className="btn-primary h-12" onClick={close}>
            Let’s play
          </button>
          <button
            type="button"
            className="min-h-[44px] text-sm font-semibold underline"
            onClick={() => {
              close();
              onRules();
            }}
          >
            Read the full rules
          </button>
        </div>
      </div>
    </dialog>
  );
}
