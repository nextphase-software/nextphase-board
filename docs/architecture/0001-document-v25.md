# 0001 — Document contract

CONTRACT VERSION: 0001 document v25 (2026-11-28)

Draft for [0011-W4 v1](../briefs/0011-W4-format-table-cells.md). [Document v24](0001-document-v24.md) defines the base document. Apply its rules with the schema 19 table changes below. Older declared versions retain their own validation before upgrade.

## TF-D1 — Table cells and styles

Schema 19 adds `cellStyles` immediately after `merges`. It adds `marks` after `text` in each nonempty cell. The resulting table key order is `id, generation, type, page, columns, rows, cells, merges, cellStyles, textSize, group, section, x, y, width, height, order`. Keep the existing order of the other fields and existing non-table object shapes.

- `cells` entries are exactly `{ row, column, text, marks }`. Each address uses a current row id and column id, appears once, and is an ordinary cell or a merge anchor. Keep the 1–1,000 code-point plain-text limit, existing line-ending and Unicode rules, and visual row-major order. Empty text has no cell entry.
- `cellStyles` is a row-major array of at most one entry per ordinary cell or merge anchor. Each entry is exactly `{ row, column, fill?, size?, align? }` with at least one optional property present. `fill` is one of the eight names in `COLORS`; absence means white. `size` is one of `TEXT_SIZES` and may explicitly equal the table's `textSize`; `align` is `center` or `right` and is absent for left. Empty cells may have a style entry. Reject nulls, explicit white/left or unknown keys, duplicate addresses, out-of-order entries and covered coordinates. Canonical writers omit empty entries. `textSize` retains its table-wide fallback.
- The 20-column, 50-row, 1,000-code-point, 5,000-board-cell, geometry, and document byte limits remain v24's. Marks and style bytes count towards the existing document cap. Failed validation or admission leaves the proposed edit unapplied. Preserve the existing uncapped read-time treatment only where v24 already grants it.

## TF-D2 — Inline runs

`CellMark` is an exact record `{ start, end, bold?, strike?, color?, link? }`, in that order. Positions are zero-based Unicode code-point offsets in `text`, with start inclusive and end exclusive. Require integer endpoints within text, ordered nonoverlapping runs, at most 1,000 runs, no adjacent equal runs, and at least one attribute. `bold` and `strike` may only be true. `color` is a `COLORS` name; absent uses normal Board ink. `link` must satisfy the normalized address rule in [document v23](0001-document-v23.md#link-address-rule). Validate using its `linkAddress` implementation and compare with the value supplied. Reject lone surrogates, unknown attributes and no-op runs. Canonical writers combine identical adjacent runs and omit unformatted spans. Use the existing range/remap/link algorithms with support for cell color and a separate cell validation entry point. The earlier object mark validators and representations keep their current accepted fields.

Apply commands to whole graphemes. For a text edit, align the untouched prefix and suffix with the editor's recorded pre-edit selection when valid; otherwise use maximal common prefix and suffix without overlap. Retained characters keep their attributes. New characters inherit bold, strike and color from the immediately preceding retained character, otherwise default; link inheritance follows W27's same-link-on-both-sides rule. Clear text removes all marks and keeps cell style. Clipboard replacement supplies its own runs including the empty list.

## TF-D3 — Address and style lifecycle

Use cell ids throughout. Row and column moves retain the addresses and all styles. Duplication and table/object remap copy and remap noncovered cell entries and styles together. Merge keeps the top-left content and style and removes the others in the same operation. Split keeps the anchor content and style and gives the revealed cells defaults. Deleting an axis drops entries on that axis, with the inherited rules for the resulting merge geometry. Newly created and inserted cells inherit the table fallback. A whole-table size action updates `textSize` and removes every per-cell size override; keep all other attributes. Other size actions write explicit size on only chosen addresses, even when it currently matches the table default. The explicit value survives later fallback changes from peers. Do not normalize this value away. A deliberate whole-table action clears the overrides it observed. An edit whose canonical result is identical creates no history step.

## TF-D4 — Schema and upgrades

Add `BoardV19` and `ItemV19` as current types. Keep distinct stored item shapes for v18 and earlier; current aliases used by callers move forward, and a decoded stored v18 board keeps its legacy table/cell types. On transition 18 → 19, add `cellStyles: []` to tables and `marks: []` to each nonempty cell. All older inputs use their existing steps first. Serialize and validate at the declared version; styles/marks on a v18 table are invalid. Default size, text, merge geometry and display are equivalent immediately after upgrading. Runtime load and wire acceptance follow [sync v21](0003-sync-v21.md) and [storage v8](0001-storage-v8.md).

Test canonical round trips, equality and no-op, exact schema rejection, grapheme ranges, adjustment of retained runs, anchor cleanup, remaps, and empty styled cells. Test size fallback through legacy upgrade and whole-table size changes.
