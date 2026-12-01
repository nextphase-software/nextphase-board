// SPDX-License-Identifier: Apache-2.0
import { rangeTypeface, segments, type Mark } from "nextphase-board-rules/marks.ts";
import type { ItemV12 } from "nextphase-board-rules/document.ts";
import { hasText, isTable } from "nextphase-board-rules/objects/registry.ts";
import type { Typeface } from "nextphase-board-rules/typefaces.ts";

const families: Record<Typeface, string> = {
  bookish: '"Board Bookish"', technical: '"Board Technical"', scribbled: '"Board Scribbled"',
};
export const simpleFamily = "system-ui";
type FontStyle = Pick<Mark, "typeface" | "bold" | "italic">;
export type FontNeed = { text: string } & FontStyle;
type Load = { characters: Map<string, Promise<void>>; ready: Set<string>; fallback: Set<string>; failed: boolean };
const loads = new Map<string, Load>();
const listeners = new Set<() => void>();
let revision = 0;
const fonts = () => typeof document === "undefined" ? undefined : document.fonts;
export const typefaceRevision = {
  get: () => fonts() ? revision : 0,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
};

function fontKey({ typeface, bold, italic }: FontStyle) {
  return typeface ? (italic && typeface !== "scribbled" ? "italic " : "normal ") +
    (bold ? "700" : "400") + " 16px " + families[typeface] : undefined;
}

export function needFonts(needs: Iterable<FontNeed>): Promise<void> {
  const set = fonts();
  if (!set?.load) return Promise.resolve();
  const wanted = new Map<string, Set<string>>();
  for (const need of needs) {
    const key = fontKey(need);
    if (!key) continue;
    let characters = wanted.get(key);
    if (!characters) { characters = new Set(); wanted.set(key, characters); }
    for (const character of need.text) characters.add(character);
  }
  const waiting = new Set<Promise<void>>();
  for (const [key, characters] of wanted) {
    let entry = loads.get(key);
    if (!entry) {
      entry = { characters: new Map(), ready: new Set(), fallback: new Set(), failed: false };
      loads.set(key, entry);
    }
    if (entry.failed) continue;
    const load = entry;
    const missing = [...characters].filter(character => !load.characters.has(character));
    if (missing.length) {
      const pending = Promise.resolve().then(() => set.load(key, missing.join(""))).then(
        faces => {
          const settled = faces.length ? load.ready : load.fallback;
          for (const character of missing) settled.add(character);
        },
        () => { load.failed = true; },
      ).then(() => {
        revision++;
        for (const listener of listeners) listener();
      });
      for (const character of missing) load.characters.set(character, pending);
    }
    for (const character of characters) waiting.add(load.characters.get(character)!);
  }
  return Promise.all(waiting).then(() => {});
}

export function fontFamily(text: string, style: FontStyle = {}) {
  if (!fonts()) return simpleFamily;
  const key = fontKey(style);
  const load = key && loads.get(key);
  if (!style.typeface || !load || load.failed) return simpleFamily;
  const characters = [...text];
  return characters.some(character => load.ready.has(character)) &&
    characters.every(character => load.ready.has(character) || load.fallback.has(character))
    ? families[style.typeface] + ", " + simpleFamily : simpleFamily;
}

export function fieldTypeface(text: string, marks: readonly Mark[]) {
  const face = rangeTypeface(marks, text);
  return face === "simple" || face === "mixed" ? undefined : face;
}

export function runFonts(text: string, marks: readonly Mark[]): FontNeed[] {
  return marks.some(mark => mark.typeface) ? segments(text, marks).filter(run => run.typeface) : [];
}

export function boardFontNeeds(objects: readonly ItemV12[]): FontNeed[] {
  return objects.flatMap(o => isTable(o) ? o.cells.flatMap(cell => runFonts(cell.text, cell.marks ?? []))
    : hasText(o) ? runFonts(o.text, o.marks ?? []) : []);
}
