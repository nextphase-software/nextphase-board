// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { build } from "esbuild";
import * as Y from "yjs";
import { add, canonical, empty, upgrade, validate } from "../packages/board-rules/src/document.ts";
import { normalize, rangeTypeface, remap, remapCellMarks, segments, setTypeface, toggle } from "../packages/board-rules/src/marks.ts";
import { cellAt, cellContent, setCell } from "../packages/board-rules/src/objects/table.ts";
import { Adapter, writeCellText } from "../packages/board-sync/src/document-adapter.ts";
import { readBoard, readLiveBoard } from "../packages/board-sync/src/codec.ts";
import { formatCellDraft, formatTable, tableFormatState } from "../apps/web/src/table-format.ts";
import { cellPacket, encodeCellPacket, readCellPacket } from "../apps/web/src/table-cell-clipboard.ts";
import { readBoardBundle, writeBoardFile } from "../apps/web/src/board-file.ts";
import { templateBoard, templateSnapshot } from "../apps/web/src/team/templates-rules.ts";

const href = "https://example.com/";
const face = (start, end, typeface = "bookish") => ({ start, end, typeface });
function fixture() {
  let board = add({ ...empty(), title: "Launch plan" }, "sticky", 10, 10);
  const note = { ...board.objects[0], text: "• Plan", marks: [face(0, 6)] };
  board = add({ ...board, objects: [note] }, "table", 300, 10);
  const table = board.objects[1], address = cellAt(table, 0, 0);
  const cells = setCell(table, address, "• Task", [{ ...face(0, 6, "technical"), bold: true, link: href }]);
  return { board: { ...board, objects: [note, cells] }, note, table: cells, address };
}

test("X14-W1 schema 20 accepts exact face runs on rich text and cells", () => {
  const { board, note, table } = fixture();
  assert.equal(board.schemaVersion, 20);
  assert.deepEqual(validate(board), board);
  assert(Reflect.ownKeys(JSON.parse(canonical(board)).objects[1].cells[0].marks[0]).join() === "start,end,bold,typeface,link");
  assert.throws(() => validate({ ...board, schemaVersion: 19 }), /Invalid marks/);
  for (const typeface of ["simple", "unknown", null, undefined, 2]) {
    const object = { ...note, marks: [{ ...face(0, 6), typeface }] };
    assert.throws(() => validate({ ...board, objects: [object, table] }), /Invalid marks/);
    const cells = [{ ...table.cells[0], marks: [{ ...face(0, 6), typeface }] }];
    assert.throws(() => validate({ ...board, objects: [note, { ...table, cells }] }), /Invalid marks/);
  }
  const old = { ...board, schemaVersion: 19, objects: [{ ...note, marks: [] }, { ...table,
    cells: [{ ...table.cells[0], marks: [{ start: 0, end: 6, bold: true, link: href }] }] }] };
  assert.equal(validate(old), old);
  assert.deepEqual(upgrade(old), { ...old, schemaVersion: 20 });
  assert.equal(upgrade(old).objects, old.objects);
  const section = add({ ...empty(), title: "Plain title" }, "section", 0, 0);
  section.objects[0].text = "abc";
  section.objects[0].marks = [face(0, 3)];
  assert.throws(() => validate(section), /Invalid marks/);
});

test("X14-W1 face mutations preserve flags and link, merge equal ranges and honor edit ranges", () => {
  const text = "e\u0301ab";
  const marked = setTypeface([{ start: 0, end: 3, bold: true, link: href }], text, 1, 2, "scribbled");
  assert.deepEqual(marked, [{ ...face(0, 2, "scribbled"), bold: true, link: href }, { start: 2, end: 3, bold: true, link: href }]);
  assert.equal(rangeTypeface(marked, text, 1, 2), "scribbled");
  assert.equal(rangeTypeface(marked, text), "mixed");
  assert.deepEqual(setTypeface(marked, text, 0, 4, undefined), [{ start: 0, end: 3, bold: true, link: href }]);
  assert.deepEqual(normalize([face(0, 2), face(2, 3)], 3), [face(0, 3)]);
  assert.deepEqual(segments("aa", [face(0, 1), face(1, 2, "technical")]),
    [{ text: "a", typeface: "bookish" }, { text: "a", typeface: "technical" }]);
  assert.deepEqual(toggle([face(0, 1)], 1, 0, 1, "italic"), [{ ...face(0, 1), italic: true }]);
  const before = [face(0, 1), face(1, 2, "technical")];
  assert.deepEqual(remap(before, "aa", "aaa", { start: 0, end: 0 }), [face(0, 2), face(2, 3, "technical")]);
  assert.deepEqual(remapCellMarks(before, "aa", "aaa", { start: 0, end: 0 }), [face(1, 2), face(2, 3, "technical")]);
  assert.deepEqual(remap(before, "aa", ""), []);
});

test("X14-W2 a cell range reports mixed faces and applies one face without changing links or fill", () => {
  const { table, address } = fixture(), other = cellAt(table, 0, 1);
  const both = setCell(table, other, "Owner");
  const range = { kind: "range", id: table.id, anchor: address, focus: other };
  assert.equal(tableFormatState(both, range).typeface, "mixed");
  assert.equal(tableFormatState(both, range).list, false);
  const chosen = formatTable(both, range, { kind: "typeface", value: "scribbled" });
  assert.equal(tableFormatState(chosen, range).typeface, "scribbled");
  assert.deepEqual(chosen.cells[0].marks, [{ start: 0, end: 6, bold: true, typeface: "scribbled", link: href }]);
  assert.equal(formatTable(chosen, range, { kind: "typeface", value: "scribbled" }), chosen);
  const cell = { kind: "cell", id: table.id, ...address };
  const draft = { cell, ...cellContent(chosen, address), style: {} };
  const mixed = formatCellDraft(chosen, draft, { kind: "typeface", value: "bookish" }, { start: 2, end: 3 });
  assert.equal(tableFormatState(chosen, cell, mixed).typeface, "mixed");
  assert.equal(tableFormatState(chosen, cell, mixed, { start: 2, end: 3 }).typeface, "bookish");
  assert.equal(tableFormatState(chosen, { ...cell, ...cellAt(table, 1, 0) }).hasText, false);
});

test("X14-W2 control orders, disabled reasons, object actions and viewer visibility use the existing surfaces", async t => {
  const compiled = await build({
    stdin: { contents: 'export { TableFormatControls } from "./ui/table-format-controls"; export { TypefaceControl } from "./ui/typeface-control"; export { useSelection } from "./state/use-selection"; export { useEditingCommands } from "./state/use-editing-commands";',
      resolveDir: new URL("../apps/web/src/", import.meta.url).pathname, loader: "ts" },
    bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
    plugins: [{ name: "react", setup(plugin) {
      plugin.onResolve({ filter: /^(?:react|react\/jsx-runtime|react-dom)$/ }, ({ path }) => ({ path: import.meta.resolve(path), external: true }));
    } }],
  });
  const { TableFormatControls, TypefaceControl, useSelection, useEditingCommands } = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64"));
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { board, table, note, address } = fixture();
  const selection = { kind: "cell", id: table.id, ...address };
  const render = (state, props = {}) => renderToStaticMarkup(createElement(TableFormatControls, {
    visible: true, reason: "", readOnly: false, model: { state, cellLevel: true, editing: false }, ...props,
  }));
  const state = tableFormatState(table, selection);
  assert.match(render(state), /aria-label="Fill".*aria-label="Typeface".*aria-label="Text size".*aria-label="Bold".*aria-label="Strikethrough".*aria-label="Bulleted list".*aria-label="Align"/);
  assert.match(render(state, { model: { state, editing: true, cellLevel: true }, link: { disabled: true } }),
    /aria-label="Strikethrough".*aria-label="Link".*aria-label="Bulleted list".*aria-label="Align"/);
  assert.match(render({ ...state, hasText: false }), /aria-label="Typeface" title="Add text first" disabled=""/);
  assert.match(render({ ...state, hasText: false }), /aria-label="Bulleted list" title="Add text first".*disabled=""/);
  assert.doesNotMatch(render(state, { readOnly: true }), /aria-label="(?:Typeface|Bulleted list)"/);
  assert.equal(readdirSync(new URL("../apps/web/src/ui/", import.meta.url)).filter(file => file.endsWith(".tsx")).length, 40);
  function Selection() {
    const result = useSelection({ board, drafts: {}, textSelection: null });
    if (!result.selected.size) result.setSelected(new Set([note.id]));
    return createElement("output", null, result.selectionFormats.typeface + ":" + result.selectionFormats.list);
  }
  assert.match(renderToStaticMarkup(createElement(Selection)), /bookish:true/);

  const model = { current: board }, commits = [];
  const field = { value: note.text, selectionStart: 2, selectionEnd: 6 };
  const dom = { activeElement: field };
  Object.defineProperty(globalThis, "document", { value: dom, configurable: true });
  t.after(() => { delete globalThis.document; });
  const ports = {
    model, selected: new Set([note.id]), scene: { current: null }, displayedObjects: board.objects,
    editor: { current: field }, clipboardState: { readOnly: false }, editingState: {}, selectionReason: "", commandReason: "",
    lineCount: () => 1, setInline() {},
    commit(next, history) { model.current = next; commits.push(history); return next; },
  };
  let action;
  function Commands() { action = useEditingCommands(ports).toggleFormat; return null; }
  renderToStaticMarkup(createElement(Commands));
  action({ typeface: "technical" });
  assert.deepEqual(model.current.objects[0].marks, [face(0, 2), face(2, 6, "technical")]);
  dom.activeElement = null;
  action({ typeface: "scribbled" });
  action({ typeface: "scribbled" });
  assert.deepEqual(model.current.objects[0].marks, [face(0, 6, "scribbled")]);
  ports.clipboardState.readOnly = true;
  action({ typeface: "bookish" });
  assert.deepEqual(commits, [true, true]);

  await t.test("X14-W2 face then list keeps Bookish ticked and Bold pressed in objects and cells", () => {
    const text = "Plan launch";
    const objectFlags = { bold: true, italic: true, strike: true };
    const cellFlags = { bold: true, strike: true, color: "blue" };
    const firstWord = flags => [
      { start: 0, end: 4, ...flags, link: href },
      { start: 4, end: text.length, ...flags },
    ];
    const markedNote = { ...note, text, marks: firstWord(objectFlags) };
    const objectModel = { current: { ...board, objects: [markedNote, table] } };
    const objectPorts = { ...ports, model: objectModel, editor: { current: null }, displayedObjects: objectModel.current.objects,
      clipboardState: { readOnly: false }, setDrafts() {}, commit(next) { objectModel.current = next; return next; } };
    let formatObject;
    renderToStaticMarkup(createElement(function ObjectCommands() {
      formatObject = useEditingCommands(objectPorts).toggleFormat;
      return null;
    }));
    formatObject({ typeface: "bookish" });
    const objectBefore = objectModel.current.objects[0].marks;
    formatObject("bullet");
    const markedList = objectModel.current.objects[0];
    assert.equal(markedList.text, "• " + text);
    assert.deepEqual(segments(markedList.text, markedList.marks), [
      { text: "• ", ...objectFlags, typeface: "bookish" },
      { text: "Plan", ...objectFlags, typeface: "bookish", link: href },
      { text: " launch", ...objectFlags, typeface: "bookish" },
    ]);
    const objectMarkup = renderToStaticMarkup(createElement(function ObjectControl() {
      const selected = useSelection({ board: objectModel.current, drafts: {}, textSelection: null });
      if (!selected.selected.size) { selected.setSelected(new Set([note.id])); return null; }
      const { typeface, bold } = selected.selectionFormats;
      assert.equal(typeface, "bookish");
      assert.equal(bold, true);
      return createElement(TypefaceControl, { face: typeface, visible: true });
    }));
    const bookishTick = /class="typeface-row" role="menuitemradio" aria-checked="true"><span[^>]*>✓<\/span><span[^>]*>Bookish<\/span>/;
    assert.match(objectMarkup, bookishTick);
    formatObject("bullet");
    assert.deepEqual({ text: objectModel.current.objects[0].text, marks: objectModel.current.objects[0].marks }, { text, marks: objectBefore });

    const markedTable = setCell(table, address, text, firstWord(cellFlags));
    const chosen = formatTable(markedTable, selection, { kind: "typeface", value: "bookish" });
    const list = { kind: "list", value: "bullet" };
    const listed = formatTable(chosen, selection, list);
    const listedCell = cellContent(listed, address);
    assert.equal(listedCell.text, "• " + text);
    assert.deepEqual(segments(listedCell.text, listedCell.marks), [
      { text: "• ", ...cellFlags, typeface: "bookish" },
      { text: "Plan", ...cellFlags, typeface: "bookish", link: href },
      { text: " launch", ...cellFlags, typeface: "bookish" },
    ]);
    const listedState = tableFormatState(listed, selection);
    assert.equal(listedState.typeface, "bookish");
    assert.equal(listedState.bold, true);
    assert.match(render(listedState), bookishTick);
    assert.match(render(listedState), /aria-label="Bold" aria-pressed="true"/);
    assert.deepEqual(cellContent(formatTable(listed, selection, list), address), cellContent(chosen, address));
  });
});

test("X14-W5 board files, templates and the existing cell packet carry faces and prefixes", async () => {
  const { board, note, table, address } = fixture();
  const result = await readBoardBundle(new Blob([await writeBoardFile(board)]));
  assert.deepEqual(result.board, board);
  const snapshot = templateSnapshot(board, new Set([note.id, table.id]), board.objects).snapshot;
  const template = templateBoard(snapshot.objects);
  assert.deepEqual(template.objects.map(o => o.marks ?? o.cells[0].marks), [note.marks, table.cells[0].marks]);
  const packet = cellPacket(table, { id: table.id, kind: "cell", ...address });
  assert.equal(packet.version, 1);
  assert.deepEqual(readCellPacket(encodeCellPacket(packet)), packet);
  assert.equal(packet.cells[0].text, "• Task");
});

test("X14-W5 font build matches the packages and accepted notices with team off and on", () => {
  const dist = new URL("../apps/web/dist/", import.meta.url);
  const run = (script, env) => execFileSync(process.execPath, [new URL("../scripts/" + script, import.meta.url).pathname], {
    env: { ...process.env, BOARD_LINK_PREVIEW_URL: "", ...env }, stdio: "pipe",
  });
  for (const [setting, notices] of [["off", "4"], ["on", "5"]]) {
    run("build-web.mjs", { BOARD_TEAM_FEATURES: setting, BOARD_SUPABASE_URL: "https://auth.example.test",
      BOARD_SUPABASE_ANON_KEY: "synthetic", BOARD_SERVER_URL: "https://boards.example.test" });
    assert.match(run("check-notices.mjs", {}).toString(), /complete distributed notices verified/);
    assert.equal(readFileSync(new URL("THIRD_PARTY_NOTICES.txt", dist), "utf8"),
      readFileSync(new URL("../docs/architecture/0001-runtime-notices-v" + notices + ".txt", import.meta.url), "utf8"));
    const css = readFileSync(new URL("fonts.css", dist), "utf8");
    const files = readdirSync(new URL("fonts/", dist));
    assert.deepEqual([...css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map(match => match[1]).sort(), files.sort());
    assert.match(readFileSync(new URL("index.html", dist), "utf8"), /style\.css">\s*<link rel="stylesheet" href="\/fonts\.css">/);
  }
});

test("X14-W1 shared text keeps the word identities across separate prefix edits", () => {
  const { board, table, address } = fixture(), adapter = new Adapter();
  try {
    const source = "1. Plan\n9. Ship\n777. Test";
    const next = "• Plan\n• Ship\n• Test";
    const objects = [{ ...board.objects[0], text: source, marks: [] }, setCell(table, address, source, [])];
    adapter.set({ ...board, objects });
    const shared = objects.map(o => adapter.doc.getMap("objects").get(o.id));
    const texts = [shared[0].get("text"), shared[1].get("cells").get(address.row + ":" + address.column)];
    const identities = texts.map(text => ["Plan", "Ship", "Test"].map(word =>
      Y.createRelativePositionFromTypeIndex(text, source.indexOf(word) + 1).item));
    adapter.set({ ...board, objects: [{ ...objects[0], text: next }, setCell(objects[1], address, next, [])] });
    for (let index = 0; index < texts.length; index++) {
      assert.equal(texts[index].toString(), next);
      assert.deepEqual(["Plan", "Ship", "Test"].map(word =>
        Y.createRelativePositionFromTypeIndex(texts[index], next.indexOf(word) + 1).item), identities[index]);
    }
    writeCellText(texts[1], { text: next, marks: [face(0, 6)] });
    assert.equal(readLiveBoard(adapter.doc).objects[1].cells[0].marks[0].typeface, "bookish");
    adapter.doc.getMap("board").set("schemaVersion", 19);
    assert.throws(() => readBoard(adapter.doc), /invalid_update/);
  } finally { adapter.destroy(); }
});

test("X14-W5 font needs settle by character and a failed key keeps its fallback", async t => {
  const { fontFamily, needFonts, typefaceRevision } = await import("../apps/web/src/typeface-fonts.ts");
  const requests = [], previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => previous ? Object.defineProperty(globalThis, "document", previous) : delete globalThis.document);
  Object.defineProperty(globalThis, "document", { configurable: true, value: { fonts: { load(font, text) {
    const result = Promise.withResolvers();
    requests.push({ font, text, ...result });
    return result.promise;
  } } } });
  let settled = 0;
  const unsubscribe = typefaceRevision.subscribe(() => { settled++; });
  t.after(unsubscribe);
  await needFonts([{ text: "Simple" }]);
  assert.equal(requests.length, 0);
  const style = { typeface: "technical", bold: true };
  const latin = needFonts([{ text: "AA", ...style }]);
  await Promise.resolve();
  assert.equal(requests[0].text, "A");
  assert.match(requests[0].font, /700 16px "Board Technical"/);
  assert.equal(fontFamily("A", style), "system-ui");
  requests[0].resolve([{}]);
  await latin;
  assert.match(fontFamily("A", style), /Board Technical/);
  const mixed = needFonts([{ text: "AΩ", ...style }]);
  await Promise.resolve();
  assert.equal(requests[1].text, "Ω");
  assert.equal(fontFamily("AΩ", style), "system-ui");
  requests[1].resolve([{}]);
  await mixed;
  assert.match(fontFamily("AΩ", style), /Board Technical/);
  const failing = needFonts([{ text: "Z", typeface: "bookish" }]);
  await Promise.resolve();
  requests[2].reject(Error("Synthetic failure"));
  await failing;
  await needFonts([{ text: "More", typeface: "bookish" }]);
  assert.equal(fontFamily("Z", { typeface: "bookish" }), "system-ui");
  assert.equal(requests.length, 3);
  assert.equal(settled, 3);
});

test("X14-W5 a font load with no matching subset leaves later characters eligible", async t => {
  const { fontFamily, needFonts, typefaceRevision } = await import("../apps/web/src/typeface-fonts.ts");
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  const requests = [];
  Object.defineProperty(globalThis, "document", { configurable: true, value: { fonts: { load(font, text) {
    requests.push({ font, text });
    return text === "字" ? [] : [{}];
  } } } });
  t.after(() => previous ? Object.defineProperty(globalThis, "document", previous) : delete globalThis.document);

  const style = { typeface: "scribbled", bold: true };
  const revision = typefaceRevision.get();
  const need = text => needFonts([{ text, ...style }]);
  await need("字");
  assert.equal(fontFamily("字", style), "system-ui");
  assert.equal(typefaceRevision.get(), revision + 1);
  await need("A");
  const family = '"Board Scribbled", system-ui';
  assert.equal(fontFamily("A", style), family);
  assert.equal(fontFamily("A字", style), family);
  assert.equal(fontFamily("字", style), "system-ui");
  assert.equal(fontFamily("AB字", style), "system-ui");
  await need("AB字");
  assert.deepEqual(requests, ["字", "A", "B"].map(text => ({ font: 'normal 700 16px "Board Scribbled"', text })));
  assert.equal(fontFamily("AB字", style), family);
  assert.equal(typefaceRevision.get(), revision + 3);
});

test("X14-W2 list commands restore the mounted object's and cell's range after the value updates", async t => {
  const compiled = await build({
    stdin: { contents: 'export { ContentField } from "./ui/content-field"; export { useEditingCommands } from "./state/use-editing-commands"; export { useExport } from "./state/use-export";',
      resolveDir: new URL("../apps/web/src/", import.meta.url).pathname, loader: "ts" },
    bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
    plugins: [{ name: "field-timing", setup(plugin) {
      plugin.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, ({ path }) => ({ path: import.meta.resolve(path), external: true }));
      plugin.onResolve({ filter: /^react-dom(?:\/|$)/ }, ({ importer }) => {
        assert.fail("Renderer dependency in " + importer);
      });
    } }],
  });
  const { ContentField, useEditingCommands } = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64"));
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { board, note, table, address } = fixture();
  const input = "Check 💡";
  const item = { ...note, text: input, marks: [] };
  const current = { ...board, objects: [item, table] };
  const cell = { ...address, id: table.id, kind: "cell" };
  const selection = { start: [...input].length, end: [...input].length };
  const model = { current }, editor = { current: null }, commits = [];
  const ports = {
    model, selected: new Set([item.id]), scene: { current: null }, displayedObjects: current.objects,
    editor, clipboardState: { readOnly: false }, editingState: {}, selectionReason: "", commandReason: "",
    lineCount: () => 1, setInline() {}, setDrafts() {}, growTableRows: candidate => candidate,
    commit(next) { model.current = next; commits.push(next); return next; },
  };
  function commands() {
    let handlers;
    renderToStaticMarkup(createElement(function Commands() {
      handlers = useEditingCommands(ports);
      return null;
    }));
    return handlers;
  }
  const restored = [], field = {
    isConnected: true, value: input, selectionStart: input.length, selectionEnd: input.length,
    setSelectionRange(start, end) { restored.push([this.value, start, end]); },
  };
  const prior = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { value: { activeElement: field }, configurable: true });
  t.after(() => prior ? Object.defineProperty(globalThis, "document", prior) : delete globalThis.document);

  const attach = props => ContentField({ editor, inline: true, text: input, ...props }).props.children
    .find(child => child?.type === "textarea").props.ref(field);
  const detachObject = attach({ item });
  commands().toggleFormat("bullet");
  assert.deepEqual(restored, []);
  detachObject();
  assert.equal(editor.current, null);
  field.value = model.current.objects[0].text;
  attach({ item: model.current.objects[0] })();
  assert.deepEqual(restored, [["• Check 💡", 10, 10]]);
  assert.equal(commits.length, 1);

  const draft = { cell, text: input, marks: [], style: {} };
  const tableEntry = {
    draft, current: { current: draft }, range: { current: selection }, editor: { current: null }, surfaceRevision: { current: 0 },
    setRange(next) { this.range.current = next; },
    setDraft(next) { this.current.current = next; },
  };
  Object.assign(ports, { tableEntry, tableSelection: cell, selected: new Set([table.id]) });
  field.value = input;
  const detachCell = attach({ item: table, tableEntry, tableName: "Plan" });
  commands().tableFormat.apply({ kind: "list", value: "number" });
  assert.equal(restored.length, 1);
  detachCell();
  field.value = tableEntry.current.current.text;
  tableEntry.draft = tableEntry.current.current;
  attach({ item: table, tableEntry, tableName: "Plan" })();
  assert.deepEqual(restored.at(-1), ["1. Check 💡", 11, 11]);
  assert.deepEqual(tableEntry.range.current, { start: 10, end: 10 });
  assert.equal(commits.length, 1, "the cell change stays in its draft");
  assert.equal(tableEntry.editor.current, null);
});
