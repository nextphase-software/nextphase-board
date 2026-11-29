// SPDX-License-Identifier: Apache-2.0
import { useEffect, type ClipboardEvent, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { BoardV14 } from "nextphase-board-rules/document.ts";
import type { HostedBoard } from "../team/hosted-board";

import { isTable, cellContent, cellStyle } from "nextphase-board-rules/objects/registry.ts";
import type { TableItem } from "nextphase-board-rules/document.ts";
import { validTableSelection, type TableSelection, type TableEntry } from "../table";
import { toUnits } from "../text-links";
import { isCanvasPasteTarget } from "../table-csv";

type Input = { hosted?: HostedBoard; model: RefObject<BoardV14>; load: (board: BoardV14) => void;
  setBoard: Dispatch<SetStateAction<BoardV14>>; setReadOnly: Dispatch<SetStateAction<boolean>>;
  setTitle: Dispatch<SetStateAction<string>>;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  setTool: Dispatch<SetStateAction<string>>; setInline: Dispatch<SetStateAction<boolean>>;
  tables?: {
    selection?: TableSelection; entry: TableEntry;
    choose: (s: TableSelection, t: TableItem) => void;
    setMessage: (text: string) => void;
    cancelDrag: () => void;
    focus: () => void;
    finish: () => void;
    endComposition: () => void;
  };
  onChange?: (before: BoardV14, after: BoardV14, change: HostedBoard["change"], preview: boolean) => void;
  select: (value: string) => void; paste: () => void; pasteFiles?: (files: File[]) => void; composing: boolean };
export function useHostedBoard({ hosted, model, load, setBoard, setTitle, setReadOnly, setDrafts, setTool, setInline, select, paste, pasteFiles, composing, tables, onChange = () => {} }: Input) {
  if (hosted) {
    hosted.onPageChange = onChange;
    hosted.keepTableSelection = !!tables?.selection;
    hosted.onTableChange = (before, after, change, preview) => {
      if (!tables || preview) return;
      if (hosted.historyTable && change.origin === "own") {
        select(after.objects.some(o => o.id === hosted.historyTable) ? hosted.historyTable : "");
        return;
      }
      const selection = tables.selection;
      if (!selection || change.origin === "own") return;
      const old = before.objects.find(o => o.id === selection.id);
      const next = after.objects.find(o => o.id === selection.id);
      const table = next && isTable(next) && old?.page === next.page ? next : undefined;
      const draft = tables.entry.current.current;
      const label = hosted.presence.others.find(p => p.connection === change.connection)?.label;
      const result = validTableSelection(table, selection, !!draft, change.origin, label, old && isTable(old) ? old : undefined);
      if (!result.selection || result.selection !== selection) {
        tables.entry.setDraft(null);
        if (draft || composing) tables.focus();
        tables.cancelDrag();
        tables.finish();
        setInline(false);
        tables.endComposition();
        if (result.selection && table) tables.choose(result.selection, table);
        else select("");
        if (result.notice) tables.setMessage(result.notice);
      } else if (draft && table && old && isTable(old)) {
        const prior = cellContent(old, draft.cell), live = cellContent(table, draft.cell);
        const contentChanged = JSON.stringify(prior) !== JSON.stringify(live);
        const dirty = prior.text !== draft.text || JSON.stringify(prior.marks) !== JSON.stringify(draft.marks) ||
          Object.keys(draft.style).length > 0 || composing;
        const beforeStyle = cellStyle(old, draft.cell), afterStyle = cellStyle(table, draft.cell);
        const styleConflict = Object.hasOwn(draft.style, "size") && (beforeStyle?.size ?? old.textSize) !== (afterStyle?.size ?? table.textSize) ||
          Object.hasOwn(draft.style, "align") && beforeStyle?.align !== afterStyle?.align;
        if (styleConflict || contentChanged && dirty) {
          tables.entry.surfaceRevision.current++;
          tables.entry.setDraft(null);
          tables.finish(); setInline(false); tables.endComposition();
          tables.focus();
          tables.setMessage("This cell changed while you were editing it.");
        } else if (contentChanged) {
          tables.entry.surfaceRevision.current++;
          const range = tables.entry.range.current;
          tables.entry.setDraft({ ...draft, ...live });
          requestAnimationFrame(() => {
            const field = tables.entry.editor.current;
            if (!field?.isConnected || !range) return;
            field.focus(); field.setSelectionRange(toUnits(field.value, range.start), toUnits(field.value, range.end));
          });
        }
      }
    };
  }
  useEffect(() => {
    if (!hosted) return;
    let generation = "", panEpoch = -1;
    const changed = () => {
      if (hosted.unavailable) {
        load({ ...model.current, title:"Untitled", objects:[], retiredGenerations:[] });
        setTitle(""); setDrafts({}); select(""); setTool("Select"); setInline(false); setReadOnly(true); return;
      }
      const before = model.current;
      const board = hosted.paintBoard, nextGeneration = `${hosted.snapshot.generation}:${hosted.history.paintEpoch}`;
      if (board && generation !== nextGeneration) {
        load(board);
        if (!generation || !hosted.keepTableSelection || hosted.history.previewing || before.boardId !== board.boardId) select("");
        generation = nextGeneration;
      }
      else if (board && JSON.stringify(board) !== JSON.stringify(model.current)) {
        if (board.title !== model.current.title) setTitle(board.title);
        model.current = board; setBoard(board); setDrafts({});
      }
      if (board && board !== before) {
        hosted.onPageChange?.(before, board, hosted.change, hosted.history.previewing);
        hosted.onTableChange?.(before, board, hosted.change, hosted.history.previewing);
        hosted.historyPage = undefined; hosted.historyTable = undefined;
      }
      setReadOnly(!hosted.canEdit);
      if (panEpoch !== hosted.history.panEpoch && hosted.history.panEpoch > 0) { setTool("Pan"); setInline(false); panEpoch = hosted.history.panEpoch; }
      if (!hosted.canEdit && !hosted.history.previewing && !hosted.history.locked && !hosted.panReturning) { setTool((tool) => tool === "Comment" || hosted.history.panEpoch > 0 && tool === "Pan" ? tool : "Select"); setInline(false); }
    };
    changed();
    return hosted.subscribe(changed);
  // This runs after the earlier canvas readOnly cancellation effect. A new
  // preview handoff reasserts Pan after that ordinary cancellation chooses Select.
  }, [hosted, hosted?.history.panEpoch]);
  return hosted ? (event: ClipboardEvent<HTMLDivElement>) => {
    if (!isCanvasPasteTarget(event) || event.defaultPrevented || composing) return;
    event.preventDefault();
    if (!event.clipboardData.files.length) paste();
    else pasteFiles?.(Array.from(event.clipboardData.files));
  } : undefined;
}
