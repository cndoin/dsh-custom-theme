import { randomUUID } from 'node:crypto';
import { lstat, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export class TrashError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function contains(parent, child) {
  const rel = relative(parent, child);
  return !rel || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
}

function protectedDirectory(path, sessionRoot) {
  const home = homedir();
  const env = process.env;
  // Never remove a volume, a profile, a system tree, the running application,
  // the plugin itself or the session store. A project inside Documents is fine.
  const parents = [
    home, tmpdir(), process.cwd(), process.execPath, fileURLToPath(import.meta.url),
    env.USERPROFILE, env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial,
    ...['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos', 'Public', 'Library']
      .map(name => join(home, name)),
  ];
  const system = process.platform === 'win32'
    ? [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, env.APPDATA,
      env.LOCALAPPDATA, join(home, 'AppData'), join(parse(path).root, 'System Volume Information'),
      join(parse(path).root, '$Recycle.Bin')]
    : ['/bin', '/boot', '/dev', '/etc', '/lib', '/lib64', '/proc', '/root/.ssh', '/run', '/sbin',
      '/sys', '/usr', '/System', '/Applications', '/Library'];
  const excluded = [...system, join(home, '.dsh'), join(home, '.ssh'), join(home, '.codex'),
    sessionRoot, sessionRoot && sessionRoot + '.custom-theme-trash'];
  return !sessionRoot || dirname(path) === path || path.startsWith(sep + sep)
    || parents.some(dir => dir && contains(path, dir))
    || excluded.some(dir => dir && (contains(path, dir) || contains(dir, path)));
}

async function identity(path, file = false) {
  const info = await lstat(path, { bigint: true });
  if (!(file ? info.isFile() : info.isDirectory()) || info.isSymbolicLink() || !info.ino) {
    throw new TrashError('protected');
  }
  return [info.dev, info.ino, info.birthtimeNs].join('/');
}

function resourcesOf(registry, project) {
  return registry.environments.require(project.defaultEnvironmentId).resources;
}

async function inspectDirectory(registry, project, path, sessionRoot) {
  if (!isAbsolute(path) || resolve(path) !== path || protectedDirectory(path, sessionRoot)
    || resourcesOf(registry, project).length !== 1) throw new TrashError('protected');
  if (relative(path, await realpath(path)) !== '') throw new TrashError('protected');
  const key = await identity(path);
  for (const other of registry.list()) {
    if (other.id === project.id) continue;
    for (const resource of resourcesOf(registry, other)) {
      // Harness stores canonical paths. Check the registered path even if
      // it is missing or was subsequently replaced with a junction.
      const registered = resource.path;
      const overlaps = dir => contains(dir, path) || contains(path, dir);
      if (overlaps(registered)) throw new TrashError('shared');
      const alternate = await realpath(registered).catch(async error => {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
        // Windows returns UNKNOWN for an offline drive. Only skip a second
        // resolution when the other drive itself is also unreachable.
        const volume = parse(registered).root;
        if (process.platform === 'win32' && error.code === 'UNKNOWN'
          && /^[a-z]:\\$/i.test(volume) && relative(volume, parse(path).root) !== '') {
          const offline = await lstat(volume).then(() => false,
            cause => cause.code === 'UNKNOWN' || cause.code === 'ENOENT');
          if (offline) return null;
        }
        throw error;
      });
      if (alternate && overlaps(alternate)) throw new TrashError('shared');
    }
  }
  return key;
}

// The client never supplies a deletion target. Bind a short-lived ticket to
// the registry's one physical folder and the exact chats displayed at review.
export function createWorkspaceRemovals({ workspaces, sessionRoot, active }) {
  const tickets = new Map();
  const read = id => {
    const project = workspaces.get(id);
    if (!project) throw new TrashError('missing');
    const path = workspaces.environments.mainDirectory(project.defaultEnvironmentId);
    const archived = new Set(workspaces.archivedSessionIds);
    const headers = project.getSessionHeaders();
    const roots = headers.filter(h => h.origin !== 'subagent' && h.origin !== 'side');
    return {
      project, path, headers,
      ids: roots.filter(h => !archived.has(h.id)).map(h => h.id),
      archived: roots.filter(h => archived.has(h.id)).length,
    };
  };
  async function plan(id) {
    const { project, path, ids, archived } = read(id);
    let key = null, blocked = null;
    try { key = await inspectDirectory(workspaces, project, path, sessionRoot); }
    catch (error) { blocked = error instanceof TrashError ? error.code : 'protected'; }
    const token = randomUUID();
    if (tickets.size >= 32) tickets.delete(tickets.keys().next().value);
    tickets.set(token, {
      id, path, env: project.defaultEnvironmentId, created: project.createdAt, key,
      remaining: new Set(ids), expires: Date.now() + 15 * 60 * 1000,
    });
    return { token, path, ids, archived, blocked };
  }
  function current(token) {
    const ticket = tickets.get(token);
    if (!ticket || ticket.expires < Date.now()) throw new TrashError('changed');
    const state = read(ticket.id);
    if (state.project.defaultEnvironmentId !== ticket.env || state.path !== ticket.path
      || state.project.createdAt !== ticket.created) throw new TrashError('changed');
    return { ticket, ...state };
  }
  async function checkDirectory(ticket, project, confirmation) {
    if (!ticket.key || confirmation !== ticket.path) throw new TrashError('confirmation');
    const key = await inspectDirectory(workspaces, project, ticket.path, sessionRoot);
    if (key !== ticket.key) throw new TrashError('changed');
  }
  async function begin(token, mode, confirmation) {
    const { ticket, project, ids, headers } = current(token);
    if (ticket.mode || !['queue', 'purge'].includes(mode) || ids.length !== ticket.remaining.size
      || ids.some(id => !ticket.remaining.has(id))) throw new TrashError('changed');
    if (confirmation !== null) await checkDirectory(ticket, project, confirmation);
    for (const header of headers) if (await active(header.id)) throw new TrashError('active');
    ticket.mode = mode;
    ticket.confirmation = confirmation;
    return {};
  }
  async function member(token, mode, id, run) {
    if (token === undefined) return run();
    const { ticket, ids } = current(token);
    if (ticket.mode !== mode || !ticket.remaining.has(id) || !ids.includes(id)) throw new TrashError('changed');
    const result = await run();
    ticket.remaining.delete(id);
    return result;
  }
  async function finish(token) {
    const { ticket, project, ids, headers } = current(token);
    if (!ticket.mode || ids.length || ticket.remaining.size) throw new TrashError('changed');
    tickets.delete(token);
    const removeFiles = ticket.confirmation !== null;
    if (removeFiles) {
      for (const header of headers) if (await active(header.id)) throw new TrashError('active');
      await checkDirectory(ticket, project, ticket.confirmation);
      const source = ticket.path;
      const isolated = join(dirname(source), '.dsh-deleting-' + randomUUID());
      const latest = read(ticket.id);
      if (latest.ids.length || latest.path !== source || latest.project !== project) throw new TrashError('changed');
      // exFAT assigns a new directory number on a long rename. An exclusive
      // marker inside the folder keeps its own identity across that rename.
      const marker = '.dsh-confirm-' + randomUUID();
      const original = join(source, marker);
      let moved = false;
      let deleting = false;
      let stamp;
      await writeFile(original, '', { flag: 'wx', mode: 0o600 });
      try {
        stamp = await identity(original, true);
        if (await identity(source) !== ticket.key) throw new TrashError('changed');
        await rename(source, isolated);
        moved = true;
        await identity(isolated);
        if (relative(isolated, await realpath(isolated)) !== '' || await identity(join(isolated, marker), true) !== stamp) {
          throw new TrashError('changed');
        }
        deleting = true;
        await rm(isolated, { recursive: true, force: false, maxRetries: 2 });
      } catch (error) {
        const left = moved ? join(isolated, marker) : original;
        if (await identity(left, true).catch(() => null) === stamp) await unlink(left).catch(() => {});
        if (moved) {
          const occupied = await lstat(source).then(() => true, cause => cause.code !== 'ENOENT');
          if (!occupied) await rename(isolated, source);
        }
        throw deleting ? new TrashError('partial') : error;
      }
    }
    const last = read(ticket.id);
    if (last.ids.length || last.path !== ticket.path || last.project !== project) throw new TrashError('changed');
    await workspaces.delete(ticket.id);
    return { removed: true, files: removeFiles };
  }
  return { plan, begin, member, finish };
}
