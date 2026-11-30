// SPDX-License-Identifier: Apache-2.0
// The live checks of a team board join (0003-B2). They overlap on purpose. TJ-U01 to U04, U07 and U09 to U14
// each fail when one check alone is removed, weakened or moved; U05, U06 and U08 watch what several checks
// stop together, and U15 is the undisturbed join.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Room } from "../packages/board-room/src/room.ts";
import { add, empty } from "../packages/board-rules/src/document.ts";
import { NodeStorage } from "../apps/server/src/node-storage.ts";

const sha = (value) => createHash("sha256").update(value).digest("hex");
const recipient = "22222222-2222-4222-8222-222222222222", presenter = "33333333-3333-4333-8333-333333333333";
const short = 200000, long = 900000;

// A room whose live sources can change while one of its calls is being answered. `during` runs before
// the answer of each call made after `watch`, with the calls so far, named by source.
function fixture() {
  const storage = new NodeStorage(":memory:"), content = { ...empty(), title: "Join" }, board = content.boardId, peers = [], log = [];
  const roles = new Map([[recipient, "editor"], [presenter, "editor"]]);
  let now = 100000, unavailable = false, lowestKept = 1, linger = false, calls = null, during = () => {};
  const call = async (name) => { if (calls) { calls.push(name); await during(calls); } };
  const env = { storage, now: () => now,
    lifecycle: { lifecycle: async () => { await call("lifecycle"); if (unavailable) throw Error("unavailable"); return { state: "active", generation: 0 }; } },
    access: {
      board: async () => ({ id: board, title: "Join", createdAt: new Date(0).toISOString() }),
      role: async (id) => { await call("role:" + id); return roles.get(id) ?? null; },
      changes: async (_board, after) => { await call("changes"); return { latest: log.length, lowestKept, changes: log.filter((c) => c.number > after) }; },
    },
    fence: async () => { await call("fence"); return 0; }, raiseFence: async () => 1, hash: async (value) => sha(value),
    randomId: randomUUID, randomTicket: randomUUID, connections: () => [...peers], schedule: async () => {}, backupLimit: 16777216 };
  const room = new Room(board, env);
  const ticket = (id, expiresAt) => room.ticket({ id, email: id.slice(0, 4) + "@example.test", expiresAt });
  // A frame sent after close is kept, so a test never passes because a closed socket drops or refuses it.
  const socket = (attachment) => {
    const peer = { messages: [], code: null, attachment: () => attachment, attach: (value) => { attachment = value; },
      send: (text) => peer.messages.push(JSON.parse(text)),
      close: (code) => { peer.code ??= code; if (linger) return; const at = peers.indexOf(peer); if (at >= 0) peers.splice(at, 1); } };
    return peer;
  };
  async function admit(id, expiresAt = short) {
    const peer = socket(await room.join((await ticket(id, expiresAt)).ticket));
    peers.push(peer); return peer;
  }
  async function open(id, expiresAt) { const peer = await admit(id, expiresAt); await room.connected(peer); return peer; }
  // As the Node server does, close a connection whose opening failed.
  async function connect(peer) { try { await room.connected(peer); } catch { peer.close(1011); } return peer; }
  const present = (peer) => {
    const a = peer.attachment(), spotlight = room.spotlight;
    spotlight.session = { authorityId: spotlight.session.authorityId, sessionId: randomUUID(), controlVersion: 1, phase: "active", graceDeadline: null,
      presenter: { connection: a.connectionId, person: a.presence?.person ?? sha("presenter").slice(0, 32), label: a.label, colour: "#2563eb" } };
    spotlight.identity = { id: a.id, epoch: a.epoch, generation: a.restoreGeneration };
    spotlight.capability = "a".repeat(64);
  };
  return { room, storage, peers, seed: () => room.create(add(content, "sticky", 0, 0, board)), ticket, admit, open, connect, present,
    watch: (run = () => {}) => { calls = []; during = run; return calls; },
    stop: () => { const seen = calls; calls = null; return seen; },
    setRole: (id, role, logged = true) => { if (role) roles.set(id, role); else roles.delete(id); if (logged) log.push({ number: log.length + 1, personId: id }); },
    lifecycleDown: () => { unavailable = true; }, prune: () => { lowestKept = log.length + 1000; },
    // Defence in depth: both runtimes stop listing a socket when it closes.
    linger: () => { linger = true; }, clock: (value) => { now = value; },
    close: () => { room.doc?.destroy(); storage.close(); } };
}
const withheld = (peer) => assert.deepEqual(peer.messages.map((m) => m.kind), []);
// Runs `attempt` once untouched to count its calls, then once per call with `change` made during it.
async function atEachCall(attempt, change) {
  const total = (await attempt(null)).calls.length, results = [];
  for (let at = 1; at <= total; at++) results.push({ at, ...(await attempt((calls, f) => { if (calls.length === at) change(f); })) });
  return { total, results };
}

test("TJ-U01 a board whose state cannot be read while admission runs keeps the one-use ticket", async () => {
  const attempt = async (change) => {
    const f = fixture();
    try {
      await f.open(presenter, long);
      const { ticket } = await f.ticket(recipient, short), calls = f.watch((seen) => change?.(seen, f));
      let error = null;
      try { await f.room.join(ticket); } catch (e) { error = e; }
      f.stop();
      return { calls, error, kept: f.storage.all("SELECT digest FROM tickets").length };
    } finally { f.close(); }
  };
  const clean = await attempt(null);
  assert.equal(clean.error, null); assert.equal(clean.kept, 0);
  const { total, results } = await atEachCall(attempt, (f) => f.lifecycleDown());
  // Only the very last answer can come too late for this check; the connection checks stop that one.
  for (const r of results.filter((r) => r.at < total)) assert(r.error && r.kept === 1, `call ${r.at} of ${total}: ${r.error?.message}, ${r.kept} tickets`);
});

test("TJ-U02 access lost after admission stops the connection before its presence opens", async () => {
  const f = fixture();
  try {
    const other = await f.open(presenter, long), peer = await f.admit(recipient);
    f.setRole(recipient, null);
    const opened = [], open = f.room.presence.open.bind(f.room.presence);
    f.room.presence.open = (connection) => { opened.push(connection); return open(connection); };
    other.messages.length = 0;
    await f.connect(peer);
    assert.equal(peer.code, 4403); withheld(peer); assert.deepEqual(opened, []);
    assert(!other.messages.some((m) => m.kind === "present"));
  } finally { f.close(); }
});

test("TJ-U03 the recipient's live role is read again at the joined frame", async () => {
  const f = fixture();
  try {
    await f.open(presenter, long);
    f.room.spotlight.recovered = false;
    const peer = await f.admit(recipient), read = "role:" + recipient;
    // The role source is ahead of the change log, so only a live read can tell.
    let lost = false;
    const calls = f.watch((seen) => { if (!lost && seen.includes(read) && seen.at(-1) !== read) { lost = true; f.setRole(recipient, null, false); } });
    await f.connect(peer); f.stop();
    assert(lost); assert(calls.filter((name) => name === read).length >= 2);
    assert.equal(peer.code, 4403); withheld(peer);
  } finally { f.close(); }
});

for (const [id, name, change, code] of [
  ["TJ-U04", "token expires", (f) => f.clock(short), 4401],
  ["TJ-U05", "access is removed", (f) => f.setRole(recipient, null), 4403],
  ["TJ-U06", "role is lowered", (f) => f.setRole(recipient, "viewer"), 4403],
]) test(`${id} nothing is sent when the recipient's ${name} during the presenter's check`, async () => {
  const f = fixture();
  try {
    f.present(await f.open(presenter, long));
    const peer = await f.admit(recipient), read = "role:" + presenter;
    let changed = false;
    f.watch((seen) => { if (!changed && seen.at(-1) === read && seen.filter((n) => n === "role:" + recipient).length >= 2) { changed = true; change(f); } });
    await f.connect(peer); f.stop();
    assert(changed); assert.equal(peer.code, code); withheld(peer);
  } finally { f.close(); }
});

test("TJ-U07 a recipient who disconnects during the last check gets no joined frame", async () => {
  const attempt = async (change) => {
    const f = fixture();
    try {
      await f.open(presenter, long);
      const peer = await f.admit(recipient), calls = f.watch((seen) => change?.(seen, { drop: () => { const at = f.peers.indexOf(peer); if (at >= 0) f.peers.splice(at, 1); } }));
      await f.connect(peer); f.stop();
      return { calls, joined: peer.messages.some((m) => m.kind === "joined") };
    } finally { f.close(); }
  };
  assert((await attempt(null)).joined);
  const { results } = await atEachCall(attempt, (f) => f.drop());
  assert.deepEqual(results.filter((r) => r.joined).map((r) => r.at), []);
});

for (const [id, name, role] of [["TJ-U08", "removed", null], ["TJ-U09", "lowered", "viewer"]])
  test(`${id} a closing connection still listed gets nothing once its access is ${name}`, async () => {
    const f = fixture();
    try {
      f.present(await f.open(presenter, long)); f.linger();
      const peer = await f.admit(recipient), read = "role:" + presenter;
      let changed = false;
      f.watch((seen) => { if (!changed && seen.at(-1) === read && seen.filter((n) => n === "role:" + recipient).length >= 2) { changed = true; f.setRole(recipient, role); } });
      await f.connect(peer); f.stop();
      assert(changed); assert(f.peers.includes(peer)); assert.equal(peer.code, 4403); withheld(peer);
    } finally { f.close(); }
  });

test("TJ-U10 a pruned access log found while the presenter reconnects withholds the joined frame", async () => {
  const f = fixture();
  try {
    const away = await f.open(presenter, long);
    f.present(away);
    f.room.spotlight.session = { ...f.room.spotlight.session, phase: "reconnecting", graceDeadline: long };
    f.peers.splice(f.peers.indexOf(away), 1);
    const peer = await f.admit(recipient), read = "role:" + presenter;
    let changed = false;
    f.watch((seen) => { if (!changed && seen.at(-1) === read) { changed = true; f.prune(); } });
    await f.connect(peer); f.stop();
    assert(changed); assert.equal(peer.code, 1011); withheld(peer);
  } finally { f.close(); }
});

test("TJ-U11 an access log pruned after the strict refresh keeps the one-use ticket", async () => {
  const f = fixture();
  try {
    await f.open(presenter, long);
    const { ticket } = await f.ticket(recipient, short);
    let changed = false;
    f.watch((seen) => { if (!changed && seen.includes("changes") && seen.at(-1) === "lifecycle") { changed = true; f.prune(); } });
    await assert.rejects(f.room.join(ticket)); f.stop();
    assert(changed); assert.equal(f.storage.all("SELECT digest FROM tickets").length, 1);
  } finally { f.close(); }
});

for (const [id, name, table] of [["TJ-U12", "timer", "workshop_timer"], ["TJ-U13", "voting", "workshop_vote"]])
  test(`${id} an invalid stored ${name} keeps the one-use ticket`, async () => {
    const f = fixture();
    try {
      await f.open(presenter, long);
      const { ticket } = await f.ticket(recipient, short);
      f.storage.exec(`UPDATE ${table} SET status = 'broken'`);
      await assert.rejects(f.room.join(ticket));
      assert.equal(f.storage.all("SELECT digest FROM tickets").length, 1);
    } finally { f.close(); }
  });

test("TJ-U14 no ballot is made for an editor lowered during the presenter's check", async () => {
  const run = async (lower) => {
    const f = fixture();
    try {
      await f.seed();
      const owner = await f.open(presenter, long), state = f.room.voting.snapshot();
      await f.room.message(owner, JSON.stringify({ kind: "vote_command", requestId: randomUUID(), epoch: owner.attachment().epoch, restoreGeneration: 0,
        sessionId: state.sessionId, expectedSessionVersion: state.sessionVersion, action: "start", prompt: "Choose", budget: 3, page: f.room.board.pages[0].id }));
      assert.equal(f.room.voting.snapshot().status, "running");
      f.present(owner);
      const peer = await f.admit(recipient), read = "role:" + presenter;
      let changed = false;
      f.watch((seen) => { if (!changed && seen.at(-1) === read && seen.filter((n) => n === "role:" + recipient).length >= 2) { changed = true; if (lower) f.setRole(recipient, "viewer"); } });
      await f.connect(peer); f.stop();
      assert(changed);
      return { peer, ballots: f.storage.all("SELECT person_id FROM workshop_vote_ballots WHERE person_id = ?", recipient).length };
    } finally { f.close(); }
  };
  assert.equal((await run(false)).ballots, 1);
  const { peer, ballots } = await run(true);
  assert.equal(ballots, 0); withheld(peer);
});

test("TJ-U15 an undisturbed join sends one joined frame with all three projections", async () => {
  const f = fixture();
  try {
    f.present(await f.open(presenter, long));
    const peer = await f.open(recipient), joined = peer.messages.filter((m) => m.kind === "joined");
    assert.equal(joined.length, 1);
    assert.equal(joined[0].timer.status, "idle"); assert.equal(joined[0].voting.session.status, "idle");
    assert.equal(joined[0].spotlight.session.phase, "active"); assert.equal(joined[0].role, "editor");
  } finally { f.close(); }
});
