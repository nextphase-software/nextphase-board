// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import test from "node:test";
import * as Y from "yjs";
import { add, canonical, empty, upgrade, validate } from "../packages/board-rules/src/document.ts";
import { cellAt, cellContent, cellStyle, mergeRange, moveAxis, remapTable, setCell } from "../packages/board-rules/src/objects/table.ts";
import { remapCellMarks } from "../packages/board-rules/src/marks.ts";
import { setLink } from "../packages/board-rules/src/text-link.ts";
import { Adapter, guardForPaste, writePaste } from "../packages/board-sync/src/document-adapter.ts";
import { readLiveBoard } from "../packages/board-sync/src/codec.ts";
import { capture, pasteIdentity, SharedUndo } from "../packages/board-sync/src/undo.ts";
import { evaluatePaste } from "../packages/board-room/src/edits.ts";
import { BoardSession, decode, encode } from "../packages/board-sync/src/session.ts";
import { cellPacket, cellPacketGrid, encodeCellPacket, pasteCells, readCellPacket, CELL_LIMIT_REFUSED } from "../apps/web/src/table-cell-clipboard.ts";
import { formatCellDraft, formatTable, tableFormatState } from "../apps/web/src/table-format.ts";
import { layoutTable } from "../apps/web/src/table.ts";
import { gridCsv, gridTsv } from "../apps/web/src/table-csv.ts";
import { readBoardBundle, writeBoardFile } from "../apps/web/src/board-file.ts";
import { legacyTemplateObjects, templateBoard } from "../apps/web/src/team/templates-rules.ts";

function fixture(columns = 4, rows = 4) {
  const board = add({ ...empty(), title: "Table format" }, "table", 0, 0, undefined, { columns, rows });
  const table = board.objects[0];
  return {
    board, table, at: (r, c) => cellAt(table, r, c),
    boardWith: table => ({ ...board, objects: [table] }),
    select: (r, c) => ({ kind: "cell", id: table.id, ...cellAt(table, r, c) }),
  };
}

test("X13-W1 styles exact anchors, reports mixed values and preserves saved row sizes", () => {
  const { table, at, select, boardWith } = fixture();
  const selection = { kind: "cells", id: table.id, cells: [at(0, 0), at(3, 2)] };
  let next = setCell(table, at(0, 0), "word ".repeat(40));
  const common = tableFormatState(next, selection);
  assert.deepEqual([common.fill, common.size, common.align, common.bold], [undefined, "medium", "left", false]);
  next = formatTable(next, selection, { kind: "size", value: "medium" });
  assert.equal(next.cellStyles.length, 2);
  assert.equal(cellStyle(next, at(3, 2)).size, "medium");
  next = formatTable(next, select(0, 0), { kind: "size", value: "large" });
  assert.equal(tableFormatState(next, selection).size, "mixed");
  next = formatTable(next, selection, { kind: "bold" });
  assert.deepEqual(next.cells[0].marks, [{ start: 0, end: 200, bold: true }]);
  const measure = Object.assign((text, width, size) => Math.ceil(text.length * size / 2 / width),
    { run: (text, style, size) => text.length * size * (style.bold ? 0.7 : 0.5) });
  assert(layoutTable(next, measure).rows[0] > layoutTable(table, measure).rows[0]);
  assert.equal(next.rows[0].height, table.rows[0].height);
  const merged = mergeRange(next, { from: at(0, 0), to: at(1, 1) });
  const violet = formatTable(merged, select(1, 1), { kind: "fill", value: "violet" });
  assert.equal(cellStyle(violet, at(0, 0)).fill, "violet");
  assert.equal(cellStyle(violet, at(1, 1)), undefined);
  assert.equal(formatTable(violet, select(1, 1), { kind: "fill", value: "violet" }), violet);
  const all = formatTable(violet, { kind: "table", id: table.id }, { kind: "size", value: "large" });
  assert.deepEqual(all.cellStyles, [{ ...at(0, 0), fill: "violet" }]);
  validate(boardWith(all));
});

test("X13-W2 grapheme formats, retained styles and links stay in the draft until written", () => {
  const { table, select, at } = fixture();
  const initial = { cell: select(0, 0), text: "e\u0301xy", marks: [], style: {} };
  let draft = formatCellDraft(table, initial, { kind: "color", value: "blue" }, { start: 1, end: 2 });
  draft = formatCellDraft(table, draft, { kind: "strike" }, { start: 1, end: 2 });
  draft.marks = setLink(draft.marks, draft.text, 1, 2, "https://example.com/");
  assert.deepEqual(draft.marks, [{ start: 0, end: 2, strike: true, color: "blue", link: "https://example.com/" }]);
  assert.equal(cellContent(table, at(0, 0)).text, "");
  assert.deepEqual(remapCellMarks(draft.marks, draft.text, "e\u0301!xy", { start: 2, end: 2 }), [
    ...draft.marks, { start: 2, end: 3, strike: true, color: "blue" },
  ]);
  assert.deepEqual(remapCellMarks([{ start: 2, end: 3, bold: true }], "aaa", "aa", { start: 0, end: 1 }),
    [{ start: 1, end: 2, bold: true }]);
  const written = setCell(table, at(0, 0), draft.text, draft.marks);
  assert.deepEqual(cellContent(written, at(0, 0)), { text: draft.text, marks: draft.marks });
  const styled = formatTable(written, select(0, 0), { kind: "fill", value: "blue" });
  assert.equal(setCell(styled, at(0, 0), "").cellStyles[0].fill, "blue");
});

test("X13-W3 validates bounded sparse packets and pastes exactly once with axis growth", () => {
  const { table, at, select, boardWith } = fixture();
  let value = setCell(table, at(0, 0), "Task", [{ start: 0, end: 4, bold: true }]);
  value = setCell(value, at(2, 3), "Preserved");
  value = formatTable(value, select(3, 2), { kind: "fill", value: "violet" });
  const packet = cellPacket(value, { kind: "cells", id: table.id, cells: [at(0, 0), at(1, 1)] });
  assert.deepEqual(packet.cells.map(({ r, c, text }) => [r, c, text]), [[0, 0, "Task"], [1, 1, ""]]);
  const raw = encodeCellPacket(packet);
  assert.deepEqual(readCellPacket(raw), packet);
  for (const invalid of [raw + " ", raw.replace('"r":1', '"r":0'), raw.replace('"bold":true', '"bold":false'),
    raw.replace('"bold":true', '"italic":true'), raw.replace('"version":1', '"version":1,"version":1'), " ".repeat(2_097_153)])
    assert.equal(readCellPacket(invalid), null);
  const result = pasteCells(boardWith(value), value, select(3, 2), packet);
  assert.equal(result.table.rows.length, 5);
  assert.equal(result.table.columns.length, 4);
  assert.equal(result.selection.kind, "cells");
  assert.equal(cellStyle(result.table, at(3, 2)).fill, "violet");
  assert.deepEqual(cellContent(result.table, at(3, 2)), cellContent(value, at(0, 0)));
  assert.equal(cellContent(result.table, at(2, 3)).text, "Preserved");
  assert.equal(pasteCells(result.board, result.table, select(3, 2), packet), null);
  const merged = mergeRange(value, { from: at(0, 0), to: at(1, 1) });
  assert.match(pasteCells(boardWith(merged), merged, select(0, 0), packet).reason, /overlaps a merged cell/);
  const wide = fixture(20, 1);
  assert.equal(pasteCells(wide.board, wide.table, wide.select(0, 19), packet).reason, CELL_LIMIT_REFUSED);
});

test("X13-W4 CSV and plain copy retain exact positional, Unicode and quoting rules", () => {
  const { table, at } = fixture();
  const value = setCell(setCell(table, at(0, 0), '=A1+"é"\n二'), at(1, 1), "-12.5");
  const selection = { kind: "cells", id: table.id, cells: [at(0, 0), at(1, 1)] };
  const rows = cellPacketGrid(cellPacket(value, selection));
  assert.equal(gridCsv(rows), '\uFEFF"\'=A1+""é""\n二",\r\n,-12.5\r\n');
  assert.equal(gridTsv(rows), '"=A1+""é""\n二"\t\n\t-12.5');
  assert.equal(cellPacket(value, { kind: "table", id: table.id }), null);
});

test("X13-W3 the shared guard admits staged growth and its inverse without rewriting other cells", async t => {
  const { table, at, boardWith } = fixture(2, 2);
  const board = boardWith(setCell(table, at(1, 1), "old value", [{ start: 0, end: 3, strike: true }]));
  const adapter = new Adapter();
  adapter.set(board);
  t.after(() => adapter.destroy());
  const target = { kind: "cell", id: table.id, ...at(1, 1) };
  const packet = { version: 1, rows: 2, columns: 2, cells: [
    { r: 0, c: 0, text: "new value", marks: [{ start: 0, end: 3, color: "blue", bold: true }] },
    { r: 1, c: 1, text: "growth", marks: [] },
  ] };
  const plan = pasteCells(board, board.objects[0], target, packet);
  const guard = guardForPaste(board.objects[0], plan.table, plan.addresses);
  const history = new SharedUndo();
  async function stage(base, guard) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(base));
    t.after(() => doc.destroy());
    const before = capture(doc);
    guard.beforeIdentity = await pasteIdentity(doc, guard);
    const update = writePaste(doc, guard);
    assert(update);
    guard.afterIdentity = await pasteIdentity(doc, guard);
    return { before, after: capture(doc), update };
  }
  const forward = await stage(adapter.doc, guard);
  const peer = new Adapter();
  t.after(() => peer.destroy());
  Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(adapter.doc));
  peer.set(boardWith(setCell(board.objects[0], at(0, 0), "peer")));
  const saved = await evaluatePaste(peer.doc, readLiveBoard(peer.doc), forward.update, guard);
  assert.equal(saved.kind, "complete", JSON.stringify(saved));
  t.after(() => saved.doc.destroy());
  const expected = boardWith(setCell(plan.table, at(0, 0), "peer"));
  assert.equal(canonical(saved.board), canonical(expected));
  history.acceptPaste(forward.before, forward.after, guard, crypto.randomUUID(), board.boardId);
  const inverse = history.nextPaste("undo");
  const prepared = await stage(saved.doc, inverse.guard);
  const undone = await evaluatePaste(saved.doc, saved.board, prepared.update, inverse.guard);
  assert.equal(undone.kind, "complete", JSON.stringify(undone));
  t.after(() => undone.doc.destroy());
  assert.equal(canonical(undone.board), canonical(readLiveBoard(peer.doc)));
  history.acceptPaste(prepared.before, prepared.after, inverse.guard, crypto.randomUUID(), board.boardId, inverse.step);
  const redo = history.nextPaste("redo");
  const again = await stage(undone.doc, redo.guard);
  const redone = await evaluatePaste(undone.doc, undone.board, again.update, redo.guard);
  assert.equal(redone.kind, "complete", JSON.stringify(redone));
  t.after(() => redone.doc.destroy());
  assert.equal(canonical(redone.board), canonical(expected));
});

test("X13-W3 BoardSession sends one frozen frame, replays it byte for byte and records the admitted identity", async t => {
  const { board, table, at, boardWith } = fixture(2, 2);
  const initial = new Adapter();
  initial.set(board);
  t.after(() => initial.destroy());
  let live = initial.doc, revision = 0, handlers;
  const sent = [];
  const session = await BoardSession.join({
    clock: { now: () => 0, after: () => () => {} },
    ticket: async () => "test-ticket",
    open: async () => ({
      send: frame => sent.push(frame), close() {},
      listen(value) {
        handlers = value;
        queueMicrotask(() => value.message(JSON.stringify({ kind: "joined", role: "editor", epoch: 1,
          restoreGeneration: 0, revision, present: [], update: encode(Y.encodeStateAsUpdate(live)) })));
      },
    }),
  });
  t.after(() => session.close());
  const plan = state => {
    const before = state.objects[0];
    return { before, after: setCell(before, at(0, 0), "Paste"), addresses: [at(0, 0)] };
  };
  const awaitFrame = async () => {
    for (let attempt = 0; !sent.length && attempt < 300; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(sent.length, 1);
    return sent.shift();
  };
  const pending = session.pasteCells(plan);
  const raw = await awaitFrame(), { tablePaste, requestId, update } = JSON.parse(raw);
  assert.equal(canonical(session.board), canonical(board));
  assert.equal(session.history.past.length, 0);
  assert.equal(session.edit(board), "edit_pending");
  const accepted = await evaluatePaste(live, readLiveBoard(live), decode(update), tablePaste);
  assert.equal(accepted.kind, "complete", JSON.stringify(accepted));
  live = accepted.doc; revision++;
  t.after(() => live.destroy());
  const peer = new Adapter();
  Y.applyUpdate(peer.doc, Y.encodeStateAsUpdate(live));
  peer.set(boardWith(setCell(accepted.board.objects[0], at(0, 0), "Later peer edit")));
  Y.applyUpdate(live, Y.encodeStateAsUpdate(peer.doc));
  peer.destroy(); revision++;
  session.interrupt();
  await session.reconnect();
  assert.equal(await awaitFrame(), raw);
  handlers.message(JSON.stringify({ kind: "saved", requestId, revision: 1, update: encode(Y.encodeStateAsUpdate(live)) }));
  assert.equal(await pending, "");
  assert.equal(session.history.past.length, 1);
  assert.equal(session.history.past[0].paste.requestId, requestId);
  assert.equal(cellContent(session.board.objects[0], at(0, 0)).text, "Later peer edit");
  assert.equal(await session.guardedInverse("undo"), "changed_by_others");
  assert.equal(session.history.past.length, 1);
  assert.equal(session.history.future.length, 0);
  assert.equal(sent.length, 0);
});

test("X13-W5 old schema adopts without styling and styled cells survive file, template and shared projection", async t => {
  const { board, table, at, select, boardWith } = fixture();
  const { cellStyles: _styles, ...oldTable } = table;
  const legacy = { ...board, schemaVersion: 18, objects: [{ ...oldTable, cells: [{ ...at(0, 0), text: "old" }] }] };
  const current = upgrade(validate(legacy));
  assert.equal(current.schemaVersion, 20);
  assert.deepEqual(current.objects[0].cells, [{ ...at(0, 0), text: "old", marks: [] }]);
  assert.deepEqual(current.objects[0].cellStyles, []);
  let next = formatTable(current.objects[0], select(1, 1), { kind: "fill", value: "blue" });
  next = setCell(next, at(0, 0), "old", [{ start: 0, end: 3, link: "https://example.com/" }]);
  next = moveAxis(next, "row", [next.rows[0].id], 3);
  const styled = boardWith(next);
  const adapter = new Adapter();
  t.after(() => adapter.destroy());
  adapter.set(styled);
  assert.equal(canonical(readLiveBoard(adapter.doc)), canonical(styled));
  const cells = adapter.doc.getMap("objects").get(table.id).get("cells");
  assert(cells.get(at(0, 0).row + ":" + at(0, 0).column) instanceof Y.Text);
  assert.equal(canonical((await readBoardBundle(new Blob([await writeBoardFile(styled)]))).board), canonical(styled));
  const capture = ({ page, generation, order, ...o }) => o;
  const [upgradedTemplate] = legacyTemplateObjects(legacy.objects.map(capture));
  assert.deepEqual(upgradedTemplate.cellStyles, []);
  const copied = remapTable(templateBoard([capture(next)]).objects[0]);
  assert.notEqual(copied.cellStyles[0].row, next.cellStyles[0].row);
  assert.equal(copied.cellStyles[0].fill, "blue");
  assert.equal(copied.cells[0].marks[0].link, "https://example.com/");
  assert.throws(() => validate({ ...styled, schemaVersion: 18 }));
  assert.throws(() => templateBoard([{ ...capture(next), cellStyles: [{ ...at(1, 1), align: "left" }] }], true));
});
