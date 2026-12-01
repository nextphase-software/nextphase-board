// SPDX-License-Identifier: Apache-2.0
import * as Y from "yjs";
import { listItem } from "nextphase-board-rules/list-lines.ts";
import { between, compareKeys, orderWrites, rebalance } from "./order-keys.ts";
import { markOf, styleOf, upgrade, type Board, type TableItem } from "nextphase-board-rules/document.ts";
import { connectorStyleOf, extraValues, hasEnds, hasRectangle, hasText, isMedia, isLink, isVideo, isTable, cellKey, cellStyleValues,
  COLUMN_WIDTH, ROW_HEIGHT, MAX_ROWS, MAX_COLUMNS, TABLE_ID, cellContent, mergeOf, sizeTable, setCell, orderTableEntries,
  validCellText, type CellAddress, type CellContent, type CellStyleValues, type TableAxis, type TableMerge } from "nextphase-board-rules/objects/registry.ts";
import { cellMarkOf, segments, validCellMarks } from "nextphase-board-rules/marks.ts";
import { readCellText } from "./codec.ts";
export type TableOrderHint = {
  table: string; axis?: TableAxis; moved?: readonly string[];
  orders?: Partial<Record<TableAxis, ReadonlyMap<string, string>>>;
  replaceCells?: ReadonlySet<string>;
};

export type PasteWrite = CellAddress & { before: CellContent | null; after: CellContent | null };
export type TablePaste = {
  mode: "paste" | "undo" | "redo"; table: string; generation: string;
  rowsBefore: string[]; columnsBefore: string[]; rowsAfter: string[]; columnsAfter: string[];
  merges: TableMerge[]; writes: PasteWrite[]; beforeIdentity: string; afterIdentity: string;
};
export const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const axisIds = (table: TableItem, axis: TableAxis) => (axis === "row" ? table.rows : table.columns).map(a => a.id);
const isId = (value: unknown): value is string => typeof value === "string" && TABLE_ID.test(value);
const exact = (value: unknown, keys: string[]) => !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const idList = (list: unknown, maximum: number): list is string[] => Array.isArray(list) && list.length >= 1 &&
  list.length <= maximum && list.every(isId) && list.length === new Set(list).size;
const hasAddress = (rows: readonly string[], columns: readonly string[], at: CellAddress) => rows.includes(at.row) && columns.includes(at.column);
const prefix = (smaller: string[], larger: string[]) => smaller.every((id, index) => id === larger[index]);
const validContent = (value: unknown): value is CellContent => {
  const content = value as CellContent;
  return exact(value, ["text", "marks"]) && validCellText(content.text) && validCellMarks(content.marks, [...content.text].length);
};
const normalizedContent = (value: CellContent | null): CellContent | null =>
  value && { text: value.text, marks: value.marks.map(cellMarkOf) };

export function pasteGeometry(guard: TablePaste) {
  const undo = guard.mode === "undo";
  const rows = undo ? guard.rowsBefore : guard.rowsAfter, columns = undo ? guard.columnsBefore : guard.columnsAfter;
  const keptRows = undo ? guard.rowsAfter : guard.rowsBefore, keptColumns = undo ? guard.columnsAfter : guard.columnsBefore;
  return { rows, columns, keptRows, keptColumns, suffixRows: rows.slice(keptRows.length), suffixColumns: columns.slice(keptColumns.length) };
}
export function tablePaste(value: unknown): TablePaste | null {
  const guard = value as TablePaste;
  if (!exact(value, ["mode", "table", "generation", "rowsBefore", "columnsBefore", "rowsAfter", "columnsAfter",
      "merges", "writes", "beforeIdentity", "afterIdentity"]) ||
      !["paste", "undo", "redo"].includes(guard.mode) || !isId(guard.table) || !isId(guard.generation) ||
      !idList(guard.rowsBefore, MAX_ROWS) || !idList(guard.rowsAfter, MAX_ROWS) ||
      !idList(guard.columnsBefore, MAX_COLUMNS) || !idList(guard.columnsAfter, MAX_COLUMNS) ||
      ![guard.beforeIdentity, guard.afterIdentity].every(hash => typeof hash === "string" && /^[0-9a-f]{64}$/.test(hash))) return null;
  const { rows, columns, keptRows, keptColumns } = pasteGeometry(guard);
  if (!prefix(keptRows, rows) || !prefix(keptColumns, columns) || new Set([...rows, ...columns]).size !== rows.length + columns.length ||
      !Array.isArray(guard.merges) || guard.merges.length > Math.floor(keptRows.length * keptColumns.length / 2) ||
      !Array.isArray(guard.writes) || !guard.writes.length || guard.writes.length > rows.length * columns.length) return null;
  const index = (at: CellAddress) => rows.indexOf(at.row) * columns.length + columns.indexOf(at.column);
  let previous = -1;
  const occupied = new Set<number>();
  for (const merge of guard.merges) {
    if (!exact(merge, ["row", "column", "rows", "columns"]) ||
        !hasAddress(keptRows, keptColumns, merge) || index(merge) <= previous ||
        !Number.isInteger(merge.rows) || !Number.isInteger(merge.columns) ||
        merge.rows < 1 || merge.columns < 1 || merge.rows * merge.columns < 2) return null;
    const r = rows.indexOf(merge.row), c = columns.indexOf(merge.column);
    if (r + merge.rows > keptRows.length || c + merge.columns > keptColumns.length) return null;
    for (let i = r; i < r + merge.rows; i++) for (let j = c; j < c + merge.columns; j++) {
      const at = i * columns.length + j;
      if (occupied.has(at)) return null;
      occupied.add(at);
    }
    previous = index(merge);
  }
  previous = -1;
  for (const write of guard.writes) {
    if (!exact(write, ["row", "column", "before", "after"]) || !hasAddress(rows, columns, write) ||
        index(write) <= previous) return null;
    const before = hasAddress(guard.rowsBefore, guard.columnsBefore, write), after = hasAddress(guard.rowsAfter, guard.columnsAfter, write);
    if (!(before ? validContent(write.before) : write.before === null) ||
        !(after ? validContent(write.after) : write.after === null)) return null;
    previous = index(write);
  }
  return { ...guard, merges: guard.merges.map(({ row, column, rows, columns }) => ({ row, column, rows, columns })),
    writes: guard.writes.map(({ row, column, before, after }) => ({
      row, column, before: normalizedContent(before), after: normalizedContent(after),
    })) };
}

export function guardForPaste(before: TableItem, after: TableItem, addresses: readonly CellAddress[]): TablePaste {
  const rowsBefore = axisIds(before, "row"), columnsBefore = axisIds(before, "column");
  const rowsAfter = axisIds(after, "row"), columnsAfter = axisIds(after, "column");
  const order = (at: CellAddress) => rowsAfter.indexOf(at.row) * columnsAfter.length + columnsAfter.indexOf(at.column);
  const writes = addresses.map(at => ({ row: at.row, column: at.column,
    before: hasAddress(rowsBefore, columnsBefore, at) ? cellContent(before, at) : null, after: cellContent(after, at) }))
    .sort((a, b) => order(a) - order(b));
  return { mode: "paste", table: before.id, generation: before.generation, rowsBefore, columnsBefore, rowsAfter, columnsAfter,
    merges: [...before.merges].sort((a, b) => order(a) - order(b)), writes, beforeIdentity: "", afterIdentity: "" };
}

export function projectedPaste(before: TableItem, guard: TablePaste): TableItem | null {
  if (before.generation !== guard.generation || !sameValue(axisIds(before, "row"), guard.rowsBefore) ||
      !sameValue(axisIds(before, "column"), guard.columnsBefore) || !sameValue(guardForPaste(before, before, []).merges, guard.merges)) return null;
  const { suffixRows, suffixColumns } = pasteGeometry(guard);
  const onSuffix = (at: CellAddress) => suffixRows.includes(at.row) || suffixColumns.includes(at.column);
  const writes = new Set(guard.writes.map(cellKey));
  if (guard.mode === "undo" && (before.cellStyles.some(onSuffix) ||
      before.cells.some(at => onSuffix(at) && !writes.has(cellKey(at))) ||
      before.rows.some(row => suffixRows.includes(row.id) && row.height !== ROW_HEIGHT) ||
      before.columns.some(column => suffixColumns.includes(column.id) && column.width !== COLUMN_WIDTH))) return null;
  const hasAfter = (at: CellAddress) => hasAddress(guard.rowsAfter, guard.columnsAfter, at);
  const restore = <Entry extends { id: string }>(existing: Entry[], ids: string[], fresh: (id: string) => Entry) =>
    ids.map(id => existing.find(entry => entry.id === id) ?? fresh(id));
  let after = sizeTable({ ...before, rows: restore(before.rows, guard.rowsAfter, id => ({ id, height: ROW_HEIGHT })),
    columns: restore(before.columns, guard.columnsAfter, id => ({ id, width: COLUMN_WIDTH })),
    cells: before.cells.filter(hasAfter), cellStyles: before.cellStyles.filter(hasAfter) });
  for (const write of guard.writes) {
    const merge = mergeOf(before, write);
    if (merge && cellKey(merge) !== cellKey(write) ||
        !sameValue(write.before && cellContent(before, write), normalizedContent(write.before))) return null;
    if (write.after) after = setCell(after, write, write.after.text, write.after.marks);
  }
  return orderTableEntries(after);
}

export function pasteOrders(map: Y.Map<Y.Map<unknown>>, kept: string[], suffix: string[]) {
  let last = kept.length ? map.get(kept.at(-1)!)?.get("order") as string | undefined : undefined;
  const orders = new Map<string, string>();
  for (const id of suffix) {
    last = between(last);
    if (!last) return null;
    orders.set(id, last);
  }
  return orders;
}

// Stage only the guarded units. The ordinary adapter may initialize or prune
// unrelated intersections and may rebalance axes, which paste cannot do.
export function writePaste(doc: Y.Doc, guard: TablePaste): Uint8Array | "table_order_limit" | null {
  const table = doc.getMap<Y.Map<unknown>>("objects").get(guard.table)!;
  const rowMap = table.get("rowMap") as Y.Map<Y.Map<unknown>>, columnMap = table.get("columnMap") as Y.Map<Y.Map<unknown>>;
  const cells = table.get("cells") as Y.Map<Y.Text>;
  const { rows, columns, keptRows, keptColumns, suffixRows, suffixColumns } = pasteGeometry(guard);
  const undo = guard.mode === "undo";
  const rowOrders = pasteOrders(rowMap, keptRows, undo ? [] : suffixRows);
  const columnOrders = pasteOrders(columnMap, keptColumns, undo ? [] : suffixColumns);
  if (!rowOrders || !columnOrders) return "table_order_limit";
  let update: Uint8Array | null = null;
  const captureUpdate = (value: Uint8Array) => { update = value; };
  doc.on("update", captureUpdate);
  try {
    doc.transact(() => {
      for (const [id, order] of rowOrders) rowMap.set(id, new Y.Map<unknown>([["height", ROW_HEIGHT], ["order", order]]));
      for (const [id, order] of columnOrders) columnMap.set(id, new Y.Map<unknown>([["width", COLUMN_WIDTH], ["order", order]]));
      if (undo) {
        for (const id of suffixRows) rowMap.delete(id);
        for (const id of suffixColumns) columnMap.delete(id);
      }
      for (const row of rows) for (const column of columns) {
        if (keptRows.includes(row) && keptColumns.includes(column)) continue;
        const key = cellKey({ row, column });
        if (undo) cells.delete(key);
        else cells.set(key, new Y.Text());
      }
      for (const write of guard.writes) {
        if (!write.after || sameValue(normalizedContent(write.before), normalizedContent(write.after))) continue;
        const key = cellKey(write);
        let text = cells.get(key);
        if (!text && !write.after.text) continue;
        if (!text) { text = new Y.Text(); cells.set(key, text); }
        writeCellText(text, write.after);
      }
    });
  } finally { doc.off("update", captureUpdate); }
  return update;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function replacement(before: string, after: string) {
  const old = [...graphemes.segment(before)].map(part => part.segment);
  const next = [...graphemes.segment(after)].map(part => part.segment);
  let start = 0, end = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  while (end < old.length - start && end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]) end++;
  const offset = old.slice(0, start).join("").length;
  const removed = old.slice(start, old.length - end).join("").length;
  const inserted = next.slice(start, next.length - end).join("");
  return { offset, removed, inserted };
}

function textLines(text: string) {
  let start = 0;
  return text.split("\n").map(line => {
    const prefix = listItem(line)?.prefix ?? "";
    const result = { start, end: start + line.length, prefix, body: line.slice(prefix.length) };
    start = result.end + 1;
    return result;
  });
}

function writeText(text: Y.Text, value: string, insert?: (offset: number, from: number, to: number) => void) {
  const before = text.toString();
  if (before === value) return;
  const old = textLines(before), next = textLines(value);
  const edits: { offset: number; from: number; removed: number; inserted: string }[] = [];
  function add(oldStart: number, newStart: number, oldPart: string, newPart: string) {
    if (oldPart === newPart) return;
    const { offset, removed, inserted } = replacement(oldPart, newPart);
    edits.push({ offset: oldStart + offset, from: newStart + offset, removed, inserted });
  }
  let head = 0, tail = 0;
  while (head < old.length && head < next.length && old[head].body === next[head].body) head++;
  while (tail < old.length - head && tail < next.length - head &&
    old[old.length - 1 - tail].body === next[next.length - 1 - tail].body) tail++;
  for (let i = 0; i < head; i++) add(old[i].start, next[i].start, old[i].prefix, next[i].prefix);
  const oldFrom = old[head - 1]?.end ?? 0, nextFrom = next[head - 1]?.end ?? 0;
  add(oldFrom, nextFrom, before.slice(oldFrom, old[old.length - tail]?.start),
    value.slice(nextFrom, next[next.length - tail]?.start));
  for (let i = tail; i > 0; i--) {
    const a = old[old.length - i], b = next[next.length - i];
    add(a.start, b.start, a.prefix, b.prefix);
  }
  for (const { offset, from, removed, inserted } of edits.reverse()) {
    if (removed) text.delete(offset, removed);
    if (!inserted) continue;
    if (insert) insert(offset, from, from + inserted.length);
    else text.insert(offset, inserted);
  }
}

const cellAttributes = ["bold", "strike", "color", "typeface", "link"] as const;
const plain: CellContent = { text: "", marks: [] };
export function writeCellText(text: Y.Text, content: CellContent) {
  const desired = segments(content.text, content.marks);
  if (text.toString() !== content.text) writeText(text, content.text, (offset, start, end) => {
    let from = 0;
    for (const { text: segment, ...attrs } of desired) {
      const left = Math.max(start, from), right = Math.min(end, from + segment.length);
      if (left < right) text.insert(offset + left - start, segment.slice(left - from, right - from), attrs);
      from += segment.length;
      if (from >= end) break;
    }
  });
  const actual = text.toDelta() as { insert: string; attributes?: Record<string, unknown> }[];
  let offset = 0, i = 0, remaining = actual[0]?.insert.length ?? 0;
  for (const { text: segment, ...attrs } of desired) {
    for (let left = segment.length; left > 0;) {
      const size = Math.min(left, remaining);
      const before = actual[i].attributes ?? {};
      const changes = Object.fromEntries(cellAttributes.flatMap(key =>
        before[key] === attrs[key] ? [] : [[key, attrs[key] ?? null]]));
      if (Object.keys(changes).length) text.format(offset, size, changes);
      offset += size; left -= size; remaining -= size;
      if (!remaining) remaining = actual[++i]?.insert.length ?? 0;
    }
  }
}

function writeAxis<K extends "width" | "height">(map: Y.Map<Y.Map<unknown>>, values: ({ id: string } & Record<K, number>)[],
    size: K, moved?: readonly string[], restored?: ReadonlyMap<string, string>) {
  const ids = values.map(v => v.id), live = new Set(ids);
  for (const id of map.keys()) if (!live.has(id)) map.delete(id);
  const stored = new Map([...map].map(([id, entry]) => [id, entry.get("order") as string]));
  for (const [id, key] of restored ?? []) if (live.has(id)) stored.set(id, key);
  const writes = orderWrites(ids, stored, moved);
  for (const [id, key] of restored ?? []) if (live.has(id)) writes.set(id, key);
  for (const value of values) {
    let entry = map.get(value.id);
    if (!entry) { entry = new Y.Map(); map.set(value.id, entry); }
    if (entry.get(size) !== value[size]) entry.set(size, value[size]);
    const key = writes.get(value.id);
    if (key !== undefined && key !== entry.get("order")) entry.set("order", key);
  }
}

function writeTable(map: Y.Map<unknown>, table: TableItem, changed: boolean, hint?: TableOrderHint) {
  const place = { x: table.x, y: table.y }, style = { textSize: table.textSize };
  const set = (key: string, value: unknown) => {
    if (JSON.stringify(map.get(key)) === JSON.stringify(value)) return false;
    map.set(key, value); return true;
  };
  const placeChanged = set("place", place), styleChanged = set("tableStyle", style);
  const child = <T>(key: string): Y.Map<T> => {
    let result = map.get(key) as Y.Map<T> | undefined;
    if (!result) { result = new Y.Map<T>(); map.set(key, result); }
    return result;
  };
  const columnMap = child<Y.Map<unknown>>("columnMap"), rowMap = child<Y.Map<unknown>>("rowMap"), cells = child<Y.Text>("cells");
  const mergeMap = child<{ rows: number; columns: number }>("mergeMap");
  const cellStyleMap = child<CellStyleValues>("cellStyleMap");
  const styles = new Map(table.cellStyles.map(style => [cellKey(style), cellStyleValues(style)]));
  const stylesChanged = cellStyleMap.size !== styles.size ||
    [...styles].some(([key, value]) => JSON.stringify(cellStyleMap.get(key)) !== JSON.stringify(value));
  const merges = new Map(table.merges.map(merge => [cellKey(merge), { rows: merge.rows, columns: merge.columns }]));
  const mergesChanged = mergeMap.size !== merges.size ||
    [...merges].some(([key, value]) => JSON.stringify(mergeMap.get(key)) !== JSON.stringify(value));
  const desired = new Map(table.cells.map(c => [cellKey(c), { text: c.text, marks: c.marks }]));
  const live = new Set(table.rows.flatMap(row => table.columns.map(column => cellKey({ row: row.id, column: column.id }))));
  const axisChanged = <K extends "width" | "height">(axis: Y.Map<Y.Map<unknown>>, entries: ({ id: string } & Record<K, number>)[], size: K) =>
    axis.size !== entries.length || [...axis].sort(([a, x], [b, y]) => compareKeys(String(x.get("order")), String(y.get("order"))) || compareKeys(a, b))
      .some(([id, entry], i) => id !== entries[i].id || entry.get(size) !== entries[i][size]);
  const cellChanged = (key: string) => {
    const cell = cells.get(key);
    return JSON.stringify(cell ? readCellText(cell, 20) : plain) !== JSON.stringify(desired.get(key) ?? plain);
  };
  if (!changed && !placeChanged && !styleChanged && !stylesChanged && !mergesChanged && !axisChanged(columnMap, table.columns, "width") &&
      !axisChanged(rowMap, table.rows, "height") && !hint && ![...live].some(cellChanged)) return;
  writeAxis(columnMap, table.columns, "width", hint?.axis === "column" ? hint.moved : undefined, hint?.orders?.column);
  writeAxis(rowMap, table.rows, "height", hint?.axis === "row" ? hint.moved : undefined, hint?.orders?.row);
  for (const key of mergeMap.keys()) if (!merges.has(key)) mergeMap.delete(key);
  for (const [key, value] of merges) {
    if (JSON.stringify(mergeMap.get(key)) !== JSON.stringify(value)) mergeMap.set(key, value);
  }
  for (const key of cellStyleMap.keys()) if (!styles.has(key)) cellStyleMap.delete(key);
  for (const [key, value] of styles) {
    if (JSON.stringify(cellStyleMap.get(key)) !== JSON.stringify(value)) cellStyleMap.set(key, value);
  }
  for (const key of cells.keys()) if (!live.has(key) || hint?.replaceCells?.has(key)) cells.delete(key);
  for (const key of live) {
    let text = cells.get(key);
    if (!text) { text = new Y.Text(); cells.set(key, text); }
    if (cellChanged(key)) writeCellText(text, desired.get(key) ?? plain);
  }
}

export class Adapter {
  doc = new Y.Doc();
  set(input: Board, movedPages?: readonly string[], pageOrders?: ReadonlyMap<string, string>, tableHint?: TableOrderHint) {
    const b = upgrade(input);
    this.doc.transact(() => {
      const board = this.doc.getMap("board");
      for (const key of ["schemaVersion", "boardId", "title"] as const) {
        if (board.get(key) !== b[key]) board.set(key, b[key]);
      }
      let pages = board.get("pageMap") as Y.Map<Y.Map<unknown>> | undefined;
      if (!pages) { pages = new Y.Map(); board.set("pageMap", pages); }
      const livePages = new Set(b.pages.map(p => p.id));
      for (const id of pages.keys()) if (!livePages.has(id)) pages.delete(id);
      const stored = new Map([...pages].map(([id, entry]) => [id, entry.get("order") as string]));
      const desired = new Map(stored);
      for (const [id, key] of pageOrders ?? []) if (livePages.has(id)) desired.set(id, key);
      const writes = orderWrites(b.pages.map(p => p.id), desired, movedPages);
      for (const [id, key] of pageOrders ?? []) if (livePages.has(id)) writes.set(id, key);
      for (const page of b.pages) {
        let entry = pages.get(page.id);
        if (!entry) { entry = new Y.Map(); pages.set(page.id, entry); }
        if (entry.get("name") !== page.name) entry.set("name", page.name);
        if (writes.has(page.id) && entry.get("order") !== writes.get(page.id)) entry.set("order", writes.get(page.id));
      }
      const objects = this.doc.getMap<Y.Map<unknown>>("objects");
      const live = new Set(b.objects.map((o) => o.id));
      for (const id of objects.keys()) if (!live.has(id)) objects.delete(id);
      for (const o of b.objects) {
        let m = objects.get(o.id);
        if (!m) {
          m = new Y.Map<unknown>();
          objects.set(o.id, m);
        }
        let changed = false;
        for (const key of ["generation", "type", "page", "order", "group", "section"] as const) {
          if (m.get(key) !== o[key]) { m.set(key, o[key]); changed = true; }
        }
        if (isTable(o)) {
          writeTable(m, o, changed, tableHint?.table === o.id ? tableHint : undefined);
          continue;
        }
        for (const [key, value] of Object.entries(hasEnds(o) ? { ends: { from: { object: o.from.object, anchor: o.from.anchor }, to: { object: o.to.object, anchor: o.to.anchor } }, connectorStyle: connectorStyleOf(o) } : extraValues(o))) {
          if (JSON.stringify(m.get(key)) !== JSON.stringify(value)) m.set(key, value);
        }
        if (isMedia(o) || isLink(o)) for (const key of ["text", "style", "marks", "ends", "connectorStyle"]) m.delete(key);
        else for (const key of ["asset", "pixelWidth", "pixelHeight", "description"]) m.delete(key);
        if (!isVideo(o)) for (const key of ["poster", "durationMs", "name"]) m.delete(key);
        if (isLink(o)) for (const key of ["pixelWidth", "pixelHeight"]) m.delete(key);
        else for (const key of ["url", "title", "site", "layout", "state", "requestedAt"]) m.delete(key);
        if (hasText(o)) {
          let text = m.get("text") as Y.Text | undefined;
          if (!text) {
            text = new Y.Text();
            m.set("text", text);
          }
          if (text.toString() !== o.text) {
            writeText(text, o.text);
          }
          const style = styleOf(o);
          if (JSON.stringify(m.get("style")) !== JSON.stringify(style)) {
            m.set("style", style);
          }
          const marks = o.marks.map(markOf);
          if (JSON.stringify(m.get("marks")) !== JSON.stringify(marks)) {
            m.set("marks", marks);
          }
        }
        if (hasRectangle(o)) {
          const geometry = { x: o.x, y: o.y, width: o.width, height: o.height };
          if (JSON.stringify(m.get("geometry")) !== JSON.stringify(geometry)) m.set("geometry", geometry);
        }
      }
      const retired = this.doc.getMap("retired");
      for (const id of retired.keys()) {
        if (!b.retiredGenerations.includes(id)) retired.delete(id);
      }
      for (const id of b.retiredGenerations) {
        if (!retired.has(id)) retired.set(id, true);
      }
    });
  }
  destroy() {
    this.doc.destroy();
  }
}

// Only stored-room and storage-7 backup conversion use the legacy reading.
export function convertPages(doc: Y.Doc, pages: { id: string; name: string }[]) {
  doc.transact(() => {
    const board = doc.getMap("board"), pageMap = new Y.Map<Y.Map<unknown>>(), keys = rebalance(pages.map(p => p.id));
    for (const page of pages) pageMap.set(page.id, new Y.Map<unknown>([["name", page.name], ["order", keys.get(page.id)!]]));
    board.set("pageMap", pageMap); board.delete("pages");
  });
}
