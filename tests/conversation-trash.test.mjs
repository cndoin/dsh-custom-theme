import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { conversationTrashRoute, createConversationTrash } from '../conversation-trash.js';

const id = 'session-example';
const createdAt = '2026-06-01T10:00:00.000Z';

async function makeFixture(t, sessionId = id) {
  const home = await mkdtemp(join(tmpdir(), 'custom-theme-trash-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = join(home, 'sessions');
  const source = join(root, 'one-project', sessionId);
  const artifact = join(source, 'current.jsonl');
  const moved = join(home, 'sessions.custom-theme-trash', sessionId, 'session', 'current.jsonl');
  const projectFile = join(home, 'project-notes.txt');
  await mkdir(source, { recursive: true });
  await writeFile(artifact, 'saved conversation');
  await writeFile(projectFile, 'project output');
  const archived = new Set();
  const state = { live: false, active: false, dependent: false, lease: false, failRestore: false };
  const persistence = {
    root,
    async stat() {
      try { await stat(artifact); }
      catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
      return { header: { createdAt }, location: { path: artifact, kind: 'jsonl' }, revision: 'original' };
    },
    async list() {
      return state.dependent ? [{ header: { isSeeded: true, parentSession: sessionId } }] : [];
    },
    async open(target, access) {
      assert.equal(target, sessionId);
      assert.equal(access, 'write');
      assert.equal(state.lease, false);
      state.lease = true;
      return { header: { createdAt }, async close() { state.lease = false; } };
    },
  };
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
  return { service: makeService(), makeService, state, archived, artifact, moved, projectFile };
}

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
