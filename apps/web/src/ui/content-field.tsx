// SPDX-License-Identifier: Apache-2.0
import type { Dispatch, RefObject, SetStateAction, SyntheticEvent } from "react";
import { count, type ItemV12 as Item, validText } from "nextphase-board-rules/document.ts";
import { objectType, hasText, isTable, isMindNode } from "nextphase-board-rules/objects/registry.ts";
import { codePointOffset, type Flag, type TextSelection } from "nextphase-board-rules/marks.ts";

import { editorName, tableKey } from "../table";
import type { TableEntry } from "../table";
import type { CellAddress } from "nextphase-board-rules/objects/registry.ts";
import type { TableItem } from "nextphase-board-rules/document.ts";
import { editRange, toUnits, type EditorLinks } from "../text-links";

type Edit = { start: number; end: number };

function selectionHighlight(overlay: HTMLDivElement, field: HTMLTextAreaElement, range: Edit) {
  const doc = overlay.ownerDocument;
  const mirror = doc.createElement("div");
  mirror.className = "link-selection-mirror";
  const marks = doc.createElement("div");
  // Keep the whole value in one text node so shaping and wrapping are independent of the range.
  const value = doc.createTextNode(field.value);
  mirror.append(value);
  overlay.append(mirror, marks);
  const selection = doc.createRange();
  selection.setStart(value, toUnits(field.value, range.start));
  selection.setEnd(value, toUnits(field.value, range.end));

  function draw() {
    const box = field.getBoundingClientRect();
    const parent = overlay.parentElement!.getBoundingClientRect();
    // Keep fractional widths at canvas zoom and deduct any scrollbar from the field's box.
    Object.assign(overlay.style, {
      left: box.left - parent.left + field.clientLeft + "px",
      top: box.top - parent.top + field.clientTop + "px",
      width: box.width - (field.offsetWidth - field.clientWidth) + "px",
      height: box.height - (field.offsetHeight - field.clientHeight) + "px",
    });
    const style = getComputedStyle(field);
    for (const property of ["font-family", "font-size", "font-weight", "font-style", "font-stretch",
      "font-kerning", "font-feature-settings", "line-height", "letter-spacing", "word-spacing",
      "tab-size", "text-align", "text-indent", "text-transform", "direction", "white-space",
      "overflow-wrap", "word-break", "padding-top", "padding-right", "padding-bottom", "padding-left"]) {
      mirror.style.setProperty(property, style.getPropertyValue(property));
    }
    const origin = mirror.getBoundingClientRect();
    const lineHeight = parseFloat(style.lineHeight);
    const highlights = [];
    for (const rect of selection.getClientRects()) {
      if (rect.width <= 0) continue;
      const highlight = doc.createElement("span");
      Object.assign(highlight.style, {
        left: rect.left - origin.left - field.scrollLeft + "px",
        top: rect.top - origin.top - field.scrollTop + (rect.height - lineHeight) / 2 + "px",
        width: rect.width + "px",
        height: lineHeight + "px",
      });
      highlights.push(highlight);
    }
    marks.replaceChildren(...highlights);
  }

  draw();
  field.addEventListener("scroll", draw);
  const observer = new ResizeObserver(draw);
  observer.observe(field);
  return () => {
    field.removeEventListener("scroll", draw);
    observer.disconnect();
    overlay.replaceChildren();
  };
}

type Props = {
  tableEntry: TableEntry;
  tableName: string;
  cellInvalidNotice: string;
  setMessage: (message: string) => void;
  editCell: (table: TableItem, cell: CellAddress) => void;
  changeCell: (value: string) => void;
  finishCellComposition: (value: string, inserted: string) => void;
  editor: RefObject<HTMLTextAreaElement | null>;
  inline: boolean;
  text: string;
  readOnly: boolean;
  busy: boolean;
  item: Item | undefined;
  selectedId: string;
  composing: boolean;
  beginTextSession: (item: Item | undefined) => void;
  changeText: (value: string, edit?: Edit) => void;
  setComposing: Dispatch<SetStateAction<boolean>>;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  commitText: (id: string, value: string, edit?: Edit) => void;
  finishTextSession: () => void;
  setInline: Dispatch<SetStateAction<boolean>>;
  setTextSelection: Dispatch<SetStateAction<TextSelection | null>>;
  toggleFormat: (flag: Flag) => void;
  links?: EditorLinks;
  textSelection?: TextSelection | null;
};

export function ContentField({
  tableEntry, tableName, cellInvalidNotice, setMessage, editCell, changeCell, finishCellComposition, editor, inline, text, readOnly, busy, item, selectedId, composing, beginTextSession,
  changeText, setComposing, setDrafts, commitText, finishTextSession, setInline,
  setTextSelection, toggleFormat, links, textSelection,
}: Props) {
  if (item && isTable(item)) {
    const draft = tableEntry.draft;
    if (!inline || !draft || draft.cell.id !== item.id) return null;
    const range = tableEntry.range.current;
    const highlight = links?.highlight ?? (range && range.start < range.end ? range : undefined);
    const close = () => { finishTextSession(); setInline(false); };
    const selection = (field: HTMLTextAreaElement) => ({ start: codePointOffset(field.value, field.selectionStart),
      end: codePointOffset(field.value, field.selectionEnd) });
    return <>
    <textarea key={draft.cell.row + ":" + draft.cell.column} ref={field => { editor.current = field; tableEntry.editor.current = field; }}
      className={"table-textarea" + (draft.marks.length ? " table-styled-text" : "") + (links?.open ? " link-open" : "")}
      aria-label={editorName(item, draft.cell, tableName)} dir="auto" placeholder="Add text" value={draft.text}
      readOnly={readOnly || busy} onChange={e => {
        const before = tableEntry.current.current?.text ?? draft.text, range = tableEntry.editRange.current;
        const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
        if (range && inputType) tableEntry.editRange.current = editRange(range, inputType, before, e.currentTarget.value);
        changeCell(e.currentTarget.value);
      }}
      onFocus={e => tableEntry.setRange(selection(e.currentTarget))}
      onSelect={e => tableEntry.setRange(selection(e.currentTarget))}
      onBeforeInput={e => { tableEntry.editRange.current = selection(e.currentTarget); }}
      onPaste={e => {
        tableEntry.editRange.current = selection(e.currentTarget);
        if (links?.paste(e.nativeEvent)) e.preventDefault();
      }}
      onKeyDown={e => {
        if (links?.key(e.nativeEvent)) { e.preventDefault(); e.stopPropagation(); return; }
        if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "s") e.stopPropagation();
        tableEntry.editRange.current = selection(e.currentTarget);
        if (composing || e.nativeEvent.isComposing) {
          if (e.key === "Tab" || e.key === "Enter" || e.key === "Escape") e.preventDefault();
          return;
        }
        if ((e.metaKey || e.ctrlKey) && !e.altKey) {
          const key = e.key.toLowerCase();
          const flag = key === "b" && !e.shiftKey ? "bold" : key === "x" && e.shiftKey ? "strike" : null;
          if (flag) { e.preventDefault(); toggleFormat(flag); return; }
        }
        const result = tableKey(item, draft.cell, e, true, readOnly, false);
        if (!result) return;
        e.preventDefault();
        if (cellInvalidNotice && e.key !== "Escape") { setMessage(cellInvalidNotice); return; }
        if ("edit" in result) editCell(item, result.edit);
        else if ("exit" in result && (e.key === "Escape" && cellInvalidNotice || tableEntry.commit.current())) {
          close(); document.querySelector<HTMLElement>(".scene")?.focus();
        }
      }}
      onCompositionStart={e => {
        tableEntry.composition.current = { base: draft.text, offset: e.currentTarget.selectionStart, changed: false };
        setComposing(true);
      }}
      onCompositionEnd={e => {
        setComposing(false);
        finishCellComposition(e.currentTarget.value, e.data);
      }}
      onBlur={e => {
        if (links?.keepsEditing(e.relatedTarget) || e.relatedTarget instanceof Element &&
            e.relatedTarget.closest(".table-format-controls")) return;
        if (tableEntry.commit.current()) close();
        else if (tableEntry.current.current && cellInvalidNotice) requestAnimationFrame(() => editor.current?.focus());
      }} />
    {highlight && <div className={links?.highlight ? "link-selection" : "link-selection table-color-selection"} aria-hidden="true"
      ref={overlay => overlay && editor.current ? selectionHighlight(overlay, editor.current, highlight) : undefined} />}
    </>;
  }
  if (item && !hasText(item)) return null;
  const type = item ? objectType(item.type) : undefined;
  const node = !!item && isMindNode(item);
  const label = type && !type.richText && !node ? "Name" : "Content";
  const limit = type?.textLimit ?? 1000;
  const highlight = inline && links?.open ? links.highlight : undefined;
  function track(e: SyntheticEvent<HTMLTextAreaElement>) {
    const field = e.currentTarget;
    setTextSelection(item ? { id: item.id,
      start: codePointOffset(field.value, field.selectionStart),
      end: codePointOffset(field.value, field.selectionEnd),
    } : null);
  }
  return (
    <>
      <label htmlFor="content">{label}</label>
      <textarea
        id="content"
        className={links?.open ? "link-open" : undefined}
        ref={editor}
        aria-label={inline ? label === "Name" ? "Edit selected name on canvas" : "Edit selected object on canvas" : label}
        value={text}
        placeholder={inline && type?.ends || node ? "Add text" : undefined}
        readOnly={readOnly || busy}
        disabled={!item}
        onFocus={(e) => { beginTextSession(item); track(e); }}
        onSelect={track}
        onKeyDown={(e) => {
          if (inline && type?.richText && links?.key(e.nativeEvent)) { e.preventDefault(); return; }
          if (type?.ends && inline && e.key === "Escape" && !composing && !e.nativeEvent.isComposing) {
            e.preventDefault(); e.stopPropagation(); finishTextSession(); setTextSelection(null); setInline(false); return;
          }
          // Enter and Escape end a node's editing; it has no line breaks. With
          // Cmd or Ctrl, Enter belongs to the page keys (add child or sibling).
          if (node && (e.key === "Enter" || e.key === "Escape") && !composing && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) return;
            e.stopPropagation(); finishTextSession(); setTextSelection(null);
            if (inline) document.querySelector<HTMLElement>(".scene")?.focus();
            setInline(false); return;
          }
          if (!type?.richText || composing || e.nativeEvent.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey) return;
          const key = e.key.toLowerCase();
          const flag = key === "b" && !e.shiftKey ? "bold"
            : key === "i" && !e.shiftKey ? "italic" : key === "x" && e.shiftKey ? "strike" : null;
          if (flag) { e.preventDefault(); toggleFormat(flag); }
        }}
        onPaste={inline && type?.richText && links ? e => { if (links.paste(e.nativeEvent)) e.preventDefault(); } : undefined}
        onChange={(e) => {
          const value = e.target.value;
          const edit = textSelection && textSelection.id === item?.id && text === item.text
            ? editRange(textSelection, (e.nativeEvent as InputEvent | undefined)?.inputType, text, value) : undefined;
          if (edit) changeText(value, edit); else changeText(value);
        }}
        onCompositionStart={() => {
          links?.compositionStart(textSelection?.id === item?.id ? textSelection ?? null : null);
          setComposing(true);
        }}
        onCompositionEnd={(e) => {
          setComposing(false);
          const value = e.currentTarget.value;
          const edit = links?.compositionEdit();
          setDrafts((d) => ({ ...d, [selectedId]: value }));
          if (item && validText(value, limit) && !readOnly) {
            if (edit) commitText(selectedId, value, edit); else commitText(selectedId, value);
          }
        }}
        onBlur={(e) => {
          if (links?.keepsEditing(e?.relatedTarget ?? null)) return;
          setTextSelection(null);
          if (!composing) {
            finishTextSession();
            setInline(false);
          }
        }}
      />
      {highlight && <div className="link-selection" aria-hidden="true" ref={overlay => {
        if (overlay && editor.current) return selectionHighlight(overlay, editor.current, highlight);
      }} />}
      <small>{count(text)} / {limit.toLocaleString("en-US")} code points</small>
    </>
  );
}
