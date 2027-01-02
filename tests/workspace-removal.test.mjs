import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join, parse } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { conversationTrashRoute, createConversationTrash } from '../conversation-trash.js';
import { trashChats } from '../src/conversation-management.js';

const id = 'session-test';
const projectId = 'example';
const marker = { 'x-dsh-custom-theme': 'conversation-trash', 'content-type': 'application/json' };

async function fixture(t) {
  // Windows TEMP is normally under protected AppData. Exercise the actual
  // project checks in an isolated, auto-cleaned folder outside that tree.
  const home = await mkdtemp(join(process.platform === 'win32' ? homedir() : tmpdir(), '.cct-removal-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = join(home, 'sessions');
  const folder = join(home, '示例 project');
  const outside = join(home, 'unrelated');
  const source = join(root, 'project', id);
  const saved = join(root + '.custom-theme-trash', id, 'session');
  const body = dir => join(dir, 'session.v4.jsonl.zstd');
  const header = { id, createdAt: 12345 };
  const archives = new Set();
  const busy = new Set();
  const members = [header], other = [];
  const project = {
    id: projectId, defaultEnvironmentId: 'env', createdAt: 'date', getSessionHeaders: () => members,
  };
  const projects = new Map([[project.id, project]]);
  const folders = { env: [{ kind: 'dir', path: folder }] };
  const state = { fail: false, canDelete: true, deleted: [] };
  for (const dir of [source, folder, outside]) {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'keep.txt'), 'data');
  }
  await writeFile(body(source), 'history');
  const persistence = {
    config: { root },
    capabilities: () => ({ delete: state.canDelete }),
    async stat(key) {
      if (key !== id || !await stat(body(source)).catch(() => null)) return undefined;
      return { header, revision: 'a', location: { path: body(source), kind: 'jsonl' } };
    },
    async list() {
      const record = await this.stat(id);
      return [...record ? [record] : [], ...other.map(header => ({ header }))];
    },
    async open() { return { header, async close() {} }; },
  };
  const workspaces = {
    get: key => projects.get(key),
    list: () => [...projects.values()],
    delete: async key => projects.delete(key),
    environments: {
      require: key => ({ resources: folders[key] }), mainDirectory: key => folders[key][0].path,
    },
    get archivedSessionIds() { return [...archives]; },
    async archiveSession(key) { archives.add(key); },
    async unarchiveSession(key) { archives.delete(key); },
    async deleteSession(key) {
      assert.equal(key, id);
      if (state.fail) throw Object.assign(new Error('in use'), { name: 'SessionAlreadyOwnedError' });
      await rm(source, { recursive: true });
      members.splice(members.indexOf(header), 1);
      state.deleted.push(key);
      archives.delete(key);
      return [key];
    },
  };
  const sessions = { get: () => undefined, list: () => [] };
  const service = createConversationTrash({
    persistence, workspaces, sessions, activity: async key => busy.has(key) ? ['turn'] : [],
  });
  const route = conversationTrashRoute(service);
  const send = (payload, headers = {}) => route.fetch(new Request('http://localhost' + route.path, {
    method: 'POST', body: JSON.stringify(payload), headers: { ...marker, ...headers },
  }));
  const request = async (action, target) => {
    const response = await send({ action, ...target });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data.value;
  };
  return { service, send, request, busy, home, outside, source, folder, saved, body, header, state,
    projects, folders, members, other, archives };
}

test('permanent deletion is opt-in, same-site, and never accepts an arbitrary path as a session', async t => {
  const f = await fixture(t);
  const deletion = { action: 'purge', source: 'live', id, confirm: 'permanently-delete' };
  assert.equal((await f.send({ ...deletion, confirm: undefined })).status, 400);
  assert.equal((await f.send(deletion, { 'sec-fetch-site': 'cross-site' })).status, 400);
  assert.equal((await f.send({ ...deletion, id: '../example' })).status, 409);
  assert.equal((await f.send({ ...deletion, source: 'trash' })).status, 409);
  f.state.canDelete = false;
  assert.equal((await f.send(deletion)).status, 409);
  assert.deepEqual(f.state.deleted, []);
  f.state.canDelete = true;
  f.archives.add(id);
  await assert.rejects(f.service.purge(id, 'live'), { code: 'archived' });
  f.archives.clear();
  const report = await trashChats([{ id, title: 'Example' }], f.request, () => {}, { permanent: true });
  assert.equal(report.purged, 1);
  assert.equal(report.moved, 0);
  assert.deepEqual(f.state.deleted, [id]);
  await assert.rejects(stat(f.source), { code: 'ENOENT' });
  assert.equal(await readFile(join(f.folder, 'keep.txt'), 'utf8'), 'data');
});

test('purging an old trash item checks its generation, reverses a refused move and removes the original files', async t => {
  const f = await fixture(t);
  await f.service.queue(id, 'example');
  const [item] = await f.service.list();
  assert.equal(item.moved, true);
  await assert.rejects(f.service.purge(id, 'trash', 'stale'), { code: 'changed' });
  f.header.createdAt++;
  await assert.rejects(f.service.purge(id, 'trash', item.queuedAt), { code: 'changed' });
  f.header.createdAt--;
  f.state.fail = true;
  await assert.rejects(f.service.purge(id, 'trash', item.queuedAt), { code: 'active' });
  assert.equal(await readFile(f.body(f.saved), 'utf8'), 'history');
  assert.equal(f.archives.has(id), true);
  f.state.fail = false;
  const report = await trashChats([item], f.request, () => {}, { permanent: true, fromTrash: true });
  assert.equal(report.purged, 1);
  assert.deepEqual(await f.service.list(), []);
  for (const path of [f.source, f.saved]) await assert.rejects(stat(path), { code: 'ENOENT' });
});

test('old trash tabs and conflicting live records cannot erase a restored or newly created chat', async t => {
  const f = await fixture(t);
  await f.service.queue(id, 'example');
  const [item] = await f.service.list();
  await mkdir(f.source);
  await assert.rejects(f.service.purge(id, 'trash', item.queuedAt), { code: 'conflict' });
  await rm(f.source, { recursive: true });
  await f.service.restore(id);
  await assert.rejects(f.service.purge(id, 'trash', item.queuedAt), { code: 'changed' });
  assert.equal(await readFile(f.body(f.source), 'utf8'), 'history');
});

test('running descendants and independent seeded histories block direct deletion', async t => {
  const f = await fixture(t);
  f.other.push({ id: 'side', parentSession: id, origin: 'side' }, { id: 'agent', parentSession: 'side', origin: 'subagent' });
  f.busy.add('agent');
  await assert.rejects(f.service.purge(id, 'live'), { code: 'active' });
  f.busy.clear();
  f.other.push({ id: 'fork', parentSession: 'agent', isSeeded: true });
  await assert.rejects(f.service.purge(id, 'live'), { code: 'dependent' });
  assert.deepEqual(f.state.deleted, []);
});

test('workspace cleanup archives the reviewed chats before unregistering and keeps files by default', async t => {
  const f = await fixture(t);
  f.archives.add('session-archived');
  f.members.push({ id: 'session-archived' });
  const plan = await f.request('plan', { id: projectId });
  assert.equal(plan.blocked, null);
  assert.deepEqual(plan.ids, [id]);
  assert.equal(plan.archived, 1);
  const { token } = plan;
  await f.request('begin', { token, mode: 'queue', confirmation: null });
  await assert.rejects(f.service.finish(token), { code: 'changed' });
  await assert.rejects(f.service.purge(id, 'live', undefined, token), { code: 'changed' });
  await assert.rejects(f.service.queue('session-other', 'Other', { token }), { code: 'changed' });
  const report = await trashChats([{ id, title: 'Example' }], f.request, () => {}, { token });
  assert.equal(report.moved, 1);
  assert.equal(f.projects.size, 1);
  assert.deepEqual(await f.request('finish', { token, path: f.outside }), { removed: true, files: false });
  assert.equal(f.projects.size, 0);
  assert.ok(f.members.every(h => f.archives.has(h.id)));
  assert.equal(await readFile(join(f.folder, 'keep.txt'), 'utf8'), 'data');
  await f.service.restore(id);
  assert.equal(await readFile(f.body(f.source), 'utf8'), 'history');
});

test('folder deletion is independent of chat deletion and restoring a chat never recreates files', async t => {
  const f = await fixture(t);
  const { token } = await f.service.plan(projectId);
  await f.service.begin(token, 'queue', f.folder);
  await f.service.queue(id, 'Recoverable', { token });
  assert.deepEqual(await f.service.finish(token), { removed: true, files: true });
  await f.service.restore(id);
  assert.equal(await readFile(f.body(f.source), 'utf8'), 'history');
  await assert.rejects(stat(f.folder), { code: 'ENOENT' });
});

test('workspace plan stops on new membership, active work, wrong path or expired membership', async t => {
  const f = await fixture(t);
  const { token } = await f.service.plan(projectId);
  await assert.rejects(f.service.begin(token, 'purge', f.outside), { code: 'confirmation' });
  f.busy.add(id);
  await assert.rejects(f.service.begin(token, 'purge', f.folder), { code: 'active' });
  f.busy.clear();
  f.members.push({ id: 'session-later' });
  await assert.rejects(f.service.begin(token, 'purge', f.folder), { code: 'changed' });
  f.members.pop();
  await f.service.begin(token, 'queue', f.folder);
  await f.service.queue(id, 'Example', { token });
  f.members.push({ id: 'session-later' });
  await assert.rejects(f.service.finish(token), { code: 'changed' });
  assert.equal(f.projects.size, 1);
  assert.ok(await stat(f.folder));
});

test('volume, profile, nested, shared and multi-folder project roots are never removal targets', async t => {
  const f = await fixture(t);
  for (const path of [parse(f.folder).root, homedir(), f.home]) {
    f.folders.env[0].path = path;
    assert.equal((await f.service.plan(projectId)).blocked, 'protected');
  }
  f.folders.env[0].path = f.folder;
  f.folders.env.push({ kind: 'dir', path: f.outside });
  assert.equal((await f.service.plan(projectId)).blocked, 'protected');
  f.folders.env.pop();
  f.projects.set('other', { id: 'other', defaultEnvironmentId: 'other' });
  for (const path of [f.folder, f.home, join(f.folder, 'subproject')]) {
    f.folders.other = [{ kind: 'dir', path }];
    const plan = await f.service.plan(projectId);
    assert.equal(plan.blocked, 'shared');
    await assert.rejects(f.service.begin(plan.token, 'queue', f.folder), { code: 'confirmation' });
  }
});

test('unavailable unrelated roots are ignored but registered and resolved overlaps both block removal', async t => {
  const f = await fixture(t);
  f.projects.set('other', { id: 'other', defaultEnvironmentId: 'other' });
  const resource = { kind: 'dir', path: join(f.outside, 'missing') };
  f.folders.other = [resource];
  assert.equal((await f.service.plan(projectId)).blocked, null);
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(f.folder, resource.path, linkType);
  assert.equal((await f.service.plan(projectId)).blocked, 'shared');
  resource.path = join(f.folder, 'link-out');
  await symlink(f.outside, resource.path, linkType);
  assert.equal((await f.service.plan(projectId)).blocked, 'shared');
});

test('directory substitution between preview and execution preserves the replacement', async t => {
  const f = await fixture(t);
  f.members.length = 0;
  const plan = await f.service.plan(projectId);
  await f.service.begin(plan.token, 'queue', f.folder);
  await rename(f.folder, join(f.home, 'old-folder'));
  await mkdir(f.folder);
  await assert.rejects(f.service.finish(plan.token), { code: 'changed' });
  assert.ok(await stat(f.folder));
  assert.equal(f.projects.size, 1);
});

test('only an exact path opt-in can erase a directory, never following links out of the project', async t => {
  const f = await fixture(t);
  await symlink(f.outside, join(f.folder, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  const { token } = await f.request('plan', { id: projectId });
  await f.request('begin', { token, mode: 'purge', confirmation: f.folder });
  const report = await trashChats([{ id, title: 'Test' }], f.request, () => {}, { permanent: true, token });
  assert.equal(report.purged, 1);
  assert.deepEqual(await f.request('finish', { token, path: f.outside }), { removed: true, files: true });
  await assert.rejects(f.service.finish(token), { code: 'changed' });
  await assert.rejects(stat(f.folder), { code: 'ENOENT' });
  assert.equal(await readFile(join(f.outside, 'keep.txt'), 'utf8'), 'data');
  assert.equal(f.projects.size, 0);
});
