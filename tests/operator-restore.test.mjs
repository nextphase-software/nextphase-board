// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { Room } from '../packages/board-room/src/room.ts';
import { markExplicitRecovery } from '../packages/board-room/src/timer.ts';
import { NodeStorage } from '../apps/server/src/node-storage.ts';
import { recoveryGeneration } from '../apps/server/src/start-node.ts';

function fixture() {
  const s = new NodeStorage(':memory:'), board = randomUUID(), person = randomUUID();
  // `live` stands for the service database: putting an old volume back never rewinds it.
  const live = { document: 0, mention: 0 }, state = { fence: 0, failing: '', failRaise: 0 }, raises = [], clears = [];
  const checkpoint = name => async () => { if (state.failing === name) throw Error(name + ' failed'); return live[name]; };
  const mentions = { documentGeneration: checkpoint('document'), mentionGeneration: checkpoint('mention'),
    clearNotices: async (_board, generation) => { clears.push(generation); live.mention = Math.max(live.mention, generation); },
    project: async () => {}, roster: async () => [] };
  const fences = { read: async () => state.fence, raise: async (_board, minimum = 0) => {
    if (state.failRaise && raises.length + 1 === state.failRaise) throw Error('fence failed');
    raises.push(state.fence = Math.max(state.fence, minimum) + 1);
    return state.fence;
  } };
  const env = { storage: s, now: () => 100000, lifecycle: { lifecycle: async () => ({ state: 'active', generation: 0 }) }, mentions,
    access: { board: async () => ({ title: 'Synthetic', createdAt: new Date(0).toISOString() }), role: async () => 'editor',
      changes: async () => { if (state.failing === 'access') throw Error('access failed'); return { latest: 0, lowestKept: 1, changes: [] }; } },
    fence: () => recoveryGeneration(board, s, mentions, fences), raiseFence: minimum => fences.raise(board, minimum),
    hash: async value => createHash('sha256').update(value).digest('hex'), randomId: randomUUID, randomTicket: randomUUID,
    verify: async () => ({ id: person, email: 'synthetic@example.test', expiresAt: 999999999 }),
    connections: () => [], schedule: async () => {}, backupLimit: 16777216 };
  let room = new Room(board, env);
  return { s, live, state, raises, clears, get room() { return room; },
    restart() { room = new Room(board, env); },
    async open() { return room.export(await env.verify()); },
    meta: key => s.all('SELECT value FROM meta WHERE key = ?', key)[0]?.value,
    content: () => JSON.stringify(['snapshot_chunks', 'edits', 'receipts', 'threads', 'comments', 'versions'].map(name => s.all(`SELECT * FROM "${name}"`))),
    /** An old volume put back and marked before any room loads. */
    putBack() { state.fence = 0; live.document = 5; live.mention = 7; markExplicitRecovery(s); this.restart(); } };
}
const unit = (id, name, run) => test(`OR-U${String(id).padStart(2, '0')} ${name}`, async () => {
  const f = fixture();
  try { await f.room.load(); await run(f, await f.room.backup()); } finally { f.s.close(); }
});

unit(1, 'a logical restore raises the fence once, across restarts and access outages', async (f, backup) => {
  const { restoreGeneration } = await f.room.restore(backup);
  assert.equal(f.meta('logical_restore_pending'), 1);
  f.state.failing = 'access';
  for (let i = 0; i < 3; i++) { f.restart(); await f.room.load(); assert(f.room.access.locked); assert.equal(f.meta('logical_restore_pending'), 1); }
  f.state.failing = ''; f.restart(); await f.open();
  assert.deepEqual(f.raises, [restoreGeneration]);
  assert.equal(f.meta('restore_generation'), restoreGeneration);
  assert.equal(f.meta('logical_restore_pending'), undefined);
  assert.equal(f.meta('restore_pending'), 0);
});
unit(2, 'a logical restore on a marked volume replies and lands above both live checkpoints', async (f, backup) => {
  f.putBack();
  const { restoreGeneration } = await f.room.restore(backup);
  assert(restoreGeneration > 7);
  assert.equal(f.meta('explicit_recovery_pending'), undefined);
  f.restart(); await f.open();
  assert.equal(f.meta('restore_generation'), restoreGeneration);
  assert.equal(f.state.fence, restoreGeneration);
  assert.deepEqual(f.clears, [restoreGeneration], 'the live mention state accepts the clear');
  assert(!f.room.access.locked);
  assert.deepEqual(f.s.all("SELECT key FROM meta WHERE key LIKE 'explicit_recovery_%' OR key = 'logical_restore_pending'"), []);
});
for (const [id, failing] of [[3, 'document'], [4, 'mention'], [5, 'first raise'], [6, 'second raise']])
  unit(id, `a marked volume refuses a logical restore on a failed ${failing}, stays locked and retries`, async (f, backup) => {
    f.putBack();
    if (failing.endsWith('raise')) f.state.failRaise = failing === 'first raise' ? 1 : 2; else f.state.failing = failing;
    const before = f.content();
    await assert.rejects(f.room.restore(backup), failing === 'second raise' ? /fence failed/ : { status: 503, message: 'room_locked' });
    assert.equal(f.content(), before);
    assert.equal(f.meta('explicit_recovery_pending'), 1);
    assert.equal(f.meta('restore_pending'), 1);
    assert(f.room.access.locked);
    f.state.failing = ''; f.state.failRaise = 0;
    const { restoreGeneration } = await f.room.restore(backup);
    assert(restoreGeneration > 7);
    f.restart(); await f.open();
    assert.equal(f.meta('restore_generation'), restoreGeneration);
  });
unit(7, 'an invalid recovery marker refuses a logical restore before any fence or write', async (f, backup) => {
  f.putBack();
  f.s.exec("UPDATE meta SET value = 2 WHERE key = 'explicit_recovery_pending'");
  await assert.rejects(f.room.restore(backup), { status: 503, message: 'room_locked' });
  f.s.exec("DELETE FROM meta WHERE key = 'explicit_recovery_pending'");
  f.s.exec("INSERT INTO meta VALUES ('explicit_recovery_generation', 9)");
  await assert.rejects(f.room.restore(backup), { status: 503, message: 'room_locked' });
  assert.deepEqual(f.raises, []);
});
unit(8, 'a volume marked during a pending logical restore still recovers above live state', async (f, backup) => {
  await f.room.restore(backup);
  f.putBack();
  await f.open();
  assert(f.meta('restore_generation') > 7);
  assert.equal(f.meta('logical_restore_pending'), undefined);
  assert(!f.room.access.locked);
});
unit(9, 'a rejected backup leaves a marked volume and its fence untouched', async (f, backup) => {
  f.putBack();
  const bad = structuredClone(backup); bad.tables.meta.push({ key: 'logical_restore_pending', value: 1 });
  await assert.rejects(f.room.restore(bad), /bad_request/);
  assert.deepEqual(f.raises, []);
  assert.equal(f.meta('explicit_recovery_pending'), 1);
});
