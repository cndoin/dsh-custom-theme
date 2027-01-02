import { lstat, mkdir, mkdtemp, open, readdir, readFile, rename, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createWorkspaceRemovals, TrashError } from './workspace-removal.js';

export const CONVERSATION_TRASH_PATH = '/api/custom-theme/conversation-trash';
const SESSION_ID = /^(?:session-[a-z0-9][a-z0-9_-]{0,105}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const PROJECT_DIR = /^[^<>:"/\\|?*\x00-\x1f]+$/;

/**
 * Normalise a session creation instant to Unix epoch milliseconds.
 *
 * DSH 0.2 stored `header.createdAt` as an ISO string; from 0.3 the header is
 * typed `createdAt: number` (safe-integer epoch milliseconds). Trash records
 * written by an older build still carry the string form, so both shapes are
 * accepted and compared in one unit. Anything else is not comparable and is
 * reported as `unsupported` rather than silently treated as `changed`.
 *
 * @param value - the raw value from a session header or a stored trash record.
 * @returns the instant in milliseconds, or null when it cannot be read.
 */
function createdAtOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function validProject(project) {
  return typeof project === 'string' && PROJECT_DIR.test(project)
    && !project.endsWith('.') && !project.endsWith(' ');
}

async function directory(path) {
  const info = await lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (info === null) return false;
  if (!info.isDirectory() || info.isSymbolicLink()) throw new TrashError('unsupported');
  return true;
}

async function readEntry(path, id) {
  if (!await directory(path)) return null;
  const record = join(path, 'entry.json');
  const info = await lstat(record).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (info === null) return null;
  if (!info.isFile() || info.isSymbolicLink() || info.size > 8192) throw new TrashError('unsupported');
  const entry = JSON.parse(await readFile(record, 'utf8'));
  const createdAt = createdAtOf(entry?.createdAt);
  if (entry?.id !== id || !validProject(entry?.project) || createdAt === null
    || typeof entry.title !== 'string' || typeof entry.queuedAt !== 'string') throw new TrashError('unsupported');
  // Hand back the normalised instant so every caller compares milliseconds,
  // whichever build wrote the record.
  return { id, project: entry.project, createdAt, title: entry.title, queuedAt: entry.queuedAt };
}

async function restoreRequested(path) {
  const info = await lstat(join(path, 'restore.requested')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (info === null) return false;
  if (!info.isFile() || info.isSymbolicLink()) throw new TrashError('unsupported');
  return true;
}

export function createConversationTrash({ persistence, workspaces, sessions, log, activity }) {
  // `JsonlSessionPersistence` keeps its root on the concrete backend, which has
  // been a public `config` object since 0.3 (`config.root`); older builds also
  // exposed the resolved `root` directly. Read both, and stay unsupported when
  // neither is an absolute path.
  const configuredRoot = typeof persistence.root === 'string'
    ? persistence.root
    : (typeof persistence.config?.root === 'string' ? persistence.config.root : undefined);
  const root = typeof configuredRoot === 'string' && isAbsolute(configuredRoot)
    ? resolve(configuredRoot) : null;
  const trash = root === null ? null : join(dirname(root), basename(root) + '.custom-theme-trash');
  const active = async id => {
    if (!activity) throw new TrashError('unavailable');
    return (await activity(id)).length > 0;
  };
  const projects = createWorkspaceRemovals({ workspaces, sessionRoot: root, active });
  let jobs = Promise.resolve();

  function serialize(run) {
    const result = jobs.then(run);
    jobs = result.catch(() => {});
    return result;
  }

  function projectOf(stored, id) {
    const artifact = stored?.location?.path;
    if (root === null || stored?.location?.kind !== 'jsonl' || typeof artifact !== 'string' || !isAbsolute(artifact)
      || !/\.jsonl(?:\.zstd)?$/.test(artifact)) throw new TrashError('unsupported');
    const [project, sessionDir, ...rest] = relative(root, dirname(artifact)).split(sep);
    if (!validProject(project) || sessionDir !== id || rest.length !== 0) throw new TrashError('unsupported');
    return project;
  }

  async function assertNoDependent(id) {
    const snapshots = await persistence.list();
    if (snapshots.some(({ header }) => header.isSeeded && header.parentSession === id)) {
      throw new TrashError('dependent');
    }
  }

  async function removeRecord(path) {
    const discarded = await mkdtemp(join(trash, 'removed-'));
    const record = join(discarded, 'record');
    try {
      if (await directory(join(path, 'session'))) throw new TrashError('changed');
      await rename(path, record);
      await unlink(join(record, 'entry.json'));
      if (await restoreRequested(record)) await unlink(join(record, 'restore.requested'));
      await rmdir(record);
    } finally {
      await rmdir(discarded).catch(() => {});
    }
  }

  async function move(entry, path) {
    const { id, project, createdAt } = entry;
    if (await directory(join(path, 'session'))) return true;
    if (await restoreRequested(path) || !workspaces.archivedSessionIds.includes(id)
      || sessions.get(id) !== undefined) return false;
    const sourceProject = join(root, project);
    const source = join(sourceProject, id);
    if (!await directory(root) || !await directory(sourceProject) || !await directory(source)) {
      throw new TrashError('missing');
    }
    const before = await persistence.stat(id);
    if (createdAtOf(before?.header?.createdAt) !== createdAt || projectOf(before, id) !== project) {
      throw new TrashError('changed');
    }
    const handle = await persistence.open(id, 'write');
    try {
      await assertNoDependent(id);
      const after = await persistence.stat(id);
      if (createdAtOf(handle.header.createdAt) !== createdAt || after?.revision !== before.revision
        || projectOf(after, id) !== project || !workspaces.archivedSessionIds.includes(id)) {
        throw new TrashError('changed');
      }
      await rename(source, join(path, 'session'));
      return true;
    } finally { await handle.close(); }
  }

  async function list({ settle = false } = {}) {
    if (trash === null) throw new TrashError('unsupported');
    const rows = [];
    if (await directory(trash)) {
      for (const item of await readdir(trash, { withFileTypes: true })) {
        if (!item.isDirectory() || !SESSION_ID.test(item.name)) continue;
        const path = join(trash, item.name);
        try {
          const entry = await readEntry(path, item.name);
          if (entry === null) continue;
          let moved = await directory(join(path, 'session'));
          if (!moved && settle) {
            try { moved = await move(entry, path); }
            catch (error) { log?.warn?.('Conversation trash left a pending entry: %s', error.message); }
          }
          rows.push({ id: entry.id, title: entry.title, queuedAt: entry.queuedAt, moved });
        } catch (error) { log?.warn?.('Conversation trash could not read an entry: %s', error.message); }
      }
    }
    /* Deliberately NOT sweeping `archivedSessionIds`.
       DSH ships its own Archive action and it writes to exactly the same
       `archivedSessionIds` set this plugin uses to gate trash moves. An archived
       session with no trash record is therefore the NORMAL state for every chat
       the user archived on purpose — treating that as a half-finished deletion
       would silently adopt all of them into the trash and then move their files
       on the next sweep. The two features would fight over one flag.
       A real half-finished deletion is recognisable by its own debris: `queue()`
       writes `entry.json` BEFORE it archives, so a record without a moved
       `session/` directory is ours to finish, and that case is already handled by
       the loop above. Nothing else is our business. */
    return rows.sort((left, right) => right.queuedAt.localeCompare(left.queuedAt));
  }

  async function queue(id, title, skipArchived) {
    if (root === null) throw new TrashError('unsupported');
    await mkdir(trash, { recursive: true, mode: 0o700 });
    await directory(trash);
    const path = join(trash, id);
    let entry = await readEntry(path, id);
    if (entry !== null && await restoreRequested(path)) throw new TrashError('changed');
    if (entry !== null && await directory(join(path, 'session'))) return { moved: true };
    const stored = await persistence.stat(id);
    if (!stored) throw new TrashError('missing');
    const project = projectOf(stored, id);
    const createdAt = createdAtOf(stored.header.createdAt);
    if (createdAt === null) throw new TrashError('unsupported');
    if (entry !== null && (entry.createdAt !== createdAt || entry.project !== project)) throw new TrashError('changed');
    await assertNoDependent(id);
    const created = entry === null;
    // A second window can archive a chat between the batch preview and its
    // turn in the queue. Never convert that native archive into a trash entry.
    const alreadyArchived = () => skipArchived && created && workspaces.archivedSessionIds.includes(id);
    if (alreadyArchived()) throw new TrashError('archived');
    if (created) {
      entry = { id, project, createdAt, title: title.slice(0, 300), queuedAt: new Date().toISOString() };
      if (await directory(path)) await rmdir(path);
      const temporary = await mkdtemp(join(trash, 'pending-'));
      const record = join(temporary, 'entry.json');
      try {
        const file = await open(record, 'wx', 0o600);
        try { await file.writeFile(JSON.stringify(entry)); await file.sync(); }
        finally { await file.close(); }
        await rename(temporary, path);
      } catch (error) {
        await unlink(record).catch(() => {});
        await rmdir(temporary).catch(() => {});
        throw error;
      }
    }
    if (alreadyArchived()) {
      await removeRecord(path);
      throw new TrashError('archived');
    }
    try {
      await workspaces.archiveSession(id);
    } catch (error) {
      if (created && !workspaces.archivedSessionIds.includes(id)) await removeRecord(path);
      if (Array.isArray(error.activity)) throw new TrashError('active');
      throw error;
    }
    try { return { moved: await move(entry, path) }; }
    catch (error) {
      // The session is already in the archive set at this point, so a silent
      // `moved: false` is the worst possible answer: the row disappears from the
      // sidebar, the files stay on disk, and the list has nothing to show. Either
      // roll the archive back (nothing user-visible happened) or report a real
      // failure the UI can render.
      log?.warn?.('Conversation trash could not move the session: %s', error.message);
      if (created) {
        // Our record is the only trace; undo it and let the caller see the error.
        await workspaces.unarchiveSession(id).catch(() => {});
        await removeRecord(path);
      }
      throw new TrashError(error.code === 'missing' ? 'missing' : 'failed');
    }
  }

  async function restore(id) {
    if (trash === null || !await directory(trash)) throw new TrashError('missing');
    const path = join(trash, id);
    const entry = await readEntry(path, id);
    if (entry === null) throw new TrashError('missing');
    if (!await restoreRequested(path)) {
      const marker = await open(join(path, 'restore.requested'), 'wx', 0o600);
      try { await marker.sync(); }
      finally { await marker.close(); }
    }
    const saved = join(path, 'session');
    if (await directory(saved)) {
      const targetProject = join(root, entry.project);
      if (!await directory(root) || !await directory(targetProject)) throw new TrashError('missing');
      const target = join(targetProject, id);
      if (await directory(target) || await persistence.stat(id)) throw new TrashError('conflict');
      await rename(saved, target);
    }
    const current = await persistence.stat(id);
    if (createdAtOf(current?.header?.createdAt) !== entry.createdAt || projectOf(current, id) !== entry.project) {
      throw new TrashError('changed');
    }
    await workspaces.unarchiveSession(id);
    await removeRecord(path);
    return {};
  }

  // Harness deletes a root together with its side/subagent tree. Check
  // every member for running work and keep independently seeded forks safe.
  async function checkDeletionSet(id) {
    const headers = [
      ...(await persistence.list()).map(item => item.header),
      ...sessions.list().map(session => session.header),
    ];
    const ids = new Set([id]);
    for (const parent of ids) {
      for (const h of headers) {
        if (h.parentSession === parent && (h.origin === 'side' || h.origin === 'subagent')) ids.add(h.id);
      }
    }
    for (const h of headers) {
      if (h.isSeeded && ids.has(h.parentSession) && !ids.has(h.id)) throw new TrashError('dependent');
    }
    for (const target of ids) if (await active(target)) throw new TrashError('active');
  }

  async function purge(id, source, queuedAt) {
    if (root === null || typeof workspaces.deleteSession !== 'function' || !persistence.capabilities?.().delete) {
      throw new TrashError('unsupported');
    }
    const path = join(trash, id);
    const entry = await directory(trash) ? await readEntry(path, id) : null;
    if (source === 'trash') {
      // An old tab must never delete a restored or later re-trashed chat.
      if (!entry || queuedAt !== entry.queuedAt || await restoreRequested(path)
        || !workspaces.archivedSessionIds.includes(id)) throw new TrashError('changed');
    } else if (source !== 'live' || entry || workspaces.archivedSessionIds.includes(id)) {
      throw new TrashError('archived');
    }

    // A moved record must be back under the persistence root for the native
    // reservation to lock and verify it. Keep it archived the entire time.
    const saved = join(path, 'session');
    let returned = null;
    try {
      if (entry && await directory(saved)) {
        const project = join(root, entry.project);
        const target = join(project, id);
        if (!await directory(root) || !await directory(project)) throw new TrashError('missing');
        if (await directory(target) || sessions.get(id) || await persistence.stat(id)) throw new TrashError('conflict');
        await rename(saved, target);
        returned = target;
      }
      const stored = await persistence.stat(id);
      if (!stored) throw new TrashError('missing');
      if (stored.header.id !== id || stored.header.origin === 'subagent' || stored.header.origin === 'side') {
        throw new TrashError('changed');
      }
      const project = projectOf(stored, id);
      if (!await directory(root) || !await directory(join(root, project)) || !await directory(join(root, project, id))) {
        throw new TrashError('missing');
      }
      if (entry && (project !== entry.project || createdAtOf(stored.header.createdAt) !== entry.createdAt)) {
        throw new TrashError('changed');
      }
      await checkDeletionSet(id);
      const latest = await persistence.stat(id);
      if (latest?.revision !== stored.revision || latest?.header.id !== id || projectOf(latest, id) !== project
        || workspaces.archivedSessionIds.includes(id) !== Boolean(entry)) throw new TrashError('changed');
      const deleted = await workspaces.deleteSession(id);
      if (!deleted.includes(id) || await persistence.stat(id)) throw new TrashError('failed');
      returned = null;
      if (entry) await removeRecord(path);
      return { purged: true, deleted };
    } catch (error) {
      if (returned && await directory(returned) && !await directory(saved) && !sessions.get(id)) {
        await rename(returned, saved);
      }
      if (error.name === 'WorkspaceSessionReleaseTimeoutError' || error.name === 'SessionAlreadyOwnedError') {
        throw new TrashError('active');
      }
      throw error;
    }
  }

  return {
    list: () => serialize(() => list({ settle: true })),
    plan: id => serialize(() => projects.plan(id)),
    begin: (token, mode, confirmation) => serialize(() => projects.begin(token, mode, confirmation)),
    finish: token => serialize(() => projects.finish(token)),
    queue(id, title, { skipArchived = false, token } = {}) {
      if (!SESSION_ID.test(id)) throw new TrashError('invalid');
      return serialize(() => projects.member(token, 'queue', id, () => queue(id, title, skipArchived || token !== undefined)));
    },
    purge(id, source, queuedAt, token) {
      if (!SESSION_ID.test(id)) throw new TrashError('invalid');
      return serialize(() => projects.member(token, 'purge', id, () => purge(id, source, queuedAt)));
    },
    restore(id) {
      if (!SESSION_ID.test(id)) throw new TrashError('invalid');
      return serialize(() => restore(id));
    },
  };
}

export function conversationTrashRoute(service, log) {
  return {
    path: CONVERSATION_TRASH_PATH,
    methods: ['POST'],
    requestBody: 'streaming',
    async fetch(request) {
      const result = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
      if (request.headers.get('x-dsh-custom-theme') !== 'conversation-trash'
        || request.headers.get('content-type') !== 'application/json'
        || request.headers.get('sec-fetch-site') === 'cross-site') return result({ error: 'invalid' }, 400);
      try {
        let size = 0;
        const chunks = [];
        for await (const chunk of request.body ?? []) {
          size += chunk.length;
          if (size > 4096) return result({ error: 'invalid' }, 413);
          chunks.push(chunk);
        }
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (payload?.action === 'list') return result({ value: await service.list() });
        if (payload?.action === 'plan' && typeof payload.id === 'string') {
          return result({ value: await service.plan(payload.id) });
        }
        if (payload?.action === 'begin' && typeof payload.token === 'string'
          && (payload.confirmation === null || typeof payload.confirmation === 'string')) {
          return result({ value: await service.begin(payload.token, payload.mode, payload.confirmation) });
        }
        if (payload?.action === 'finish' && typeof payload.token === 'string') {
          return result({ value: await service.finish(payload.token) });
        }
        if (typeof payload?.id !== 'string') return result({ error: 'invalid' }, 400);
        if (payload.action === 'purge' && payload.confirm === 'permanently-delete'
          && (payload.source === 'live' || payload.source === 'trash')) {
          return result({ value: await service.purge(payload.id, payload.source, payload.queuedAt, payload.token) });
        }
        if (payload.action === 'queue' && typeof payload.title === 'string') {
          return result({ value: await service.queue(payload.id, payload.title, {
            skipArchived: payload.skipArchived === true, token: payload.token,
          }) });
        }
        if (payload.action === 'restore') return result({ value: await service.restore(payload.id) });
        return result({ error: 'invalid' }, 400);
      } catch (error) {
        if (error instanceof SyntaxError) return result({ error: 'invalid' }, 400);
        if (error instanceof TrashError) return result({ error: error.code }, 409);
        log?.warn?.('Conversation trash request failed: %s', error.message);
        return result({ error: 'failed' }, 500);
      }
    },
  };
}
