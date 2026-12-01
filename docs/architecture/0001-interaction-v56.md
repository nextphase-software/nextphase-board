# 0001 — Interaction contract

CONTRACT VERSION: 0001 interaction v56 (2026-12-01)

Draft for [0001-W28 v1](../briefs/0001-W28-typefaces-and-lists.md). [Interaction v55](0001-interaction-v55.md) is inherited where this contract leaves its behavior in place. `fs` is the object's or cell's font size in board units.

## TL-I1 — Typeface control

**Where.** In the context bar of any selection that shows the Formatting group (stickies, shapes and texts), a **Typeface** button stands immediately before Text size. In the table bar, in both selection and editing modes, it stands immediately before Text size in the formatting group. Accessible name and tooltip `Typeface`, or the selection reason when disabled. It follows the bar's gates for Bold. When nothing chosen has text it is disabled with the reason `Add text first`.

**Look.** Context bar: 64 × 40, `Aa` at 16 px in the current face, then `⌄` at 12 px, 6 px apart. When the chosen text has two or more faces it reads `Mixed` at 16 px in Simple. Table bar: 28 high, at least 44 wide, 13 px, 4 px apart. Hover, focus and disabled looks are the bar's shared button rules (`.context button`, `.table-format-trigger`); in the table bar the open look is `.table-format-trigger[aria-expanded]`'s, in the context bar the button has no open look. The tooltip is the shared `.tooltip`, shown on hover and focus-visible; Enter and Space activate. The sizes hold over the shared `min-width`, `min-height` and `padding` rules.

**Menu.** A click opens a menu 9 px under the button, left edges aligned, moved inside the window by 8 px. 160 wide, 8 px padding and 8 px corners, background `#302d36`, 1 px border `#49454f`, the context menus' layer and shadow (`0 7px 18px #211b2b33`). Four rows in TL-D1's order, 40 high (the global button minimum, as drawn), an 8 px gap after the tick column, focus-visible the shared ring, pointer down the hovered look, 2 px apart, 8 px side padding, 4 px corners, label at 15 px in its own face, white, after a 14 px column that holds `✓` (12 px, Simple) on the current face. The current row's background is `#45414c`; a hovered or focused row uses the same. No row is ticked when the faces are mixed. The menu closes, without a choice, when the selection, the editing state, the access, the board or the chosen text changes (Undo, Redo and a remote edit included), as v55's formatting menus do; a stale choice is never applied. Roles are `menu` and `menuitemradio`; a press outside closes it. In the table bar it is one more v55 formatting menu, with v55's focus, keys and 9 px gap (12 px `⌄`).

**Focus.** When the selection is not being edited, opening focuses the current row (else the first) with v55's arrow, Home, End, Enter and Escape keys; closing returns focus to the button. While an object's text is being edited, a pointer press opens the menu without moving focus: the press and the menu prevent default, the field keeps focus and its range, and Escape in the field closes the menu first. Leaving the field by keyboard ends editing as today, so a face for part of an object's text is set by pointer; cells keep v55's keyboard menu. On opening, the target (object or cell), its text, its runs, its range and the access state are captured; a choice applies only while they are unchanged, else the menu closes with no edit. The field's blur guard treats the menu like the link bar.

**Effect.** Choosing a face sets it on:

| Selection | Text changed |
| --- | --- |
| One or more objects, not editing | All text of every chosen sticky, shape and text |
| Editing, some text selected | The selected words (whole graphemes) |
| Editing, only a caret | All text of the object or cell |
| Cells, rows, columns or a whole table, not editing | All text of every chosen cell |

While editing with nothing selected and an empty text, the control is disabled like the selection's.

Choosing Simple removes the stored face. A choice that changes nothing makes no edit. One choice is one Undo step for objects: the running text session is finished first, and typing after it starts a new session. In a cell being edited, a choice, like Bold there, changes the cell's draft and is committed with it as the one step of that edit.

## TL-I2 — List items

**Grammar.** A line is a list item when it matches `^((?:  ){0,4})(•|[1-9][0-9]{0,2}\.) ` (a space after the marker). Its level is 1 plus half the number of leading spaces (1 to 5). Its prefix is the whole match. A line is separated by `\n`. A line that matches because of older text is an item too.

**Bulleted list button.** Accessible name `Bulleted list`; tooltip `Bulleted list · ⇧⌘8` (`Ctrl+Shift+8` elsewhere), or the selection reason. Context bar: 40 × 40 icon button after Link. Table bar: 28 high, after Link while editing and after Strikethrough otherwise. The icon is the approved one: viewBox 24, lines `M9 6h11M9 12h11M9 18h11` at width 1.8 with round caps, and circles of radius 1.2 at (4.5, 6), (4.5, 12) and (4.5, 18), 20 px (16 px in the table bar). Hover, focus-visible and tooltip are the bar's shared rules. It is pressed (`aria-pressed`, background `#7051cf`, white, 8 px corners, `#6142be` while hovered, ranked over the shared hover rule; the table bar uses its trigger's pressed rule) when every affected non-blank line is an item, bulleted or numbered. Its gates are Bold's; with no text chosen it is disabled with `Add text first`.

**Commands.** `⇧⌘8` / `Ctrl+Shift+8` runs the button; `⇧⌘7` / `Ctrl+Shift+7` runs the numbered command, which has no button. They match `e.code` `Digit8` and `Digit7` with Shift and the platform modifier, no Alt, in the editors and, for a selection, where Bold's shortcut works. A line is **touched** when the caret is on it or the selection covers part of it; a non-empty selection that ends exactly at a line's start does not touch that line. Affected lines are the touched lines while editing, otherwise every line of every chosen text (objects, cells). A line of only spaces is blank; a prefix-only item is not. Blank lines are left alone, unless the only affected line is blank, which becomes an empty item.

- Bulleted: when every affected non-blank line is a bullet, remove each prefix whole; otherwise every affected line becomes a bullet, an item keeping its indent and a plain line starting at level 1. Its pressed state uses the same affected lines.
- Numbered: the same with numbers, then numbering.
- An object or cell whose new text would exceed its text limit, or a board limit, is left unchanged; the others change. Targets are taken in document order (cells in row order), each checked against the board limit after the ones before it. While editing, the command then does nothing, and text, caret and Undo stay.

**Numbering.** A run is a maximal set of numbered items at one level with only deeper items between them. After a change, every run that has a touched, added or removed line is renumbered from its first item's number as it then stands (1 to 999); later items count up by one and stop at 999. An item that becomes the first of a run by Enter, indenting or dedenting, or by the numbered command, takes 1. An item that joins a preceding run continues that run. Enter after the prefix of item 999 continues at 999. An item inserted above the start of a run becomes its first item and takes 1 (Amendment A1). Numbering runs after a list command, a list key, Delete, Backspace, Cut, Paste, composition end, or ordinary typing that changes the number of lines or creates, changes or removes a prefix, in the same commit as that edit (so `1. ` typed after an existing item at that level becomes the next number). Composition numbers once, after its final commit. A numbering change that would pass a limit is skipped, and the edit itself stands. It never runs on text changed by someone else or by reading a board.

**While typing** (an editor of a sticky, shape, text or cell that is not read-only, busy or composing, no platform modifier or Alt):

| Key | Effect |
| --- | --- |
| Space after a `-` or `*` that is alone on the line after at most 8 leading spaces, in pairs | The `-` or `*` becomes `•`, so the line is an item |
| Enter, in an item with text, caret at or before the prefix's end | An empty item of the same level and kind is added above; the caret stays on the old item's text |
| Enter, in an item with text, caret after the prefix | Any selection is deleted first. A new line with the same level and marker kind, at the caret; a numbered one gets the next number |
| Enter, in an item with no text | Level 2 or more: one level out. Level 1: the prefix goes, leaving a plain empty line |
| Backspace, caret just after the prefix, nothing selected | The prefix goes; the text stays |
| Tab / Shift+Tab, in a sticky, shape or text, when every touched line is an item | One level in (at most 5) or out (at least 1), the change clamped; the key is consumed |
| Tab / Shift+Tab, in a cell | Unchanged: next or previous cell |
| Shift+Enter | An ordinary new line |

Tab on lines that are not all items keeps today's behaviour. When a list key's own change would pass the text's limit or the board's, the key is consumed and nothing changes. The field's native Undo history restarts at a list edit; after Done, Board's Undo reverts the session (a cell's, its draft's commit). These edits keep the caret on the text it was on and belong to the running text session (in a cell, to the draft), so they share its Undo step. A toggle by button or shortcut is its own step, as TL-I1 says.

**Edits keep formatting.** A list edit is an ordered batch of splices (text and runs together), applied as one commit. Each splice remaps runs by its own range, so formatting and links on other text are unchanged, and the caret is restored from code points to UTF-16 offsets. Inserted or replaced prefixes in objects and cells take formatting without the link from the first character after the prefix, following document v26 TL-D1 (Amendment A2). A native deletion, paste or composition end is remapped as today, then its numbering splices are added to the same commit.

## TL-I3 — Drawing

**Faces.** Simple is the current system face. `Board Bookish` (Source Serif 4), `Board Technical` (JetBrains Mono at `size-adjust: 94%`) and `Board Scribbled` (Caveat at `size-adjust: 120%`) each fall back to `system-ui`. Bold and italic use a real weight or style where the face has one, else the browser's. Font size, line height, colours, insets and alignment are unchanged. Canvas, editors, export and measuring all use the same family strings ([web modules v54](0001-web-modules-v54.md) TL-W2).

**Items.** Left-aligned text, level `n`, marker width `mw` in the marker's own style, text width `W`:

- the item's text starts at `T(n) = max(1.25 × n × fs, 1.25 × (n − 1) × fs + mw + 0.4 × fs)` from the text's left edge; wrapped lines start there too and wrap in `W − T`;
- the marker is drawn with its right edge at `1.25 × (n − 1) × fs + max(0.9 × fs, mw)`, so it never reaches the text;
- if `T(n)` exceeds 60 % of `W`, or leaves less than its first character's width, the item is drawn at the largest smaller level that fits; if level 1 does not fit, the line is drawn as ordinary wrapped text with its prefix;
- the prefix's leading spaces and the space after the marker are not drawn.

Centred and right-aligned: the first line is the marker, a gap of `0.5 × fs`, then text, aligned as one piece; its width is what wraps. Wrapped lines have no indent and align as today. The level is not drawn. The same 60 % fallback applies with the marker and gap as `T`.

The marker takes the face, weight, italic and colour of its first character's run, with no underline or strikethrough, and is not part of a link's underline or hit box. In a cell, direction is the first strong letter after the prefix (digits do not count); a right-to-left item is laid out exactly as ordinary text is today, prefix included, with today's direction, source ranges, underlines and hit boxes.

Auto-height, shape fitting, the fade, cell row height and link hit boxes use these lines. When a shape's last shown line is an item, the ellipsis shortens its text pieces and never the marker; if only the marker and `…` do not fit, the text pieces are `…` alone, then nothing. Text without an item or a face is measured and drawn as before. Mind-map nodes, names, connector labels and the Objects panel's preview are ordinary text.

**Baseline.** A piece with a face is drawn with its alphabetic baseline on its line's Simple baseline (Konva's, for `system-ui` at that size), from the face's measured ascent and descent, so mixed faces, markers and words align; underlines and strikethroughs follow that line. Pieces without a face are drawn as today.

**Editors.** The field shows the plain characters, prefix included, in the text's face when all of it has one face, else Simple, and wraps without the item indent. While a cell whose text has a face or an item is edited, its row height and preview are laid out in the field's face without item indents; after Done the canvas layout is used, so the row may change height. Other cells keep W4's editor metrics exactly.

**Narrow windows.** The bar keeps its fit rule and can hide sooner, being wider. The Objects panel therefore gains the same two actions: a `Typeface` select after Text size (Simple, Bookish, Technical, Scribbled, and a disabled `Mixed` while mixed), and a `Bulleted list` button after Strikethrough in its Formatting group, in the panel's own control look, with the bar's gates and effects. The select acts on the whole selection, never a text range, and ends editing as its Text size does; the button acts like the panel's Bold. Cells have no panel fallback, as for Bold today. Its preview is unchanged and shows no face.

**Viewers** see faces and lists, with no Typeface or Bulleted list control and no shortcut, as they have no Bold today.

## TL-I4 — Travel

The cell clipboard packet stays version 1; its marks may carry `typeface` (document v26 order); a packet without it is accepted. Guarded Paste, Undo and Redo accept it.

Faces and prefixes are kept by copy and paste inside Board, Duplicate, page moves, board files, templates, history, the cell clipboard packet and export. Plain-text copies, CSV and Find see the prefix characters and no faces. Pasted plain text with an item line is an item.
