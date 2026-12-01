// SPDX-License-Identifier: Apache-2.0
import type { PointerEventHandler, ReactNode, RefObject } from "react";
import { TEXT_INSET, TEXT_LAYOUT, type ResolvedItem as Item } from "../geometry";
import { objectType, textBox, hasText, isTable, hasEnds, isMindNode, fontSize } from "nextphase-board-rules/objects/registry.ts";
import { labelEditorBox } from "../connectors";
import { remap } from "nextphase-board-rules/marks.ts";
import { fieldTypeface, fontFamily } from "../typeface-fonts";
import { textUnits } from "nextphase-board-rules/styles.ts";
import type { View } from "../view";

import { cellLineHeight, type TableEntry } from "../table";
import { cellKey } from "nextphase-board-rules/objects/registry.ts";
import { effectiveCellStyle } from "../table-format";
import { CellFormatPreview } from "../ui/format-preview";
import type { Rectangle } from "../resize";

type Props = {
  tableEditorBox?: Rectangle;
  tableEntry?: TableEntry;
  inlineSurface: RefObject<HTMLElement | null>;
  trackPointer: PointerEventHandler;
  pos: (o: { x: number; y: number }) => { left: number; top: number };
  item: Item;
  view: View;
  itemHeight: number;
  text: string;
  nativeEditor: ReactNode;
};

export function InlineEditor({ tableEditorBox, tableEntry, inlineSurface, trackPointer, pos, item, view, itemHeight, text, nativeEditor }: Props) {
  if (isTable(item) && tableEditorBox) {
    const draft = tableEntry?.draft;
    const style = draft && effectiveCellStyle(item, draft.cell, draft.style);
    const font = textUnits(style?.size ?? item.textSize);
    const layout = draft && item.tableLayout?.styled?.get(cellKey(draft.cell));
    return <section ref={inlineSurface} className="inline table-editor" onPointerEnter={trackPointer} onPointerDown={trackPointer} onPointerMove={trackPointer}
      style={{ ...pos(tableEditorBox), width: tableEditorBox.width * view.z, height: tableEditorBox.height * view.z,
        fontFamily: draft ? fontFamily(draft.text, { typeface: fieldTypeface(draft.text, draft.marks) }) : "system-ui", fontSize: font * view.z, lineHeight: cellLineHeight(font) * view.z + "px", textAlign: style?.align }}>
      {draft && layout && draft.marks.length > 0 && <CellFormatPreview layout={layout} zoom={view.z} width={tableEditorBox.width} />}
      {nativeEditor}
    </section>;
  }
  if (!hasText(item)) return null;
  // The node editor lies exactly over the node's box, in the node look.
  if (isMindNode(item)) return (
    <section ref={inlineSurface} className="inline node-editor" onPointerEnter={trackPointer} onPointerDown={trackPointer} onPointerMove={trackPointer}
      style={{ ...pos(item), width: item.width * view.z, height: item.height * view.z, padding: `${6 * view.z}px ${8 * view.z}px`,
        fontFamily: TEXT_LAYOUT.fontFamily, fontSize: fontSize(item) * view.z, fontWeight: item.parent === null ? 700 : 400,
        color: objectType(item.type).textColor(item) }}>
      {nativeEditor}
    </section>
  );
  const richText = objectType(item.type).richText;
  const ends = hasEnds(item);
  const box = ends ? labelEditorBox(item.connectorLayout!.labelPoint, text) : textBox({ ...item, height: itemHeight });
  return (
    <section
      ref={inlineSurface}
      className={"inline" + (ends ? " connector-editor" : richText ? objectType(item.type).shapePaint ? " shape-editor" : "" : " name-field")}
      onPointerEnter={trackPointer}
      onPointerDown={trackPointer}
      onPointerMove={trackPointer}
      style={{
        left: pos(ends || richText ? box : item).left + (ends || richText ? 0 : 2) * view.z,
        top: pos(ends || richText ? box : item).top + (ends || richText ? 0 : -34) * view.z,
        width: (ends || richText ? box.width : Math.min(item.width, 200)) * view.z,
        height: (ends || richText ? box.height : 28) * view.z,
        fontFamily: richText ? fontFamily(text, { typeface: fieldTypeface(text,
          text === item.text ? item.marks : remap(item.marks, item.text, text)) }) : TEXT_LAYOUT.fontFamily,
        fontSize: (richText ? textUnits(item.textSize) : 18) * view.z,
        textAlign: item.align,
        color: objectType(item.type).textColor(item),
      }}
    >
      {objectType(item.type).shapePaint && !item.text && <span className="shape-placeholder" aria-hidden="true">Add text</span>}
      {nativeEditor}
    </section>
  );
}
