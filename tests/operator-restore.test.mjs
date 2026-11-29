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
  const live = { document: 0, mention: 0, lifecycle: 0 }, state = { fence: 0, failing: '', failRaise: false }, raises = [], clears = [];
  const checkpoint = name => async () => { if (state.failing === name) throw Error(name + ' failed'); return live[name]; };
  const mentions = { documentGeneration: checkpoint('document'), mentionGeneration: checkpoint('mention'),
    clearNotices: async (_board, generation) => { clears.push(generation); live.mention = Math.max(live.mention, generation); },
    carryNotices: async (_board, _from, to) => { live.mention = Math.max(live.mention, to); },
    project: async () => {}, roster: async () => [] };
  const fences = { read: async () => state.fence, raise: async (_board, minimum = 0) => {
    if (state.failRaise) throw Error('fence failed');
    raises.push(state.fence = Math.max(state.fence, minimum) + 1);
    return state.fence;
  } };
  const env = { storage: s, now: () => 100000, lifecycle: { lifecycle: async () => ({ state: 'active', generation: live.lifecycle }) }, mentions,
    access: { board: async () => ({ title: 'Synthetic', createdAt: new Date(0).toISOString() }), role: async () => 'editor',
      changes: async () => { if (state.failing === 'access') throw Error('access failed'); return { latest: 0, lowestKept: 1, changes: [] }; } },
    fence: () => recoveryGeneration(board, s, mentions, fences), raiseFence: minimum => fences.raise(board, minimum),
    hash: async value => createHash('sha256').update(value).digest('hex'), randomId: randomUUID, randomTicket: randomUUID,
    verify: async () => ({ id: person, email: 'synthetic@example.test', expiresAt: 999999999 }),
    connections: () => [], schedule: async () => {}, backupLimit: 16777216 };
  let room = new Room(board, env);
  return { s, live, state, raises, clears, get room() { return room; },
    person: () => env.verify(),
    restart() { room = new Room(board, env); },
    async open() { return room.export(await env.verify()); },
    meta: key => s.all('SELECT value FROM meta WHERE key = ?', key)[0]?.value,
    content: () => JSON.stringify(['snapshot_chunks', 'edits', 'receipts', 'threads', 'comments', 'versions'].map(name => s.all(`SELECT * FROM "${name}"`))),
    refused(before) {
      assert.equal(this.content(), before);
      assert.equal(this.meta('explicit_recovery_pending'), 1);
      assert.equal(this.meta('restore_pending'), 1);
      assert(this.room.access.locked);
    },
    /** An old volume put back and marked before any room loads. */
    putBack(mark = true) { state.fence = 0; live.document = 5; live.mention = 7; if (mark) markExplicitRecovery(s); this.restart(); } };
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
for (const [id, failing] of [[3, 'document'], [4, 'mention'], [5, 'fence']])
  unit(id, `a marked volume refuses a logical restore on a failed ${failing}, stays locked and retries`, async (f, backup) => {
    f.putBack();
    if (failing === 'fence') f.state.failRaise = true; else f.state.failing = failing;
    const before = f.content();
    await assert.rejects(f.room.restore(backup), failing === 'fence' ? /fence failed/ : { status: 503, message: 'room_locked' });
    f.refused(before);
    f.state.failing = ''; f.state.failRaise = false;
    const { restoreGeneration } = await f.room.restore(backup);
    assert(restoreGeneration > 7);
    f.restart(); await f.open();
    assert.equal(f.meta('restore_generation'), restoreGeneration);
  });
unit(6, 'a held reservation above the put-back fence is a floor too', async (f, backup) => {
  f.putBack();
  f.s.exec("INSERT INTO meta VALUES ('explicit_recovery_generation', 8)");
  const { restoreGeneration } = await f.room.restore(backup);
  assert.equal(restoreGeneration, 9);
  f.restart(); await f.open();
  assert.equal(f.meta('restore_generation'), 9);
});
for (const [name, sql] of [['marker', "UPDATE meta SET value = 2 WHERE key = 'explicit_recovery_pending'"],
  ['reservation', "INSERT INTO meta VALUES ('explicit_recovery_generation', 0)"]])
  unit(7, `an invalid recovery ${name} refuses a logical restore before any fence or write`, async (f, backup) => {
    f.putBack(); f.s.exec(sql);
    const before = f.content(), keys = f.s.all('SELECT * FROM meta ORDER BY key');
    await assert.rejects(f.room.restore(backup), { status: 503, message: 'room_locked' });
    assert.equal(f.content(), before);
    assert.deepEqual(f.s.all('SELECT * FROM meta ORDER BY key'), keys);
    assert(f.room.access.locked);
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
unit(10, 'a board the put-back folder could not mark still restores above live state', async (f, backup) => {
  f.putBack(false);
  for (const table of f.s.all("SELECT name FROM sqlite_master WHERE type = 'table'")) f.s.exec(`DELETE FROM "${table.name}"`);
  const { restoreGeneration } = await f.room.restore(backup);
  assert(restoreGeneration > 7);
  f.restart(); await f.open();
  assert.equal(f.meta('restore_generation'), restoreGeneration);
  assert.deepEqual(f.clears, [restoreGeneration]);
});
unit(11, 'an unmarked room refuses a logical restore on a failed checkpoint and keeps serving', async (f, backup) => {
  await f.open();
  const before = f.content();
  for (const failing of ['document', 'mention']) {
    f.state.failing = failing;
    await assert.rejects(f.room.restore(backup), { status: 503, message: 'service_unavailable' });
    assert.equal(f.content(), before);
    assert.equal(f.meta('restore_pending') ?? 0, 0);
    assert(!f.room.access.locked);
  }
  f.state.failing = '';
  assert.deepEqual(f.raises, []);
  assert.equal((await f.room.restore(backup)).restoreGeneration, 1);
});
unit(12, 'a marked room with an accepted history restore refuses a logical restore and recovers both', async (f, backup) => {
  await f.open();
  const person = await f.person(), version = (await f.room.versions(person)).versions[0];
  f.state.failRaise = true;
  await assert.rejects(f.room.restoreVersion(person, version.id, { requestId: randomUUID(), expectedRevision: 0, expectedGeneration: 0 }), /restore_pending/);
  f.state.failRaise = false; f.putBack();
  const before = f.content();
  await assert.rejects(f.room.restore(backup), { status: 503, message: 'restore_pending' });
  assert.equal(f.content(), before);
  assert.equal(f.meta('explicit_recovery_pending'), 1);
  assert.deepEqual(f.raises, []);
  await f.open();
  assert(f.meta('restore_generation') > 7);
  assert.equal(f.meta('explicit_recovery_pending'), undefined);
});
for (const [id, floor] of [[13, 'room'], [14, 'lifecycle'], [15, 'document']])
  unit(id, `the ${floor} generation alone is a floor`, async (f, backup) => {
    if (floor === 'room') f.s.exec("INSERT INTO meta VALUES ('restore_generation', 20) ON CONFLICT(key) DO UPDATE SET value = 20");
    else f.live[floor] = 20;
    assert.equal((await f.room.restore(backup)).restoreGeneration, 21);
  });
unit(16, 'an unmarked room refuses a logical restore on a failed fence and keeps serving', async (f, backup) => {
  await f.open();
  const before = f.content();
  f.state.failRaise = true;
  await assert.rejects(f.room.restore(backup), /fence failed/);
  assert.equal(f.content(), before);
  assert.equal(f.meta('restore_pending') ?? 0, 0);
  assert(!f.room.access.locked);
});
const held = (f, reservation = 8) => {
  f.putBack();
  f.s.exec("INSERT INTO meta VALUES ('explicit_recovery_generation', ?)", reservation);
  f.s.exec("INSERT INTO meta VALUES ('restore_generation', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", reservation);
};
for (const [fence, restored] of [[0, 8], [7, 8], [0, 0]])
  unit(17, `opening a marked room raises fence ${fence} above its held reservation, room generation ${restored}`, async f => {
    held(f);
    f.state.fence = fence;
    f.s.exec("UPDATE meta SET value = ? WHERE key = 'restore_generation'", restored);
    await f.open();
    assert.deepEqual(f.raises, [9]);
    assert.equal(f.meta('restore_generation'), 9);
    assert.deepEqual(f.clears, [9], 'the live mention state accepts the clear');
    assert(!f.room.access.locked);
    assert.deepEqual(f.s.all("SELECT key FROM meta WHERE key LIKE 'explicit_recovery_%'"), []);
  });
unit(18, 'a failed raise over a held reservation stays locked and retries', async f => {
  held(f);
  const before = f.content();
  f.state.failRaise = true;
  await f.room.load();
  f.refused(before);
  assert.equal(f.meta('explicit_recovery_generation'), 8);
  f.state.failRaise = false; f.restart(); await f.open();
  assert.equal(f.meta('restore_generation'), 9);
});
unit(19, 'a fence at the held reservation is reused without another raise', async f => {
  held(f);
  f.state.fence = 8; f.state.failing = 'access';
  for (let i = 0; i < 3; i++) { f.restart(); await f.room.load(); assert(f.room.access.locked); }
  f.state.failing = ''; f.restart(); await f.open();
  assert.deepEqual(f.raises, []);
  assert.equal(f.meta('restore_generation'), 8);
});
unit(20, 'a held reservation at the integer limit fails closed on open and restore', async (f, backup) => {
  held(f, Number.MAX_SAFE_INTEGER);
  f.s.exec("UPDATE meta SET value = 0 WHERE key = 'restore_generation'");
  await f.room.load();
  assert(f.room.access.locked);
  await assert.rejects(f.room.restore(backup), { status: 503, message: 'room_locked' });
  assert.deepEqual(f.raises, []);
});
