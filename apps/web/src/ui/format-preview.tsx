// SPDX-License-Identifier: Apache-2.0
import type { ItemV12 as Item } from "nextphase-board-rules/document.ts";
import { hasText } from "nextphase-board-rules/objects/registry.ts";
import { FLAGS, remap, segments } from "nextphase-board-rules/marks.ts";
import { cellColor, type layoutCellText } from "../table-format";
import { lineOffset } from "../text-runs";
import { cellLineHeight } from "../table";

export function CellFormatPreview({ layout, zoom, width }: { layout: ReturnType<typeof layoutCellText>; zoom: number; width: number }) {
  const height = cellLineHeight(layout.size) * zoom;
  return <div className="table-format-preview" aria-hidden="true">
    {layout.lines.map((line, index) => <div key={index} style={{ top: index * height,
      left: lineOffset(layout.align, width, line.width) * zoom }}>
      {line.pieces.map((piece, i) => <span key={i} dir={piece.direction} style={{ left: piece.x * zoom, color: cellColor(piece.style.color),
        fontFamily: piece.style.family, fontWeight: piece.style.bold ? 700 : undefined, textDecoration: piece.style.strike ? "line-through" : undefined }}>{piece.text}</span>)}
    </div>)}
    {layout.links.map((link, i) => <span key={i} className="table-preview-link" style={{ left: link.x * zoom,
      top: link.line * height + (layout.size + 2) * zoom, width: link.width * zoom }} />)}
  </div>;
}

export function FormatPreview({ item, text }: { item: Item; text: string }) {
  if (!hasText(item)) return null;
  const marks = text === item.text ? item.marks : remap(item.marks, item.text, text);
  if (!marks.some(mark => FLAGS.some(flag => mark[flag]))) return null;
  const runs: ReturnType<typeof segments> = [];
  for (const { link: _link, ...run } of segments(text, marks)) {
    const previous = runs.at(-1);
    if (previous && FLAGS.every(flag => previous[flag] === run[flag])) previous.text += run.text;
    else runs.push(run);
  }
  return <p className="format-preview" aria-hidden="true">
    {runs.map((run, i) => <span key={i} style={{
      ...(run.bold ? { fontWeight: 700 } : {}),
      ...(run.italic ? { fontStyle: "italic" } : {}),
      ...(run.strike ? { textDecoration: "line-through" } : {}),
    }}>{run.text}</span>)}
  </p>;
}
