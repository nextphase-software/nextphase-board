// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { afterAll, afterEach, beforeAll, inject, test } from "vitest";
import * as Y from "yjs";
import { makeDriver } from "board-test-driver";
import type { Context, Driver, Peer } from "./driver-types.ts";
import { add, canonical, empty, type BoardV20, type ItemV20 } from "../../packages/board-rules/src/document.ts";
import { hasText } from "../../packages/board-rules/src/objects/registry.ts";
import { BoardSession, decode, encode } from "../../packages/board-sync/src/session.ts";
import { readLiveBoard } from "../../packages/board-sync/src/codec.ts";

const context = inject<Context>("board");
let driver: Driver;
let fixture: { workspace: string; people: Context["people"] };
const peers = new Set<Peer>();
const sessions = new Set<BoardSession>();
beforeAll(async () => { driver = await makeDriver(context); });
afterEach(async () => {
  for (const session of sessions) session.close();
  for (const peer of peers) await peer.close();
  sessions.clear();
  peers.clear();
});
afterAll(async () => { await driver?.close(); });

async function prepare() {
  const response = await fetch(context.helperUrl + "/removal-fixture", { method: "POST", body: "{}" });
  assert.equal(response.status, 200);
  fixture = await response.json() as typeof fixture;
}
async function request(path: string, role = "owner", method = "GET", body?: unknown, status = 200) {
  const response = await driver.request(path, { method, headers: {
    Authorization: "Bearer " + fixture.people[role].token, Origin: context.origin, "Content-Type": "application/json",
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal(response.status, status, await response.clone().text());
  return response.json();
}
const create = async (document?: BoardV20): Promise<string> =>
  (await request(`/workspaces/${fixture.workspace}/boards`, "owner", "POST", { title: "Launch plan", document }, 201)).id;
const exportBoard = (board: string): Promise<BoardV20> => request(`/boards/${board}/export`);
async function connect(board: string, role: string) {
  const ticket = await request(`/boards/${board}/join-tickets`, role, "POST", undefined, 201);
  const peer = await driver.connect(`/boards/${board}/join?ticket=${ticket.ticket}`);
  peers.add(peer);
  return peer;
}
async function shared(board: string, role: string, clientId: number) {
  const session = await BoardSession.join({ clientId,
    clock: { now: Date.now, after(ms, action) { const timer = setTimeout(action, ms); return () => clearTimeout(timer); } },
    ticket: () => request(`/boards/${board}/join-tickets`, role, "POST", undefined, 201),
    open: async issued => {
      const peer = await driver.connect(`/boards/${board}/join?ticket=${issued.ticket}`);
      peers.add(peer);
      return { send: text => peer.send(text), close: () => { void peer.close(); }, listen: handlers => peer.listen(handlers) };
    },
  });
  sessions.add(session);
  return session;
}
async function wait<T>(read: () => T | Promise<T>, ready: (value: T) => boolean): Promise<T> {
  const until = Date.now() + 5000;
  do {
    const value = await read();
    if (ready(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 5));
  } while (Date.now() < until);
  assert.fail("Board change did not settle");
}
const literal = (bytes: Uint8Array) => "x'" + Buffer.from(bytes).toString("hex") + "'";
const textOf = (board: BoardV20, index = 0) => {
  const object = board.objects[index];
  assert(hasText(object));
  return object;
};

test("S486 schema 19 adopts once, validates raw faces, repairs valid runs and deduplicates history", async () => {
  await prepare();
  const id = await create();
  const route = `/boards/${id}/versions`;
  const initial = (await request(route)).versions[0];
  const object = { id: crypto.randomUUID(), generation: crypto.randomUUID(), type: "sticky" as const, page: id,
    text: "• Plan", color: "rose" as const, textSize: "medium" as const, align: "left" as const, group: null,
    marks: [], section: null, x: 0, y: 0, width: 240, height: 240, order: 0 };
  const old = { schemaVersion: 19 as const, boardId: id, title: "Launch plan",
    pages: [{ id, name: "Page 1" }], objects: [object], retiredGenerations: [] };
  const legacy = new Y.Doc();
  try {
    const root = legacy.getMap("board");
    root.set("schemaVersion", 19); root.set("boardId", id); root.set("title", old.title);
    root.set("pageMap", new Y.Map([[id, new Y.Map([["name", "Page 1"], ["order", "V"]])]]));
    legacy.getMap("objects").set(object.id, new Y.Map(Object.entries({
      generation: object.generation, type: object.type, page: id, order: 0, group: null, section: null,
      geometry: { x: 0, y: 0, width: 240, height: 240 }, text: new Y.Text(object.text), marks: [],
      style: { color: object.color, textSize: object.textSize, align: object.align },
    })));
    const json = Buffer.from(canonical(old));
    const hash = Buffer.from(await crypto.subtle.digest("SHA-256", json)).toString("hex");
    await driver.control({ board: id, roomSQL: [
      { sql: "DELETE FROM snapshot_chunks" },
      { sql: `INSERT INTO snapshot_chunks VALUES (0,'json',0,${literal(json)})` },
      { sql: `INSERT INTO snapshot_chunks VALUES (0,'yjs',0,${literal(Y.encodeStateAsUpdate(legacy))})` },
      { sql: "DELETE FROM version_chunks WHERE version_id=?", bindings: [initial.id] },
      { sql: `INSERT INTO version_chunks VALUES (?,0,${literal(json)})`, bindings: [initial.id] },
      { sql: "UPDATE meta SET value=? WHERE key='history_capture_sha256'", bindings: [hash] },
      { sql: "UPDATE meta SET value=? WHERE key='history_capture_bytes'", bindings: [json.length] },
      { sql: "INSERT INTO identifiers VALUES (?,?,0)", bindings: [object.id, object.generation] },
    ] });
    await driver.wake(id);
    assert.deepEqual(await exportBoard(id), { ...old, schemaVersion: 20 });
    const peer = await connect(id, "editor"), joined = await peer.next("joined");
    const source = new Y.Doc();
    try {
      Y.applyUpdate(source, decode(joined.update));
      assert.equal(readLiveBoard(source).schemaVersion, 20);
      assert.equal(Y.decodeUpdate(Y.encodeStateAsUpdate(source, Y.encodeStateVector(legacy))).structs.length, 1);
      await peer.close();
      peers.delete(peer);
      assert.equal((await request(route)).versions.length, 1);
      assert.deepEqual((await request(`${route}/${initial.id}`)).document, old);
    } finally { source.destroy(); }

    const owner = await connect(id, "owner"), next = await owner.next("joined");
    for (const [schema, typeface, result] of [[19, "bookish", "refused"], [20, "simple", "refused"], [20, "bookish", "saved"]] as const) {
      const staged = new Y.Doc();
      try {
        Y.applyUpdate(staged, decode(next.update));
        const vector = Y.encodeStateVector(staged);
        staged.getMap("board").set("schemaVersion", schema);
        staged.getMap<Y.Map<unknown>>("objects").get(object.id)!.set("marks", [{ start: 0, end: 9, typeface }]);
        const requestId = crypto.randomUUID();
        owner.send({ kind: "edit", requestId, epoch: next.epoch, restoreGeneration: next.restoreGeneration,
          update: encode(Y.encodeStateAsUpdate(staged, vector)) });
        assert.equal((await wait(() => owner.messages.find(m => m.requestId === requestId && m.kind === result), Boolean))?.kind, result);
      } finally { staged.destroy(); }
    }
    assert.deepEqual(textOf(await exportBoard(id)).marks, [{ start: 0, end: 6, typeface: "bookish" }]);
    await owner.close(); peers.delete(owner);
    assert.equal((await wait(() => request(route), reply => reply.versions.length === 2)).versions.length, 2);
  } finally { legacy.destroy(); }
});

test("S487 two peers converge on a face and list, viewer edits are refused, and undo keeps the peer edit", async () => {
  await prepare();
  const seed = add(add({ ...empty(), title: "Launch plan" }, "sticky", 0, 0), "sticky", 300, 0);
  textOf(seed, 0).text = "Plan";
  textOf(seed, 1).text = "Task";
  const board = await create(seed);
  const [ana, ben, mia] = await Promise.all([shared(board, "owner", 41), shared(board, "editor", 42), shared(board, "viewer", 43)]);
  const patch = (b: BoardV20, index: number, change: Partial<ItemV20>): BoardV20 =>
    ({ ...b, objects: b.objects.map((object, i) => i === index ? { ...object, ...change } as ItemV20 : object) });
  const face = [{ start: 0, end: 4, typeface: "scribbled" as const }];
  const a = ana.edit(patch(ana.board, 0, { marks: face }));
  const b = ben.edit(patch(ben.board, 1, { text: "• Task" }));
  for (const [session, id] of [[ana, a], [ben, b]] as const) {
    const receipt = await wait(() => session.requests.get(id), value => value?.state === "saved" || value?.state === "refused");
    assert.equal(receipt?.state, "saved");
  }
  await wait(() => mia.board, value => textOf(value).marks.length > 0 && textOf(value, 1).text === "• Task");
  for (const session of [ana, ben, mia]) assert.equal(canonical(session.board), canonical(await exportBoard(board)));
  assert.equal(mia.edit(patch(mia.board, 1, { text: "• Replaced" })), "role_too_low");
  assert.equal(mia.undo(), "role_too_low");
  const undo = ana.undo();
  assert.equal((await wait(() => ana.requests.get(undo), value => value?.state === "saved" || value?.state === "refused"))?.state, "saved");
  const result = await exportBoard(board);
  assert.deepEqual(textOf(result).marks, []);
  assert.equal(textOf(result, 1).text, "• Task");
  await wait(() => mia.board, value => canonical(value) === canonical(result));
});
