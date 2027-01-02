import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { conversationTrashRoute, createConversationTrash } from '../conversation-trash.js';
import { selectChats, reviewChats, trashChats } from '../src/conversation-management.js';

const id = 'session-example';
const createdAt = '2026-06-01T10:00:00.000Z';
/** DSH 0.3 stores the same instant as epoch milliseconds (`SessionHeader.createdAt: number`). */
const createdAtMs = Date.parse(createdAt);

const visible = ['four', 'one', 'two', 'three'].map(id => ({ id, title: 'Same title' }));
const start = { selected: new Set(), anchor: null };

test('Shift uses the rendered order in either direction, without changing an earlier selection', () => {
  const one = selectChats(start, visible, 'two');
  const range = selectChats(one, visible, 'four', true);
  assert.deepEqual(range.selected, new Set(['four', 'one', 'two']));
  assert.deepEqual(one.selected, new Set(['two']));
  assert.equal(range.anchor, 'two');
  const cleared = selectChats(range, visible, 'one', true);
  assert.deepEqual(cleared.selected, new Set(['four']));
  assert.deepEqual(selectChats(cleared, visible, 'three', true).selected, new Set(['four', 'two', 'three']));
});

test('select all and clear are limited to expanded chats and ignore stale anchors and new arrivals', () => {
  const partial = selectChats(start, visible, 'one');
  const full = selectChats(partial, visible, 'all');
  assert.equal(full.selected.size, 4);
  assert.equal(selectChats(full, visible, 'all').selected.size, 0);
  const collapsed = selectChats(partial, visible.slice(2));
  assert.equal(collapsed.selected.size, 0);
  assert.equal(collapsed.anchor, null);
  const added = selectChats(full, [...visible.slice(1), { id: 'new' }]);
  assert.equal(added.count, 4);
  assert.deepEqual(added.selected, new Set(['one', 'two', 'three']));
  assert.deepEqual(selectChats(added, [], 'all').selected, new Set());
});

test('review separates same-title chats and workspaces without changing stored titles or including paths', () => {
  const projects = [
    { title: 'First', sessionIds: ['four', 'three'], path: '/not-for-display' },
    { title: 'Second', sessionIds: ['one'], path: '/not-for-display' },
  ];
  const rows = reviewChats([...visible, { id: 'new', title: 'Unique' }], projects);
  assert.deepEqual(rows.map(row => row.detail), ['First · …four', 'Second · …one', '…two', 'First · …three', '']);
  assert.equal(rows[0].title, 'Same title');
  assert.equal(reviewChats(visible.slice(0, 1), projects)[0].detail, '');
  assert.equal(JSON.stringify(rows).includes('/not-for-display'), false);
});

test('batch deduplicates IDs, sends bounded requests serially and reports malformed or failed responses', async () => {
  const calls = [], progress = [];
  let busy = false;
  const report = await trashChats([...visible, visible[0]], async (action, target) => {
    assert.equal(action, 'queue');
    assert.equal(target.skipArchived, true);
    assert.equal(busy, false);
    busy = true;
    calls.push(target.id);
    await new Promise(resolve => setImmediate(resolve));
    busy = false;
    if (target.id === 'one') throw new Error('unavailable');
    if (target.id === 'two') return {};
    return { moved: target.id === 'four' };
  }, count => progress.push(count));
  assert.deepEqual(calls, visible.map(row => row.id));
  assert.deepEqual(progress, [1, 2, 3, 4]);
  assert.equal(report.moved, 1);
  assert.equal(report.queued, 1);
  assert.deepEqual(report.failures.map(row => [row.id, row.error.message]), [['one', 'unavailable'], ['two', 'failed']]);
});

async function makeFixture(t, sessionId = id, options = {}) {
  const home = await mkdtemp(join(tmpdir(), 'custom-theme-trash-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  // A root with spaces and non-ASCII characters is the normal case on both
  // platforms (`%APPDATA%\…`, `/Users/<name>/…`); nothing may assume a plain
  // `[A-Za-z0-9]` path or one separator style.
  const root = join(home, options.rootName ?? 'sessions');
  const source = join(root, 'one-project', sessionId);
  const artifact = join(source, 'current.jsonl');
  // The trash lives beside the root, named `<root basename>.custom-theme-trash`,
  // so derive it instead of hardcoding the default name.
  const moved = join(`${root}.custom-theme-trash`, sessionId, 'session', 'current.jsonl');
  const projectFile = join(home, 'project-notes.txt');
  await mkdir(source, { recursive: true });
  await writeFile(artifact, 'saved conversation');
  await writeFile(projectFile, 'project output');
  const archived = new Set();
  const state = { live: false, active: false, dependent: false, lease: false, failRestore: false, unmovable: false };
  // 0.2 exposed `persistence.root`; 0.3 keeps the resolved root private and
  // publishes the constructor config instead, so the service must read both.
  const stamp = options.numericCreatedAt === true ? createdAtMs : createdAt;
  const base = {
    async stat() {
      // The artifact may be gone (the "rename failed" case) while persistence
      // still reports the session, which is exactly the inconsistency that made
      // the old code swallow the error.
      if (state.unmovable) {
        return { header: { createdAt: stamp }, location: { path: artifact, kind: 'jsonl' }, revision: 'original' };
      }
      try { await stat(artifact); }
      catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
      return { header: { createdAt: stamp }, location: { path: artifact, kind: 'jsonl' }, revision: 'original' };
    },
    async list() {
      return state.dependent ? [{ header: { isSeeded: true, parentSession: sessionId } }] : [];
    },
    async open(target, access) {
      assert.equal(target, sessionId);
      assert.equal(access, 'write');
      assert.equal(state.lease, false);
      state.lease = true;
      // Model the real `rename` failure: the source directory is gone by the time
      // the write handle is open (another process archived and swept it first).
      // Renaming a missing directory is exactly the ENOENT the live profile hit.
      if (state.unmovable) await rm(source, { recursive: true, force: true });
      return { header: { createdAt: stamp }, async close() { state.lease = false; } };
    },
  };
  const persistence = options.configRoot === true
    ? { config: { root }, ...base }
    : { root, ...base };
  const workspaces = {
    get archivedSessionIds() { return [...archived]; },
    async archiveSession(target) {
      if (state.active) throw Object.assign(new Error('active'), { activity: ['turn'] });
      archived.add(target);
    },
    async unarchiveSession(target) {
      if (state.failRestore) throw new Error('temporary failure');
      archived.delete(target);
    },
  };
  const makeService = () => createConversationTrash({
    persistence, workspaces, sessions: { get: () => state.live ? {} : undefined },
  });
  return { service: makeService(), makeService, state, archived, artifact, moved, projectFile, root, home };
}

test('batch via the host route preserves active, dependent, archived and unselected chats and restores the rest', async t => {
  const imported = '9c3af882-3c8b-4e30-a013-18c77f2b68a4';
  const ids = ['session-a', 'session-active', 'session-fork', 'session-archived', 'session-live', imported, 'session-unselected'];
  const fixtures = new Map();
  for (const chat of ids) fixtures.set(chat, await makeFixture(t, chat, { configRoot: true, numericCreatedAt: true }));
  fixtures.get('session-active').state.active = true;
  fixtures.get('session-fork').state.dependent = true;
  fixtures.get('session-live').state.live = true;
  fixtures.get('session-archived').archived.add('session-archived');
  const send = async (action, target) => {
    const route = conversationTrashRoute(fixtures.get(target.id).service);
    const response = await route.fetch(new Request(`http://localhost${route.path}`, {
      method: 'POST', body: JSON.stringify({ action, ...target }),
      headers: { 'content-type': 'application/json', 'x-dsh-custom-theme': 'conversation-trash' },
    }));
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.value;
  };
  const targets = ids.slice(0, -1).map(id => ({ id, title: '对话'.repeat(1500) }));
  const report = await trashChats(targets, send, () => {});
  assert.equal(report.moved, 2);
  assert.equal(report.queued, 1);
  assert.deepEqual(report.failures.map(row => row.error.message), ['active', 'dependent', 'archived']);
  for (const [id, fixture] of fixtures) {
    const { service, artifact, archived, moved, projectFile } = fixture;
    if (['session-a', imported, 'session-live'].includes(id)) {
      assert.equal((await service.list())[0].title.length, 300);
      if (id !== 'session-live') assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
      await send('restore', { id });
    }
    assert.deepEqual(await service.list(), []);
    assert.equal(archived.has(id), id === 'session-archived');
    assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
    assert.equal(await readFile(projectFile, 'utf8'), 'project output');
  }
});

test('moves a closed conversation to recoverable trash and restores its exact files', async t => {
  const { service, artifact, moved, archived, projectFile, state } = await makeFixture(t);
  assert.deepEqual(await service.queue(id, 'Conversation'), { moved: true });
  assert.deepEqual(await service.queue(id, 'Conversation'), { moved: true });
  await assert.rejects(readFile(artifact), { code: 'ENOENT' });
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  assert.equal(await readFile(projectFile, 'utf8'), 'project output');
  assert.equal(archived.has(id), true);
  assert.equal(state.lease, false);
  assert.equal((await service.list())[0].moved, true);
  await service.restore(id);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  assert.deepEqual(await service.list(), []);
  assert.equal(archived.has(id), false);
});

test('defers an attached session, with a retry after the session is released', async t => {
  const { service, makeService, state, artifact, moved } = await makeFixture(t);
  state.live = true;
  assert.deepEqual(await service.queue(id, 'Attached'), { moved: false });
  assert.equal((await service.list())[0].moved, false);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  state.live = false;
  assert.equal((await makeService().list())[0].moved, true);
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
});

test('accepts older imported sessions stored with a bare UUID and rejects path segments', async t => {
  const imported = '9c3af882-3c8b-4e30-a013-18c77f2b68a4';
  const { service, artifact, moved } = await makeFixture(t, imported);
  assert.throws(() => service.queue('../one-project', 'Invalid'), { code: 'invalid' });
  assert.deepEqual(await service.queue(imported, 'Imported'), { moved: true });
  assert.equal((await service.list())[0].id, imported);
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  await service.restore(imported);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
});

test('refuses active work and refuses to strand a fork that depends on the source', async t => {
  const { service, state, archived, artifact } = await makeFixture(t);
  state.active = true;
  await assert.rejects(service.queue(id, 'Active'), { code: 'active' });
  state.active = false;
  state.dependent = true;
  await assert.rejects(service.queue(id, 'Parent'), { code: 'dependent' });
  assert.deepEqual(await service.list(), []);
  assert.equal(archived.size, 0);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
});

test('keeps a restore retryable when the registry fails after the files return', async t => {
  const { service, state, archived, artifact } = await makeFixture(t);
  await service.queue(id, 'Retry');
  state.failRestore = true;
  await assert.rejects(service.restore(id), /temporary failure/);
  assert.equal(archived.has(id), true);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  assert.equal((await service.list())[0].moved, false);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  state.failRestore = false;
  await service.restore(id);
  assert.equal(archived.has(id), false);
  assert.deepEqual(await service.list(), []);
});

test('the owner-only host route requires the plugin request header and bounds its JSON body', async () => {
  const route = conversationTrashRoute({ list: async () => [], queue: () => assert.fail('unexpected mutation') });
  const send = (payload, headers = {}) => route.fetch(new Request(`http://localhost${route.path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload),
  }));
  assert.equal((await send({ action: 'list' })).status, 400);
  const marker = { 'x-dsh-custom-theme': 'conversation-trash' };
  assert.equal((await send({ action: 'queue', id: id }, marker)).status, 400);
  assert.equal((await send({ action: 'list', large: 'x'.repeat(5000) }, marker)).status, 413);
  assert.deepEqual(await (await send({ action: 'list' }, marker)).json(), { value: [] });
});

test('trash a conversation whose header carries epoch milliseconds instead of an ISO string', async t => {
  // DSH 0.3 typed `SessionHeader.createdAt` as a number, so an unchanged
  // comparison against a stored ISO string would report `changed` forever and
  // chat deletion would stop working. Both shapes must round-trip.
  const { service, artifact, moved } = await makeFixture(t, id, { numericCreatedAt: true });
  assert.deepEqual(await service.queue(id, 'Conversation'), { moved: true });
  await assert.rejects(readFile(artifact), { code: 'ENOENT' });
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  assert.equal((await service.list())[0].moved, true);
  await service.restore(id);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  assert.deepEqual(await service.list(), []);
});

test('reads the storage root from the 0.3 backend config when the legacy field is absent', async t => {
  const { service, moved } = await makeFixture(t, id, { configRoot: true });
  assert.deepEqual(await service.queue(id, 'Conversation'), { moved: true });
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  await service.restore(id);
  assert.deepEqual(await service.list(), []);
});

test('a record written with an ISO instant still restores against a numeric header', async t => {
  // Upgrading keeps the on-disk trash: those `entry.json` files hold a string.
  // Reading them back must not degrade into "unsupported".
  const { service, makeService, artifact, home } = await makeFixture(t, id, { numericCreatedAt: true });
  await service.queue(id, 'Conversation');
  const record = join(home, 'sessions.custom-theme-trash', id, 'entry.json');
  const stored = JSON.parse(await readFile(record, 'utf8'));
  assert.equal(stored.createdAt, createdAtMs);
  await writeFile(record, JSON.stringify({ ...stored, createdAt }));
  const rows = await makeService().list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].moved, true);
  await makeService().restore(id);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
});

test('a storage root with spaces and non-ASCII characters still round-trips on either separator', async t => {
  // Windows profiles live under `C:\Users\<name>\…` and macOS ones under
  // `/Users/<name>/…`; both routinely contain spaces and CJK characters. The
  // project directory is derived from the artifact path, so the encoding must
  // survive whatever the host passes in.
  const { service, artifact, moved } = await makeFixture(t, id, {
    rootName: 'sessions 目录',
    numericCreatedAt: true,
  });
  assert.deepEqual(await service.queue(id, 'Conversation'), { moved: true });
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  await service.restore(id);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
  assert.deepEqual(await service.list(), []);
});

test('a failed move rolls the archive back instead of leaving an invisible orphan', async t => {
  // The real failure mode: `archiveSession` succeeds, then the rename fails, so
  // the row is gone from the sidebar while the files stay on disk and the trash
  // holds no record. That reads to the user as "delete did nothing" — or worse,
  // as a session that vanished without the ability to restore it. The archive
  // must be undone and the caller told, not handed `moved: false`.
  const { service, state, archived, artifact } = await makeFixture(t);
  state.unmovable = true;
  await assert.rejects(service.queue(id, 'Conversation'), { code: 'failed' });
  assert.equal(archived.has(id), false, 'the archive write was undone');
  // The failure was a filesystem race, so this fixture cannot also promise the
  // artifact survived it. What must hold is that the *bookkeeping* is clean: the
  // session is no longer silently archived and no half-written record survives to
  // masquerade as a valid trash entry.
  assert.equal(await readFile(artifact, 'utf8').catch(() => null), null,
    'the simulated race removed the artifact');
  assert.deepEqual(await service.list(), [], 'no half-written record is left behind');
});

test('a session the user archived with DSH itself is left alone', async t => {
  // DSH's own Archive action writes the same `archivedSessionIds` set this plugin
  // gates moves on. An archived session with no trash record is therefore the
  // ordinary state of every deliberately archived chat — sweeping those would
  // adopt them into the trash and then move their files on the next pass, while
  // the user only ever asked to archive.
  const { service, makeService, archived, artifact, moved } = await makeFixture(t);
  archived.add(id); // archived by DSH, never touched by this plugin

  const listed = await makeService().list();
  assert.deepEqual(listed, [], 'nothing is invented for a plain archive');
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation', 'files untouched');
  assert.equal(await readFile(moved, 'utf8').catch(() => null), null, 'nothing was moved');
  assert.equal(archived.has(id), true, 'the archive flag belongs to DSH');
});

test('a deletion that archived but never moved is finished by the next list', async t => {
  // The real half-finished case has its own debris: `queue()` writes `entry.json`
  // before calling `archiveSession`, so a record whose `session/` is still missing
  // is unambiguously ours — the file move simply never completed.
  const { service, makeService, archived, artifact, moved, root } = await makeFixture(t);
  const record = join(`${root}.custom-theme-trash`, id);
  await mkdir(record, { recursive: true });
  await writeFile(join(record, 'entry.json'), JSON.stringify({
    id, project: 'one-project', createdAt: Date.parse(createdAt),
    title: 'Half finished', queuedAt: '2026-06-01T10:00:00.000Z',
  }));
  archived.add(id); // archive ran, the move did not

  const listed = await makeService().list();
  assert.equal(listed.length, 1, 'the pending record is listed');
  assert.equal(listed[0].moved, true, 'and the move was completed');
  assert.equal(await readFile(moved, 'utf8'), 'saved conversation');
  await assert.rejects(readFile(artifact), { code: 'ENOENT' });

  // Restoring still works, which is the whole point of finishing it.
  await makeService().restore(id);
  assert.equal(await readFile(artifact, 'utf8'), 'saved conversation');
});
