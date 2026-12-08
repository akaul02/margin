import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { equal } from '../../shared/operations.mjs';
import { rememberName, rememberedName } from '../boardPreferences';
import { useDurableDraft } from '../drafts';
import { download, now, removeQuote, required, uid, type BoardComment, type Project, type Quote } from '../model';
import { Dialog, ErrorBox, Field } from '../ui';
import { Evidence, type Change } from '../Workbench';

export function QuoteNotesDialog({
  quote: q,
  project: p,
  close,
  change,
  jump,
  error,
}: {
  quote: Quote;
  project: Project;
  close: () => void;
  change: Change;
  jump: (q: Quote) => void;
  error: string;
}) {
  const [editing, setEditing] = useState<BoardComment | null>(null),
    [generation, setGeneration] = useState(0),
    [busy, setBusy] = useState(false),
    [unsafe, setUnsafe] = useState(false);
  function mayLeave() {
    return (
      !busy &&
      (!unsafe || window.confirm('This writing could not be stored. Download or copy it before leaving. Close and lose the unsaved text?'))
    );
  }
  function leave(action: () => void) {
    if (mayLeave()) action();
  }
  function reset() {
    setEditing(null);
    setGeneration(n => n + 1);
  }
  return (
    <Dialog wide title="Source & notes" close={() => leave(close)}>
      <Evidence quote={q} project={p} jump={quote => leave(() => jump(quote))} />
      <button
        type="button"
        className="text-button delete-link"
        disabled={busy}
        onClick={async () => {
          if (!mayLeave()) return;
          const n = p.comments.filter(c => c.quoteId === q.id).length;
          if (!window.confirm(`Remove this card${n ? ` and its ${n === 1 ? 'note' : `${n} notes`}` : ''}? Undo brings it back.`)) return;
          setBusy(true);
          const ok = await change(next => removeQuote(next, q.id), 'Quote card removed.');
          setBusy(false);
          if (ok) close();
        }}
      >
        <Trash2 size={15} />
        Remove card
      </button>
      <section className="card-comments" aria-label="Human notes on this card">
        <h3>
          Notes <span>{p.comments.filter(c => c.quoteId === q.id).length}</span>
        </h3>
        {p.comments
          .filter(c => c.quoteId === q.id)
          .map(c => (
            <article className="card-comment" key={c.id}>
              <div>
                <strong>{c.by}</strong>
                <small>{new Date(c.updatedAt).toLocaleString()}</small>
              </div>
              <p>{c.body}</p>
              <div className="comment-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    leave(() => {
                      setEditing(c);
                      setGeneration(n => n + 1);
                    })
                  }
                >
                  Edit note
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={async () => {
                    if (!mayLeave()) return;
                    if (!window.confirm('Remove this note? A restore point will keep the previous version.')) return;
                    setBusy(true);
                    try {
                      if (
                        await change(next => {
                          const current = next.comments.find(x => x.id === c.id);
                          if (!equal(current, c)) throw new Error('This note changed. Review its current version before removing it.');
                          next.comments = next.comments.filter(x => x.id !== c.id);
                        }, 'Card note removed.')
                      ) {
                        if (editing?.id === c.id) reset();
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Remove note
                </button>
              </div>
            </article>
          ))}
        <NoteEditor
          key={`${editing?.id ?? 'new'}:${generation}`}
          project={p}
          quote={q}
          editing={editing}
          busy={busy}
          setBusy={setBusy}
          change={change}
          reset={reset}
          unsafe={setUnsafe}
          error={error}
        />
      </section>
    </Dialog>
  );
}
function NoteEditor({
  project,
  quote,
  editing,
  busy,
  setBusy,
  change,
  reset,
  error,
  unsafe,
}: {
  project: Project;
  quote: Quote;
  editing: BoardComment | null;
  unsafe: (value: boolean) => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  change: Change;
  reset: () => void;
  error: string;
}) {
  const draft = useDurableDraft(
    {
      projectId: project.id,
      kind: 'note',
      label: editing ? 'Unfinished card note edit' : 'Unfinished card note',
      entityId: editing?.id,
      quoteId: quote.id,
      base: editing,
    },
    { by: editing?.by ?? rememberedName(), body: editing?.body ?? '' },
  );
  const { by, body } = draft.value;
  useEffect(() => {
    unsafe(!!draft.error && draft.dirty);
    return () => unsafe(false);
  }, [draft.error, draft.dirty]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (draft.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [draft.dirty]);
  return (
    <form
      onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        const submitted = { by, body };
        setBusy(true);
        try {
          if (
            await change(
              next => {
                const name = required(by, 'Your name', 80),
                  date = now();
                required(body, 'Note', 20_000);
                if (!next.quotes.some(q => q.id === quote.id))
                  throw new Error('The quote was removed. Your writing draft is kept for recovery.');
                if (editing) {
                  const c = next.comments.find(c => c.id === editing.id);
                  if (!c || !equal(c, editing))
                    throw new Error(
                      'This note changed while you were writing. Your draft is saved; use Draft recovery to keep it as a separate note.',
                    );
                  c.by = name;
                  c.body = body;
                  c.updatedAt = date;
                } else
                  next.comments.push({ id: uid(), quoteId: quote.id, by: name, body, author: 'user', createdAt: date, updatedAt: date });
              },
              editing ? 'Card note updated.' : 'Your note was added to this card.',
            )
          ) {
            rememberName(submitted.by);
            if (draft.clear(submitted)) reset();
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Your name">
        <input
          disabled={busy}
          required
          maxLength={80}
          value={by}
          onChange={e => draft.update({ by: e.target.value, body })}
          placeholder="Name or initials"
        />
      </Field>
      <Field label={editing ? 'Edit your note' : 'Your note'}>
        <textarea
          disabled={busy}
          required
          rows={4}
          maxLength={20_000}
          value={body}
          onChange={e => draft.update({ by, body: e.target.value })}
          placeholder="Write what you want to discuss…"
        />
      </Field>
      <p className="small muted" role="status">
        {draft.saved ? 'Writing draft saved on this device. Closing keeps it in Draft recovery.' : ''}
      </p>
      <ErrorBox error={draft.error || error} />
      {draft.error && (
        <button type="button" onClick={() => download('margin-unsaved-writing.json', draft.raw())}>
          Download this writing now
        </button>
      )}
      <div className="dialog-actions">
        {editing && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!draft.error || window.confirm('This writing could not be stored. Close and lose the unsaved text?')) reset();
            }}
          >
            Close edit · keep draft
          </button>
        )}
        <button className="primary" disabled={busy}>
          {editing ? 'Save note' : 'Add note'}
        </button>
      </div>
    </form>
  );
}
