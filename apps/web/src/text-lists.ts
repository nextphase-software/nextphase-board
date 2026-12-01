// SPDX-License-Identifier: Apache-2.0
import { listItem, type ListKind } from "nextphase-board-rules/list-lines.ts";
import { formatListPrefix, remap, remapCellMarks, type CellMark, type Flag, type Mark } from "nextphase-board-rules/marks.ts";
import type { Typeface, TypefaceState } from "nextphase-board-rules/typefaces.ts";

export type TextAction = Flag | ListKind | { typeface: Typeface | undefined };
export type SelectionFormats = Record<Flag, boolean> & { typeface: TypefaceState; list: boolean; hasText: boolean };
export type Range = { start: number; end: number };
export type Splice = Range & { text: string; prefixOffset?: number };
export type ListEdit = { splices: Splice[]; range: Range; fallback?: Omit<ListEdit, "fallback"> };
const length = (text: string) => [...text].length;
const prefix = (kind: ListKind, level: number, number = 1) =>
  "  ".repeat(level - 1) + (kind === "bullet" ? "• " : number + ". ");
const replace = (text: string, { start, end, text: inserted }: Splice) => {
  const points = [...text];
  return points.slice(0, start).join("") + inserted + points.slice(end).join("");
};

function lines(text: string) {
  let start = 0;
  return text.split("\n").map((text, index) => {
    const end = start + length(text);
    const line = { text, index, start, end, item: listItem(text), blank: /^ *$/.test(text) };
    start = end + 1;
    return line;
  });
}
type Line = ReturnType<typeof lines>[number];

function touched(rows: Line[], range?: Range) {
  return range ? rows.filter(line => range.start <= line.end &&
    (range.start === range.end ? line.start <= range.start : line.start < range.end)) : rows;
}

function affected(text: string, range?: Range) {
  const rows = touched(lines(text), range);
  return rows.length === 1 ? rows : rows.filter(row => !row.blank);
}

export function listPressed(targets: readonly { text: string; range?: Range }[], kind?: ListKind) {
  const rows = targets.flatMap(({ text, range }) => affected(text, range)).filter(row => !row.blank);
  return rows.length > 0 && rows.every(row => row.item && (!kind || row.item.kind === kind));
}

export const hasList = (text: string) => text.split("\n").some(line => listItem(line) !== null);

function mapOffset(offset: number, splice: Splice) {
  if (offset < splice.start) return offset;
  if (offset <= splice.end) return splice.start + length(splice.text);
  return offset + length(splice.text) - (splice.end - splice.start);
}

function stages(text: string, splices: Splice[], range: Range) {
  for (const splice of splices) {
    text = replace(text, splice);
    range = { start: mapOffset(range.start, splice), end: mapOffset(range.end, splice) };
  }
  return { text, range };
}

function numberedRuns(rows: Line[]) {
  const runs: Line[][] = [];
  const open: (Line[] | undefined)[] = [];
  for (const row of rows) {
    const { item } = row;
    if (!item) { open.length = 0; continue; }
    open.length = item.level + 1;
    if (item.number === undefined) { open[item.level] = undefined; continue; }
    let run = open[item.level];
    if (!run) { run = []; runs.push(run); open[item.level] = run; }
    run.push(row);
  }
  return runs;
}

function numbering(rows: Line[], changed: ReadonlySet<number>, reset: ReadonlySet<number> = new Set()): Splice[] {
  const splices: Splice[] = [];
  for (const run of numberedRuns(rows)) {
    const first = run[0];
    if (!run.some(row => changed.has(row.index))) continue;
    const firstNumber = reset.has(first.index) ? 1 : first.item!.number!;
    for (const [index, row] of run.entries()) {
      const number = Math.min(999, firstNumber + index);
      if (row.item!.number === number) continue;
      const start = row.start + (row.item!.level - 1) * 2;
      splices.push({ start, end: start + String(row.item!.number).length, text: String(number) });
    }
  }
  return splices.sort((a, b) => b.start - a.start);
}

function finish(text: string, splices: Splice[], range: Range, changed: ReadonlySet<number>,
  reset?: ReadonlySet<number>, caret?: number): ListEdit {
  const initial = stages(text, splices, range);
  const extra = numbering(lines(initial.text), changed, reset);
  const selection = caret === undefined ? initial.range : { start: caret, end: caret };
  return { splices: [...splices, ...extra], range: stages(initial.text, extra, selection).range,
    ...(extra.length && splices.length ? { fallback: { splices, range: selection } } : {}) };
}

export function listAlternatives(edit: ListEdit) {
  return edit.fallback ? [edit, edit.fallback] : [edit];
}

export function toggleList(text: string, kind: ListKind, range?: Range, remove = listPressed([{ text, range }], kind)): ListEdit {
  const rows = affected(text, range);
  const changed = new Set(rows.map(row => row.index));
  const reset = new Set<number>();
  const splices: Splice[] = [];
  for (const row of rows) {
    const old = row.item;
    const next = remove ? "" : prefix(kind, old?.level ?? 1, old?.number);
    const previous = old?.prefix ?? (row.blank ? row.text : "");
    if (next === previous) continue;
    if (kind === "number" && !remove && old?.kind !== "number") reset.add(row.index);
    splices.push({ start: row.start, end: row.start + length(previous), text: next,
      ...(remove ? {} : { prefixOffset: 0 }) });
  }
  const all = lines(text);
  if (splices.length) for (const row of rows) {
    // Removing a prefix can leave the old run on either side of the edit.
    if (!row.item?.number || (!remove && kind === "number")) continue;
    for (const oldRun of numberedRuns(all)) {
      if (!oldRun.includes(all[row.index])) continue;
      for (const member of oldRun) changed.add(member.index);
    }
  }
  return finish(text, splices.reverse(), range ?? { start: 0, end: 0 }, changed, reset);
}

type ListKey = { key: string; code: string; shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean };
export function listShortcut(key: ListKey, mac: boolean): ListKind | null {
  return key.shiftKey && !key.altKey && (mac ? key.metaKey && !key.ctrlKey : key.ctrlKey && !key.metaKey)
    ? key.code === "Digit8" ? "bullet" : key.code === "Digit7" ? "number" : null : null;
}

export function listKey(text: string, range: Range, key: ListKey, cell = false): ListEdit | null {
  if (key.altKey || key.ctrlKey || key.metaKey) return null;
  const rows = lines(text), selected = touched(rows, range), row = selected[0];
  if (!row) return null;
  const { item } = row;
  const { start, end } = range;
  const collapsed = start === end;
  if (key.key === " " && collapsed && start === row.end && /^(?:  ){0,4}[-*]$/.test(row.text))
    return finish(text, [{ start: start - 1, end, text: "• " }], range, new Set([row.index]));
  if (key.key === "Tab" && !cell && selected.every(line => line.item)) {
    const reset = new Set<number>();
    const splices = selected.flatMap(line => {
      const item = line.item!;
      const level = Math.min(5, Math.max(1, item.level + (key.shiftKey ? -1 : 1)));
      if (level === item.level) return [];
      if (item.number !== undefined) reset.add(line.index);
      return [{ start: line.start, end: line.start + item.prefix.length, text: prefix(item.kind, level, item.number), prefixOffset: 0 }];
    });
    if (!splices.length) return { splices, range };
    const changed = new Set(selected.map(line => line.index));
    for (const run of numberedRuns(rows)) if (run.some(line => reset.has(line.index)))
      for (const line of run) changed.add(line.index);
    return finish(text, splices.reverse(), range, changed, reset);
  }
  if (!item) return null;
  const prefixEnd = row.start + item.prefix.length;
  const changed = new Set([row.index]);
  const reset = new Set<number>();
  if (key.key === "Backspace" && collapsed && start === prefixEnd) {
    for (const run of numberedRuns(rows)) if (run.includes(row)) for (const line of run) changed.add(line.index);
    return finish(text, [{ start: row.start, end: prefixEnd, text: "" }], range, changed);
  }
  if (key.key !== "Enter" || key.shiftKey) return null;
  if (row.end === prefixEnd) {
    for (const run of numberedRuns(rows)) if (run.includes(row)) for (const line of run) changed.add(line.index);
    if (item.level > 1) reset.add(row.index);
    return finish(text, [{ start: row.start, end: prefixEnd,
      text: item.level === 1 ? "" : prefix(item.kind, item.level - 1, item.number) }], range, changed, reset);
  }
  if (start <= prefixEnd) {
    const insertion = prefix(item.kind, item.level, item.number) + "\n";
    reset.add(row.index);
    changed.add(row.index + 1);
    return finish(text, [{ start: row.start, end: row.start, text: insertion }], range, changed, reset,
      prefixEnd + insertion.length);
  }
  const insertion = "\n" + prefix(item.kind, item.level, item.number === undefined ? undefined : Math.min(999, item.number + 1));
  reset.add(row.index + 1);
  changed.add(row.index + 1);
  return finish(text, [{ start, end, text: insertion, prefixOffset: 1 }], range, changed, reset, start + insertion.length);
}

export function numberInput(before: string, after: string, range: Range, inputType = ""): ListEdit {
  if (inputType.startsWith("history") || !hasList(before) && !hasList(after)) return { splices: [], range };
  const old = lines(before), next = lines(after);
  let head = 0, tail = 0;
  while (head < old.length && head < next.length && old[head].text === next[head].text) head++;
  while (tail < old.length - head && tail < next.length - head &&
    old[old.length - 1 - tail].text === next[next.length - 1 - tail].text) tail++;
  const oldChanged = old.slice(head, old.length - tail), newChanged = next.slice(head, next.length - tail);
  if (!/^(delete|insertFrom|insertComposition)/.test(inputType) && old.length === next.length &&
    oldChanged.every((row, i) => row.item?.prefix === newChanged[i]?.item?.prefix))
    return { splices: [], range };
  const changed = new Set(newChanged.map(row => row.index));
  if (oldChanged.some(row => row.item?.number !== undefined)) {
    for (const run of numberedRuns(old)) {
      if (!run.some(row => row.index >= head && row.index < old.length - tail)) continue;
      for (const row of run) {
        if (row.index < head) changed.add(row.index);
        else if (row.index >= old.length - tail) changed.add(row.index + next.length - old.length);
      }
    }
  }
  return finish(after, [], range, changed);
}

export function applySplices(text: string, marks: readonly Mark[], splices: readonly Splice[], cell?: false): { text: string; marks: Mark[] };
export function applySplices(text: string, marks: readonly CellMark[], splices: readonly Splice[], cell: true): { text: string; marks: CellMark[] };
export function applySplices(text: string, marks: readonly Mark[], splices: readonly Splice[], cell = false) {
  let current = [...marks];
  for (const splice of splices) {
    const next = replace(text, splice);
    current = cell ? remapCellMarks(current, text, next, splice) : remap(current, text, next, splice, true);
    if (splice.prefixOffset !== undefined)
      current = formatListPrefix(current, next, splice.start + splice.prefixOffset, splice.start + length(splice.text));
    text = next;
  }
  return { text, marks: current };
}

export function itemMetrics(level: number, markerWidth: number, firstWidth: number, size: number, width: number,
  align: "left" | "center" | "right") {
  if (align !== "left") {
    const indent = markerWidth + 0.5 * size;
    return indent <= 0.6 * width && width - indent >= firstWidth ? { indent, markerX: 0 } : null;
  }
  for (let n = level; n >= 1; n--) {
    const base = 1.25 * (n - 1) * size;
    const indent = base + Math.max(1.25 * size, markerWidth + 0.4 * size);
    if (indent <= 0.6 * width && width - indent >= firstWidth)
      return { indent, markerX: base + Math.max(0.9 * size, markerWidth) - markerWidth };
  }
  return null;
}
