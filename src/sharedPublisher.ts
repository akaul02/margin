import { SharedError, type SharedRoom } from './collaboration';
import { uid, validateProject, type Workspace } from './model';
import type { WorkspaceServices } from './WorkspaceContext';

type PublisherStorage = Pick<WorkspaceServices['storage'], 'loadWorkspace' | 'saveWorkspace'> & {
  currentWorkspace: () => Workspace;
  adoptWorkspace: (next: Workspace) => void;
  setSyncProblem: (message: string) => void;
};

export function createSharedPublisher(
  { createRoom, writeRoom, sendOperation }: Pick<WorkspaceServices['collaboration'], 'createRoom' | 'writeRoom' | 'sendOperation'>,
  { loadWorkspace, saveWorkspace, currentWorkspace, adoptWorkspace, setSyncProblem }: PublisherStorage,
) {
  // Read storage again after every network response. Another tab may have
  // queued new work while this tab was waiting; only acknowledge this exact ID.
  async function acknowledge(
    projectId: string,
    room: SharedRoom,
    operationId?: string,
    created = false,
    expectedWorkspaceRevision?: string,
  ) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const latest = await loadWorkspace(),
        c = latest.connections?.[projectId];
      if (expectedWorkspaceRevision !== undefined && latest.revision !== expectedWorkspaceRevision)
        throw new Error('Another tab changed this workspace. Its work is kept. Reload to reconcile the earlier save.');
      if (!c || c.roomId !== room.id) {
        adoptWorkspace(latest);
        return;
      }
      if (created && !c.creating) {
        adoptWorkspace(latest);
        return;
      }
      if (operationId && !c.pending?.some(op => op.id === operationId)) {
        adoptWorkspace(latest);
        return;
      }
      const pending = (c.pending ?? []).filter(op => op.id !== operationId);
      const next: Workspace = {
        ...latest,
        revision: uid(),
        projects: pending.length ? latest.projects : latest.projects.map(p => (p.id === projectId ? room.project : p)),
        connections: {
          ...latest.connections,
          [projectId]: {
            ...c,
            revision: room.revision,
            pending,
            dirty: pending.length > 0,
            creating: created ? undefined : c.creating,
            conflict: undefined,
          },
        },
      };
      try {
        await saveWorkspace(next, latest.revision);
        adoptWorkspace(next);
        setSyncProblem('');
        return;
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
  }
  async function publishShared(base: Workspace, projectId: string) {
    let current = base;
    try {
      let c = current.connections?.[projectId];
      if (!c) return;
      if (c.creating) {
        const room = await createRoom(c.creating, c.roomId);
        await acknowledge(projectId, room, undefined, true);
        current = currentWorkspace();
        c = current.connections?.[projectId];
      }
      if (!c || c.conflict) return;
      // Existing pre-upgrade pending snapshots have no record baseline. Keep
      // their original revision check; never guess a merge for old work.
      if (c.dirty && c.pending === undefined) {
        const room = await writeRoom(
          c.roomId,
          c.revision,
          current.projects.find(p => p.id === projectId)!,
        );
        await acknowledge(projectId, room, undefined, false, current.revision);
        return;
      }
      while (c?.pending?.length) {
        const operation = c.pending[0];
        try {
          const room = await sendOperation(c.roomId, operation);
          await acknowledge(projectId, room, operation.id);
        } catch (e) {
          if (e instanceof SharedError && e.data?.error === 'operation_conflict') {
            const remote = e.data.room as SharedRoom;
            validateProject(remote.project);
            const latest = await loadWorkspace(),
              live = latest.connections?.[projectId];
            if (live?.roomId === c.roomId && live.pending?.some(op => op.id === operation.id)) {
              const next = {
                ...latest,
                revision: uid(),
                connections: {
                  ...latest.connections,
                  [projectId]: {
                    ...live,
                    conflict: { operationId: operation.id, reason: e.data.reason, remote: remote.project, revision: remote.revision },
                  },
                },
              };
              await saveWorkspace(next, latest.revision);
              adoptWorkspace(next);
            }
          }
          throw e;
        }
        current = currentWorkspace();
        c = current.connections?.[projectId];
        if (c?.conflict) return;
      }
    } catch (e) {
      setSyncProblem((e as Error).message);
    }
  }
  return { acknowledge, publishShared };
}
