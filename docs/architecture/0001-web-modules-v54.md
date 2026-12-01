# 0001 — Web modules contract

CONTRACT VERSION: 0001 web modules v54 (2026-12-01)

Draft for [0001-W28 v1](../briefs/0001-W28-typefaces-and-lists.md). Inherit [web modules v53](0001-web-modules-v53.md) outside the brief's file boundary.

## TL-W1 — New modules

| File | Holds |
| --- | --- |
| `packages/board-rules/src/typefaces.ts` | TL-D1's names and labels; no browser types |
| `packages/board-rules/src/list-lines.ts` | TL-I2's grammar; no browser types |
| `apps/web/src/text-lists.ts` | Pure, over that grammar: item indent and marker metrics, list commands, list keys, numbering and the splice helper that remaps runs one change at a time. No React, Konva or DOM |
| `apps/web/src/typeface-fonts.ts` | The family string for a face; loading; `typefaceRevision` store (`subscribe`, `get`); no React |
| `apps/web/src/ui/typeface-control.tsx` | The context bar's button and menu and the list button; the table menu panel reuses its row markup. A screen part: no hooks or state (ref callbacks, as `table-format-controls.tsx`) |

`tests/modules.test.mjs`: one more screen part (40), `typefaces.ts` added to the rules package's full and top-level inventories, as is `list-lines.ts`, and the object-module import assertion allows `objects/table.ts` the type-only import of `typefaces.ts`. The 22 scene parts, the 13 object types, the no-effects checks and the App byte constraint stay. App.tsx is **unchanged**, all 264 newlines. The wiring travels through values App already passes:

- `toggleFormat` accepts `TextAction = Flag | "bullet" | "number" | { typeface: Typeface | undefined }`; the Formatting, page-key and field callers pass the new actions. For a selected table it maps to v55's table formatting entry, for the new kinds `typeface` and `list`.
- `selectionFormats` gains `typeface: Typeface | "simple" | "mixed"`, `list: boolean` and `hasText: boolean`, computed in `use-selection.ts` next to the flags, over the text selection while editing, as the flags are. `Record<Flag, boolean>` in the props becomes that wider type.
- `TableFormatAction` gains `{ kind: "typeface"; value: Typeface | undefined }` and `{ kind: "list"; value: "bullet" | "number" }`; `TableFormatState` gains `typeface` and `list`.

The Objects panel gains the two controls of TL-I3 "Narrow windows" through the same two props.

## TL-W2 — Fonts in the build

[Toolchain v7](0001-toolchain-v7.md) owns packages, copying, `fonts.css` and notices. `typeface-fonts.ts` uses `document.fonts.load` for the faces, weights, styles and text in use:

- The module is free of DOM use at import and, without `document.fonts` (Node), answers a constant snapshot and loads nothing.
- **Needs.** For each face, weight (400, 700) and style (normal, italic) in use, the set of characters drawn. Settled characters are requested once per key. `document.fonts.load(font, text)` is called with the missing characters, so Unicode subsets load only when needed. Only a rejected load fails the key for the page's life. A load that returns no face settles the requested characters in `system-ui`. Later characters for that key still load (Amendment A2).
- **Surfaces.** Needs come from canvas runs, the `Aa` trigger's face, an open menu, and an editor field's own family and text. A run is drawn and measured with the requested family when all its characters have settled and at least one loaded the face. The browser draws unsupported characters using the family string's fallback. A pending run, a failed key or a run with only fallback characters uses plain `system-ui`.
- **Requests.** `use-object-layouts.ts` passes the runs it lays out to `needFonts`, which is idempotent and starts loads in a microtask; no effect hook is added. Opening a Typeface menu asks for the three faces' regular style and the letters `Aa` and the row names. A board without a face or an open menu makes no font request.
- **Settling.** Each settled load raises the revision once; `use-object-layouts.ts` reads it through `useSyncExternalStore` and drops measurements. Until then the text is measured and drawn in `system-ui`, so canvas and editor agree at every moment. The saved geometry is not changed by a load (the existing display-only height rule), only by an ordinary edit.
- **Export.** At the command, the run captures the document, page, selection and options, as today. It then waits until every need of that captured drawing has settled and computes layouts and bounds from the captured document with the same font state. It never uses a layout computed before the wait, ignores later peer edits, and fails for no font.

The measurement cache's key and every Konva `Text` that draws a run include the family string, `"Board Bookish", system-ui` and its two like forms.

## TL-W3 — Layout

Item layout is **opt-in**: only the sticky, shape, text and cell canvas layouts pass it. Mind-map nodes, names, connector labels, the Objects preview and the cell editor use the plain paths. A list line's first `Piece` is the prefix exactly as in the source text, with `marker` (the string to draw) set and `x`, `width` as drawn; callers draw `marker ?? text`. A line of an item carries its indent so `lineOffset`, link spans, the cell layout and the shape fitter place it unchanged in form; `linkSpans` skips marker pieces while counting their code points. `lineSources` results are unchanged in meaning. `objects/shape.ts` fits with the same lines; its last-line ellipsis is applied to text pieces only, keeping the marker piece and the line's indent, and its link sources as before.

`use-object-layouts.ts` uses run layout (not Konva wrapping) for any text with a typeface run or an item line, as it does for bold, and includes the font revision in its inputs. `table.ts` does the same for a cell. `find.ts`, hit testing, the vote anchor and connector labels keep their rules.

## TL-W4 — Editing

`content-field.tsx` asks `text-lists.ts` for a list key before its existing handlers (after the link and composition checks), applies an ordered batch of splices (TL-I2 "Edits keep formatting") that yields text and runs together and one commit, and restores the caret in the field. The programmatic change never loses focus or the Undo session. Both the object field and the cell field do this; `table.ts` `tableKey` is unchanged. The inline editors set the family string of TL-I3.

## TL-W5 — Responsibility by file

| Area | Ownership |
| --- | --- |
| `state/use-editing-commands.ts`, `state/use-selection.ts`, `state/use-page-keys.ts`, `state/use-geometry-edits.ts` | The new actions, state, shortcuts and change path |
| `state/use-object-layouts.ts`, `state/use-export.ts`, `text-runs.ts`, `table.ts`, `table-format.ts`, `text-links.ts`, `geometry.ts` | Layout, measuring, font wait; `objects/shape.ts` (rules package) fits |
| `ui/context-bar.tsx`, `ui/table-format-controls.tsx`, `ui/content-field.tsx`, `ui/format-preview.tsx`, `ui/objects-panel.tsx`, `icons.tsx` | Controls |
| `scene/note-body.tsx`, `scene/shape-body.tsx`, `scene/table-body.tsx`, `scene/inline-editor.tsx` | Drawing |
| `table-cell-clipboard.ts`, `storage.ts`, `board-file.ts`, `team/templates-rules.ts` | Version and run acceptance only |
| `style.css` | One `/* Typefaces and lists */` block immediately before `/* Table cell formatting */`; v53's blocks byte for byte; the file still ends with the link rules |

The `modules.test.mjs` source-text checks of `use-editing-commands.ts` and `use-page-keys.ts`, the `style.css` slices in `tables`, `table-arrange`, `text-links`, `pages`, `tidy-up`, `video-playback`, `workshop-spotlight` and `workshop-voting` tests keep their assertions, as do the link-line source checks in `text-links.test.mjs`, X5-U17's relative-order check in `table-csv.test.mjs` and the no-effects checks; the exact new control order is asserted in X14-W2. The new CSS block is placed so each slice is unchanged.

Measured bars: at 1440 × 900 the sticky bar grows from 877 to 989 units wide and the shape bar from 1,004 to 1,116, the cell bar from 495 to 575; they keep v55's fit rules at other widths.
