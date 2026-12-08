import { useEffect, useState } from 'react';
import { ArrowDownToLine, FolderInput, UsersRound } from 'lucide-react';
import { HostedHandoffDialog, HostedJoinDialog } from '../HostedSharing';
import { useWorkspaceServices } from '../WorkspaceContext';
import { boardCSV, commentsCSV, download, exportProject, type Project, type SharedConnection } from '../model';
import { Dialog, ErrorBox, Field } from '../ui';

export type CollaborationControls = { connection?: SharedConnection; create: () => Promise<void>; join: (id: string) => Promise<void> };

type HandoffProps = {
  project: Project;
  close: () => void;
  restore: () => void;
  collaboration: CollaborationControls;
};

export function HandoffDialog(props: HandoffProps) {
  const { hosted } = useWorkspaceServices();
  return hosted ? <HostedHandoffDialog {...props} /> : <LocalHandoffDialog {...props} />;
}

function LocalHandoffDialog({ project: p, close, restore, collaboration }: HandoffProps) {
  const { collaboration: service } = useWorkspaceServices();
  const [available, setAvailable] = useState<boolean | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void service.sharingAvailable().then(available => {
      if (active) setAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [service]);
  const name = p.name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase();
  return (
    <Dialog wide title="Work together" close={close}>
      <section className="share-option">
        <h3>On this computer</h3>
        <p>Open Margin in a second browser here and join with the room ID. Saved edits show up in both.</p>
        {collaboration.connection ? (
          <Field label="Local room ID">
            <input readOnly value={collaboration.connection.roomId} onFocus={e => e.target.select()} />
          </Field>
        ) : (
          <button
            className="primary"
            disabled={!available || busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await collaboration.create();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <UsersRound size={17} />
            Start local live session
          </button>
        )}
        {available === false && <p className="small muted">Live sessions need Margin's local server running.</p>}
        <ErrorBox error={error} />
      </section>
      <section className="share-option">
        <h3>Send a copy</h3>
        <p>
          Download a copy and send it however your lab shares files. The other person opens it as their own project. Copies don't merge
          back.
        </p>
        <div className="button-row">
          <button onClick={() => download(`${name}.margin.json`, exportProject(p))}>
            <ArrowDownToLine size={16} />
            Download a copy
          </button>
          <button onClick={restore}>
            <FolderInput size={16} />
            Open a copy
          </button>
        </div>
      </section>
      <p className="share-csv">
        Spreadsheets{' '}
        <button
          className="text-button"
          disabled={!p.quotes.length}
          onClick={() => download(`${name}-board.csv`, boardCSV(p, 'spreadsheet'), 'text/csv;charset=utf-8')}
        >
          Board CSV
        </button>{' '}
        <button className="text-button" onClick={() => download(`${name}-notes.csv`, commentsCSV(p), 'text/csv;charset=utf-8')}>
          Notes CSV
        </button>
        {!p.quotes.length && <span> File a quote to download the board.</span>}
      </p>
    </Dialog>
  );
}

function LocalJoinRoomDialog({ join, close }: { join: (id: string) => Promise<void>; close: () => void }) {
  const [id, setId] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <Dialog title="Join a local board" subtitle="Paste the room ID from the other browser." close={close}>
      <form
        onSubmit={async e => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError('');
          try {
            await join(id);
            close();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Local room ID">
          <input
            required
            data-autofocus
            value={id}
            maxLength={100}
            onChange={e => setId(e.target.value)}
            placeholder="Paste the ID from Work together"
          />
        </Field>
        <ErrorBox error={error} />
        <div className="dialog-actions">
          <button type="button" onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Join board
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function JoinRoomDialog(props: { close: () => void; join: (id: string) => Promise<void> }) {
  const { hosted } = useWorkspaceServices();
  return hosted ? <HostedJoinDialog {...props} /> : <LocalJoinRoomDialog {...props} />;
}
