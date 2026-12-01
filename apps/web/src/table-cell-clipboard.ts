// SPDX-License-Identifier: Apache-2.0
import { tableCellCount, type BoardV20, type TableItem } from "nextphase-board-rules/document.ts";
import { cellMarkOf, validCellMarks } from "nextphase-board-rules/marks.ts";
import { cellAt, cellContent, cellIndex, cellKey, insertAxis, MAX_BOARD_CELLS, MAX_COLUMNS, MAX_ROWS, mergeOf, setCell,
  validCellText, type CellAddress, type CellContent } from "nextphase-board-rules/objects/registry.ts";
import { axisSelected, chosenIds, isRun, rangeSelection, selectionCells } from "./table-selection.ts";
import { TABLE_LEVEL, type TableSelection } from "./table.ts";
import { validateTableEdit } from "./table-format.ts";

export const CELL_MIME = "application/x-nextphase-board-table-cells+json";
export const CELL_PACKET_BYTES = 2_097_152;
export const CELL_COPY_REFUSED = "Could not copy cells. Try the keyboard shortcut.";
export const CELL_READ_REFUSED = "Could not read copied cells. Try the keyboard shortcut.";
export const CELL_PACKET_REFUSED = "Could not paste cells: copy cells from a Board table first.";
export const CELL_LIMIT_REFUSED = "Could not paste cells: the result exceeds a table or board limit.";
export const CELL_SELECTION_REFUSED = "Could not paste cells: the selection changed.";
type Position = CellContent & { r: number; c: number };
export type CellPacket = { version: 1; rows: number; columns: number; cells: Position[] };

const exact = (value: unknown, keys: string[]) => !!value && typeof value === "object" &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const encoder = new TextEncoder();
const fits = (text: string) => text.length <= CELL_PACKET_BYTES && encoder.encode(text).length <= CELL_PACKET_BYTES;

export function readCellPacket(raw: string): CellPacket | null {
  if (!fits(raw)) return null;
  let value: CellPacket;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!exact(value, ["version", "rows", "columns", "cells"]) || value.version !== 1 ||
      !Number.isInteger(value.rows) || value.rows < 1 || value.rows > MAX_ROWS ||
      !Number.isInteger(value.columns) || value.columns < 1 || value.columns > MAX_COLUMNS ||
      !Array.isArray(value.cells) || !value.cells.length || value.cells.length > value.rows * value.columns) return null;
  let position = -1, firstColumn = value.columns, lastColumn = -1;
  for (const cell of value.cells) {
    if (!exact(cell, ["r", "c", "text", "marks"]) ||
        !Number.isInteger(cell.r) || cell.r < 0 || cell.r >= value.rows ||
        !Number.isInteger(cell.c) || cell.c < 0 || cell.c >= value.columns ||
        !validCellText(cell.text) || !validCellMarks(cell.marks, [...cell.text].length)) return null;
    const index = cell.r * value.columns + cell.c;
    if (index <= position) return null;
    position = index;
    firstColumn = Math.min(firstColumn, cell.c);
    lastColumn = Math.max(lastColumn, cell.c);
  }
  if (value.cells[0].r !== 0 || value.cells.at(-1)!.r !== value.rows - 1 ||
      firstColumn !== 0 || lastColumn !== value.columns - 1) return null;
  return encodeCellPacket(value) === raw ? value : null;
}

export function encodeCellPacket(packet: CellPacket): string | null {
  const raw = JSON.stringify({ version: 1, rows: packet.rows, columns: packet.columns,
    cells: packet.cells.map(({ r, c, text, marks }) => ({ r, c, text, marks: marks.map(cellMarkOf) })) });
  return fits(raw) ? raw : null;
}

export function cellPacket(table: TableItem, selection: TableSelection): CellPacket | null {
  if (selection.kind === TABLE_LEVEL || selection.id !== table.id) return null;
  const positions = selectionCells(table, selection).map(at => ({ ...cellIndex(table, at), content: cellContent(table, at) }));
  if (!positions.length) return null;
  const top = Math.min(...positions.map(at => at.row)), left = Math.min(...positions.map(at => at.column));
  return { version: 1, rows: Math.max(...positions.map(at => at.row)) - top + 1,
    columns: Math.max(...positions.map(at => at.column)) - left + 1,
    cells: positions.map(({ row, column, content }) => ({ r: row - top, c: column - left, ...content })) };
}

export function cellPacketGrid(packet: CellPacket): string[][] {
  const grid = Array.from({ length: packet.rows }, () => Array<string>(packet.columns).fill(""));
  for (const { r, c, text } of packet.cells) grid[r][c] = text;
  return grid;
}

function madeSelection(table: TableItem, addresses: CellAddress[]): TableSelection {
  const first = addresses[0], last = addresses.at(-1)!;
  if (addresses.length === 1) return { kind: "cell", id: table.id, ...first };
  const rectangle = rangeSelection(table, table.id, first, last);
  if (JSON.stringify(selectionCells(table, rectangle)) === JSON.stringify(addresses)) return rectangle;
  return { kind: "cells", id: table.id, cells: addresses };
}

export function pasteCells(board: BoardV20, table: TableItem, selection: TableSelection, packet: CellPacket,
    { localDraft = false, newId = () => crypto.randomUUID() }: { localDraft?: boolean; newId?: () => string } = {}):
  { reason: string } | { board: BoardV20; table: TableItem; addresses: CellAddress[]; selection: TableSelection } | null {
  const cells = selectionCells(table, selection);
  if (selection.id !== table.id || selection.kind === TABLE_LEVEL || !cells.length) return { reason: CELL_SELECTION_REFUSED };
  if (selection.kind === "cells" && madeSelection(table, cells).kind === "cells" ||
      axisSelected(selection, "row") && !isRun(table, "row", chosenIds(table, selection, "row")) ||
      axisSelected(selection, "column") && !isRun(table, "column", chosenIds(table, selection, "column"))) {
    return { reason: "Could not paste cells: choose a cell or a contiguous selection." };
  }
  const indices = cells.map(cell => cellIndex(table, cell));
  const top = Math.min(...indices.map(at => at.row)), left = Math.min(...indices.map(at => at.column));
  for (const { r, c } of packet.cells) {
    const at = cellAt(table, top + r, left + c), merge = at && mergeOf(table, at);
    if (merge && cellKey(merge) !== cellKey(at!))
      return { reason: "Could not paste cells: the destination overlaps a merged cell." };
  }
  const rows = Math.max(table.rows.length, top + packet.rows), columns = Math.max(table.columns.length, left + packet.columns);
  if (rows > MAX_ROWS || columns > MAX_COLUMNS ||
      tableCellCount(board.objects) - table.rows.length * table.columns.length + rows * columns > MAX_BOARD_CELLS)
    return { reason: CELL_LIMIT_REFUSED };
  let next = table;
  for (let r = table.rows.length; r < rows; r++) next = insertAxis(next, "row", newId());
  for (let c = table.columns.length; c < columns; c++) next = insertAxis(next, "column", newId());
  if (next.rows.length !== rows || next.columns.length !== columns) return { reason: CELL_LIMIT_REFUSED };
  const addresses: CellAddress[] = [];
  for (const { r, c, text, marks } of packet.cells) {
    const at = cellAt(next, top + r, left + c)!;
    addresses.push(at);
    next = setCell(next, at, text, marks);
  }
  if (next === table) return null;
  const candidate = { ...board, objects: board.objects.map(o => o.id === table.id ? next : o) };
  try { validateTableEdit(candidate, localDraft); } catch { return { reason: CELL_LIMIT_REFUSED }; }
  return { board: candidate, table: next, addresses, selection: madeSelection(next, addresses) };
}
