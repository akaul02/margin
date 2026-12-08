import { useEffect, useState, type CSSProperties } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  FileText,
  FolderOpen,
  Highlighter,
  History,
  Keyboard,
  LockKeyhole,
  MoreHorizontal,
  GitBranch,
  MessageSquare,
  Pencil,
  Plus,
  Quote as QuoteIcon,
  Search,
  Settings2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  removeTranscript,
  removeMemo,
  removeCode,
  addCode,
  assignQuote,
  turnRoleLabel,
  moveCard,
  boardCSV,
  codeCSV,
  download,
  exportProject,
  mergeCodes,
  now,
  quoteCSV,
  themeCSV,
  removeQuote,
  saveQuoteCard,
  renameCode,
  required,
  setRole,
  uid,
  type Code,
  type Memo,
  type Project,
  type Quote,
  type Transcript,
  type Turn,
} from './model';
import { ErrorBox, Empty, Dialog, CodeDot } from './ui';
import { Workbench, HistoryPanel } from './Workbench';
import { useTutorial } from './tutorial';
import { DisplayMenu, useDisplay } from './Display';
import { equal } from '../shared/operations.mjs';
import { useWorkspaceSession } from './useWorkspaceSession';
import { ConflictDialog } from './Conflicts';
import { DraftRecovery } from './DraftRecovery';
import { QuoteBoard, GroupDialog, groupPapers, splitTitle } from './Board';
import { Tip, useTips, groupKeys, Kbd, UNGROUPED_KEY } from './guidance';
import { demoProject } from './demo';
import { useWorkspaceServices } from './WorkspaceContext';
import { JoinRoomDialog } from './dialogs/BoardSharingDialogs';
import { NewProjectDialog } from './dialogs/NewProjectDialog';
import { ImportDialog } from './dialogs/ImportDialog';
import { RestoreDialog } from './dialogs/RestoreDialog';
import { PassageDialog } from './dialogs/PassageDialog';
import { CodeDialog } from './dialogs/CodeDialog';
import { RolesDialog } from './dialogs/RolesDialog';
import { MemoDialog } from './dialogs/MemoDialog';
import { KeysDialog } from './dialogs/KeysDialog';
import { DeleteProjectDialog } from './dialogs/DeleteProjectDialog';
import { RenameDialog } from './dialogs/RenameDialog';
import { QuoteCard } from './QuoteCard';
import { HighlightedText } from './HighlightedText';
import { type Selection, plural, roleLabel } from './format';
type Modal = 'new' | 'import' | 'restore' | 'export' | 'help' | 'projects' | 'roles' | 'source' | 'join' | 'history' | null;
type View = 'board' | 'read' | 'quotes' | 'memos' | 'workbench';
export default function App() {
  const services = useWorkspaceServices(),
    { hosted } = services;
  const [localSharing, setLocalSharing] = useState(false);
  const [reviewConflict, setReviewConflict] = useState(false);
  const [view, setView] = useState<View>(() => {
    try {
      const value = localStorage.getItem('margin-view');
      return ['board', 'read', 'quotes', 'memos', 'workbench'].includes(value ?? '') ? (value as View) : 'board';
    } catch {
      return 'board';
    }
  });
  const [transcriptId, setTranscriptId] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [codeDialog, setCodeDialog] = useState<Code | 'new' | null>(null);
  const [memoDialog, setMemoDialog] = useState<Memo | 'new' | null>(null);
  const [selectTurn, setSelectTurn] = useState<Turn | null>(null);
  const [context, setContext] = useState(true);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [groupDialog, setGroupDialog] = useState(false);
  const [keysDialog, setKeysDialog] = useState(false);
  const [, setKeyVersion] = useState(0);
  const [filed, setFiled] = useState('');
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [tutorial, setTutorial] = useState(false);
  const [practiceQuoteId, setPracticeQuoteId] = useState('');
  const [renaming, setRenaming] = useState<{ kind: 'project' | 'transcript'; id: string; name: string } | null>(null);
  const [deletingTranscript, setDeletingTranscript] = useState<Transcript | null>(null);
  const display = useDisplay();
  function clearQuoteSelection() {
    setSelection(null);
    setSelectedCodes([]);
  }
  const session = useWorkspaceSession(services, {
    isEditing: () => !!document.querySelector('dialog[open], .board-note.writing'),
    onRemoteUpdate: clearQuoteSelection,
  });
  const {
    workspace,
    project,
    connection,
    saving,
    localSave,
    savedTo,
    loadError,
    setLoadError,
    error,
    setError,
    notice,
    setNotice,
    syncProblem,
    change,
    beginSharing,
    retrySharing,
    rename,
  } = session;
  const onHome = !!workspace && !project;
  useEffect(() => {
    if (!onHome || hosted) return;
    let active = true;
    void services.collaboration.sharingAvailable().then(available => {
      if (active) setLocalSharing(available);
    });
    return () => {
      active = false;
    };
  }, [onHome, hosted, services.collaboration]);
  const transcript = project?.transcripts.find(t => t.id === transcriptId) ?? project?.transcripts[0];
  const tips = useTips(project, view);
  useTutorial(tutorial && !!project?.synthetic, {
    view,
    selected: !!selection,
    filed: !!filed && !!practiceQuoteId,
    groups: project?.boardGroups.length ?? 0,
    quoteId: practiceQuoteId,
    grouped: project?.boardGroups.some(group => group.quoteIds.includes(practiceQuoteId)) ?? false,
    openInterview: () => navigate('read'),
    selectSentence: () => {
      const turn = transcript?.turns.find(t => t.role === 'participant');
      if (!transcript || !turn) {
        setTutorial(false);
        setError('This interview needs a participant passage before you can practice filing a quote.');
        return;
      }
      const words = transcript.text.slice(turn.start, turn.end);
      const text = words.match(/^[^.!?]*[.!?]/)?.[0] || words;
      pick({ transcriptId: transcript.id, turnId: turn.id, start: turn.start, end: turn.start + text.length, text });
    },
    file: () => void fileSelection(null),
    openBoard: () => navigate('board'),
    newGroup: () => setGroupDialog(true),
    end: () => setTutorial(false),
  });
  async function startDemo() {
    setModal(null);
    if (await openProject(demoProject(), true)) setTutorial(true);
  }
  const keys = project ? groupKeys(project.id, project.boardGroups) : {};
  const papers = project ? groupPapers(project.boardGroups) : {};
  useEffect(() => {
    if (view !== 'read' || !selection || !project) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('dialog[open]')) return;
      if (
        (e.target as HTMLElement | null)?.closest(
          'textarea, select, [contenteditable="true"], input:not([type=checkbox]):not([type=radio])',
        )
      )
        return;
      const key = e.key.toLowerCase();
      const groupId = key === UNGROUPED_KEY ? null : Object.entries(keys).find(([, k]) => k === key)?.[0];
      if (groupId === undefined) return;
      e.preventDefault();
      void fileSelection(groupId);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    try {
      localStorage.setItem('margin-view', view);
    } catch {}
  }, [view]);
  async function openProject(p: Project, isNew = false) {
    if (!(await session.openProject(p, isNew))) return false;
    clearQuoteSelection();
    setTranscriptId(p.transcripts[0]?.id ?? '');
    setView('board');
    setFilter('all');
    setSearch('');
    setModal(null);
    setFiled('');
    return true;
  }
  async function joinSharing(id: string) {
    if (await session.joinSharing(id)) {
      setSelection(null);
      setView('board');
    }
  }
  async function undo() {
    if (await session.undo()) clearQuoteSelection();
  }
  function navigate(v: View) {
    setView(v);
    setSelection(null);
    setError('');
    setFiled('');
  }
  function deleteProject(p: Project) {
    return session.deleteProject(p, () => {
      setSelection(null);
      setFiled('');
      setModal(null);
    });
  }
  async function goHome() {
    if (!workspace?.activeId) return;
    setModal(null);
    setSelection(null);
    setFiled('');
    await session.closeProject();
  }
  function chooseTranscript(id: string) {
    setTranscriptId(id);
    navigate('read');
  }
  function pick(pick: Selection) {
    setSelection(pick);
    setSelectedCodes([]);
    setError('');
    setFiled('');
  }
  async function fileSelection(groupId: string | null) {
    if (!selection || !project || saving) return;
    const s = selection;
    let quoteId = '';
    const title = groupId ? (project.boardGroups.find(g => g.id === groupId)?.title ?? 'its group') : 'Ungrouped';
    if (
      await change(p => {
        const q = saveQuoteCard(p, s.transcriptId, s.turnId, s.start, s.end, s.text);
        quoteId = q.id;
        moveCard(p, q.id, groupId);
      }, `Quote card added to ${title}.`)
    ) {
      setSelection(null);
      setSelectedCodes([]);
      if (tutorial) setPracticeQuoteId(quoteId);
      setFiled(title);
      window.getSelection()?.removeAllRanges();
    }
  }
  function captureSelection() {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount || !transcript) return;
    const range = s.getRangeAt(0);
    const parent = (n: Node) =>
      (n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement)?.closest<HTMLElement>('[data-turn-text]');
    const startEl = parent(range.startContainer);
    const endEl = parent(range.endContainer);
    if (!startEl && !endEl) return;
    if (!startEl || startEl !== endEl) {
      setSelection(null);
      setError('Select a passage within one participant turn. Interviewer text stays as context.');
      return;
    }
    const turn = transcript.turns.find(t => t.id === startEl.dataset.turnText);
    if (!turn || turn.role !== 'participant') {
      setSelection(null);
      setError('Only participant turns can be coded. Review speaker roles if this turn is mislabeled.');
      return;
    }
    const before = document.createRange();
    before.selectNodeContents(startEl);
    before.setEnd(range.startContainer, range.startOffset);
    const start = turn.start + before.toString().length;
    const end = start + range.toString().length;
    if (end > turn.end || !transcript.text.slice(start, end).trim() || transcript.text.slice(start, end) !== range.toString()) {
      setSelection(null);
      setError('This selection could not be matched to the original words. Select a non-empty passage again, or use Select passage.');
      return;
    }
    pick({ transcriptId: transcript.id, turnId: turn.id, start, end, text: range.toString() });
  }
  async function applyCodes() {
    if (!selection || !project) return;
    if (
      await change(p => {
        assignQuote(p, selection.transcriptId, selection.turnId, selection.start, selection.end, selectedCodes, selection.text);
      }, 'Exact quote saved with your codes.')
    ) {
      setSelection(null);
      setSelectedCodes([]);
      window.getSelection()?.removeAllRanges();
    }
  }
  const exportName = project?.name.replace(/[^a-zA-Z0-9_-]+/g, '-').toLowerCase() || 'project';
  function jump(q: Quote) {
    chooseTranscript(q.transcriptId);
    setContext(true);
    setTimeout(() => {
      const el = document.getElementById(`turn-${q.turnId}`);
      el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      el?.focus({ preventScroll: true });
    }, 50);
  }
  if (loadError)
    return (
      <main className="loading">
        <LockKeyhole size={36} />
        <h1>Your saved work is protected</h1>
        <p>Margin could not open local storage. Nothing has been overwritten.</p>
        <ErrorBox error={loadError} />
        <div className="button-row">
          <button className="primary" onClick={() => location.reload()}>
            Try again
          </button>
          <button
            onClick={async () => {
              try {
                download('margin-recovery.json', await services.storage.rawWorkspace());
              } catch (e) {
                setLoadError((e as Error).message);
              }
            }}
          >
            Download recovery data
          </button>
        </div>
      </main>
    );
  if (!workspace)
    return (
      <main className="loading" aria-live="polite">
        <p>Opening your local workspace…</p>
      </main>
    );
  return (
    <>
      {reviewConflict && project && connection?.conflict && (
        <ConflictDialog
          project={project}
          connection={connection}
          close={() => setReviewConflict(false)}
          resolve={separate => session.resolveSharedConflict(separate, () => setReviewConflict(false))}
        />
      )}
      <a href="#main" className="skip-link">
        Skip to workspace
      </a>
      <header className="app-header" inert={saving}>
        <a
          href="#"
          className="brand"
          onClick={e => {
            e.preventDefault();
            void goHome();
          }}
          aria-label="Margin home"
          title="Home: all projects"
        >
          <span className="brand-seal seal-art" aria-hidden="true" />
          <span className="brand-name">Margin</span>
        </a>
        <nav className="view-nav top-nav" aria-label="Workspace views">
          {project &&
            (
              [
                ['read', 'Transcripts'],
                ['board', 'Board'],
                ['memos', 'Memos'],
                ['workbench', 'Codes'],
              ] as const
            ).map(([v, label]) => {
              const active = view === v || (v === 'board' && view === 'quotes');
              return (
                <button
                  key={v}
                  data-nav={v}
                  className={active ? 'active' : ''}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigate(v)}
                >
                  {label}
                </button>
              );
            })}
        </nav>
        <div className="header-actions">
          {project && connection?.dirty && (
            <span className="save-state" title="Your latest edits are saved on this computer but not shared yet.">
              Not shared yet
            </span>
          )}
          <DisplayMenu display={display} />
          <button className="icon-button" aria-label="Help and keyboard guide" onClick={() => setModal('help')}>
            <CircleHelp size={19} />
          </button>
          {project && (
            <button className="export-button" aria-label="Export" onClick={() => setModal('export')}>
              <ArrowDownToLine size={16} />
              <span>Export</span>
            </button>
          )}
        </div>
      </header>
      {project && (
        <section className="local-save-bar" aria-label="Saving and backups">
          <p
            className={localSave.phase === 'error' ? 'local-save-error' : ''}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            title={
              localSave.phase === 'error'
                ? localSave.message
                : savedTo.kind === 'file'
                  ? `Project changes save automatically to ${savedTo.path}. Writing drafts stay separately in this browser.`
                  : 'Project changes save automatically in this browser. Clearing site data removes them. Writing drafts stay separately in this browser.'
            }
          >
            {localSave.phase === 'saving'
              ? 'Saving project…'
              : localSave.phase === 'error'
                ? 'Project save needs attention'
                : savedTo.kind === 'file'
                  ? 'Project saved on this computer'
                  : 'Project saved in this browser'}
          </p>
          <button
            type="button"
            className="text-button"
            disabled={saving}
            title="Download the saved project. Unfinished writing stays in Draft recovery and is not included."
            onClick={() => {
              download(`${exportName}.margin.json`, exportProject(project));
              setNotice('Project backup download requested. Unfinished writing stays separately in Draft recovery.');
            }}
          >
            <ArrowDownToLine size={16} aria-hidden="true" />
            Save backup
          </button>
        </section>
      )}
      {!!workspace.quarantined?.length && (
        <div className="recovery-banner" role="alert">
          <span>
            {workspace.quarantined.length} project(s) could not be opened. Their original data is kept locally; your other projects are
            available.
          </span>
          <button onClick={() => download('margin-recovery.json', JSON.stringify({ quarantined: workspace.quarantined }, null, 2))}>
            <ArrowDownToLine size={16} />
            Download recovery data
          </button>
        </div>
      )}
      {!project ? (
        <main id="main" className="welcome" tabIndex={-1}>
          <div className="welcome-copy">
            <h1>Interview projects</h1>
            <p>Highlight a passage in an interview to put it on the board. Each quote links back to the conversation it came from.</p>
            <div className="button-row">
              <button className="primary" onClick={() => setModal('new')}>
                <Plus size={18} />
                Start a project
              </button>
              <button onClick={() => void startDemo()}>Try a practice interview</button>
            </div>
            <div className="home-storage">
              <div className="home-file-actions">
                <button className="text-button" onClick={() => setModal('restore')}>
                  <FolderOpen size={16} />
                  Open a project backup
                </button>
                {(hosted || localSharing) && (
                  <button className="text-button" onClick={() => setModal('join')}>
                    <MessageSquare size={16} />
                    {hosted ? 'Open a shared board' : 'Join a local board'}
                  </button>
                )}
              </div>
              <p>
                {hosted
                  ? 'Projects start in this browser. You can invite others when you share a board.'
                  : savedTo.kind === 'file'
                    ? 'Projects save to a file on this computer.'
                    : 'Projects save in this browser. Back up your work before clearing site data.'}
              </p>
            </div>
            {workspace.projects.length > 0 && (
              <section className="home-projects" aria-labelledby="home-projects-title">
                <h2 id="home-projects-title">Your projects</h2>
                <div className="project-list">
                  {workspace.projects.map(p => (
                    <div className="project-row" key={p.id}>
                      <button onClick={() => openProject(p)}>
                        <FolderOpen size={21} />
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {plural(p.transcripts.length, 'transcript')} · {plural(p.quotes.length, 'quote')}
                            {p.synthetic ? ' · Synthetic demo' : ''}
                          </small>
                        </span>
                        <ArrowRight size={18} />
                      </button>
                      <button
                        className="icon-button row-action"
                        aria-label={`Rename project ${p.name}`}
                        title="Rename project"
                        onClick={() => setRenaming({ kind: 'project', id: p.id, name: p.name })}
                      >
                        <Pencil size={17} />
                      </button>
                      <button
                        className="icon-button row-action delete-project"
                        aria-label={`Delete project ${p.name}`}
                        title="Delete project"
                        onClick={() => setDeleting(p)}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>
      ) : (
        <div className="app-layout" data-view={view} inert={saving}>
          <main id="main" className="workspace-main" tabIndex={-1}>
            <div className="project-bar">
              <span className="project-crumb">
                <span className="project-crumb-name">{project.name}</span>
                <button
                  className="icon-button"
                  aria-label="Rename project"
                  title="Rename project"
                  onClick={() => setRenaming({ kind: 'project', id: project.id, name: project.name })}
                >
                  <Pencil size={15} />
                </button>
                <button className="icon-button" aria-label="Open project menu" title="Projects" onClick={() => setModal('projects')}>
                  <MoreHorizontal size={17} />
                </button>
              </span>
              <span className="top-actions">
                {project.synthetic && (
                  <button
                    className="undo-button"
                    onClick={() => {
                      navigate('board');
                      setTutorial(true);
                    }}
                  >
                    <BookOpen size={16} />
                    Tutorial
                  </button>
                )}
                <button className="undo-button" onClick={() => setModal('history')} title="Earlier saved versions of this project">
                  <History size={16} />
                  History
                </button>
                <button
                  className="undo-button"
                  disabled={!session.canUndo}
                  onClick={undo}
                  title="Undo only the records changed by your last edit; stop if they changed again"
                >
                  <Undo2 size={16} />
                  Undo
                </button>
              </span>
            </div>
            {error && (
              <div className="global-error">
                <ErrorBox error={error} />
                <button className="icon-button" aria-label="Dismiss message" onClick={() => setError('')}>
                  <X size={18} />
                </button>
              </div>
            )}
            {connection && (
              <section
                className={`shared-banner${connection.dirty || syncProblem ? ' needs-sync' : ''}`}
                aria-label={hosted ? 'Project sharing status' : 'Local sharing status'}
              >
                <div>
                  <strong>
                    {connection.dirty ? 'Your local edits have not been shared yet.' : hosted ? 'Shared project' : 'Local shared board'}
                  </strong>
                  <p>
                    {connection.conflict
                      ? 'Another editor changed the same item, or a linked item was removed. Both versions are kept. Review them before continuing to share.'
                      : syncProblem ||
                        (hosted
                          ? 'Connected to your lab workspace. Different notes save independently; competing edits stay available for review.'
                          : 'Connected through this computer. Different notes save independently; competing edits stay available for review.')}
                  </p>
                  <small>
                    Room ID: {connection.roomId} · {hosted ? 'signed-in project members' : 'local service, no verified accounts'}
                  </small>
                </div>
                <div className="button-row">
                  {connection.conflict && <button onClick={() => setReviewConflict(true)}>Review conflicting save</button>}
                  {connection.dirty && (
                    <>
                      <button disabled={saving} onClick={retrySharing}>
                        Retry sharing
                      </button>
                      <button
                        disabled={saving}
                        onClick={async () => {
                          if (await session.keepCopyAndLoadShared()) setSelection(null);
                        }}
                      >
                        Keep local copy & load shared
                      </button>
                    </>
                  )}
                  <button disabled={saving} onClick={session.leaveSharing}>
                    Leave shared session
                  </button>
                </div>
              </section>
            )}
            <DraftRecovery project={project} change={change} workspaceError={error} />
            <div className="sr-only" role="status" aria-live="polite">
              {notice}
            </div>
            {project.synthetic && <p className="synthetic-note">This project uses fictional interviews.</p>}
            {tips.current && !tutorial && <Tip tip={tips.current} dismiss={tips.dismiss} turnOff={tips.turnOff} />}
            {view === 'board' && (
              <QuoteBoard
                project={project}
                keys={keys}
                change={change}
                read={() => navigate('read')}
                list={() => navigate('quotes')}
                importTranscript={() => setModal('import')}
                jump={jump}
                restore={() => setModal('restore')}
                error={error || (connection?.dirty ? syncProblem : '')}
                collaboration={{ connection, create: beginSharing, join: joinSharing }}
              />
            )}
            {view === 'read' && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Transcripts</h1>
                    <p>Read an interview and pull out quotes.</p>
                  </div>
                </div>
                <nav className="section-index" aria-label="Transcripts">
                  {project.transcripts.map(t => (
                    <button
                      key={t.id}
                      className={transcript?.id === t.id ? 'transcript-link current' : 'transcript-link'}
                      aria-current={transcript?.id === t.id ? 'true' : undefined}
                      onClick={() => chooseTranscript(t.id)}
                    >
                      {t.name}
                    </button>
                  ))}
                  <button
                    className="add-transcript"
                    onClick={() => {
                      setError('');
                      setModal('import');
                    }}
                  >
                    <Plus size={16} />
                    Import transcript
                  </button>
                </nav>
                {transcript && <h2 className="reading-title">{transcript.name}</h2>}

                {transcript ? (
                  <div className="reading-layout">
                    <section className="reader" aria-label="Transcript">
                      <div className="reader-toolbar">
                        <label className="toggle-label">
                          <input type="checkbox" checked={context} onChange={e => setContext(e.target.checked)} />
                          <span>Show context turns</span>
                        </label>
                        <div>
                          <button className="text-button" onClick={() => setModal('roles')}>
                            <Settings2 size={15} />
                            Speaker roles
                          </button>
                          <button
                            className="text-button"
                            onClick={() => setRenaming({ kind: 'transcript', id: transcript.id, name: transcript.name })}
                          >
                            <Pencil size={15} />
                            Rename
                          </button>
                          <button className="text-button" onClick={() => setDeletingTranscript(transcript)}>
                            <Trash2 size={15} />
                            Delete
                          </button>
                          <button className="icon-button" aria-label="View original transcript" onClick={() => setModal('source')}>
                            <FileText size={17} />
                          </button>
                        </div>
                      </div>
                      {transcript.turns.some(t => t.role === 'unassigned') && (
                        <div className="unassigned-note">
                          Some turns have no role yet.{' '}
                          <button className="text-button" onClick={() => setModal('roles')}>
                            Review speaker roles
                          </button>{' '}
                          before coding them.
                        </div>
                      )}
                      <div className="turn-list" onMouseUp={captureSelection} onKeyUp={captureSelection}>
                        {transcript.turns
                          .filter(t => context || t.role === 'participant')
                          .map(turn => (
                            <article id={`turn-${turn.id}`} tabIndex={-1} key={turn.id} className={`turn ${turn.role}`}>
                              <div className="turn-meta">
                                <span className="turn-number">{String(transcript.turns.indexOf(turn) + 1).padStart(2, '0')}</span>
                                <strong>{turn.label}</strong>
                                <span className="role-pill">{turn.role === 'unassigned' ? roleLabel(turn.role) : turnRoleLabel(turn)}</span>
                              </div>
                              <div className="turn-text" data-turn-text={turn.id}>
                                <HighlightedText transcript={transcript} turn={turn} quotes={project.quotes} codes={project.codes} />
                              </div>
                              {turn.role === 'participant' && (
                                <div className="turn-footer">
                                  <button className="text-button" onClick={() => setSelectTurn(turn)}>
                                    <Highlighter size={14} />
                                    Select passage
                                  </button>
                                  {project.quotes.filter(q => q.turnId === turn.id).length > 0 && (
                                    <span className="coded-note">
                                      <Check size={13} />
                                      {plural(project.quotes.filter(q => q.turnId === turn.id).length, 'quote')}
                                    </span>
                                  )}
                                </div>
                              )}
                            </article>
                          ))}
                        {!context && !transcript.turns.some(t => t.role === 'participant') && (
                          <Empty icon={<BookOpen />} title="No participant turns yet">
                            <p>Review the speaker roles to make participant passages available.</p>
                            <button onClick={() => setModal('roles')}>Review roles</button>
                          </Empty>
                        )}
                      </div>
                      <div className="reader-end">
                        <span />
                        End of transcript
                        <span />
                      </div>
                    </section>
                    <aside className="coding-panel" aria-label="Coding panel">
                      {selection ? (
                        <section className="selection-card">
                          <div className="section-label">
                            <span>Selected passage</span>
                            <button className="icon-button" aria-label="Clear selected passage" onClick={() => setSelection(null)}>
                              <X size={16} />
                            </button>
                          </div>
                          <blockquote>{selection.text}</blockquote>
                          <h2>Add to the board</h2>
                          <p className="small muted">Click a group or press its key.</p>
                          <div className="file-list">
                            <button
                              className="file-row"
                              disabled={saving}
                              onClick={() => fileSelection(null)}
                              aria-label="Add to Ungrouped"
                            >
                              <Kbd k={UNGROUPED_KEY} />
                              <span>Ungrouped</span>
                            </button>
                            {project.boardGroups.map(g => (
                              <button
                                key={g.id}
                                className="file-row"
                                style={{ '--sticky': papers[g.id] } as CSSProperties}
                                disabled={saving}
                                onClick={() => fileSelection(g.id)}
                                aria-label={`Add to ${g.title}`}
                              >
                                <Kbd k={keys[g.id]} />
                                <span>{splitTitle(g.title).name}</span>
                                <small>{g.quoteIds.length}</small>
                              </button>
                            ))}
                          </div>
                          <div className="file-actions">
                            <button className="text-button" onClick={() => setGroupDialog(true)}>
                              <Plus size={15} />
                              New group
                            </button>
                            {project.boardGroups.length > 0 && (
                              <button className="text-button" onClick={() => setKeysDialog(true)}>
                                <Keyboard size={15} />
                                Change keys
                              </button>
                            )}
                          </div>
                          <div className="optional-code-divider">Or label it with codes</div>
                          <div className="code-choices">
                            {project.codes.map(c => (
                              <label key={c.id} className="code-check">
                                <input
                                  type="checkbox"
                                  checked={selectedCodes.includes(c.id)}
                                  onChange={e => setSelectedCodes(x => (e.target.checked ? [...x, c.id] : x.filter(id => id !== c.id)))}
                                />
                                <CodeDot color={c.color} />
                                <span>{c.name}</span>
                              </label>
                            ))}
                          </div>
                          <button className="text-button" onClick={() => setCodeDialog('new')}>
                            <Plus size={15} />
                            Create a code
                          </button>
                          {project.codes.length > 0 && (
                            <button className="primary full-width" disabled={!selectedCodes.length || saving} onClick={applyCodes}>
                              <Check size={16} />
                              Save coded quote
                            </button>
                          )}
                        </section>
                      ) : (
                        <section className="selection-placeholder">
                          {filed && (
                            <p className="filed-note">
                              <Check size={16} />
                              <span>Added to {filed}.</span>
                              <button className="text-button" onClick={() => navigate('board')}>
                                View board
                              </button>
                            </p>
                          )}
                          <h2>Select a passage</h2>
                          <p>Highlight a participant’s words, then click a group or press its key.</p>
                          {project.boardGroups.length > 0 ? (
                            <>
                              <ul className="key-legend">
                                <li>
                                  <Kbd k={UNGROUPED_KEY} />
                                  Ungrouped
                                </li>
                                {project.boardGroups
                                  .filter(g => keys[g.id])
                                  .map(g => (
                                    <li key={g.id}>
                                      <Kbd k={keys[g.id]} />
                                      {splitTitle(g.title).name}
                                    </li>
                                  ))}
                              </ul>
                              {project.boardGroups.some(g => !keys[g.id]) && (
                                <p className="small muted">
                                  {plural(project.boardGroups.filter(g => !keys[g.id]).length, 'more group')} without a key. Click one in
                                  the list after selecting, or give it a key.
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="small muted">Make board groups to file quotes with number keys.</p>
                          )}
                          <div className="file-actions">
                            <button className="text-button" onClick={() => setGroupDialog(true)}>
                              <Plus size={15} />
                              New group
                            </button>
                            {project.boardGroups.length > 0 && (
                              <button className="text-button" onClick={() => setKeysDialog(true)}>
                                <Keyboard size={15} />
                                Change keys
                              </button>
                            )}
                          </div>
                        </section>
                      )}
                      <section className="codebook">
                        <div className="codebook-header">
                          <h2>
                            Codes <span>{project.codes.length}</span>
                          </h2>
                          <button className="icon-button" aria-label="Create a code" onClick={() => setCodeDialog('new')}>
                            <Plus size={18} />
                          </button>
                        </div>
                        {project.codes.length ? (
                          <div className="code-list">
                            {project.codes.map(c => (
                              <div key={c.id} className="code-row">
                                <button
                                  className="code-browse"
                                  onClick={() => {
                                    setFilter(c.id);
                                    navigate('quotes');
                                  }}
                                >
                                  <CodeDot color={c.color} />
                                  <span>{c.name}</span>
                                  <small>{project.quotes.filter(q => q.codeIds.includes(c.id)).length}</small>
                                </button>
                                <button className="icon-button" aria-label={`Edit code ${c.name}`} onClick={() => setCodeDialog(c)}>
                                  <MoreHorizontal size={17} />
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="codebook-empty">
                            <p>Codes are short labels you choose for passages. They can change as your understanding grows.</p>
                            <button onClick={() => setCodeDialog('new')}>
                              <Plus size={16} />
                              Create your first code
                            </button>
                          </div>
                        )}
                      </section>
                    </aside>
                  </div>
                ) : (
                  <Empty icon={<FileText size={28} />} title="No transcripts yet">
                    <p>Import a UTF-8 text transcript. You’ll review speaker roles before you begin.</p>
                    <button className="primary" onClick={() => setModal('import')}>
                      <Plus size={17} />
                      Import your first transcript
                    </button>
                  </Empty>
                )}
              </>
            )}
            {view === 'quotes' && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>All quotes</h1>
                  </div>
                </div>
                <div className="quote-tools">
                  <label className="search-field">
                    <Search size={18} />
                    <input
                      type="search"
                      aria-label="Search exact quotes"
                      placeholder="Search quotes"
                      value={search}
                      onChange={e => setSearch(e.target.value)}
                    />
                  </label>
                  <label className="filter-field">
                    <span className="sr-only">Filter by code</span>
                    <select value={filter} onChange={e => setFilter(e.target.value)}>
                      <option value="all">All codes</option>
                      {project.codes.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="quote-grid">
                  {project.quotes
                    .filter(
                      q =>
                        (filter === 'all' || q.codeIds.includes(filter)) && q.text.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
                    )
                    .map(q => (
                      <QuoteCard
                        key={q.id}
                        quote={q}
                        project={project}
                        jump={jump}
                        remove={async () => {
                          const count = project.comments.filter(c => c.quoteId === q.id).length;
                          if (
                            count &&
                            !window.confirm(
                              `Remove this quote and its ${count} card note(s)? A restore point will keep the previous version.`,
                            )
                          )
                            return false;
                          return change(p => removeQuote(p, q.id), 'Quote removed. Use Undo to restore it.');
                        }}
                      />
                    ))}
                </div>
                {!project.quotes.length && (
                  <Empty icon={<QuoteIcon size={28} />} title="No quotes yet">
                    <p>Highlight words in a transcript to add one.</p>
                    <button onClick={() => navigate('read')}>
                      Open transcripts
                      <ArrowRight size={16} />
                    </button>
                  </Empty>
                )}
                {project.quotes.length > 0 &&
                  !project.quotes.some(
                    q =>
                      (filter === 'all' || q.codeIds.includes(filter)) && q.text.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
                  ) && (
                    <Empty icon={<Search />} title="No matching quotes">
                      <p>Try a different phrase or choose “All codes.”</p>
                    </Empty>
                  )}
              </>
            )}
            {view === 'memos' && (
              <>
                <div className="page-heading">
                  <div>
                    <h1>Memos</h1>
                  </div>
                  <button className="primary" onClick={() => setMemoDialog('new')}>
                    <Plus size={17} />
                    Write a memo
                  </button>
                </div>
                <div className="memo-grid">
                  {project.memos.map(m => (
                    <button key={m.id} className="memo-card" onClick={() => setMemoDialog(m)}>
                      <span className="memo-text">
                        <h2>{m.title}</h2>
                        {m.body && <p>{m.body}</p>}
                      </span>
                      <small>{new Date(m.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
                    </button>
                  ))}
                </div>
                {!project.memos.length && <p className="muted">No memos yet.</p>}
              </>
            )}
            {view === 'workbench' && <Workbench key={project.id} project={project} change={change} editCode={setCodeDialog} jump={jump} />}
          </main>
        </div>
      )}
      {renaming && (
        <RenameDialog
          kind={renaming.kind}
          name={renaming.name}
          close={() => setRenaming(null)}
          submit={async name => (await rename(renaming.kind, renaming.id, name)) && (setRenaming(null), true)}
          error={error}
        />
      )}
      {deletingTranscript && project && (
        <Dialog
          title={`Delete “${deletingTranscript.name}”?`}
          subtitle={`${plural(project.quotes.filter(q => q.transcriptId === deletingTranscript.id).length, 'quote card')} from it will go too. Undo brings it back.`}
          close={() => setDeletingTranscript(null)}
        >
          <ErrorBox error={error} />
          <div className="dialog-actions">
            <button data-autofocus onClick={() => setDeletingTranscript(null)}>
              Cancel
            </button>
            <button
              className="danger"
              disabled={saving}
              onClick={async () => {
                const id = deletingTranscript.id;
                if (await change(p => removeTranscript(p, id), 'Transcript deleted.')) {
                  setDeletingTranscript(null);
                  setTranscriptId('');
                  setSelection(null);
                }
              }}
            >
              <Trash2 size={16} />
              Delete transcript
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'history' && project && (
        <Dialog wide title="History" subtitle="Earlier saved versions of this project." close={() => setModal(null)}>
          <HistoryPanel project={project} change={change} revision={workspace.revision} restored={() => setModal(null)} />
        </Dialog>
      )}
      {deleting && (
        <DeleteProjectDialog
          project={deleting}
          unshared={!!workspace.connections?.[deleting.id]?.dirty}
          close={() => setDeleting(null)}
          remove={() => deleteProject(deleting)}
        />
      )}
      {groupDialog && project && (
        <GroupDialog group="new" project={project} close={() => setGroupDialog(false)} change={change} error={error} />
      )}
      {keysDialog && project && <KeysDialog project={project} close={() => setKeysDialog(false)} saved={() => setKeyVersion(v => v + 1)} />}
      {modal === 'join' && <JoinRoomDialog join={joinSharing} close={() => setModal(null)} />}
      {modal === 'new' && <NewProjectDialog close={() => setModal(null)} create={p => openProject(p, true)} error={error} />}
      {modal === 'projects' && (
        <Dialog
          title="Your local projects"
          subtitle={savedTo.kind === 'file' ? 'Saved in a file on this computer.' : 'Saved in this browser on this device.'}
          close={() => setModal(null)}
        >
          <div className="project-list">
            {workspace.projects.map(p => (
              <div className="project-row" key={p.id}>
                <button onClick={() => openProject(p)}>
                  <FolderOpen size={21} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {plural(p.transcripts.length, 'transcript')} · {plural(p.quotes.length, 'quote')}
                      {p.synthetic ? ' · Synthetic demo' : ''}
                    </small>
                  </span>
                  {p.id === project?.id ? <Check size={18} /> : <ArrowRight size={18} />}
                </button>
                <button
                  className="icon-button row-action"
                  aria-label={`Rename project ${p.name}`}
                  title="Rename project"
                  onClick={() => setRenaming({ kind: 'project', id: p.id, name: p.name })}
                >
                  <Pencil size={17} />
                </button>
                <button
                  className="icon-button row-action delete-project"
                  aria-label={`Delete project ${p.name}`}
                  title="Delete project"
                  onClick={() => setDeleting(p)}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            {!workspace.projects.length && <p className="muted">Your first project can start here.</p>}
          </div>
          <div className="dialog-actions wrap">
            <button
              className="primary"
              onClick={() => {
                setError('');
                setModal('new');
              }}
            >
              <Plus size={16} />
              New project
            </button>
            <button onClick={() => setModal('restore')}>Import backup</button>
            <button onClick={startDemo}>Synthetic demo</button>
            <button onClick={() => setModal('join')}>{hosted ? 'Open a shared board' : 'Join a local board'}</button>
          </div>
        </Dialog>
      )}
      {modal === 'import' && project && (
        <ImportDialog
          project={project}
          close={() => setModal(null)}
          error={error}
          submit={async t => {
            if (
              await change(p => {
                if (p.transcripts.some(x => x.text === t.text)) throw new Error('This transcript is already in the project.');
                p.transcripts.push(t);
              }, 'Transcript imported. Original text preserved.')
            ) {
              chooseTranscript(t.id);
              setModal(null);
              return true;
            }
            return false;
          }}
        />
      )}
      {modal === 'restore' && (
        <RestoreDialog workspace={workspace} close={() => setModal(null)} error={error} submit={p => openProject(p, true)} />
      )}
      {modal === 'export' && project && (
        <Dialog
          title="Export"
          subtitle="Downloads stay on your device. A project backup is the way to move or restore your work."
          close={() => setModal(null)}
        >
          <div className="export-options">
            <button
              onClick={() => {
                download(`${exportName}.margin.json`, exportProject(project));
                setNotice('Project backup download requested. Unfinished writing stays separately in Draft recovery.');
              }}
            >
              <FolderOpen size={23} />
              <span>
                <strong>Project backup</strong>
                <small>A JSON file you can open in Margin to restore the whole project.</small>
              </span>
              <ArrowDownToLine size={19} />
            </button>
            <button
              disabled={!project.quotes.length}
              onClick={() => download(`${exportName}-board.csv`, boardCSV(project, 'spreadsheet'), 'text/csv;charset=utf-8')}
            >
              <FileText size={23} />
              <span>
                <strong>Board CSV</strong>
                <small>
                  {project.quotes.length ? 'Each quote with its group, speaker and interview.' : 'File a quote to download the board.'}
                </small>
              </span>
              <ArrowDownToLine size={19} />
            </button>
            <button onClick={() => download(`${exportName}-quotes.csv`, quoteCSV(project), 'text/csv;charset=utf-8')}>
              <QuoteIcon size={23} />
              <span>
                <strong>Quotes & codes</strong>
                <small>CSV with one row per quote and assigned code, including the surrounding passage.</small>
              </span>
              <ArrowDownToLine size={19} />
            </button>
            <button onClick={() => download(`${exportName}-codebook.csv`, codeCSV(project), 'text/csv;charset=utf-8')}>
              <Highlighter size={23} />
              <span>
                <strong>Codebook</strong>
                <small>CSV with code definitions and rules for using each code. Includes example IDs and counts.</small>
              </span>
              <ArrowDownToLine size={19} />
            </button>
            <button onClick={() => download(`${exportName}-groups.csv`, themeCSV(project), 'text/csv;charset=utf-8')}>
              <GitBranch size={23} />
              <span>
                <strong>Themes</strong>
                <small>CSV with each theme and the IDs of its linked codes and quotes.</small>
              </span>
              <ArrowDownToLine size={19} />
            </button>
          </div>
          <details>
            <summary>Detailed board export</summary>
            <button
              className="text-button"
              onClick={() => download(`${exportName}-board-details.csv`, boardCSV(project), 'text/csv;charset=utf-8')}
            >
              Download CSV with IDs and transcript offsets
            </button>
          </details>
          <p className="small muted">
            {savedTo.kind === 'file'
              ? `Projects are saved in ${savedTo.path}. Keep regular project backups somewhere you trust.`
              : 'Browser storage can be cleared. Keep regular project backups somewhere you trust.'}{' '}
            This backup includes saved project changes. Unfinished writing stays separately in this browser’s Draft recovery; restore it
            before exporting to include it. CSV protects spreadsheet formula cells; the JSON backup preserves all saved text exactly.
          </p>
        </Dialog>
      )}
      {modal === 'help' && (
        <Dialog title="How Margin works" close={() => setModal(null)}>
          <p>Try moving a quote from a fictional interview onto the board.</p>
          <div className="dialog-actions tutorial-actions">
            <button
              className="primary"
              onClick={() => {
                if (project?.synthetic) {
                  setModal(null);
                  navigate('board');
                  setTutorial(true);
                } else void startDemo();
              }}
            >
              <BookOpen size={16} />
              Take the tutorial
            </button>
          </div>
          <details className="help-storage">
            <summary>Where is my work saved?</summary>
            <p>
              {hosted
                ? 'Projects save in this browser. Shared boards also save to your team’s workspace.'
                : savedTo.kind === 'file'
                  ? `Projects save to ${savedTo.path} on this computer.`
                  : 'Projects save in this browser. Download a backup before clearing site data.'}
            </p>
            <p>Unfinished notes and memos stay in this browser. Save drafts to the project to include them in a backup.</p>
          </details>
        </Dialog>
      )}
      {modal === 'roles' && transcript && project && (
        <RolesDialog
          transcript={transcript}
          project={project}
          close={() => setModal(null)}
          error={error}
          submit={async roleMap => {
            if (
              await change(p => {
                for (const [id, role] of Object.entries(roleMap)) setRole(p, transcript.id, id, role);
              }, 'Speaker roles updated.')
            ) {
              setSelection(null);
              setModal(null);
            }
          }}
        />
      )}
      {modal === 'source' && transcript && (
        <Dialog
          wide
          title="Original transcript"
          subtitle="Unchanged source text, including speaker labels and spacing."
          close={() => setModal(null)}
        >
          <pre className="original-text">{transcript.text}</pre>
          <button
            onClick={() => download(`${transcript.name.replace(/[^a-zA-Z0-9_-]/g, '-')}.txt`, transcript.text, 'text/plain;charset=utf-8')}
          >
            <ArrowDownToLine size={16} />
            Download original text
          </button>
        </Dialog>
      )}
      {selectTurn && transcript && (
        <PassageDialog
          turn={selectTurn}
          transcript={transcript}
          close={() => setSelectTurn(null)}
          select={s => {
            pick(s);
            setSelectTurn(null);
            setTimeout(() => document.querySelector('.selection-card')?.scrollIntoView({ block: 'nearest' }), 10);
          }}
        />
      )}
      {codeDialog && project && (
        <CodeDialog
          code={codeDialog}
          project={project}
          error={error}
          close={() => setCodeDialog(null)}
          remove={() => change(p => removeCode(p, (codeDialog as Code).id), 'Code deleted.')}
          submit={async (name, description, guidance) => {
            let createdId = '';
            const ok = await change(
              p => {
                if (codeDialog === 'new') createdId = addCode(p, name, description).id;
                else {
                  if (
                    !equal(
                      p.codes.find(c => c.id === codeDialog.id),
                      codeDialog,
                    )
                  )
                    throw new Error('This code changed. Your definition draft is kept for review.');
                  renameCode(p, codeDialog.id, name, description);
                }
                Object.assign(
                  p.codes.find(c => c.id === (createdId || (codeDialog as Code).id))!,
                  guidance,
                );
              },
              codeDialog === 'new' ? 'Your code was created.' : 'Code updated.',
            );
            if (ok) {
              if (selection && createdId) setSelectedCodes(x => [...x, createdId]);
            }
            return ok;
          }}
          merge={async into => {
            if (
              codeDialog !== 'new' &&
              (await change(p => {
                if (
                  !equal(
                    p.codes.find(c => c.id === codeDialog.id),
                    codeDialog,
                  )
                )
                  throw new Error('This code changed. Review it before merging.');
                mergeCodes(p, codeDialog.id, into);
              }, 'Codes merged. Use Undo to restore them.'))
            ) {
              setCodeDialog(null);
              setSelectedCodes([]);
              setFilter('all');
            }
          }}
        />
      )}
      {memoDialog && project && (
        <MemoDialog
          project={project}
          jump={jump}
          memo={memoDialog}
          error={error}
          close={() => setMemoDialog(null)}
          remove={memoDialog === 'new' ? undefined : () => change(p => removeMemo(p, (memoDialog as Memo).id), 'Memo deleted.')}
          submit={async (title, body) => {
            const ok = await change(p => {
              const d = now();
              if (memoDialog === 'new')
                p.memos.push({
                  id: uid(),
                  title: required(title, 'Memo title'),
                  body,
                  author: 'user',
                  quoteIds: [],
                  createdAt: d,
                  updatedAt: d,
                });
              else {
                const m = p.memos.find(m => m.id === memoDialog.id);
                if (!m || !equal(m, memoDialog))
                  throw new Error('This memo changed while you were writing. Its recovered draft can be saved as a separate memo.');
                m.title = required(title, 'Memo title');
                m.body = body;
                m.updatedAt = d;
              }
            }, 'Your memo was saved.');
            return ok;
          }}
        />
      )}
    </>
  );
}
