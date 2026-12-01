// SPDX-License-Identifier: Apache-2.0
import type { Dispatch, RefObject, SetStateAction, SyntheticEvent } from "react";
import { count, type ItemV12 as Item, validText } from "nextphase-board-rules/document.ts";
import { objectType, hasText, isTable, isMindNode } from "nextphase-board-rules/objects/registry.ts";
import { codePointOffset, type TextSelection } from "nextphase-board-rules/marks.ts";

import { editorName, tableKey } from "../table";
import type { TableEntry } from "../table";
import type { CellAddress } from "nextphase-board-rules/objects/registry.ts";
import type { TableItem } from "nextphase-board-rules/document.ts";
import { editRange, editTextField, isMac, textFieldEdits, toUnits, type EditorLinks, type TextFieldChange, type TextFieldEdit } from "../text-links";
import { listKey, listShortcut, numberInput, type ListEdit, type TextAction } from "../text-lists";
import { dismissObjectTypeface } from "./typeface-control";
import { fieldTypeface, fontFamily } from "../typeface-fonts";

type Edit = { start: number; end: number };
const selection = (field: HTMLTextAreaElement) => ({ start: codePointOffset(field.value, field.selectionStart),
  end: codePointOffset(field.value, field.selectionEnd) });
type ListResult = ReturnType<TextFieldEdit>;
const pendingRanges = new WeakMap<HTMLTextAreaElement, TextFieldChange & { target: string }>();
function restoreRange(field: HTMLTextAreaElement, { text, range }: TextFieldChange) {
  field.setSelectionRange(toUnits(text, range.start), toUnits(text, range.end));
}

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
  changeCell: (value: string, list?: ListEdit, scripted?: boolean) => ListResult;
  finishCellComposition: (value: string, inserted: string, list?: ListEdit) => ListResult;
  editor: RefObject<HTMLTextAreaElement | null>;
  inline: boolean;
  text: string;
  readOnly: boolean;
  busy: boolean;
  item: Item | undefined;
  selectedId: string;
  composing: boolean;
  beginTextSession: (item: Item | undefined) => void;
  changeText: (value: string, edit?: Edit, list?: ListEdit, scripted?: boolean) => ListResult;
  setComposing: Dispatch<SetStateAction<boolean>>;
  setDrafts: Dispatch<SetStateAction<Record<string, string>>>;
  commitText: (id: string, value: string, edit?: Edit, list?: ListEdit) => ListResult;
  finishTextSession: () => void;
  setInline: Dispatch<SetStateAction<boolean>>;
  setTextSelection: Dispatch<SetStateAction<TextSelection | null>>;
  toggleFormat: (action: TextAction) => void;
  links?: EditorLinks;
  textSelection?: TextSelection | null;
};

export function ContentField({
  tableEntry, tableName, cellInvalidNotice, setMessage, editCell, changeCell, finishCellComposition, editor, inline, text, readOnly, busy, item, selectedId, composing, beginTextSession,
  changeText, setComposing, setDrafts, commitText, finishTextSession, setInline,
  setTextSelection, toggleFormat, links, textSelection,
}: Props) {
  function bindField(field: HTMLTextAreaElement | null, cell?: CellAddress) {
    editor.current = field;
    if (cell) tableEntry.editor.current = field;
    if (!field) return;
    const target = [item?.generation, cell?.row, cell?.column].join(":");
    // React attaches the ref after updating the controlled value.
    const pending = pendingRanges.get(field);
    if (pending) {
      pendingRanges.delete(field);
      if (pending.target === target && pending.text === field.value) restoreRange(field, pending);
    }
    textFieldEdits.set(field, edit => {
      const result = edit();
      if (!result || !field.isConnected) return;
      if (field.value === result.text) restoreRange(field, result);
      else pendingRanges.set(field, { ...result, target });
    });
    return () => {
      textFieldEdits.delete(field);
      if (editor.current === field) editor.current = null;
      if (cell && tableEntry.editor.current === field) tableEntry.editor.current = null;
    };
  }
  if (item && isTable(item)) {
    const draft = tableEntry.draft;
    if (!inline || !draft || draft.cell.id !== item.id) return null;
    const range = tableEntry.range.current;
    const highlight = links?.highlight ?? (range && range.start < range.end ? range : undefined);
    const close = () => { finishTextSession(); setInline(false); };
    return <>
    <textarea key={draft.cell.row + ":" + draft.cell.column} ref={field => bindField(field, draft.cell)}
      className={"table-textarea" + (draft.marks.length ? " table-styled-text" : "") + (links?.open ? " link-open" : "")}
      aria-label={editorName(item, draft.cell, tableName)} dir="auto" placeholder="Add text" value={draft.text}
      readOnly={readOnly || busy} onChange={e => {
        const before = tableEntry.current.current?.text ?? draft.text, range = tableEntry.editRange.current;
        const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
        if (range && inputType) tableEntry.editRange.current = editRange(range, inputType, before, e.currentTarget.value);
        const field = e.currentTarget;
        const list = composing || tableEntry.composition.current ? null : numberInput(before, field.value, selection(field), inputType);
        if (list?.splices.length) editTextField(field, () => changeCell(field.value, list));
        else changeCell(field.value);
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
        if (!readOnly && !busy && !cellInvalidNotice) {
          const shortcut = listShortcut(e, isMac(navigator.platform));
          if (shortcut) {
            e.preventDefault();
            tableEntry.setRange(selection(e.currentTarget));
            toggleFormat(shortcut);
            return;
          }
          const field = e.currentTarget, list = listKey(field.value, selection(field), e, true);
          if (list) {
            e.preventDefault();
            if (list.splices.length) editTextField(field, () => changeCell(field.value, list, true));
            return;
          }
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
        const field = e.currentTarget, value = field.value;
        const list = numberInput(tableEntry.composition.current?.base ?? draft.text, value, selection(field), "insertComposition");
        if (list.splices.length) editTextField(field, () => finishCellComposition(value, e.data, list));
        else finishCellComposition(value, e.data);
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
  const panelFamily = !inline && item && hasText(item) && type?.richText
    ? fontFamily(text, { typeface: fieldTypeface(text, item.marks) }) : undefined;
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
        style={panelFamily && panelFamily !== "system-ui" ? { fontFamily: panelFamily } : undefined}
        ref={bindField}
        aria-label={inline ? label === "Name" ? "Edit selected name on canvas" : "Edit selected object on canvas" : label}
        value={text}
        placeholder={inline && type?.ends || node ? "Add text" : undefined}
        readOnly={readOnly || busy}
        disabled={!item}
        onFocus={(e) => { beginTextSession(item); track(e); }}
        onSelect={track}
        onKeyDown={(e) => {
          if (inline && type?.richText && links?.key(e.nativeEvent)) { e.preventDefault(); return; }
          if (type?.richText && !composing && !e.nativeEvent.isComposing) {
            const field = e.currentTarget;
            if (e.key === "Escape" && dismissObjectTypeface(field)) { e.preventDefault(); e.stopPropagation(); return; }
            if (!readOnly && !busy) {
              const shortcut = listShortcut(e, isMac(navigator.platform));
              if (shortcut) { e.preventDefault(); toggleFormat(shortcut); return; }
              const list = listKey(field.value, selection(field), e);
              if (list) {
                e.preventDefault();
                if (list.splices.length) editTextField(field, () => changeText(field.value, undefined, list, true));
                return;
              }
            }
          }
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
          const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
          const edit = textSelection && textSelection.id === item?.id && text === item.text
            ? editRange(textSelection, inputType, text, value) : undefined;
          if (type?.richText && !composing && !(e.nativeEvent as InputEvent | undefined)?.isComposing) {
            const field = e.currentTarget, list = numberInput(text, value, selection(field), inputType);
            if (list.splices.length) { editTextField(field, () => changeText(value, edit, list)); return; }
          }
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
            if (type?.richText) {
              const field = e.currentTarget, list = numberInput(item.text!, value, selection(field), "insertComposition");
              if (list.splices.length) { editTextField(field, () => commitText(selectedId, value, edit, list)); return; }
            }
            if (edit) commitText(selectedId, value, edit); else commitText(selectedId, value);
          }
        }}
        onBlur={(e) => {
          if (links?.keepsEditing(e?.relatedTarget ?? null) || e?.relatedTarget instanceof Element &&
              e.relatedTarget.closest(".typeface-menu")) return;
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
