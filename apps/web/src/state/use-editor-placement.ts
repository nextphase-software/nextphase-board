// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { ResolvedItem as Item } from "../geometry";
import { objectType, rectangleType, hasText, textBox, hasEnds, isMindNode, isTable, fontSize } from "nextphase-board-rules/objects/registry.ts";
import { labelEditorBox } from "../connectors";
import { textUnits } from "nextphase-board-rules/styles.ts";
import type { View } from "../view";

import { cellBox, TABLE_INSET } from "../table";
import type { CellSelection } from "../table";
import type { Point } from "../selection";

type Input = {
  tableCell?: CellSelection;
  setView: (view: View) => void;
  finishTextSession: () => void;
  setTool: Dispatch<SetStateAction<string>>;
  scene: React.RefObject<HTMLDivElement | null>;
  view: View;
  size: { w: number; h: number };
  selected: Set<string>;
  item: Item | undefined;
  itemHeight: number;
  text: string;
  inline: boolean;
  setInline: Dispatch<SetStateAction<boolean>>;
  composing: boolean;
  busy: boolean;
  readOnly: boolean;
  pos: (o: { x: number; y: number }) => { left: number; top: number };
  placed?: (accepted: boolean) => void;
};

export function useEditorPlacement({
  tableCell, setView, finishTextSession, setTool, scene, view, size, selected, item, itemHeight, inline, setInline,
  composing, busy, readOnly, pos, text, placed,
}: Input) {
  const [panel, setPanel] = useState("");
  const fallbackFocus = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null),
    selector = useRef<HTMLSelectElement>(null),
    objectsButton = useRef<HTMLButtonElement>(null),
    templatesButton = useRef<HTMLButtonElement>(null),
    firstTemplateButton = useRef<HTMLButtonElement>(null),
    boardButton = useRef<HTMLButtonElement>(null),
    navButton = useRef<HTMLButtonElement>(null),
    infoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (inline && !composing) {
      editor.current?.focus();
      // A node's editor opens with the caret at the end (only a starter map selects its root's text).
      if (item && (isMindNode(item) || isTable(item))) editor.current?.setSelectionRange(editor.current.value.length, editor.current.value.length);
      else if (item && hasText(item) && !objectType(item.type).richText && item.text === objectType(item.type).initialText) editor.current?.select();
      if (item && isTable(item)) placed?.(!!editor.current);
    }
  }, [inline, selected, tableCell?.row, tableCell?.column]);
  useEffect(() => {
    if (panel === "Templates") firstTemplateButton.current?.focus();
    if (panel === "Objects") {
      if (fallbackFocus.current) {
        fallbackFocus.current = false;
        editor.current?.focus();
        if (item && hasText(item) && !objectType(item.type).richText && item.text === objectType(item.type).initialText) editor.current?.select();
      } else selector.current?.focus();
    }
  }, [panel]);
  function fallbackEditor() {
    finishTextSession();
    fallbackFocus.current = true;
    setPanel("Objects");
    setInline(false);
  }
  function edit(target = item) {
    if (!target || !hasText(target) || readOnly || busy || composing) return;
    finishTextSession();
    setPanel("");
    setInline(true);
  }
  useEffect(() => {
    if (!inline || !item || !hasText(item) || composing) return;
    const p = pos(item), rect = (objectType(item.type).richText ? editor.current : editor.current?.parentElement)?.getBoundingClientRect();
    const obscured = rect &&
      Array.from(
        document.querySelectorAll(".file,.actions,.palette,.zoom,.notice"),
      ).some((el) => {
        const r = el.getBoundingClientRect();
        return rect.left < r.right && rect.right > r.left &&
          rect.top < r.bottom && rect.bottom > r.top;
      });
    const richText = objectType(item.type).richText;
    if (isMindNode(item)) {
      if (size.w < 768 || p.left < 0 || p.top < 0 || p.left + item.width * view.z > size.w ||
        p.top + item.height * view.z > size.h || fontSize(item) * view.z < 12 || obscured) fallbackEditor();
      return;
    }
    if (hasEnds(item)) {
      const box = labelEditorBox(item.connectorLayout!.labelPoint, text), p = pos(box);
      if (size.w < 768 || p.left < 0 || p.top < 0 || p.left + box.width * view.z > size.w ||
        p.top + box.height * view.z > size.h || 18 * view.z < 12 || obscured) fallbackEditor();
      return;
    }
    if (!richText) {
      const left = p.left + 2 * view.z, top = p.top - 34 * view.z;
      if (left < 0 || top < 0 || left + Math.min(item.width, 200) * view.z > size.w ||
        top + 28 * view.z > size.h || 28 * view.z < 16 || obscured) fallbackEditor();
      return;
    }
    if (
      size.w < 768 || p.left < 0 || p.top < 0 ||
      p.left + item.width * view.z > size.w ||
      p.top + itemHeight * view.z > size.h ||
      textBox({ ...item, height: itemHeight }).width * view.z < objectType(item.type).editorMinimum.width ||
      textBox({ ...item, height: itemHeight }).height * view.z < objectType(item.type).editorMinimum.height ||
      textUnits(item.textSize) * view.z < 12 || obscured
    ) { placed?.(false); fallbackEditor(); }
    else placed?.(true);
  }, [inline, selected, view, size, composing, itemHeight, item?.width, item?.textSize, item?.connectorLayout?.labelPoint.x, item?.connectorLayout?.labelPoint.y, item?.connectorLayout ? text : undefined]);
  const tableBox = item && isTable(item) && item.tableLayout && tableCell && cellBox(item, item.tableLayout, tableCell);
  const tableEditorBox = tableBox ? { x: tableBox.x + TABLE_INSET, y: tableBox.y + TABLE_INSET,
    width: tableBox.width - 2 * TABLE_INSET, height: tableBox.height - 2 * TABLE_INSET } : undefined;
  function revealCell(box: Point & { width: number; height: number }) {
    const p = pos(box), w = box.width * view.z, h = box.height * view.z;
    if (w < 40 || h < 24 || p.left < 0 || p.top < 0 || p.left + w > size.w || p.top + h > size.h)
      setView({ x: box.x + box.width / 2, y: box.y + box.height / 2, z: 1 });
  }
  function toggle(name: string) {
    if (composing || busy) return;
    finishTextSession();
    setInline(false);
    if (name === "Templates" && panel !== name) setTool("Select");
    setPanel((p) => p === name ? "" : name);
    if (panel === name) {
      if (name === "Templates") {
        (templatesButton.current && !templatesButton.current.disabled ? templatesButton.current : scene.current)?.focus();
        return;
      }
      (name === "Objects"
        ? objectsButton
        : name === "Board"
        ? boardButton
        : name === "Information"
        ? infoButton
        : navButton).current?.focus();
    }
  }
  return { tableEditorBox, revealCell, templatesButton, firstTemplateButton, panel, setPanel, edit, toggle, editor, selector, objectsButton, boardButton, navButton, infoButton };
}
