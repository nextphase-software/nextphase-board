# 0001 — Document contract

CONTRACT VERSION: 0001 document v26 (2026-12-01)

Draft for [0001-W28 v1](../briefs/0001-W28-typefaces-and-lists.md). [Document v25](0001-document-v25.md) defines the base document. Apply its rules with the schema 20 changes below. Older declared versions keep their own validation before upgrade.

## TL-D1 — Typeface on formatting runs

`packages/board-rules/src/typefaces.ts` (new) exports `TYPEFACES`, the ordered list `simple` (label `Simple`), `bookish` (`Bookish`), `technical` (`Technical`), `scribbled` (`Scribbled`), and the type `Typeface` of the three stored names `bookish`, `technical`, `scribbled`. Simple is the absence of a stored name and is never stored.

- A `Mark` may carry `typeface: Typeface`. Canonical key order: `start, end, bold, italic, strike, typeface, link`, absent keys omitted.
- A `CellMark` may carry `typeface: Typeface`. Canonical key order: `start, end, bold, strike, color, typeface, link`, absent keys omitted.
- A run needs at least one of its optional keys. Two adjacent runs that are equal in every optional key, typeface included, are one run. `normalize`, `segments`, `toggle`, `spans` and every comparison of runs treat typeface as they treat link.
- `typeface` is accepted only in schema 20, only on the rich-text types that accept `link` (sticky, shape, text) and on table cells. Any other value, an explicit `simple`, null or an unknown key is invalid, as is any typeface in a document that declares schema 19 or lower.
- `setTypeface(marks, text, start, end, value)` in `marks.ts` sets or (value undefined) removes the typeface over the whole graphemes of the range, leaving every other run value.
- **Typing.** `remap` follows the validated edit range for typeface as it does for link, and gives inserted text the typeface of the character before the range, else of the first character of the old text; bold keeps its own rule. A repeated-character insertion (an `a` before a differently faced `aa`) takes the face by the range. `remapCellMarks` gives inserted text the typeface of the character before it. Text that becomes empty keeps no run.
- **List prefixes.** A list splice that inserts or replaces a prefix gives its new prefix characters the typeface, bold, italic, strikethrough and color of the first character of the line's text after the prefix, omitting any link. This applies to object text and cells, using the attributes each supports. When that text is empty, the existing rules apply. Typing, pasting and renumbering retain their existing remap rules (Amendment A2).
- **Version boundaries.** Schema 19 cell styling (bold, strike, color, link) keeps its own rules; only `typeface` is added at 20. Canonical serializers, the schema 20 size projection (`document.ts`, where the version list already decides it), `cellMarkOf`, `markOf`, the codec's attribute keys, the adapter's write keys and the guarded-paste raw-attribute check all gain `typeface` for 20 only. In the shared document a Y.Text format with a null value is a removal of that attribute, as for the other attributes; a stored null is invalid.
- **Inside the rules package** `objects/table.ts` may import the `Typeface` type (type only) from `typefaces.ts`.

## TL-D2 — Lists are text

`packages/board-rules/src/list-lines.ts` (new) exports the item grammar of interaction v56 TL-I2 as a pure function.
A list item is a property of a line of text as characters; nothing else is stored, and no validation, limit or canonical form changes. The grammar, level and layout rules are [interaction v56](0001-interaction-v56.md) TL-I2 and TL-I3. The characters count toward the existing text limits.

## TL-D3 — Schema 20

Schema 20 is schema 19 plus TL-D1. `upgrade` takes any accepted older board through v25's chain to schema 19 and then sets `schemaVersion` to 20, changing no object. `empty()` creates schema 20. `BoardV20` is the live type. A schema 20 board with no typeface run is equal to its schema 19 form apart from `schemaVersion`.
