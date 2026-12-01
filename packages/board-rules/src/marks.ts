// SPDX-License-Identifier: Apache-2.0
import { COLORS } from "./styles.ts";
import type { CellMark } from "./objects/table.ts";
import { linkAddress } from "./text-link.ts";
import { validTypeface, type Typeface, type TypefaceState } from "./typefaces.ts";
export const FLAGS = ["bold", "italic", "strike"] as const;
export type Flag = typeof FLAGS[number];
export const FLAG_LABELS: Record<Flag, string> = {
  bold: "Bold", italic: "Italic", strike: "Strikethrough",
};
export type Mark = { start: number; end: number; bold?: true; italic?: true; strike?: true; typeface?: Typeface; link?: string };
export type { CellMark } from "./objects/table.ts";
export type TextSelection = { id: string; start: number; end: number };

function mask(mark: Pick<Mark, Flag>): number {
  return FLAGS.reduce((bits, flag, i) => bits | (mark[flag] ? 1 << i : 0), 0);
}
function flags(bits: number): Pick<Mark, Flag> {
  return {
    ...(bits & 1 ? { bold: true as const } : {}),
    ...(bits & 2 ? { italic: true as const } : {}),
    ...(bits & 4 ? { strike: true as const } : {}),
  };
}
type Format = { bits: number; color?: CellMark["color"]; typeface?: Typeface; link?: string };
const equal = (a: Format, b: Format) => a.bits === b.bits && a.link === b.link && a.color === b.color && a.typeface === b.typeface;
const formatOf = (mark: Mark & Pick<CellMark, "color">): Format => ({ bits: mask(mark),
  color: Object.hasOwn(mark, "color") ? mark.color : undefined,
  typeface: Object.hasOwn(mark, "typeface") ? mark.typeface : undefined, link: Object.hasOwn(mark, "link") ? mark.link : undefined });
function values({ bits, color, typeface, link }: Format): Pick<Mark, Flag | "typeface" | "link"> & Pick<CellMark, "color"> {
  return { ...flags(bits), ...(color === undefined ? {} : { color }),
    ...(typeface === undefined ? {} : { typeface }), ...(link === undefined ? {} : { link }) };
}
function coverage(marks: readonly (Mark & Pick<CellMark, "color">)[], length: number): Format[] {
  const points = Array.from({ length }, (): Format => ({ bits: 0 }));
  for (const mark of marks) {
    const { bits, color, typeface, link } = formatOf(mark);
    for (let i = Math.max(0, mark.start); i < Math.min(length, mark.end); i++) {
      const point = points[i];
      if (!point) continue;
      point.bits |= bits;
      if (color !== undefined) point.color = color;
      if (typeface !== undefined) point.typeface = typeface;
      if (link !== undefined) point.link = link;
    }
  }
  return points;
}
function spans(points: readonly Format[]): Mark[] {
  const result: Mark[] = [];
  for (let start = 0; start < points.length;) {
    let end = start + 1;
    while (end < points.length && equal(points[end], points[start])) end++;
    if (points[start].bits || points[start].link !== undefined || points[start].color !== undefined || points[start].typeface !== undefined)
      result.push({ start, end, ...values(points[start]) });
    start = end;
  }
  return result;
}
export function cellMarkOf({ start, end, bold, strike, color, typeface, link }: CellMark): CellMark {
  return { start, end, ...(bold ? { bold } : {}), ...(strike ? { strike } : {}),
    ...(color === undefined ? {} : { color }), ...(typeface === undefined ? {} : { typeface }), ...(link === undefined ? {} : { link }) };
}
export function validCellMarks(value: unknown, length: number, allowTypeface = true): value is CellMark[] {
  if (!Array.isArray(value) || value.length > 1000) return false;
  let previous: CellMark | undefined;
  for (const mark of value) {
    if (!mark || typeof mark !== "object" || Array.isArray(mark) ||
        !Object.hasOwn(mark, "start") || !Object.hasOwn(mark, "end") ||
        !Number.isInteger(mark.start) || !Number.isInteger(mark.end) ||
        mark.start < 0 || mark.end <= mark.start || mark.end > length ||
        Object.keys(mark).some(key => !["start", "end", "bold", "strike", "color", "typeface", "link"].includes(key)) ||
        Object.keys(mark).length < 3 ||
        Object.hasOwn(mark, "typeface") && (!allowTypeface || !validTypeface(mark.typeface)) ||
        ["bold", "strike"].some(flag => Object.hasOwn(mark, flag) && mark[flag] !== true) ||
        Object.hasOwn(mark, "color") && !COLORS.some(color => color.name === mark.color)) return false;
    if (Object.hasOwn(mark, "link")) {
      if (typeof mark.link !== "string") return false;
      const address = linkAddress(mark.link);
      if (!address.ok || address.href !== mark.link) return false;
    }
    if (previous && (mark.start < previous.end ||
        mark.start === previous.end && equal(formatOf(mark), formatOf(previous)))) return false;
    previous = mark;
  }
  return true;
}
export function validMarks(value: unknown, length: number, allowTypeface = true): value is Mark[] {
  if (!Array.isArray(value) || value.length > 1000) return false;
  let previous: Mark | undefined;
  for (const mark of value) {
    if (!mark || typeof mark !== "object" || Array.isArray(mark) ||
      !Object.hasOwn(mark, "start") || !Object.hasOwn(mark, "end") ||
      !Number.isInteger(mark.start) || !Number.isInteger(mark.end) ||
      mark.start < 0 || mark.end <= mark.start || mark.end > length ||
      Object.keys(mark).some((key) => key !== "start" && key !== "end" && key !== "link" && key !== "typeface" && !FLAGS.includes(key as Flag)) ||
      FLAGS.some((flag) => Object.hasOwn(mark, flag) && mark[flag] !== true) ||
      (Object.hasOwn(mark, "typeface") && (!allowTypeface || !validTypeface(mark.typeface))) ||
      (Object.hasOwn(mark, "link") ? typeof mark.link !== "string" || !mark.link :
        !Object.hasOwn(mark, "typeface") && !FLAGS.some((flag) => mark[flag] === true)) ||
      (previous && (mark.start < previous.end || mark.start === previous.end && equal(formatOf(mark), formatOf(previous))))) {
      return false;
    }
    previous = mark;
  }
  return true;
}
export function normalize(marks: readonly Mark[], length: number): Mark[] {
  return spans(coverage(marks, length));
}
export function formatListPrefix(marks: Mark[], text: string, start: number, end: number): Mark[] {
  if (!marks.length) return marks;
  const characters = Array.from(text);
  if (end === characters.length || characters[end] === "\n") return marks;
  const points = coverage(marks, characters.length);
  points.fill({ ...points[end], link: undefined }, start, end);
  return spans(points);
}
export function toggle(marks: readonly Mark[], length: number, start: number, end: number, flag: Flag): Mark[] {
  const points = coverage(marks, length), bit = 1 << FLAGS.indexOf(flag);
  start = Math.max(0, start); end = Math.min(length, end);
  const remove = points.slice(start, end).every(({ bits }) => bits & bit);
  for (let i = start; i < end; i++) points[i].bits = remove ? points[i].bits & ~bit : points[i].bits | bit;
  return spans(points);
}
export function formatted(marks: readonly Mark[], length: number, flag: Flag): boolean {
  const bit = 1 << FLAGS.indexOf(flag);
  return length > 0 && coverage(marks, length).every(({ bits }) => bits & bit);
}
export function formattedRange(marks: readonly Mark[], length: number, start: number, end: number, flag: Flag): boolean {
  start = Math.max(0, start); end = Math.min(length, end);
  const bit = 1 << FLAGS.indexOf(flag);
  return end > start && coverage(marks, length).slice(start, end).every(({ bits }) => bits & bit);
}
export function codePointOffset(text: string, unit: number): number {
  return Array.from(text.slice(0, unit)).length;
}
export function segments(text: string, marks: readonly (Mark & Pick<CellMark, "color">)[]): ({ text: string } & ReturnType<typeof values>)[] {
  const chars = Array.from(text), points = coverage(marks, chars.length);
  const result: ReturnType<typeof segments> = [];
  for (let start = 0; start < chars.length;) {
    let end = start + 1;
    while (end < chars.length && equal(points[end], points[start])) end++;
    result.push({ text: chars.slice(start, end).join(""), ...values(points[start]) });
    start = end;
  }
  return result;
}
export function setCellMark<K extends keyof Omit<CellMark, "start" | "end">>(
  marks: readonly CellMark[], text: string, start: number, end: number, key: K, value: CellMark[K],
): CellMark[] {
  const points = coverage(marks, Array.from(text).length);
  ({ start, end } = graphemeRange(text, start, end));
  for (let i = start; i < end; i++) {
    const point = points[i];
    points[i] = formatOf({ start: i, end: i + 1, ...values(point), [key]: value });
  }
  return spans(points);
}
export function setTypeface(marks: readonly Mark[], text: string, start: number, end: number, value: Typeface | undefined): Mark[] {
  const points = coverage(marks, Array.from(text).length);
  ({ start, end } = graphemeRange(text, start, end));
  for (let i = Math.max(0, start); i < Math.min(end, points.length); i++) points[i].typeface = value;
  return spans(points);
}

export function rangeTypeface(marks: readonly Mark[], text: string, start = 0, end = Array.from(text).length): TypefaceState {
  if (!marks.some(mark => mark.typeface)) return "simple";
  ({ start, end } = graphemeRange(text, start, end));
  const points = coverage(marks, Array.from(text).length).slice(start, end);
  const value = points[0]?.typeface;
  return points.every(p => p.typeface === value) ? value ?? "simple" : "mixed";
}
export function graphemeRange(text: string, start: number, end: number) {
  if (typeof Intl === "undefined" || typeof Intl.Segmenter !== "function") return { start, end };
  let offset = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    const next = offset + Array.from(segment).length;
    if (offset < start && start < next) start = offset;
    if (offset < end && end < next) end = next;
    if (next >= end) break;
    offset = next;
  }
  return { start, end };
}
export function remapCellMarks(marks: readonly CellMark[], before: string, after: string, edit?: { start: number; end: number }): CellMark[] {
  if (!marks.length) return [];
  const old = Array.from(before), next = Array.from(after), points = coverage(marks, old.length);
  if (before === after) return spans(points);
  let start = 0, suffix = 0;
  if (edit && Number.isInteger(edit.start) && Number.isInteger(edit.end) &&
      edit.start >= 0 && edit.end >= edit.start && edit.end <= old.length &&
      next.length >= edit.start + old.length - edit.end &&
      old.slice(0, edit.start).every((c, i) => c === next[i]) &&
      old.slice(edit.end).every((c, i) => c === next[next.length - (old.length - edit.end) + i])) {
    start = edit.start; suffix = old.length - edit.end;
  } else {
    while (start < old.length && start < next.length && old[start] === next[start]) start++;
    while (suffix < old.length - start && suffix < next.length - start &&
      old[old.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  }
  const preceding = points[start - 1], following = points[old.length - suffix];
  const format = { bits: preceding?.bits ?? 0, color: preceding?.color, typeface: preceding?.typeface,
    link: preceding?.link === following?.link ? preceding?.link : undefined };
  return spans([...points.slice(0, start), ...Array<Format>(next.length - start - suffix).fill(format),
    ...points.slice(old.length - suffix)]);
}
export function remap(marks: readonly Mark[], before: string, after: string, edit?: { start: number; end: number }, exactFlags = false): Mark[] {
  if (!marks.length) return [];
  const old = Array.from(before), next = Array.from(after), points = coverage(marks, old.length);
  if (before === after) return spans(points);
  let start = 0, end = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  while (end < old.length - start && end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]) end++;
  let prefix = start, suffix = end;
  if (edit && Number.isInteger(edit.start) && Number.isInteger(edit.end) &&
      0 <= edit.start && edit.start <= edit.end && edit.end <= old.length) {
    const kept = old.length - edit.end;
    if (next.length >= edit.start + kept && old.slice(0, edit.start).every((c, i) => c === next[i]) &&
        old.slice(edit.end).every((c, i) => c === next[next.length - kept + i])) {
      prefix = edit.start;
      suffix = kept;
    }
  }
  const flagStart = exactFlags ? prefix : start, flagSuffix = exactFlags ? suffix : end;
  const bits = [
    ...points.slice(0, flagStart).map(p => p.bits),
    ...Array<number>(next.length - flagStart - flagSuffix).fill(points[Math.max(0, flagStart - 1)]?.bits ?? 0),
    ...points.slice(old.length - flagSuffix).map(p => p.bits),
  ];
  const left = points[prefix - 1]?.link, right = points[old.length - suffix]?.link;
  const links = [
    ...points.slice(0, prefix).map(p => p.link),
    ...Array<string | undefined>(next.length - prefix - suffix).fill(left === right ? left : undefined),
    ...points.slice(old.length - suffix).map(p => p.link),
  ];
  const faces = [
    ...points.slice(0, prefix).map(p => p.typeface),
    ...Array<Typeface | undefined>(next.length - prefix - suffix).fill(points[Math.max(0, prefix - 1)]?.typeface),
    ...points.slice(old.length - suffix).map(p => p.typeface),
  ];
  return spans(bits.map((bits, i) => ({ bits, typeface: faces[i], link: links[i] })));
}
