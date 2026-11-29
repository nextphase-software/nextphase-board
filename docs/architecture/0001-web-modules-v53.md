# 0001 — Web modules contract

CONTRACT VERSION: 0001 web modules v53 (2026-11-28)

Draft for [0011-W4 v1](../briefs/0011-W4-format-table-cells.md). Inherit [web modules v52](0001-web-modules-v52.md) outside the brief's file boundary. Use the current Board controls, compositor, clipboard pipeline and transaction entry points. Keep the existing UI dependency set and split nonvisual commands from presentational components.

## TF-W1 — Formatting and paint

`table-format.ts` adapts the shared table style/mark rules to resolved table selections and the existing editor range. It computes the per-property common or mixed state, determines the result of one explicit setter or toggle, and shares styled wrapping/layout inputs across the editor, canvas and export. Keep pure calculations independent of React or clipboard. Use one styled layout run pipeline derived from `text-runs.ts`, with text direction, positions and link hit boxes aligned to actual wrapped runs. Fully unstyled tables take the current plain layout path. Do not introduce a second geometry model or alter object text layout for existing types. Draw fill before grid and selection lines, and map edit overlays to the same cell box.

Expand `use-text-entry` and its existing text editor/preview wiring for a cell draft that holds text, marks and explicit cell-format changes until commit. Keep the underlying textarea for native selection and composition and use the existing formatted preview pattern. While editing, capture the pre-input selection for mark remapping. Use the existing W27 link state for a table-cell target keyed by table and cell identity, without treating the table as a rich-text object. Close link and menu state on the conditions in [interaction v55](0001-interaction-v55.md), and keep existing object link behavior. Client admission and history go through the existing board commit and hosted session; the editor closes according to the existing commit/cancel path.

## TF-W2 — Bounded clipboard representation

The Board cell type is `application/x-nextphase-board-table-cells+json`. Its UTF-8 bytes are capped at 2,097,152 before parse or write. The value has exact keys `version, rows, columns, cells` with version integer 1. `rows` and `columns` are positive integers no greater than 50 and 20. `cells` is a nonempty row-major list of exact `{ r, c, text, marks }` records, with unique zero-based offsets inside the bounds. Its minimum r and c are zero and its maximum r/c are rows/columns minus one. `text` may be empty, in which case `marks` is empty; otherwise text and marks meet [document v25](0001-document-v25.md), including canonical link values. Never include board ids, cell ids, merge geometry, asset references, or cell style. A missing entry is a hole; a present blank entry is an explicit replacement with empty text. Reject noncanonical, oversized and malformed packets as a whole.

`table-cell-clipboard.ts` builds and reads this value, projects selected text, chooses a destination, calculates additions and produces a pure paste candidate with all writes. For copy and partial CSV, take the bounding rectangle of the actual selected logical anchors by current row/column indices. A sole selected merge projects its anchor as 1 × 1. Covered coordinates and unselected positions in a larger rectangle project empty. Copy publishes the single cell's plain text or uses the existing TSV encoding for several positions. Partial CSV uses the existing CSV writer and safety rules on this projection. No use of clipboard HTML, no evaluation and no inference of rich formatting from matching plain text.

## TF-W3 — Clipboard routes

- **Native copy event:** Only own an event whose target is the scene or a noneditable descendant, for an eligible cell-level selection outside edit and incompatible gestures. Write `text/plain` and `application/x-nextphase-board-table-cells+json` together through `clipboardData.setData` and then prevent default. Do not update or consult the existing app object clipboard for this write. The key handler yields native Copy only in that route. Inputs, textareas and editable descendants use their native fields.
- **Copy cells menu:** Close the menu, focus the existing scene and synchronously invoke native `copy` inside the activation. Success means the owned copy event ran and wrote both representations without a platform error. If the command or event is unavailable, report TF-I3's Copy notice. Use the same event representation for menu and keyboard Copy; a plain-only write is not a successful cell copy.
- **Native paste event:** When an event is already prevented, leave it alone. Native editable controls and non-scene targets retain their existing handlers. For an event on the scene or a noneditable descendant with a selected cell, range, set or axis and the exact cell MIME, consume the event even when role, gesture or paste eligibility prevents writing. A refused owned event never reaches older paste handlers. Revalidate permissions, packet and target before applying or reporting refusal. Without that cell-selection and MIME combination, preserve the W2 file/TSV, W27 link, image and object routes. Same-origin native Copy/Paste carry the Board type where the browser exposes it. If the type is absent after an external or cross-origin hop, only inherited clipboard behavior applies. A whole-table selection or blank canvas uses the inherited route.
- **Paste into cells menu:** A user activation may call `navigator.clipboard.read()` and inspect only the exact Board type or its `web ` custom prefix. No native editing targets. If read is denied, unavailable or exposes no such type, report TF-I3’s Paste menu shortcut notice without forwarding a plain payload or writing any cell. If the custom type exists but the packet is invalid, show the Board-packet refusal. If valid, recheck board/page, role, table generation and matching selection before returning focus to the scene and calling the shared cell application command directly. A failed recheck must not take focus from a later user action. Do not fake a native focus target or event. On a changed selection the operation refuses with `Could not paste cells: the selection changed.` No cached payload inferred from plain text matches.
- **Export:** Both shortcut outcomes run through the existing `useExport` opening gate first, including dialog/running state, active gesture, history, voting and access. Keep the gate’s current permission message. Under that gate the cell callback returns handled for a direct partial download, blocked for an owned refusal with no dialog, or fall-through when no cell scope applies. Invoke the existing dialog open only for fall-through. The whole-table CSV button and board panel's explicit Export entry retain their independent existing routes. Use the shared writer, formula handling and existing download/notice path. Re-read the current selection and role before download.

| Origin and browser | Keyboard Copy → keyboard Paste | Menu Copy → keyboard Paste | Keyboard Copy → menu Paste | Menu Copy → menu Paste |
| --- | --- | --- | --- | --- |
| Same-origin Chrome | Native rich route. | Same native event. If menu Copy could not invoke it, use keyboard Copy. | Use the custom type if async read exposes it. Otherwise the menu prompts for keyboard Paste. | Same as prior column after a successful menu Copy. |
| Same-origin Safari | Native same-origin rich route. | Same native event. If menu Copy could not invoke it, use keyboard Copy. | Use the custom type if async read exposes it. Otherwise the menu prompts for keyboard Paste. | Same as prior column after a successful menu Copy. |

Verify native rich transport in desktop Chrome and Safari. Verify that the menu, when denied or unable to read the custom type, shows the keyboard fallback and keeps the board unchanged; do not treat that fallback as evidence that the menu performs a direct rich paste. Clipboard HTML remains outside this representation.

## TF-W4 — Responsibility by file

| Area | Ownership |
| --- | --- |
| `App.tsx`, `state/use-editing-commands.ts`, `state/use-canvas-input.ts`, `state/use-page-keys.ts` | Wire the existing scene events, board actions and key precedence to TF-W3. Use existing command guards, staged local commit or acknowledged hosted paste. The only App wiring additions are enumerated in TF-W5. |
| `table-format.ts`, `table.ts`, `table-selection.ts`, `table-arrange.ts`, `table-cell-clipboard.ts`, `table-csv.ts`, `clipboard.ts` | Table format/layout, exact address selection, preserved arrangement, packet and CSV projection; existing full-object clipboard preserves styles on remap. |
| `state/use-text-entry.ts`, `state/use-text-links.ts`, `state/use-object-layouts.ts`, `state/use-editor-placement.ts`, `state/use-hosted-board.ts`, `text-runs.ts`, `text-links.ts`, `geometry.ts` | Editor lifecycle and text metrics; table-cell link identity; remote invalidation; render with the same geometry across scene and editor. |
| `ui/context-bar.tsx`, `ui/table-controls.tsx`, `ui/table-format-controls.tsx`, `ui/content-field.tsx`, `ui/format-preview.tsx`, `scene/inline-editor.tsx`, `scene/table-body.tsx`, `scene/board-drawing.tsx`, `scene/export-drawing.tsx`, `icons.tsx`, `apps/web/style.css` | Add only the required toolbar group, color/size/alignment/clipboard menus, cell rendering and editor appearance. Reuse the existing link bar/card and preserve current controls. |
| `state/use-board-document.ts`, `team/hosted-board.ts`, `state/use-geometry-edits.ts`, `board-export.ts`, `state/use-export.ts` | Bind guarded admission and history to the existing document entry,  Use the same table metrics at existing geometry and export call sites when required. Retain the inherited saved-versus-drawn height rule. New popovers share context menu layer 6 and use measured, viewport-bounded controls, never intercepting hit testing outside their own boxes. |
| `storage.ts`, `board-file.ts`, `team/templates-rules.ts`, `team/templates-section.tsx` | Versioned persistence boundaries only. |

A2 permits the existing `scene/table-buttons.tsx` and `state/use-table-arrange.ts` to expose viewer axis selection as in TF-I3. Limit their changes to rendering/hover for selection-only grabbers, forwarding selection modifiers, and maintaining the mutation guards.

## TF-W5 — Composition and CSS pins

The App stays at 264 newlines. Amend only the following existing lines from behavior baseline `9cc0ba7`, with the named substitutions in the same lines:

| Line | Replace or extend |
| --- | --- |
| 125 | Extend `{ tableAction, tableSize, tableData,` with `tableFormat` from useEditingCommands. |
| 126 | Pass `tableEntry` next to `tableSelection` in useEditingCommands options. |
| 133 | Replace `openExport: exporter.open` with `openExport: () => exporter.openShortcut(tableData.exportSelection)`. The export hook owns the shared opening gate and only calls the cell callback once the shortcut is allowed. |
| 136 | Pass `tableSelection, tableEntry` next to `textSelection` in useTextLinks options. Reuse the existing hosted table-entry reference. |
| 151 | Add `onCopy={tableData.copyCells}` and wrap the existing onPaste expression in `tableData.cellPaste(…)`, preserving its inside chain. |
| 225 | Pass `tableFormat={tableFormat}` beside `tableSelection={tableSelection}` to ContextBar. |
| 241 | Pass `tableEntry={tableEntry}` beside `tableEditorBox={tableEditorBox}` to InlineEditor for effective cell styles. |

The three new web files add one screen module, for 39 total. Put the one `/* Table cell formatting */` CSS block before the first `.table-menu-control` rule. Leave v52's 17-rule substring and the v51 link suffix byte-for-byte unchanged. Preserve the `sceneKeyDown` to `pointerDown` extraction boundary and fit behavior. Amend the static assertions only where the documented substitutions replace formerly exact substrings.

Use the actual project-relative paths in the [brief](../briefs/0011-W4-format-table-cells.md). Track independent test commands and evidence there.
