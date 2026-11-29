// SPDX-License-Identifier: Apache-2.0
import { useMemo, type RefObject } from "react";
import Konva from "konva";
import type { BoardV14 as Board, ItemV14 as Item, TableItem } from "nextphase-board-rules/document.ts";
import { allowedHeight, displayHeight, neededHeight, TEXT_INSET, TEXT_LAYOUT, type ResolvedItem } from "../geometry";
import { isLink, isTape, isTable, objectType, textBox, hasText, usesShapePaint, shapeTextLayout, fitHeight, canGrow, hasRectangle, hasEnds, voteTextAnchor, isMindNode } from "nextphase-board-rules/objects/registry.ts";
import { hiddenIds, nodeBox, nodeLines } from "../mind-map";
import { groupNumbers, wholeGroups } from "../group";
import { cornerPoint, type Corner } from "../resize";
import { boundingBox } from "../selection";
import { textUnits } from "nextphase-board-rules/styles.ts";
import { remap } from "nextphase-board-rules/marks.ts";
import { layoutRuns, type RunStyle, type RunLine, lineOffset, lineSources, linkSpans, type LinkSpan } from "../text-runs";
import type { Drag } from "../gesture";

import { connectorLayout, labelEditorBox, type ConnectorLayout } from "../connectors";

import { growTable, TABLE_LEVEL, layoutTable, type MeasureCell, type TableLayout, type TableSelection } from "../table";
import type { TableDraft } from "../table";

const CORNERS: Corner[] = ["nw", "ne", "sw", "se"];

type Input = {
  tableDraft: TableDraft | null;
  tableSelection?: TableSelection;
  board: Board;
  objects?: Board["objects"];
  selected: Set<string>;
  selectedId: string;
  item: Item | undefined;
  text: string;
  inline: boolean;
  textEditing: boolean;
  invalidObjectText: boolean;
  tool: string;
  readOnly: boolean;
  composing: boolean;
  busy: boolean;
  drag: RefObject<Drag | null>;
};

const measurements = new Map<string, Konva.Text>();
function measure(text: string, style: RunStyle, fontSize: number): number {
  const fontStyle = style.italic ? style.bold ? "italic bold" : "italic" : style.bold ? "bold" : "normal";
  const key = fontStyle + ":" + fontSize;
  let measurement = measurements.get(key);
  if (!measurement) {
    measurement = new Konva.Text({ ...TEXT_LAYOUT, fontStyle, fontSize });
    measurements.set(key, measurement);
  }
  return measurement.measureSize(text).width;
}
// Konva text measurement in the node look: a root is bold.
const measureText = (text: string, bold: boolean, size: number) => measure(text, bold ? { bold: true } : {}, size);
function measureNode(text: string, root: boolean) { return nodeBox(text, root, measureText); }
function runLines(object: Item, text = object.text ?? "") {
  if (!hasRectangle(object) || !hasText(object)) return null;
  const marks = text === object.text ? object.marks : remap(object.marks, object.text, text);
  return marks.some(mark => mark.bold || mark.italic || mark.strike) || usesShapePaint(object) ? layoutRuns(text, marks, textBox(object).width,
    (value, style) => measure(value, style, textUnits(object.textSize))) : null;
}
function lineCount(object: Item, text = object.text ?? ""): number {
  if (!hasText(object)) return 0;
  if (!hasRectangle(object)) return text.split(/\r\n|[\r\n]/).length;
  const runs = runLines(object, text);
  if (runs) return Math.max(1, runs.length);
  // Auto height is essential here: a fixed height would count only visible lines.
  const measurement = new Konva.Text({
    ...TEXT_LAYOUT,
    fontSize: textUnits(object.textSize),
    width: textBox(object).width,
    text,
  });
  const lines = Math.max(1, measurement.textArr.length);
  measurement.destroy();
  return lines;
}

const measureCell: MeasureCell = Object.assign((text: string, width: number, fontSize: number) => {
  const measurement = new Konva.Text({ ...TEXT_LAYOUT, fontSize, width, text });
  const lines = Math.max(1, measurement.textArr.length);
  measurement.destroy();
  return lines;
}, { run: measure });

const lineTexts = (lines: RunLine[]) => lines.map(line => line.pieces.map(piece => piece.text).join(""));

export function useObjectLayouts({
  tableDraft, tableSelection, board, objects = board.objects, selected, selectedId, item, text, inline, textEditing, invalidObjectText, tool, readOnly, composing, busy, drag,
}: Input) {
  const objectLayouts = useMemo(() => {
    const layouts = new Map(board.objects.filter(hasRectangle).map((o): [string, { height: number; runs: RunLine[] | null; links: LinkSpan[]; limited: boolean; fadeStart: number; fadeEnd: number; fits?: boolean; fitHeight?: number; connector?: ConnectorLayout; table?: TableLayout }] => {
    if (isTable(o)) {
      const table = layoutTable(o, measureCell, tableDraft?.cell.id === o.id ? tableDraft : undefined);
      return [o.id, { height: table.box.height, table, runs: null, links: [], limited: false, fadeStart: 0, fadeEnd: 0 }];
    }
    if (isMindNode(o)) return [o.id, { height: o.height, runs: nodeLines(inline && o.id === selectedId ? text : o.text, o.parent === null, measureText),
      links: [], limited: false, fadeStart: 0, fadeEnd: 0 }];
    if (!hasText(o) || !objectType(o.type).richText) return [o.id, { height: o.height, runs: null,
      links: [], limited: false, fadeStart: 0, fadeEnd: 0 }];
    // Uncommitted composition/invalid input may grow the editor's preview only.
    const fontSize = textUnits(o.textSize), width = textBox(o).width;
    const measureRun = (value: string, style: RunStyle) => measure(value, style, fontSize);
    const linked = o.marks.some(mark => mark.link);
    if (usesShapePaint(o)) {
      const layout = (width: number) => layoutRuns(o.text, o.marks, width, measureRun);
      const measured = shapeTextLayout(o, layout, measureRun);
      let links: LinkSpan[] = [];
      if (linked) {
        const full = lineTexts(layout(width)), shown = lineTexts(measured.lines);
        const sources = lineSources(o.text, full);
        const last = shown.length - 1;
        if (last >= 0 && sources[last] && !measured.fits) sources[last].length = Math.max(0, Array.from(shown[last]).length - 1);
        links = linkSpans(o.text, o.marks, measured.lines, sources, measureRun);
      }
      return [o.id, { height: o.height, runs: measured.lines, links, fits: measured.fits,
        fitHeight: measured.fits ? o.height : fitHeight(o, layout, measureRun),
        limited: !measured.fits, fadeStart: 0, fadeEnd: 0 }];
    }
    const lines = lineCount(o, inline && o.id === selectedId ? text : o.text);
    const height = displayHeight(o, lines, fontSize);
    const innerHeight = height - 2 * TEXT_INSET;
    const lineHeight = fontSize * TEXT_LAYOUT.lineHeight;
    const visibleLines = Math.floor(innerHeight / lineHeight);
    const runs = runLines(o);
    let links: LinkSpan[] = [];
    if (linked) {
      let drawn = runs;
      if (!drawn) {
        const measurement = new Konva.Text({ ...TEXT_LAYOUT, fontSize, width, text: o.text, align: o.align });
        drawn = measurement.textArr.map(({text, width}) => ({ width, pieces: [{ text, style: {}, x: 0, width }] }));
        measurement.destroy();
      }
      links = linkSpans(o.text, o.marks, drawn, lineSources(o.text, lineTexts(drawn)), measureRun);
    }
    return [o.id, {
      height,
      runs,
      links,
      limited: neededHeight(lines, fontSize) > allowedHeight(o.y),
      fadeStart: Math.max(0, visibleLines - 1) * lineHeight,
      fadeEnd: Math.max(1, Math.min(innerHeight, Math.max(1, visibleLines) * lineHeight)),
    }];
    }));
    const rectangles = new Map(board.objects.filter(hasRectangle).map((o) => [o.id, { ...o, displayHeight: layouts.get(o.id)!.height }]));
    for (const o of board.objects.filter(hasEnds)) {
      const connector = connectorLayout(o, rectangles, (value) => measure(value, {}, 18));
      layouts.set(o.id, { height: connector.bounds.height, connector, runs: null, links: [], limited: false, fadeStart: 0, fadeEnd: 0 });
    }
    return layouts;
  }, [board.objects, inline, selectedId, text, tableDraft]);
  // Hidden mind nodes are not drawn, hit, selected or listed.
  const hidden = hiddenIds(board.objects);
  const allDisplayedObjects: ResolvedItem[] = board.objects.filter((o) => !hidden.has(o.id)).map((o) => {
    const layout = objectLayouts.get(o.id)!;
    let firstLine: {right:number;centerY:number}|undefined;
    if(voteTextAnchor(o)&&hasText(o)&&hasRectangle(o)&&(inline&&o.id===selectedId?text:o.text).length) {
      const box=textBox(o),fontSize=textUnits(o.textSize),lineHeight=fontSize*TEXT_LAYOUT.lineHeight;
      const displayedText=inline&&o.id===selectedId?text:o.text;
      let width=runLines(o,displayedText)?.[0]?.width;
      if(width===undefined){const measurement=new Konva.Text({...TEXT_LAYOUT,fontSize,width:box.width,text:displayedText,align:o.align});width=measurement.textArr[0]?.width; measurement.destroy();}
      if(width!==undefined)firstLine={right:box.x+lineOffset(o.align,box.width,width)+width,centerY:box.y+lineHeight/2};
    }
    return { ...o, ...(layout.table ? { tableLayout: layout.table, tableSelection: tableSelection?.id === o.id ? tableSelection : undefined } : {}), firstLine, ...(layout.connector?.bounds ?? {}), connectorLayout: layout.connector, displayHeight: layout.height } as ResolvedItem;
  });
  const visible = new Set(objects.map(o => o.id));
  const displayedObjects = allDisplayedObjects.filter(o => visible.has(o.id));
  const resolvedItem = displayedObjects.find((o) => o.id === selectedId);
  const editorBox = resolvedItem && hasEnds(resolvedItem) ? labelEditorBox(resolvedItem.connectorLayout!.labelPoint, text) : undefined;
  const rectanglesSelected = displayedObjects.filter((o) => selected.has(o.id) && hasRectangle(o));
  const bounds = boundingBox(rectanglesSelected.length ? rectanglesSelected : displayedObjects.filter((o) => selected.has(o.id)));
  const selectedGroups = wholeGroups(displayedObjects, selected);
  const numbers = groupNumbers(objects);
  const handlesVisible = (!tableSelection || tableSelection.kind === TABLE_LEVEL) && rectanglesSelected.length > 0 && !rectanglesSelected.some(isMindNode) && !rectanglesSelected.some(isTape) && !rectanglesSelected.some(isLink) && !!bounds && tool === "Select" && !readOnly && (!inline || !!item && !objectType(item.type).richText) && !composing &&
    (!busy || !!drag.current?.corner);
  const handlePoints = bounds ? CORNERS.map((corner) => ({
    corner, ...cornerPoint(corner, bounds),
  })) : [];
  const itemLayout = item ? objectLayouts.get(item.id) : undefined;
  const growHeight = itemLayout?.fitHeight ?? 0;
  const growAvailable = !!item && canGrow(selected.size === 1, usesShapePaint(item),
    itemLayout?.fits ?? true, hasRectangle(item) ? item.height : 0, growHeight,
    readOnly || composing || busy || inline || textEditing || invalidObjectText ? "Unavailable while editing" : "");
  const itemHeight = item ? objectLayouts.get(item.id)!.height : 0;
  return {
    resolvedTable: resolvedItem && isTable(resolvedItem) ? resolvedItem : undefined, tableMeasure: measureCell, growTableRows: (table: TableItem) => growTable(table, measureCell), editorBox, resolvedItem, growHeight, growAvailable, lineCount, objectLayouts, displayedObjects, allDisplayedObjects, bounds, selectedGroups, numbers,
    handlesVisible, handlePoints, itemHeight, measureNode,
  };
}
