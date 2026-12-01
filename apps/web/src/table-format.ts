// SPDX-License-Identifier: Apache-2.0
import { canonical, validText, type BoardV20, type TableItem } from "nextphase-board-rules/document.ts";
import { graphemeRange, segments, setCellMark, type CellMark } from "nextphase-board-rules/marks.ts";
import { cellContent, cellKey, cellStyle, cellStyleValues, compareCells, setCell,
  type CellAddress, type CellContent, type CellStyleValues } from "nextphase-board-rules/objects/registry.ts";
import { colorEntry, textUnits, type Style } from "nextphase-board-rules/styles.ts";
import { selectionCells } from "./table-selection.ts";
import { layoutRuns, lineOffset, lineSources, linkSpans, type RunStyle } from "./text-runs.ts";
import { TABLE_LEVEL, type TableDraft, type TableSelection } from "./table.ts";
import type { ListKind } from "nextphase-board-rules/list-lines.ts";
import type { Typeface, TypefaceState } from "nextphase-board-rules/typefaces.ts";
import { applySplices, listAlternatives, listPressed, toggleList } from "./text-lists.ts";
import { fieldTypeface } from "./typeface-fonts.ts";

export const cellInk = "#28272c";
export const cellFill = (color?: Style["color"]) => color ? colorEntry(color).fill : "#ffffff";
export const cellColor = (color?: Style["color"]) => color ? colorEntry(color).text : cellInk;
export type TableFormatAction = { kind: "fill"; value: CellStyleValues["fill"] } |
  { kind: "size"; value: Style["textSize"] } | { kind: "align"; value: CellStyleValues["align"] } |
  { kind: "color"; value: CellMark["color"] } | { kind: "bold" | "strike" } |
  { kind: "typeface"; value: Typeface | undefined } | { kind: "list"; value: ListKind };
type Range = { start: number; end: number };

export function validateTableEdit(board: BoardV20, localDraft = false) {
  // Like the CSV preflight, give an unsavable local name a validation-only title.
  canonical(localDraft && !validText(board.title, 120, true) ? { ...board, title: "x" } : board);
}

const common = <T>(values: T[]): T | "mixed" => values.every(value => value === values[0]) ? values[0] : "mixed";
export function effectiveCellStyle(t: TableItem, at: CellAddress, changes?: Partial<TableDraft["style"]>) {
  const style = { ...cellStyle(t, at), ...changes };
  return { fill: style.fill, size: style.size ?? t.textSize, align: style.align ?? "left" as const };
}
export function cellRange(text: string, range?: Range): Range {
  const end = [...text].length;
  if (!range || range.start === range.end) return { start: 0, end };
  return graphemeRange(text, Math.min(end, range.start), Math.min(end, range.end));
}
function selectedRuns(content: CellContent, range?: Range) {
  const { start, end } = cellRange(content.text, range);
  if (start === end) return [];
  return segments([...content.text].slice(start, end).join(""), content.marks.flatMap(mark =>
    mark.start >= end || mark.end <= start ? [] : [{ ...mark, start: Math.max(mark.start, start) - start, end: Math.min(mark.end, end) - start }]));
}
export function tableFormatState(t: TableItem, selection: TableSelection, draft?: TableDraft, range?: Range) {
  const cells = draft ? [draft.cell] : selectionCells(t, selection);
  const styles = cells.map(c => effectiveCellStyle(t, c, draft?.style));
  const runs = draft ? selectedRuns(draft, range) : cells.flatMap(c => selectedRuns(cellContent(t, c)));
  const targets = draft ? [{ text: draft.text, range }] : cells.map(c => cellContent(t, c));
  return { fill: common(styles.map(s => s.fill)), size: common(styles.map(s => s.size)) ?? t.textSize,
    align: common(styles.map(s => s.align)) ?? "left", bold: common(runs.map(run => !!run.bold)) ?? false,
    strike: common(runs.map(run => !!run.strike)) ?? false, color: common(runs.map(run => run.color)),
    typeface: common<TypefaceState>(runs.map(run => run.typeface ?? "simple")) ?? "simple",
    list: listPressed(targets), hasText: targets.some(target => target.text.length > 0) };
}
export type TableFormatState = ReturnType<typeof tableFormatState>;

export function setTableCellStyle(t: TableItem, address: CellAddress, style: CellStyleValues): TableItem {
  const value = cellStyleValues(style), key = cellKey(address), before = cellStyle(t, address);
  if (JSON.stringify(value) === JSON.stringify(before ? cellStyleValues(before) : {})) return t;
  const styles = t.cellStyles.filter(s => cellKey(s) !== key);
  if (Object.keys(value).length) styles.push({ row: address.row, column: address.column, ...value });
  return { ...t, cellStyles: styles.sort(compareCells(t)) };
}
export function formatTable(t: TableItem, selection: TableSelection, action: TableFormatAction,
  acceptList: (table: TableItem) => boolean = () => true): TableItem {
  if (action.kind === "color") return t;
  if (action.kind === "size" && selection.kind === TABLE_LEVEL) {
    if (t.textSize === action.value && t.cellStyles.every(s => s.size === undefined)) return t;
    return { ...t, textSize: action.value,
      cellStyles: t.cellStyles.flatMap(({ size: _size, fill, align, row, column }) => fill || align
        ? [{ row, column, ...cellStyleValues({ fill, align }) }] : []) };
  }
  const cells = selectionCells(t, selection);
  if (action.kind === "list") {
    const remove = listPressed(cells.map(at => cellContent(t, at)), action.value);
    return [...cells].sort(compareCells(t)).reduce((table, at) => {
      const { text, marks } = cellContent(table, at);
      if (!text) return table;
      const edit = toggleList(text, action.value, undefined, remove);
      for (const change of listAlternatives(edit)) {
        const next = applySplices(text, marks, change.splices, true);
        if ([...next.text].length > 1000) continue;
        const candidate = setCell(table, at, next.text, next.marks);
        if (candidate !== table && acceptList(candidate)) return candidate;
      }
      return table;
    }, t);
  }
  if (action.kind === "typeface") return cells.reduce((table, at) => {
    const { text, marks } = cellContent(table, at);
    return text ? setCell(table, at, text, setCellMark(marks, text, 0, [...text].length, "typeface", action.value)) : table;
  }, t);
  if ("value" in action) return cells.reduce((table, at) =>
    setTableCellStyle(table, at, { ...cellStyle(table, at), [action.kind]: action.value }), t);
  const value = tableFormatState(t, selection)[action.kind] === true ? undefined : true;
  return cells.reduce((table, at) => {
    const { text, marks } = cellContent(table, at);
    return text ? setCell(table, at, text, setCellMark(marks, text, 0, [...text].length, action.kind, value)) : table;
  }, t);
}
export function formatCellDraft(t: TableItem, draft: TableDraft, action: TableFormatAction, range?: Range): TableDraft {
  if (action.kind === "fill") return draft;
  if (action.kind === "size" || action.kind === "align") {
    const style = { ...cellStyle(t, draft.cell), ...draft.style };
    return style[action.kind] === action.value ? draft : { ...draft, style: { ...draft.style, [action.kind]: action.value } };
  }
  if (action.kind === "list") {
    if (!draft.text) return draft;
    return draftLists(draft, action.value, range)[0]?.draft ?? draft;
  }
  const { start, end } = cellRange(draft.text, range);
  if (end <= start) return draft;
  const value = action.kind === "color" || action.kind === "typeface" ? action.value
    : tableFormatState(t, draft.cell, draft, range)[action.kind] === true ? undefined : true;
  const marks = setCellMark(draft.marks, draft.text, start, end, action.kind, value);
  return JSON.stringify(marks) === JSON.stringify(draft.marks) ? draft : { ...draft, marks };
}
export function draftLists(draft: TableDraft, kind: ListKind, range?: Range) {
  return listAlternatives(toggleList(draft.text, kind, range)).flatMap(change => {
    const content = applySplices(draft.text, draft.marks, change.splices, true);
    return content.text !== draft.text && [...content.text].length <= 1000
      ? [{ draft: { ...draft, ...content }, range: change.range }] : [];
  });
}
export type MeasureCellRun = (text: string, style: RunStyle, size: number) => number;
export function layoutCellText(content: CellContent, style: ReturnType<typeof effectiveCellStyle>, width: number, measure: MeasureCellRun,
  editing = false) {
  const size = textUnits(style.size);
  const measureRun = (value: string, attributes: RunStyle) => measure(value, attributes, size);
  const lines = layoutRuns(content.text, content.marks, width, measureRun, true, editing
    ? { size, align: style.align, face: fieldTypeface(content.text, content.marks) }
    : { size, align: style.align, lists: true });
  const sources = lineSources(content.text, lines.map(line => line.pieces.map(piece => piece.text).join("")));
  const links = linkSpans(content.text, content.marks, lines, sources, measureRun).map(span => ({
    ...span, x: span.x + lineOffset(style.align, width, span.lineWidth),
  }));
  return { lines, links, size, align: style.align };
}
