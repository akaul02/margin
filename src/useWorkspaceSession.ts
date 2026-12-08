import { useEffect, useRef, useState } from 'react';
import { applyOperation, assertImmutableSources, diffProject, equal, inverseOperation, type Operation } from '../shared/operations.mjs';
import { copy, exportProject, now, renameProject, renameTranscript, uid, validateProject, type Project, type Workspace } from './model';
import { removeProjectDrafts } from './drafts';
import { plural } from './format';
import { forgetProjectPrefs } from './guidance';
import { createSharedPublisher } from './sharedPublisher';
import type { SavedIn } from './storage';
import type { WorkspaceServices } from './WorkspaceContext';

type EditorState = {
  isEditing: () => boolean;
  onRemoteUpdate: () => void;
};

// Shared refreshes can replace a project. Preserve a separately restorable local
// copy before joining a different version or resolving a conflict.
function preserveLocalCopy(project: Project) {
  const preserved = copy(project);
  preserved.id = uid();
  preserved.name = preserved.name.slice(0, 106) + ' (local copy)';
  exportProject(preserved);
  return preserved;
}

export function useWorkspaceSession(services: WorkspaceServices, editor: EditorState) {
  const { hosted } = services;
  const { loadWorkspace, saveWorkspace: writeWorkspace, deleteProjectStorage, savedIn } = services.storage;
  const { readRoom, watchRoom, assertShareableProject, assertShareableEdit } = services.collaboration;
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const workspaceRef = useRef<Workspace | null>(null);
  workspaceRef.current = workspace;
  const [syncProblem, setSyncProblem] = useState('');
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savedTo, setSavedTo] = useState<SavedIn>({ kind: 'browser' });
  const [saving, setSaving] = useState(false);
  const [localSave, setLocalSave] = useState<{ phase: 'saving' | 'saved' | 'error'; message?: string }>({ phase: 'saved' });
  const localWrites = useRef({ pending: 0, latest: 0, outcome: { phase: 'saved' } as typeof localSave });
  async function trackLocalSave(write: () => Promise<void>) {
    const writes = localWrites.current;
    const attempt = ++writes.latest;
    writes.pending++;
    setLocalSave({ phase: 'saving' });
    try {
      await write();
      if (attempt === writes.latest) writes.outcome = { phase: 'saved' };
    } catch (e) {
      if (attempt === writes.latest) writes.outcome = { phase: 'error', message: (e as Error).message };
      throw e;
    } finally {
      // An older acknowledgement must not hide a newer write or its failure.
      writes.pending--;
      if (!writes.pending) setLocalSave(writes.outcome);
    }
  }
  const saveWorkspace = (...args: Parameters<typeof writeWorkspace>) => trackLocalSave(() => writeWorkspace(...args));
  const lock = useRef(false);
  const [history, setHistory] = useState<Operation[]>([]);
  const project = workspace?.projects.find(p => p.id === workspace.activeId) ?? null;
  useEffect(() => {
    loadWorkspace()
      .then(async loaded => {
        const where = await savedIn();
        setSavedTo(where);
        if (where.kind === 'file' && where.moved)
          setNotice(`Moved ${plural(where.moved, 'project')} from this browser into Margin's data file on this computer.`);
        setWorkspace(loaded);
      })
      .catch(e => setLoadError(String(e.message ?? e)));
  }, []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saving) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [saving]);
  function adoptWorkspace(next: Workspace) {
    workspaceRef.current = next;
    setWorkspace(next);
  }
  const { acknowledge, publishShared } = createSharedPublisher(services.collaboration, {
    loadWorkspace,
    saveWorkspace,
    currentWorkspace: () => workspaceRef.current!,
    adoptWorkspace,
    setSyncProblem,
  });
  async function save(next: Workspace, message: string, checkpoint?: Project, publish = true): Promise<boolean> {
    const current = workspaceRef.current;
    if (!current || lock.current) return false;
    if (next.revision !== current.revision) {
      setError('This workspace changed while you were editing. Your draft is still here; retry after reviewing the latest version.');
      return false;
    }
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      const shared = checkpoint && publish && next.connections?.[checkpoint.id];
      if (shared && checkpoint) {
        const value = next.projects.find(p => p.id === checkpoint.id)!;
        const operation: Operation = {
          id: uid(),
          projectId: checkpoint.id,
          at: now(),
          label: message.slice(0, 300),
          changes: diffProject(checkpoint, value),
        };
        assertShareableEdit(value, operation);
        const pending =
          shared.dirty && shared.pending === undefined && !shared.creating
            ? undefined
            : [...(shared.pending ?? []), ...(operation.changes.length ? [operation] : [])];
        next = { ...next, connections: { ...next.connections, [checkpoint.id]: { ...shared, dirty: true, pending } } };
      }
      next.revision = uid();
      await saveWorkspace(next, current.revision, checkpoint ? { project: checkpoint, label: message } : undefined);
      adoptWorkspace(next);
      setNotice(message);
      if (shared && checkpoint) await publishShared(next, checkpoint.id);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function checkShared(projectId: string) {
    if (lock.current || editor.isEditing()) return;
    const current = workspaceRef.current,
      connection = current?.connections?.[projectId];
    if (!current || !connection || current.activeId !== projectId) return;
    try {
      if (connection.creating) {
        lock.current = true;
        setSaving(true);
        try {
          await publishShared(current, projectId);
        } finally {
          lock.current = false;
          setSaving(false);
        }
        return;
      }
      const remote = await readRoom(connection.roomId);
      if (lock.current || editor.isEditing() || workspaceRef.current !== current) return;
      const local = current.projects.find(p => p.id === projectId)!;
      if (remote.project.id !== projectId) throw new Error('The room project identity does not match. Your local work is unchanged.');
      if (connection.dirty) {
        if (connection.conflict) return;
        if (connection.pending !== undefined || connection.creating) {
          lock.current = true;
          setSaving(true);
          try {
            await publishShared(current, projectId);
          } finally {
            lock.current = false;
            setSaving(false);
          }
          return;
        }
        if (equal(local, remote.project)) {
          lock.current = true;
          try {
            await acknowledge(projectId, remote, undefined, false, current.revision);
          } finally {
            lock.current = false;
          }
        } else setSyncProblem('Pre-upgrade local edits need a retry or a separate copy before loading shared work.');
        return;
      }
      if (connection.revision === remote.revision) {
        setSyncProblem('');
        return;
      }
      const next = {
        ...current,
        projects: current.projects.map(p => (p.id === projectId ? remote.project : p)),
        connections: { ...current.connections, [projectId]: { roomId: remote.id, revision: remote.revision, dirty: false, pending: [] } },
      };
      if (await save(next, 'Shared board updated from another browser.', local, false)) {
        editor.onRemoteUpdate();
        setSyncProblem('');
      }
    } catch (e) {
      setSyncProblem((e as Error).message);
    }
  }
  const connection = project ? workspace?.connections?.[project.id] : undefined;
  useEffect(() => {
    if (!project || !connection) return;
    const id = project.id;
    const refresh = () => {
      void checkShared(id);
    };
    const stop = watchRoom(connection.roomId, refresh, () =>
      setSyncProblem('Connection interrupted. Any edits you make are kept in this browser until sharing resumes.'),
    );
    const timer = setInterval(refresh, hosted ? 10000 : 5000);
    refresh();
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [project?.id, connection?.roomId]);
  async function beginSharing() {
    const current = workspaceRef.current,
      p = current?.projects.find(p => p.id === current.activeId);
    if (!current || !p || lock.current) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      assertShareableProject(p);
      const next = {
        ...current,
        revision: uid(),
        connections: { ...current.connections, [p.id]: { roomId: uid(), revision: '', dirty: true, creating: copy(p), pending: [] } },
      };
      await saveWorkspace(next, current.revision);
      adoptWorkspace(next);
      await publishShared(next, p.id);
      setNotice(
        hosted
          ? 'The shared project request and any retries are saved in this account’s browser workspace.'
          : 'The local session request and any retries are saved on this device.',
      );
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function joinSharing(id: string) {
    if (lock.current) return;
    setError('');
    const room = await readRoom(id.trim());
    const current = workspaceRef.current;
    if (!current) return;
    const existing = current.projects.find(p => p.id === room.project.id),
      projects = current.projects.filter(p => p.id !== room.project.id);
    if (existing && exportProject(existing) !== exportProject(room.project)) {
      projects.push(preserveLocalCopy(existing));
    }
    projects.push(room.project);
    if (
      await save(
        {
          ...current,
          projects,
          activeId: room.project.id,
          connections: {
            ...current.connections,
            [room.project.id]: { roomId: room.id, revision: room.revision, dirty: false, pending: [] },
          },
        },
        hosted
          ? 'Opened the shared board. Existing differing work was kept as a separate copy.'
          : 'Joined the local shared board. Existing differing work was kept as a separate copy.',
      )
    ) {
      setHistory([]);
      setSyncProblem('');
      return true;
    } else throw new Error('The shared board could not be saved locally. Your existing work is unchanged.');
  }
  async function retrySharing() {
    const current = workspaceRef.current;
    if (!current || !project || lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      await publishShared(current, project.id);
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function keepCopyAndLoadShared() {
    const current = workspaceRef.current;
    if (!current || !project || !connection || lock.current) return;
    try {
      const remote = await readRoom(connection.roomId);
      if (workspaceRef.current !== current) return;
      const preserved = preserveLocalCopy(project);
      if (
        await save(
          {
            ...current,
            projects: [...current.projects.map(p => (p.id === project.id ? remote.project : p)), preserved],
            connections: {
              ...current.connections,
              [project.id]: { roomId: remote.id, revision: remote.revision, dirty: false, pending: [] },
            },
          },
          'Your local edits were kept in a separate project. The shared version is now open.',
          project,
          false,
        )
      ) {
        setHistory([]);
        setSyncProblem('');
        return true;
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function change(mutator: (p: Project) => void, message: string): Promise<boolean> {
    if (!project || !workspace || lock.current) return false;
    try {
      const next = copy(project);
      mutator(next);
      next.updatedAt = now();
      assertImmutableSources(project, next);
      validateProject(next);
      if (!diffProject(project, next).length) return true;
      exportProject(next); // Preflight the canonical UTF-8 backup size before committing.
      const ok = await save({ ...workspace, projects: workspace.projects.map(p => (p.id === next.id ? next : p)) }, message, project);
      if (ok)
        setHistory(h => [
          ...h.slice(-29),
          { id: uid(), projectId: project.id, at: now(), label: message, changes: diffProject(project, next) },
        ]);
      return ok;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function openProject(p: Project, isNew = false) {
    if (!workspace) return false;
    try {
      exportProject(p);
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
    if (isNew && workspace.projects.some(x => x.id === p.id)) {
      setError('This project is already in your workspace. Import a backup as a separate copy from the import dialog.');
      return false;
    }
    const ok = await save(
      { ...workspace, projects: isNew ? [...workspace.projects, p] : workspace.projects, activeId: p.id },
      isNew ? 'Project saved on this device.' : 'Project opened.',
    );
    if (ok) setHistory([]);
    return ok;
  }
  async function undo() {
    if (!history.length || !workspace || !project || connection?.dirty) return;
    try {
      const op = inverseOperation(history[history.length - 1], uid(), now()),
        applied = applyOperation(project, op);
      if (!applied.project)
        throw new Error(
          'Someone changed an item from your last edit. Undo stopped so their work stays intact. Review a restore point or edit the item explicitly.',
        );
      validateProject(applied.project);
      exportProject(applied.project);
      if (
        await save(
          { ...workspace, projects: workspace.projects.map(p => (p.id === project.id ? applied.project! : p)) },
          'Undid only your last change.',
          project,
        )
      ) {
        setHistory(h => h.slice(0, -1));
        return true;
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function resolveSharedConflict(asSeparateNote: boolean, onResolved: () => void) {
    const current = workspaceRef.current,
      local = current?.projects.find(p => p.id === current.activeId),
      c = local && current?.connections?.[local.id];
    if (!current || !local || !c || lock.current) return;
    const remote = await readRoom(c.roomId);
    if (workspaceRef.current !== current) throw new Error('The workspace changed. Review the versions again.');
    const preserved = preserveLocalCopy(local);
    const nextProject = copy(remote.project),
      op = c.pending?.find(x => x.id === c.conflict?.operationId);
    if (asSeparateNote) {
      const change = op?.changes.find(x => x.collection === 'comments' && x.after);
      const note = local.comments.find(x => x.id === change?.id);
      if (!note) throw new Error('This local note is no longer present. Keep the local copy to review all your changes.');
      if (!nextProject.quotes.some(q => q.id === note.quoteId))
        throw new Error('The quote was removed. Keep your local copy; it retains the exact quote and your note together.');
      const date = now();
      nextProject.comments.push({ ...note, id: uid(), createdAt: date, updatedAt: date });
      nextProject.updatedAt = date;
    }
    const changes = diffProject(remote.project, nextProject),
      pending: Operation[] = changes.length
        ? [{ id: uid(), projectId: local.id, at: now(), label: 'Kept the conflicting note as a separate note.', changes }]
        : [];
    const next = {
      ...current,
      projects: [...current.projects.map(p => (p.id === local.id ? nextProject : p)), preserved],
      connections: {
        ...current.connections,
        [local.id]: { roomId: remote.id, revision: remote.revision, dirty: pending.length > 0, pending },
      },
    };
    if (await save(next, 'All local work was kept in a separate project. The shared board is now open.', local, false)) {
      onResolved();
      setHistory([]);
      setSyncProblem('');
      if (pending.length) await retrySharing();
    } else throw new Error('The versions could not be saved locally. Your pending work is unchanged.');
  }
  async function deleteProject(p: Project, onActiveDeleted: () => void) {
    const current = workspaceRef.current;
    if (!current || lock.current) return false;
    const connections = { ...current.connections };
    delete connections[p.id];
    const next: Workspace = {
      ...current,
      projects: current.projects.filter(x => x.id !== p.id),
      activeId: current.activeId === p.id ? null : current.activeId,
      connections,
      revision: uid(),
    };
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      await trackLocalSave(() => deleteProjectStorage(next, current.revision, p.id));
      adoptWorkspace(next);
      removeProjectDrafts(p.id, services.namespace);
      forgetProjectPrefs(p.id);
      if (current.activeId === p.id) {
        setHistory([]);
        onActiveDeleted();
      }
      setNotice(`Deleted ${p.name}.`);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  async function rename(kind: 'project' | 'transcript', id: string, name: string) {
    if (kind === 'transcript') return change(p => renameTranscript(p, id, name), 'Transcript renamed.');
    if (id === project?.id) return change(p => renameProject(p, name), 'Project renamed.');
    const current = workspaceRef.current;
    if (!current) return false;
    try {
      const target = copy(current.projects.find(x => x.id === id)!);
      renameProject(target, name);
      target.updatedAt = now();
      return save({ ...current, projects: current.projects.map(x => (x.id === id ? target : x)) }, 'Project renamed.');
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function closeProject() {
    const current = workspaceRef.current;
    if (current?.activeId) await save({ ...current, activeId: null }, 'Back to your projects.');
  }

  async function leaveSharing() {
    const current = workspaceRef.current;
    if (!current || !project) return;
    const connections = { ...current.connections };
    delete connections[project.id];
    if (await save({ ...current, connections }, 'This browser is now working on a local copy.')) setSyncProblem('');
  }

  return {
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
    canUndo: history.length > 0 && !saving && !connection?.dirty,
    change,
    undo,
    openProject,
    closeProject,
    deleteProject,
    rename,
    beginSharing,
    joinSharing,
    retrySharing,
    leaveSharing,
    keepCopyAndLoadShared,
    resolveSharedConflict,
  };
}
