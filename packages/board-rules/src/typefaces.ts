// SPDX-License-Identifier: Apache-2.0
export const TYPEFACES = [
  { name: "simple", label: "Simple" },
  { name: "bookish", label: "Bookish" },
  { name: "technical", label: "Technical" },
  { name: "scribbled", label: "Scribbled" },
] as const;

export type Typeface = Exclude<typeof TYPEFACES[number]["name"], "simple">;
export type TypefaceState = Typeface | "simple" | "mixed";

export function validTypeface(value: unknown): value is Typeface {
  return value === "bookish" || value === "technical" || value === "scribbled";
}
