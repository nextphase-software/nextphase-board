// SPDX-License-Identifier: Apache-2.0
import { FLAGS, type Flag, type Mark, type CellMark } from "nextphase-board-rules/marks.ts";

export type RunStyle = Pick<Mark, Flag> & Pick<CellMark, "color">;
type Direction = "ltr" | "rtl";
export type Piece = { text: string; style: RunStyle; x: number; width: number; direction?: Direction };
export type RunLine = { width: number; pieces: Piece[] };
export type Measure = (text: string, style: RunStyle) => number;
const segmenter = typeof Intl !== "undefined" && Intl.Segmenter
  ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
export function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment)
    : text.match(/\p{RI}\p{RI}|\P{M}(?:\p{M}|\p{Emoji_Modifier}|\uFE0F|\u200D\P{M})*|\p{M}+/gu) ?? [];
}
const directionOf = (text: string): Direction | undefined => {
  const strong = text.match(/[\p{L}\p{N}]/u)?.[0];
  return strong && (/\p{Script=Arabic}|\p{Script=Hebrew}|\p{Script=Syriac}|\p{Script=Thaana}|\p{Script=Nko}|\p{Script=Adlam}/u.test(strong) &&
    !/\p{N}/u.test(strong) ? "rtl" : "ltr") || undefined;
};
export function layoutRuns(text: string, marks: readonly (Mark & Pick<CellMark, "color">)[], maxWidth: number, measure: Measure, cell = false): RunLine[] {
  const lines: RunLine[] = [];
  let offset = 0;
  for (const paragraph of text.split("\n")) {
    const paragraphDirection = cell ? directionOf(paragraph) ?? "ltr" : undefined;
    let lastDirection = paragraphDirection;
    const tokens = graphemes(paragraph).map((text) => {
      const mark = marks.find((m) => m.start <= offset && offset < m.end);
      const style: RunStyle = {};
      for (const flag of FLAGS) if (mark?.[flag]) style[flag] = true;
      if (cell && mark?.color) style.color = mark.color;
      offset += Array.from(text).length;
      if (cell) lastDirection = directionOf(text) ?? lastDirection;
      return { text, style, ...(cell ? { direction: lastDirection } : {}) };
    });
    offset++; // The paragraph separator also occupies one code point.
    const line = (start: number, end: number): RunLine => {
      const pieces: Piece[] = [];
      for (const token of tokens.slice(start, end)) {
        const last = pieces.at(-1);
        if (last && last.direction === token.direction && last.style.color === token.style.color &&
            FLAGS.every((flag) => last.style[flag] === token.style[flag])) last.text += token.text;
        else pieces.push({ ...token, x: 0, width: 0 });
      }
      const visual = paragraphDirection === "rtl" ? [...pieces].reverse() : [...pieces];
      if (cell) {
        // Within the paragraph order, reverse like-direction spans whose
        // reading direction is opposite to the paragraph.
        for (let start = 0; start < visual.length;) {
          let end = start + 1;
          while (end < visual.length && visual[end].direction === visual[start].direction) end++;
          if (visual[start].direction !== paragraphDirection)
            visual.splice(start, end - start, ...visual.slice(start, end).reverse());
          start = end;
        }
      }
      let width = 0;
      for (const piece of visual) {
        piece.x = width;
        piece.width = measure(piece.text, piece.style);
        width += piece.width;
      }
      return { width, pieces };
    };
    const whole = line(0, tokens.length);
    if (whole.width <= maxWidth) { lines.push(whole); continue; }
    const isBreak = (i: number) => tokens[i]?.text === " " || tokens[i]?.text === "-";
    const perLine = Math.max(1, Math.ceil(tokens.length * maxWidth / whole.width));
    let start = 0;
    while (start < tokens.length) {
      let low = start, high = Math.min(tokens.length, start + perLine);
      while (line(start, high).width <= maxWidth) {
        low = high;
        if (high === tokens.length) break;
        high = Math.min(tokens.length, high + high - start);
      }
      while (high - low > 1) {
        const mid = (low + high) >>> 1;
        if (line(start, mid).width <= maxWidth) low = mid; else high = mid;
      }
      if (low === start && cell) low++;
      if (low === start) break;
      if (low === tokens.length) { lines.push(line(start, low)); break; }
      if (!isBreak(low)) {
        let wrap = low - 1;
        while (wrap >= start && !isBreak(wrap)) wrap--;
        if (wrap >= start) low = wrap + 1;
      }
      let trimmed = low;
      while (trimmed > start && !tokens[trimmed - 1].text.trim()) trimmed--;
      lines.push(line(start, trimmed));
      start = low;
      while (start < tokens.length && !tokens[start].text.trim()) start++;
    }
  }
  return lines;
}
export function lineOffset(align: "left" | "center" | "right", maxWidth: number, lineWidth: number): number {
  return align === "center" ? (maxWidth - lineWidth) / 2 : align === "right" ? maxWidth - lineWidth : 0;
}

export type LinkSpan = { href: string; start: number; end: number; line: number; x: number; width: number; lineWidth: number };
export type LineSource = { start: number; length: number };

export function lineSources(text: string, lineTexts: string[]): LineSource[] {
  let offset = 0, start = 0;
  return lineTexts.map(line => {
    const found = text.indexOf(line, offset);
    if (found < 0) return { start, length: 0 };
    start += Array.from(text.slice(offset, found)).length;
    const length = Array.from(line).length, source = { start, length };
    offset = found + line.length;
    start += length;
    return source;
  });
}

export function linkSpans(text: string, marks: readonly Mark[], lines: RunLine[], sources: LineSource[], measure: Measure): LinkSpan[] {
  const spans: LinkSpan[] = [];
  const links: { start: number; end: number; href: string }[] = [];
  for (const { start, end, link } of marks) if (link) {
    const last = links.at(-1);
    if (last?.end === start && last.href === link) last.end = end;
    else links.push({ start, end, href: link });
  }
  if (!links.length) return spans;
  const length = Array.from(text).length;
  for (const [line, { pieces, width: lineWidth }] of lines.entries()) {
    const source = sources[line];
    if (!source) continue;
    const sourceEnd = Math.min(length, source.start + source.length);
    let offset = source.start;
    for (const piece of pieces) {
      const chars = Array.from(piece.text), pieceEnd = Math.min(sourceEnd, offset + chars.length);
      for (const link of links) {
        if (link.end <= offset) continue;
        if (link.start >= pieceEnd) break;
        const start = Math.max(offset, link.start), end = Math.min(pieceEnd, link.end);
        if (start >= end) continue;
        const prefix = measure(chars.slice(0, start - offset).join(""), piece.style);
        const width = measure(chars.slice(0, end - offset).join(""), piece.style) - prefix;
        const x = piece.direction === "rtl" ? piece.x + piece.width - prefix - width : piece.x + prefix;
        spans.push({ href: link.href, start, end, line, x, width, lineWidth });
      }
      offset += chars.length;
    }
  }
  return spans;
}
