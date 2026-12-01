// SPDX-License-Identifier: Apache-2.0
import { useRef, useState, type ClipboardEvent, type Dispatch, type DragEvent, type RefObject, type SetStateAction } from "react";
import { flushSync } from "react-dom";
import { count, tableCellCount, type Board as SavedBoard, type BoardV14 as Board, type ItemV14 as Item } from "nextphase-board-rules/document.ts";
import { catalog } from "../activities/catalog";
import { activityPreview, insertActivity, readActivity, type Activity, type Preview } from "../activities";
import { codePointOffset, formatted, setTypeface, toggle } from "nextphase-board-rules/marks.ts";
import { applySplices, listAlternatives, listPressed, toggleList, type Range, type TextAction } from "../text-lists";
import { toUnits } from "../text-links";
import { deleteObject, duplicate, record, redo, undo, type History } from "../history";
import { savedHeight, type ResolvedItem } from "../geometry";
import { textUnits, type Style } from "nextphase-board-rules/styles.ts";
import type { View } from "../view";
import { arrangePositions, arrangeReason, isOrderCommand, type ArrangeCommand } from "../arrange";
import { assignSection, commandObjectLabel, orderInBands, wrapReason, wrapSelection } from "../sections";
import { isTape, type TapePattern, type ConnectorStyle, type End, objectType, isMedia, isLink, isVideo, pictureOf, hasRectangle, hasText, isTable, insertAxis, deleteAxis, cellText, cellAt, cellIndex, cellStyle, setCell, hasPoints, isDrawingTool, type InkWeight, hasEnds, usesShapePaint, changeKind, changeFill, changeBorder, paintOf, paintAfterStep, isMindNode, type ShapeKeys, type ShapePaint } from "nextphase-board-rules/objects/registry.ts";
import { addChild, addSibling, collapse, descendants, hiddenIds, settle, withHiddenDescendants, MAP_WORDS, type MapCommand, type MeasureNode } from "../mind-map";
import { editingCommandReason } from "../commands";
import { groupObjects, groupReason, ungroupObjects } from "../group";
import { tabPictures, tabVideos } from "../image-assets.ts";
import { PASTE_NOT_LOADED } from "../images.ts";
import { buildPaste, buildSnapshot, clipboardReason, plainText, type ClipboardCommand, type Snapshot } from "../clipboard";

import { TIDY_WAIT } from "../tidy-up";
import { changeStrokeWeight, changeStrokeColor, changeOrdinaryColor } from "../strokes";
import { copiedSet, copiedSetReason, cascadeCount, connectReason, createConnector, changeConnectorStyle, reconnect } from "../connectors";

import type { HostedBoard } from "../team/hosted-board";

import type { TableItem } from "nextphase-board-rules/document.ts";
import type { TableOrderHint } from "nextphase-board-sync/document-adapter.ts";
import { anchorCell, boundTable, growTable, layoutTable, tableReason, TABLE_LEVEL, type MeasureCell, type TableAction, type TableEntry, type TableSelection } from "../table";
import { arrangeTable } from "../table-arrange";
import { chosenIds, keepSelection } from "../table-selection";
import { addTableData, gridCsv, gridTsv, isCanvasPasteTarget, isCsvFile, isSpreadsheetData, readCsvFile, readSpreadsheet, tableCsv, tableCsvName,
  type TableDataAnchor, type TableDataItem } from "../table-csv";
import { CELL_COPY_REFUSED, CELL_LIMIT_REFUSED, CELL_MIME, CELL_PACKET_BYTES, CELL_PACKET_REFUSED, CELL_READ_REFUSED, CELL_SELECTION_REFUSED,
  cellPacket, cellPacketGrid, encodeCellPacket, pasteCells, readCellPacket, type CellPacket } from "../table-cell-clipboard";
import { draftLists, formatCellDraft, formatTable, setTableCellStyle, tableFormatState, validateTableEdit, type TableFormatAction } from "../table-format";

type Input = {
  tableSelection?: TableSelection;
  tableEntry?: TableEntry;
  tableMeasure: MeasureCell;
  chooseTable: (selection: TableSelection, table: TableItem, announcement?: string) => void;
  growTableRows: (table: TableItem) => TableItem;
  pages?: import("../pages").PageNavigation;
  hosted?: HostedBoard;
  tool: string;
  connectorStyle: RefObject<ConnectorStyle>;
  shapeSession: { update: (paint: ShapePaint) => void };
  growHeight: number;
  growAvailable: boolean;
  model: RefObject<Board>;
  commit: (input: SavedBoard, recordObject?: boolean | "table-edit", orderIds?: readonly string[], opens?: string, movedPages?: readonly string[], tableHint?: TableOrderHint) => Board | undefined;
  historyRef: RefObject<History>;
  updateHistory: (next: History) => void;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  finishTextSession: () => void;
  setMessage: (value: string) => void;
  messageSequence: RefObject<number>;
  alive: RefObject<boolean>;
  select: (value: string | Iterable<string>) => void;
  selected: Set<string>;
  setInline: Dispatch<SetStateAction<boolean>>;
  scene: RefObject<HTMLDivElement | null>;
  editor: RefObject<HTMLTextAreaElement | null>;
  selector?: RefObject<HTMLSelectElement | null>;
  setPanel: Dispatch<SetStateAction<string>>;
  setTool: Dispatch<SetStateAction<string>>;
  view: View;
  setView: Dispatch<SetStateAction<View>>;
  displayedObjects: ResolvedItem[];
  commandReason: string;
  selectionReason: string;
  clipboardState: Parameters<typeof clipboardReason>[3];
  editingState: Parameters<typeof arrangeReason>[2];
  arrangementMembers: ResolvedItem[];
  lineCount: (object: Item, text?: string) => number;
  measureNode: MeasureNode;
};
const MAP_COMMANDS: readonly string[] = ["Add child", "Add child left", "Add child right", "Add sibling", "Collapse", "Expand"] satisfies MapCommand[];
type CopyRecord = { id: number; text: string; state: "pending" | "written" | "refused" };

export function useEditingCommands({
  tableSelection, tableEntry, tableMeasure, chooseTable, growTableRows, pages: navigation, tool, connectorStyle, shapeSession, growHeight, growAvailable, model, commit, historyRef, updateHistory, setDrafts, finishTextSession,
  setMessage, messageSequence, alive, select, selected, setInline, scene, view, setView,
  displayedObjects, commandReason, selectionReason, clipboardState, editingState,
  arrangementMembers, lineCount, measureNode, editor, selector, setPanel, setTool, hosted,
}: Input) {
  const pages = navigation ?? { id: model.current.boardId, openingReason: "", openPage: () => undefined, afterHistory: () => {} };
  const [objectClipboard, setObjectClipboard] = useState<Snapshot | null>(null);
  const [templatePreviews, setTemplatePreviews] = useState<Record<string, Preview>>({});
  const copyRecord = useRef<CopyRecord | null>(null);
  const cellCopy = useRef(0);
  const cellCommands = useRef({ target: cellTarget, apply: applyCells, export: exportSelection, pasteReason, selectionKey: "" });
  const activeSelection = JSON.stringify([model.current.boardId, pages.id, [...selected], tableSelection]);
  cellCommands.current = { target: cellTarget, apply: applyCells, export: exportSelection, pasteReason, selectionKey: activeSelection };
  const latest = useRef({ commandReason, view, page: pages.id, applyTableBatch });
  latest.current = { commandReason, view, page: pages.id, applyTableBatch };
  async function loadTemplates() {
    if (Object.keys(templatePreviews).length === catalog.length) return;
    const entries = await Promise.all(catalog.map(async (entry) => {
      try { return [entry.id, activityPreview((await readActivity(entry)).objects)] as const; }
      catch { return [entry.id, undefined] as const; }
    }));
    if (alive.current) setTemplatePreviews(Object.fromEntries(entries.filter((entry) => entry[1])) as Record<string, Preview>);
  }
  async function addActivity(entry: Activity) {
    if (latest.current.commandReason) { setMessage(latest.current.commandReason); return; }
    let activity;
    try { activity = await readActivity(entry); }
    catch (error) {
      if (alive.current) setMessage(`Could not add “${entry.name}”: ${error instanceof Error ? error.message : String(error)}.`);
      return;
    }
    if (!alive.current || latest.current.commandReason) return;
    try {
      const result = insertActivity(model.current, activity, latest.current.view, {
        w: scene.current!.clientWidth, h: scene.current!.clientHeight,
      }, latest.current.page);
      finishTextSession();
      commit(result.board, true);
      select(result.ids);
      setPanel("");
      setView(result.view);
      scene.current?.focus();
      setMessage(`Added “${entry.name}”: ${result.ids.length} objects.`);
    } catch (error) { setMessage(String(error)); }
  }
  function insertStored(name: string, activity: Board) {
    if (!alive.current) return;
    if (latest.current.commandReason) { hosted?.toast(latest.current.commandReason); return; }
    try {
      const result = insertActivity(model.current, activity, latest.current.view, {
        w: scene.current!.clientWidth, h: scene.current!.clientHeight,
      }, latest.current.page);
      finishTextSession(); commit(result.board, true); select(result.ids); setPanel(""); setView(result.view);
      scene.current?.focus(); hosted?.toast(`Added “${name}”: ${result.ids.length} objects.`);
    } catch (error) { hosted?.toast(String(error)); }
  }
  const templateCommands = { addActivity, insertStored, commandReason, selected: selected.size > 0, objectCount: model.current.objects.length,
    closeTemplates: () => setPanel(""),
    snapshot: () => ({ title: model.current.title, selected: selected.size > 0,
      snapshot: buildSnapshot(model.current, selected.size ? selected : new Set(model.current.objects.map(o => o.id)), displayedObjects, measureNode) }) };
  function writePlainText(snapshot: Snapshot, copiedMessage: string) {
    const sequence = messageSequence.current;
    const text = plainText(snapshot), id = (copyRecord.current?.id ?? 0) + 1;
    copyRecord.current = { id, text, state: "pending" };
    const settleWrite = (state: CopyRecord["state"]) => {
      if (copyRecord.current?.id === id) copyRecord.current = { id, text, state };
    };
    const failed = () => {
      settleWrite("refused");
      if (alive.current && sequence === messageSequence.current) {
        setMessage(copiedMessage + " Text could not be placed on the system clipboard.");
      }
    };
    try {
      // Start in the command's event handler, while transient activation exists.
      if (!navigator.clipboard?.writeText) failed();
      else void navigator.clipboard.writeText(text).then(() => settleWrite("written"), failed);
    } catch { failed(); }
  }
  function dataExchangeReason(invalidObjectText = clipboardState.invalidObjectText) {
    return selectionReason === TIDY_WAIT ? TIDY_WAIT : editingCommandReason({
      ...clipboardState, invalidObjectText, readOnly: clipboardState.readOnly || hosted?.snapshot.role === "viewer" || hosted?.canEdit === false,
    });
  }
  const voting = () => !!hosted?.voting?.mode;
  const canAddTable = () => !dataExchangeReason() && !voting();
  const anchorAt = (point = { x: view.x, y: view.y }): TableDataAnchor => ({
    boardId: model.current.boardId, page: pages.id, point,
  });
  function applyTableBatch(anchor: TableDataAnchor, items: readonly TableDataItem[]) {
    const board = model.current;
    if (!alive.current || board.boardId !== anchor.boardId || pages.id !== anchor.page ||
        !board.pages.some(page => page.id === anchor.page) || !canAddTable()) return;
    const batch = addTableData(board, items, anchor, !!hosted, (table, centre) => {
      const grown = growTable(table, tableMeasure);
      const { width, height } = layoutTable(grown, tableMeasure).box;
      return boundTable({ ...grown, x: centre.x - width / 2, y: centre.y - height / 2 }, height);
    });
    if (batch.ids.length) {
      commit(batch.board, true);
      const saved = new Set(model.current.objects.map(o => o.id));
      if (batch.ids.every(id => saved.has(id))) {
        select(batch.ids);
        setTool("Select");
        setPanel("");
        scene.current?.focus();
        setMessage(batch.refusal ? batch.success + " " + batch.refusal : batch.success);
        return;
      }
    }
    if (batch.refusal) setMessage(batch.refusal);
  }
  async function readFileBatch(files: readonly File[], anchor: TableDataAnchor) {
    const items: TableDataItem[] = [];
    for (const file of files) items.push(await readCsvFile(file));
    latest.current.applyTableBatch(anchor, items);
  }
  function importFiles(files: File[], anchor: TableDataAnchor) {
    const reason = dataExchangeReason();
    if (reason) { setMessage(reason); return; }
    return readFileBatch(files, anchor);
  }
  function chooseCsv() {
    if (!canAddTable()) return;
    const anchor = anchorAt();
    const field = document.createElement("input");
    field.type = "file"; field.multiple = true; field.accept = ".csv,text/csv"; field.hidden = true;
    const clean = () => field.remove();
    field.addEventListener("change", () => {
      const files = Array.from(field.files ?? []);
      clean();
      if (!files.length || !alive.current) return;
      setPanel("");
      void readFileBatch(files, anchor);
    }, { once: true });
    field.addEventListener("cancel", clean, { once: true });
    document.body.append(field);
    field.click();
  }
  const paste = (next: (event: ClipboardEvent<HTMLDivElement>) => void | Promise<void>) => (event: ClipboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || voting() || !isCanvasPasteTarget(event)) return next(event);
    const files = Array.from(event.clipboardData.files);
    if (files.length) {
      if (!files.some(isCsvFile)) return next(event);
      event.preventDefault();
      return importFiles(files, anchorAt());
    }
    if (!canAddTable()) return next(event);
    const text = event.clipboardData.getData("text/plain");
    if (ownCopy(text) || !isSpreadsheetData(text, event.clipboardData.getData("text/html"))) return next(event);
    event.preventDefault();
    applyTableBatch(anchorAt(), [readSpreadsheet(text)]);
  };
  const drop = (next: (event: DragEvent<HTMLDivElement>) => void | Promise<void>) => (event: DragEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || voting() || !(event.target instanceof Element) ||
        !event.currentTarget.contains(event.target) || event.target.closest("input,textarea,[contenteditable]:not([contenteditable=false])")) {
      return next(event);
    }
    const files = Array.from(event.dataTransfer.files);
    if (!files.some(isCsvFile)) return next(event);
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    return importFiles(files, anchorAt({
      x: view.x + (event.clientX - bounds.left - bounds.width / 2) / view.z,
      y: view.y + (event.clientY - bounds.top - bounds.height / 2) / view.z,
    }));
  };
  function exportAvailability() {
    const reason = dataExchangeReason(false);
    const object = selected.size === 1 ? model.current.objects.find(o => selected.has(o.id)) : undefined;
    return { reason, table: !reason && !voting() && object && isTable(object) ? object : undefined };
  }
  const exportState = exportAvailability();
  function downloadTable(csv: string) {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = tableCsvName(model.current.title);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    scene.current?.focus();
    return true;
  }
  const exportTable = Object.assign(() => {
    const { table } = exportAvailability();
    return !!table && downloadTable(tableCsv(table));
  }, { reason: exportState.reason, disabled: !exportState.table });
  function selectedTable() {
    const table = model.current.objects.find(o => o.id === tableSelection?.id && o.page === pages.id);
    return table && isTable(table) && selected.size === 1 && selected.has(table.id) ? table : undefined;
  }
  function cellTarget() {
    const table = selectedTable();
    if (tableEntry?.current.current || !table || !tableSelection || tableSelection.kind === TABLE_LEVEL) return;
    const board = model.current;
    return { table, selection: tableSelection, key: JSON.stringify([board.boardId, pages.id, table.id, table.generation,
      tableSelection, hosted?.snapshot.role]) };
  }
  function copyReason() {
    return voting() ? "Finish the current action first." : editingCommandReason({ ...clipboardState, readOnly: false });
  }
  function copyCells(event: ClipboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !isCanvasPasteTarget(event)) return;
    const target = cellTarget();
    if (!target || copyReason()) return;
    const packet = cellPacket(target.table, target.selection), raw = packet && encodeCellPacket(packet);
    if (!packet || raw === null) { setMessage(CELL_COPY_REFUSED); return; }
    try {
      const text = packet.cells.length === 1 ? packet.cells[0].text : gridTsv(cellPacketGrid(packet));
      event.clipboardData.setData("text/plain", text);
      event.clipboardData.setData(CELL_MIME, raw);
      event.preventDefault();
      cellCopy.current++;
    } catch { setMessage(CELL_COPY_REFUSED); }
  }
  function menuCopy() {
    const before = cellCopy.current;
    scene.current?.focus();
    try { document.execCommand("copy"); } catch { /* Platform clipboard was unavailable. */ }
    if (before === cellCopy.current) setMessage(CELL_COPY_REFUSED);
  }
  function pasteReason() {
    return dataExchangeReason() || (voting() ? "Finish the current action first." : "");
  }
  function applyCells(packet: CellPacket, key: string) {
    const target = cellCommands.current.target();
    if (!target || target.key !== key) { setMessage(CELL_SELECTION_REFUSED); return; }
    const reason = pasteReason();
    if (reason) { setMessage(reason); return; }
    const result = pasteCells(model.current, target.table, target.selection, packet, { localDraft: !hosted });
    if (!result) return;
    if ("reason" in result) { setMessage(result.reason); return; }
    if (hosted) {
      let accepted = result.selection, first = true;
      void hosted.pasteCells(board => {
        const before = board.objects.find(o => o.id === target.table.id);
        if (!before || !isTable(before) || before.generation !== target.table.generation) return "selection_changed";
        const plan = first && JSON.stringify(before) === JSON.stringify(target.table) ? result : pasteCells(board, before, target.selection, packet);
        first = false;
        if (!plan) return "paste_no_change";
        if ("reason" in plan) return plan.reason;
        accepted = plan.selection;
        return { before, after: plan.table, addresses: plan.addresses };
      }, pages.id, () => cellCommands.current.target()?.key === key)
        .then(reason => {
          if (reason === "paste_no_change") return;
          if (reason) {
            if (reason.startsWith("Could not paste cells:")) { setMessage(reason); return; }
            setMessage(["message_too_large", "document_too_large", "table_order_limit"].includes(reason) ? CELL_LIMIT_REFUSED
              : reason === "edit_pending" ? "Wait for this board to finish saving before pasting cells."
              : reason === "role_too_low" ? "Read-only: editing commands are unavailable."
              : reason === "selection_changed" ? CELL_SELECTION_REFUSED : "Could not paste cells: the destination changed.");
            return;
          }
          const latest = cellCommands.current.target();
          if (latest?.key === key) chooseTable(keepSelection(latest.table, accepted), latest.table);
        });
    } else {
      const saved = commit(result.board, true);
      if (saved) chooseTable(result.selection, result.table);
    }
  }
  const cellPaste = (next: (event: ClipboardEvent<HTMLDivElement>) => unknown) => (event: ClipboardEvent<HTMLDivElement>) => {
    if (event.defaultPrevented) return;
    if (!isCanvasPasteTarget(event)) return next(event);
    const target = cellTarget();
    if (!target || !Array.from(event.clipboardData.types).includes(CELL_MIME)) return next(event);
    event.preventDefault();
    const reason = pasteReason();
    if (reason) { setMessage(reason); return; }
    const packet = readCellPacket(event.clipboardData.getData(CELL_MIME));
    if (packet) applyCells(packet, target.key);
    else setMessage(CELL_PACKET_REFUSED);
  };
  async function menuPaste() {
    const target = cellTarget();
    if (!target) return;
    const reason = pasteReason();
    if (reason) { setMessage(reason); return; }
    let blob: Blob | undefined;
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find(type => type === CELL_MIME || type === "web " + CELL_MIME);
        if (type) { blob = await item.getType(type); break; }
      }
    } catch { /* Permission or platform transport may withhold the format. */ }
    if (!blob) { setMessage(CELL_READ_REFUSED); return; }
    let packet: CellPacket | null = null;
    try {
      if (blob.size <= CELL_PACKET_BYTES) packet = readCellPacket(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await blob.arrayBuffer()));
    } catch { /* An invalid Board packet is refused as a whole. */ }
    if (!packet) { setMessage(CELL_PACKET_REFUSED); return; }
    if (cellCommands.current.target()?.key !== target.key) { setMessage(CELL_SELECTION_REFUSED); return; }
    const currentReason = cellCommands.current.pasteReason();
    if (currentReason) { setMessage(currentReason); return; }
    scene.current?.focus();
    cellCommands.current.apply(packet, target.key);
  }
  function exportSelection(): "handled" | "blocked" | "fall-through" {
    if (tableEntry?.current.current) return "blocked";
    const target = cellTarget();
    if (!target) return "fall-through";
    const reason = dataExchangeReason(false);
    if (reason || voting()) { if (reason) setMessage(reason); return "blocked"; }
    const packet = cellPacket(target.table, target.selection);
    if (!packet) return "blocked";
    downloadTable(gridCsv(cellPacketGrid(packet)));
    return "handled";
  }
  const ownCopy = (text: string) => !!(objectClipboard && copyRecord.current &&
    (copyRecord.current.text === text || copyRecord.current.state === "refused"));
  const tableData = { ownCopy, paste, drop, exportTable, copyCells, cellPaste, exportSelection: () => cellCommands.current.export(), importButton: {
    shown: hosted?.snapshot.role !== "viewer", disabled: !canAddTable(), choose: chooseCsv,
  } };
  function clipboardCommand(name: ClipboardCommand, keyboard?: "canvas" | "descendant"): "native" | void {
    if (keyboard && name === "Copy" && cellTarget()) return "native";
    if (keyboard === "descendant") return;
    if (name === "Cut" && cellTarget()) return;
    if (selectionReason === TIDY_WAIT) { setMessage(selectionReason); return; }
    const reason = clipboardReason(name, selected, objectClipboard, clipboardState, model.current.objects);
    if (reason) { setMessage(reason); return; }
    try {
      if (name === "Paste") {
        if (objectClipboard!.objects.some(o => {
          const hash = pictureOf(o);
          return hash !== undefined && !tabPictures.has(hash) || !hosted && isVideo(o) && !tabVideos.has(o.asset);
        })) { setMessage(PASTE_NOT_LOADED); return; }
        const result = buildPaste(model.current, objectClipboard!, {
          centerX: view.x, centerY: view.y, zoom: view.z,
          width: scene.current!.clientWidth, height: scene.current!.clientHeight,
        }, undefined, pages.id, hosted ? null : tabVideos);
        const existing = new Set(model.current.objects.map((o) => o.id));
        const ids = result.board.objects.filter((o) => !existing.has(o.id)).map((o) => o.id);
        commit(result.board, true);
        select(ids);
        setObjectClipboard({ ...objectClipboard!, pasteCount: result.pasteCount });
        setMessage("Pasted " + ids.length + (ids.length === 1 ? " object." : " objects."));
      } else {
        const snapshot = buildSnapshot(model.current, selected, displayedObjects, measureNode)!;
        const copiedMessage = name === "Cut" ? command("Cut")
          : "Copied " + snapshot.objects.length + (snapshot.objects.length === 1 ? " object." : " objects.");
        // Delete can refuse (for example at the retired-generation limit).
        if (!copiedMessage) return;
        setObjectClipboard(snapshot);
        if (name === "Copy") setMessage(copiedMessage);
        writePlainText(snapshot, copiedMessage);
      }
    } catch (error) { setMessage(String(error)); }
  }
  // Adding, collapsing and expanding nodes; each is one step with its layout.
  function mapCommand(name: MapCommand, id?: string) {
    const targetId = id ?? (selected.size === 1 ? [...selected][0] : "");
    const target = model.current.objects.find((o) => o.id === targetId);
    // A root has no sibling: Add sibling on a root does nothing.
    if (!target || !isMindNode(target) || name === "Add sibling" && target.parent === null) return;
    if (commandReason) { setMessage(commandReason); return; }
    finishTextSession();
    const current = model.current, node = current.objects.find((o) => o.id === targetId)!;
    const text = (id: string | null) => current.objects.find((o) => o.id === id && hasText(o)) as { text: string } | undefined;
    if (!isMindNode(node)) return;
    try {
      if (name === "Collapse" || name === "Expand") {
        const next = collapse(current, node.id, name === "Collapse");
        if (next === current) return;
        commit(next, true);
        // Hidden selected nodes leave the selection.
        const hidden = hiddenIds(model.current.objects);
        if ([...selected].some((s) => hidden.has(s))) select([...selected].filter((s) => !hidden.has(s)));
        setMessage(name === "Collapse" ? MAP_WORDS.collapsed(node.text, descendants(current.objects, node.id).length) : MAP_WORDS.expanded(node.text));
        return;
      }
      const result = name === "Add sibling" ? addSibling(current, node.id, measureNode)
        : addChild(current, node.id, measureNode, name === "Add child left" ? "left" : name === "Add child right" ? "right" : undefined);
      if (!result) return;
      commit(result.board, true, undefined, result.id);
      select(result.id);
      setPanel("");
      setInline(true);
      setMessage(name === "Add sibling" ? MAP_WORDS.addedSibling(text(node.parent)!.text) : MAP_WORDS.addedChild(node.text));
    } catch (error) { setMessage(String(error)); }
  }
  function command(name: "Undo" | "Redo" | "Duplicate" | "Delete" | "Cut" | MapCommand, id?: string) {
    if (MAP_COMMANDS.includes(name)) { mapCommand(name as MapCommand, id); return; }
    if (commandReason || name !== "Undo" && name !== "Redo" && selectionReason === TIDY_WAIT) {
      setMessage(commandReason || selectionReason);
      return;
    }
    if ((name === "Duplicate" || name === "Cut") && copiedSetReason(model.current.objects, selected)) {
      setMessage(copiedSetReason(model.current.objects, selected)); return;
    }
    finishTextSession();
    if (hosted && (name === "Undo" || name === "Redo")) {
      hosted.inverse(name === "Undo" ? "undo" : "redo", () => cellCommands.current.selectionKey === activeSelection);
      setDrafts({}); setInline(false);
      return;
    }
    try {
      const deleting = name === "Delete" || name === "Cut";
      const acted = name === "Cut" || name === "Duplicate" ? copiedSet(model.current.objects, withHiddenDescendants(model.current.objects, selected)) : selected;
      const targets = model.current.objects.filter((o) => acted.has(o.id));
      const current = targets[0];
      const label = current ? commandObjectLabel(model.current, current) : "object";
      const removedConnectors = deleting && targets.some(hasRectangle) ? cascadeCount(model.current.objects, acted) : 0;
      if ((name === "Duplicate" || deleting) && !current) {
        setMessage("Select an object to " + name.toLowerCase() + ".");
        return;
      }
      const paint = name === "Undo" || name === "Redo" ? paintAfterStep(
        (name === "Undo" ? historyRef.current.past : historyRef.current.future).at(-1), name === "Undo") : undefined;
      const result = name === "Undo" ? undo(model.current, historyRef.current)
        : name === "Redo" ? redo(model.current, historyRef.current)
        : name === "Duplicate" ? duplicate(model.current, historyRef.current, targets, measureNode)
        : deleteObject(model.current, historyRef.current, targets, measureNode);
      // The step holds the layout of every map the command changes.
      const board = name === "Undo" || name === "Redo" ? result.board : settle(model.current, result.board);
      const steps = board === result.board ? result.history : record(historyRef.current, model.current, board);
      const isHistory = name === "Undo" || name === "Redo";
      const previous = model.current;
      if (!isHistory && steps.past.length) steps.past[steps.past.length - 1] = { ...steps.past.at(-1)!, page: pages.id };
      const hidden = hiddenIds(board.objects);
      const affected = board.objects.filter((o) => o.page === (isHistory && result.page && board.pages?.some(p => p.id === result.page) ? result.page : pages.id) && result.affectedIds.includes(o.id) && !hidden.has(o.id));
      commit(board);
      updateHistory(steps);
      if (isHistory) pages.afterHistory(previous, model.current, result.page);
      if (paint) shapeSession.update(paint);
      setDrafts((d) => {
        const next = { ...d };
        for (const id of result.affectedIds) delete next[id];
        return next;
      });
      // A history command closes the previous editing route without moving its focus.
      setInline(false);
      const remaining = [...selected].filter((id) => !result.affectedIds.includes(id));
      const removedSelection = remaining.length < selected.size;
      const target = isHistory && result.affectedIds.length === 1 ? result.affectedId : "";
      const table = [...board.objects, ...previous.objects].find(o => o.id === target && isTable(o));
      if (table) select(board.objects.some(o => o.id === table.id) ? table.id : "");
      else if (isHistory && isDrawingTool(tool)) select([]);
      else if (affected.length) select(affected.map((o) => o.id));
      else if (removedSelection || deleting) {
        select(deleting ? [] : remaining);
        if (deleting || !remaining.length) scene.current?.focus();
      }
      const resultMessage = deleting ? (targets.length > 1
        ? (name === "Cut" ? "Cut " : "Deleted ") + targets.length + " objects. Undo restores them."
        : (name === "Cut" ? "Cut " : "Deleted ") + label + ". Undo restores it.")
        : name === "Duplicate" ? (targets.length > 1
          ? "Duplicated " + targets.length + " objects. Copies selected."
          : "Duplicated " + label + ". Copy selected.")
        : isDrawingTool(tool) ? name + " complete."
        : name + " complete. " + (affected.length > 1 ? affected.length + " affected objects selected."
          : affected.length ? "Affected object selected."
          : removedSelection ? remaining.length ? "Removed objects deselected." : "Selection cleared."
          : "Selection unchanged.");
      const notice = resultMessage + (removedConnectors ? " " + removedConnectors + (removedConnectors === 1 ? " connector removed with the ideas." : " connectors removed with the ideas.") : "");
      setMessage(notice);
      return notice;
    } catch (error) {
      setMessage(String(error));
    }
  }
  function tableAction(action: TableAction) {
    // A drop has already released the gesture, but the last render may
    // still hold the gesture's command reason until React processes setBusy.
    const drop = action.at === "move" && "to" in action;
    if (!tableSelection || (drop ? editingCommandReason({ ...editingState, pointerGesture: false }) : commandReason)) return;
    const t = model.current.objects.find(o => o.id === tableSelection.id);
    if (!t || !isTable(t)) return;
    const multi = tableSelection.kind === "range" || tableSelection.kind === "cells" ||
      tableSelection.kind === "rows" || tableSelection.kind === "columns";
    if (action.at !== "end" && action.at !== "delete" && action.at !== "clear" || multi && action.at !== "end") {
      const result = arrangeTable(t, tableSelection, action, () => crypto.randomUUID(), tableCellCount(model.current.objects));
      if (!result || "refusal" in result) return;
      finishTextSession();
      try {
        const saved = commit({ ...model.current, objects: model.current.objects.map(o => o.id === t.id ? boundTable(result.table) : o) },
          true, undefined, undefined, undefined, result.hint);
        const table = saved?.objects.find(o => o.id === t.id);
        if (table && isTable(table)) {
          chooseTable(result.selection, table, result.announcement);
          scene.current?.focus();
        }
      } catch (error) { setMessage(String(error)); }
      return;
    }
    const anchor = anchorCell(t, tableSelection);
    let next = t, nextCell = anchor, hint: TableOrderHint | undefined;
    if (action.at === "clear") {
      if (!cellText(t, anchor)) return;
      next = setCell(t, anchor, "");
    } else if (action.at === "end" || action.at === "delete") {
      const { axis, at } = action, deleting = at === "delete";
      const reason = tableReason(t, axis, deleting ? "delete" : "add");
      if (reason) { setMessage(reason); return; }
      if (deleting) {
        const [id] = chosenIds(t, tableSelection, axis);
        if (!id) return;
        const index = cellIndex(t, { ...anchor, [axis]: id });
        next = deleteAxis(t, axis, id);
        nextCell = cellAt(next, Math.min(index.row, next.rows.length - 1), Math.min(index.column, next.columns.length - 1))!;
      } else {
        const id = crypto.randomUUID();
        next = insertAxis(t, axis, id);
        nextCell = { ...anchor, [axis]: id };
        hint = { table: t.id, axis, moved: [id] };
      }
    }
    finishTextSession();
    try {
      commit({ ...model.current, objects: model.current.objects.map(o => o.id === t.id ? boundTable(next) : o) }, true,
        undefined, undefined, undefined, hint);
    } catch (error) { setMessage(String(error)); return; }
    const saved = model.current.objects.find(o => o.id === t.id);
    if (saved && isTable(saved) && saved.rows.some(r => r.id === nextCell.row) && saved.columns.some(c => c.id === nextCell.column))
      chooseTable(keepSelection(saved, { kind: "cell", id: t.id, ...nextCell }), saved);
    scene.current?.focus();
  }
  function tableSize(value: Style["textSize"]) {
    applyFormat({ kind: "size", value });
  }
  function applyFormat(action: TableFormatAction) {
    const table = selectedTable(), draft = tableEntry?.current.current;
    if (!table || !tableSelection || voting() || clipboardState.readOnly || hosted?.canEdit === false ||
        editingState.composing || editingState.pointerGesture) return;
    if (draft) {
      if (count(draft.text) > 1000) return;
      const range = tableEntry?.range.current;
      if (action.kind === "list") {
        for (const change of draftLists(draft, action.value, range)) {
          const next = change.draft;
          const changed = setCell(table, draft.cell, next.text, next.marks);
          const candidate = growTableRows(setTableCellStyle(changed, draft.cell, { ...cellStyle(table, draft.cell), ...draft.style }));
          if (!withinBoardLimit({ ...model.current, objects: model.current.objects.map(o => o === table ? candidate : o) })) continue;
          flushSync(() => { tableEntry!.setDraft(next); tableEntry!.setRange(change.range); });
          restoreRange(tableEntry!.editor.current, change.range);
          break;
        }
      } else {
        const next = formatCellDraft(table, draft, action, range);
        if (next !== draft) tableEntry!.setDraft(next);
      }
      return;
    }
    if (commandReason) return;
    const next = formatTable(table, tableSelection, action, candidate =>
      withinBoardLimit({ ...model.current, objects: model.current.objects.map(o => o === table ? candidate : o) }));
    if (next === table) return;
    try {
      const candidate = { ...model.current, objects: model.current.objects.map(o => o === table ? next : o) };
      commit(candidate, "table-edit");
    }
    catch (error) { setMessage(String(error)); }
  }
  const formattingTable = selectedTable();
  const draft = tableEntry?.draft ?? undefined;
  const tableFormat = formattingTable && tableSelection ? {
    state: tableFormatState(formattingTable, tableSelection, draft, tableEntry?.range.current), editing: !!draft,
    cellLevel: tableSelection.kind !== TABLE_LEVEL, revision: tableEntry?.surfaceRevision.current ?? 0, key: JSON.stringify([model.current.boardId, pages.id, formattingTable.generation, tableSelection]),
    typefaceKey: JSON.stringify(draft ? [draft.text, draft.marks, tableEntry?.range.current] : formattingTable.cells),
    apply: applyFormat, copy: menuCopy, paste: menuPaste, export: exportSelection, commit: () => tableEntry?.commit.current() ?? true,
    editor: tableEntry?.editor, range: tableEntry?.range, copyReason: copyReason(),
  } : undefined;
  function arrangementReason(name: ArrangeCommand) {
    if (selectionReason === TIDY_WAIT) return selectionReason;
    if (name === "Connect") return editingCommandReason(editingState) ||
      (model.current.objects.some((o) => selected.has(o.id) && isMindNode(o)) ? "Mind map nodes can't be connected." : "") ||
      connectReason(model.current, selected, editingState);
    if (name === "Section from selection") return wrapReason(model.current, selected, displayedObjects, editingState);
    return name === "Group" || name === "Ungroup"
      ? groupReason(name, model.current, selected, editingState)
      : arrangeReason(name, arrangementMembers, editingState);
  }
  function arrange(name: ArrangeCommand, native = false) {
    if (arrangementReason(name)) return;
    finishTextSession();
    setInline(false);
    const current = model.current;
    if (name === "Connect") {
      const ideas = current.objects.filter((o) => selected.has(o.id)).sort((a, b) => a.order - b.order);
      const result = createConnector(current, ideas[0].id, ideas[1].id, connectorStyle.current, pages.id);
      commit(result.board, true); select(result.id); setTool("Select");
      if (native) selector?.current?.focus(); else scene.current?.focus();
    } else if (name === "Section from selection") {
      const result = wrapSelection(current, selected, displayedObjects, pages.id);
      commit(result.board, true);
      select(result.id);
      setTool("Select");
      setPanel(native ? "Objects" : "");
      setInline(!native);
      if (native) setTimeout(() => { editor.current?.focus(); editor.current?.select(); }, 0);
    } else if (name === "Group" || name === "Ungroup") {
      commit(name === "Group" ? groupObjects(current, selected) : ungroupObjects(current, selected), true);
    } else if (isOrderCommand(name)) {
      commit({ ...current, objects: orderInBands(name, current.objects, selected, pages.id) }, true,
        current.objects.filter((o) => selected.has(o.id)).map((o) => o.id));
    } else {
      const positions = new Map(arrangePositions(name, arrangementMembers).map((p) => [p.id, p]));
      commit({ ...current, objects: current.objects.map((o) => positions.has(o.id)
        ? isTable(o) ? boundTable({ ...o, ...positions.get(o.id)! }, displayedObjects.find(d => d.id === o.id)?.displayHeight)
          : { ...o, x: positions.get(o.id)!.x, y: positions.get(o.id)!.y } : o) }, true);
    }
  }
  function setSection(id: string | null) {
    if (selectionReason) return;
    const next = assignSection(model.current, selected, id);
    if (next === model.current) return;
    finishTextSession();
    setInline(false);
    commit(next, true);
  }
  function changeStyle<K extends keyof Style>(key: K, value: Style[K]) {
    if (selectionReason || key !== "color" && model.current.objects.some((o) => selected.has(o.id) && hasRectangle(o) && !isMedia(o) && !isLink(o) && !objectType(o.type).richText)) return;
    finishTextSession();
    setInline(false);
    if (key === "color") { commit({ ...model.current, objects: changeOrdinaryColor(model.current.objects, selected, value as Style["color"]) }, true); return; }
    const objects = model.current.objects.map((current) => {
      if (!hasRectangle(current) || !hasText(current) || !selected.has(current.id) || current[key] === value) return current;
      const styled = { ...current, [key]: value };
      return key === "textSize" && objectType(styled.type).growsWithText
        ? { ...styled, height: savedHeight(styled, lineCount(styled), textUnits(styled.textSize)) }
        : styled;
    });
    commit({ ...model.current, objects }, true);
  }
  function withinBoardLimit(board: Board) {
    try { validateTableEdit(board, !hosted); return true; }
    catch { return false; }
  }
  function restoreRange(field: HTMLTextAreaElement | null, range: Range) {
    if (field?.isConnected) field.setSelectionRange(toUnits(field.value, range.start), toUnits(field.value, range.end));
  }
  function toggleFormat(flag: TextAction) {
    if (selectedTable()) {
      if (typeof flag === "object") applyFormat({ kind: "typeface", value: flag.typeface });
      else if (flag === "bullet" || flag === "number") applyFormat({ kind: "list", value: flag });
      else if (flag !== "italic") applyFormat({ kind: flag });
      return;
    }
    if (selectionReason || model.current.objects.some((o) => selected.has(o.id) && hasRectangle(o) && !isMedia(o) && !isLink(o) && !objectType(o.type).richText)) return;
    if (typeof flag === "object" || flag === "bullet" || flag === "number") {
      if (clipboardState.readOnly || hosted?.canEdit === false || editingState.composing || editingState.pointerGesture || voting()) return;
      const field = editor.current;
      const editing = field && field === document.activeElement && selected.size === 1;
      const range = editing ? { start: codePointOffset(field.value, field.selectionStart), end: codePointOffset(field.value, field.selectionEnd) } : undefined;
      const board = model.current;
      const targets = board.objects.filter(hasRectangle).filter(hasText)
        .filter(o => selected.has(o.id) && objectType(o.type).richText && o.text.length > 0);
      if (!targets.length || editing && field.value !== targets[0].text) return;
      let candidate = board, nextRange: Range | undefined;
      const remove = typeof flag === "string" && listPressed(targets.map(o => ({ text: o.text, range })), flag);
      function admit(next: typeof targets[number]) {
        if (objectType(next.type).growsWithText)
          next = { ...next, height: savedHeight(next, lineCount(next), textUnits(next.textSize)) };
        const updated = { ...candidate, objects: candidate.objects.map(existing => existing.id === next.id ? next : existing) };
        if (!withinBoardLimit(updated)) return false;
        candidate = updated;
        return true;
      }
      for (const o of targets) {
        if (typeof flag === "object") {
          const chosen = range && range.start !== range.end ? range : { start: 0, end: count(o.text) };
          const marks = setTypeface(o.marks, o.text, chosen.start, chosen.end, flag.typeface);
          if (JSON.stringify(marks) !== JSON.stringify(o.marks)) admit({ ...o, marks });
        } else {
          const edit = toggleList(o.text, flag, range, remove);
          for (const change of listAlternatives(edit)) {
            if (!change.splices.length) continue;
            const changed = applySplices(o.text, o.marks, change.splices);
            if (count(changed.text) > objectType(o.type).textLimit || !admit({ ...o, ...changed })) continue;
            nextRange = change.range;
            break;
          }
        }
      }
      if (candidate === board) return;
      const apply = () => {
        if (!commit(candidate, true)) return;
        if (!editing) setInline(false);
        if (typeof flag === "string") setDrafts(old => {
          const drafts = { ...old };
          for (const o of candidate.objects.filter(hasText)) {
            if (selected.has(o.id) && Object.hasOwn(drafts, o.id)) drafts[o.id] = o.text;
          }
          return drafts;
        });
      };
      if (editing && nextRange) {
        flushSync(apply);
        restoreRange(field, nextRange);
      } else apply();
      return;
    }
    finishTextSession();
    const field = editor.current;
    const beingEdited = field === document.activeElement && selected.size === 1;
    if (beingEdited && field) {
      const start = codePointOffset(field.value, field.selectionStart);
      const end = codePointOffset(field.value, field.selectionEnd);
      if (end > start) {
        const objects = model.current.objects.map((o) => {
          if (!hasRectangle(o) || !hasText(o) || !selected.has(o.id)) return o;
          const next = { ...o, marks: toggle(o.marks, count(o.text), start, end, flag) };
          return { ...next, height: objectType(next.type).growsWithText ? savedHeight(next, lineCount(next), textUnits(next.textSize)) : next.height };
        });
        commit({ ...model.current, objects }, true);
        return;
      }
    }
    if (!beingEdited) setInline(false);
    const targets = model.current.objects.filter(hasRectangle).filter(hasText).filter((o) => selected.has(o.id) && o.text.length > 0);
    const remove = targets.every((o) => formatted(o.marks, count(o.text), flag));
    const objects = model.current.objects.map((o) => {
      if (!hasRectangle(o) || !hasText(o) || !selected.has(o.id) || !o.text.length || formatted(o.marks, count(o.text), flag) !== remove) return o;
      const next = { ...o, marks: toggle(o.marks, count(o.text), 0, count(o.text), flag) };
      return { ...next, height: objectType(next.type).growsWithText ? savedHeight(next, lineCount(next), textUnits(next.textSize)) : next.height };
    });
    commit({ ...model.current, objects }, true);
  }
  function shapeCommand(change: (o: Item & { x: number; y: number; width: number; height: number }) => Item, paint = false) {
    if (selectionReason) return;
    finishTextSession(); setInline(false);
    const changed: Item[] = [];
    const objects = model.current.objects.map((o) => {
      if (!hasRectangle(o) || !hasText(o) || !selected.has(o.id) || !usesShapePaint(o)) return o;
      const next = change(o);
      if (next !== o) changed.push(next);
      return next;
    });
    if (!changed.length) return;
    commit({ ...model.current, objects }, true);
    if (paint) shapeSession.update(paintOf(changed.at(-1)!));
  }
  const changeShape = (kind: ShapeKeys["shape"]) => shapeCommand((o) => changeKind(o, kind));
  const changeShapeFill = (value: Partial<ShapeKeys["fill"]>) => shapeCommand((o) => changeFill(o, value), true);
  const changeShapeBorder = (value: Partial<ShapeKeys["border"]>) => shapeCommand((o) => changeBorder(o, value), true);
  function grow() {
    if (!growAvailable) return;
    shapeCommand((o) => ({ ...o, height: growHeight }));
  }
  function strokeWeight(weight: InkWeight) {
    if (selectionReason) return;
    try {
      const objects = model.current.objects.map((o) => hasPoints(o) && selected.has(o.id) ? changeStrokeWeight(o, weight) : o);
      finishTextSession(); setInline(false); commit({ ...model.current, objects }, true);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  }
  function strokeColor(color: string) {
    if (selectionReason) return;
    const objects = changeStrokeColor(model.current.objects, selected, color);
    finishTextSession(); setInline(false); commit({ ...model.current, objects }, true);
  }
  const connectorCommands = {
    style: <K extends keyof ConnectorStyle>(key: K, value: ConnectorStyle[K]) => {
      if (selectionReason) return;
      const next = changeConnectorStyle(model.current, selected, key, value);
      if (!selected.size || model.current.objects.filter((o) => selected.has(o.id)).some((o) => !hasEnds(o))) return;
      connectorStyle.current = { ...connectorStyle.current, [key]: value };
      finishTextSession(); setInline(false); commit(next, true);
    },
    reconnect: (id: string, end: "from" | "to", target: End) => {
      if (selectionReason) return;
      finishTextSession(); setInline(false); commit(reconnect(model.current, id, end, target), true);
    },
  };
  const strokeCommands = { pattern: (pattern: TapePattern) => {
    if (selectionReason) return;
    const objects=model.current.objects.map(o=>isTape(o)&&selected.has(o.id)&&o.pattern!==pattern?{...o,pattern}:o);
    finishTextSession();setInline(false);commit({...model.current,objects},true);
  }, color: strokeColor, weight: strokeWeight };
  const shapeCommands = { changeShape, changeFill: changeShapeFill, changeBorder: changeShapeBorder, grow };
  return { tableData, tableAction, tableSize, tableFormat, connectorCommands, strokeCommands, loadTemplates, templateCommands, templatePreviews, shapeCommands, setSection, objectClipboard, command, clipboardCommand, arrangementReason, arrange, changeStyle, toggleFormat };
}
