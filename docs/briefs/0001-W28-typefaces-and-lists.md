BRIEF VERSION: 0001-W28 v1 (2026-12-01)
# 0001-W28 — Typefaces and lists in text

Status: Draft for G2. Implementation starts on an explicitly launched milestone branch after this brief and its contracts are committed.

## Outcome

On single-user and team boards, text in a sticky, shape, text object or table cell can be set in Simple, Bookish, Technical or Scribbled, whole or in part, and its lines can be bulleted or numbered list items, nested and wrapped.

## Requirements

Read [AGENTS.md](../../AGENTS.md), [CONTRIBUTING.md](../../CONTRIBUTING.md), [DESIGN.md](../../DESIGN.md) and these contracts. Inherited rules and limits apply except where they specify a change.

| Owner | Governs |
| --- | --- |
| [Document v26](../architecture/0001-document-v26.md) | Schema 20, typeface runs |
| [Interaction v56](../architecture/0001-interaction-v56.md) | Controls, list rules, keys, drawing |
| [Web modules v54](../architecture/0001-web-modules-v54.md) | New modules, wiring, font loading, layout |
| [Toolchain v7](../architecture/0001-toolchain-v7.md), [lock v6](../architecture/0001-dependency-lock-v6.json), [inventory v6](../architecture/0001-dependency-inventory-v6.json), [notices v4](../architecture/0001-runtime-notices-v4.txt), [v5](../architecture/0001-runtime-notices-v5.txt) | Font packages, build, licences |
| [Sync v22](../architecture/0003-sync-v22.md), [API v20](../architecture/0003-api-v20.md), [storage v9](../architecture/0001-storage-v9.md), [board file v10](../architecture/0006-board-file-v10.md), [team templates v8](../architecture/0008-team-templates-v8.md) | Schema 20 acceptance |

Behavior baseline is public `3292468`. Record the G2 prerequisite base separately.

## Deliverables and boundaries

Outside the named new controls, the existing screens' markup stays exactly as at the base: the reviewer's A–J comparison allows only the masks listed under validation. The Typeface button, its menu and the Bulleted list button in the context bar, table bar and Objects panel are the named new controls. The A–J masks are: (1) those new nodes, removed before comparing; (2) the context and table bars' own left, width and fit, compared as the union of both builds' bar boxes; (3) saved records, board files and exports compared with `schemaVersion` read as 20 and every checksum recomputed from the compared document; the new panel nodes are hidden in both builds before capture. Feature screenshots are never masked. The character counts in the approved mock-up's frames 4 and 6 are illustrative: real prefixes count.

One branch and worktree. New source files carry the project's SPDX header.

- **New** `packages/board-rules/src/{typefaces,list-lines}.ts`, `apps/web/src/text-lists.ts`, `apps/web/src/typeface-fonts.ts`, `apps/web/src/ui/typeface-control.tsx`, `tests/typefaces.test.mjs`, `tests/text-lists.test.mjs`, `tests/server/typefaces.test.ts`.
- **Build and dependencies** `apps/web/package.json`, `package-lock.json`, `apps/web/index.html`, `scripts/{build-web,serve-web,check-notices}.mjs`.
- **Board rules** `packages/board-rules/src/{document,marks}.ts`, `packages/board-rules/src/objects/{table,registry,shape}.ts`.
- **Shared document and room** `packages/board-sync/src/{codec,document-adapter,undo}.ts`, `packages/board-room/src/{edits,history,protocol,repair,room,snapshots}.ts`: run and version acceptance. Amendment A1 also authorizes the [sync v22](../architecture/0003-sync-v22.md) text-update algorithm in `document-adapter.ts` for object text and cells, and its commit plumbing in `packages/board-sync/src/session.ts` if needed.
- **Server boundaries** `apps/server/src/routes/boards.ts`, `apps/server/src/templates.ts`.
- **Web** `apps/web/src/{table.ts,table-format.ts,table-cell-clipboard.ts,text-runs.ts,text-links.ts,geometry.ts,icons.tsx,storage.ts,board-file.ts}`, `apps/web/src/state/{use-editing-commands,use-selection,use-page-keys,use-geometry-edits,use-object-layouts,use-export}.ts`, `apps/web/src/ui/{context-bar,table-format-controls,content-field,format-preview,objects-panel}.tsx`, `apps/web/src/scene/{note-body,shape-body,table-body,inline-editor}.tsx`, `apps/web/src/team/{hosted-board.ts,templates-rules.ts}`, `apps/web/style.css`.
- **Test registration** `vitest.node.config.ts`, `vitest.workerd.config.ts` (the one new server suite in both lists).
- **Focused regressions** `tests/{room,marks,text-runs,document,table-format,text-links,text-link-rules,board-file,storage,team-templates,board-export,modules,find}.test.mjs`, `tests/README.md`, `docs/guides/try-board.md`.
- **Schema pins only** `tests/{activities,board-catalog,connector-styles,connectors,images,link-cards,mind-map,pages,room-imports,room-videos,shapes,strokes,tables,team-import,video}.test.mjs` and `tests/server/{drawing-layout,mind-maps,pages,shared,tables,text-links}.test.ts`. Move live and current pins and the next unsupported version (now 21) only; keep intentional old-version fixtures. Escalate if another path is needed.

App.tsx is not changed (264 newlines). No dependency beyond the three named, no service or storage migration, no image file. Font files are never committed.

## Acceptance and review scenarios

Use a fresh named board per row, at 100 % zoom. **Place the text** means: choose the Sticky tool, click the canvas, type the lines, press Done. Fixture lines `F`: `Launch checklist`, `Book the room`, `Invite speakers and confirm their travel dates`, `Print badges`.

| ID | Exercise and verify |
| --- | --- |
| N14-S1 | Place F in three stickies A, B and C (each: Sticky tool, click empty canvas, type F, Done). Select A, open Typeface: four rows in their faces, Simple ticked; choose Bookish: A draws in it and `Aa` takes the face. Repeat Technical, Scribbled, Simple, then one Undo reverses one choice. Set B to Technical; Shift-click A and B: `Mixed`, no tick; choose Scribbled: both change. Repeat a face on a Square and a text object. An empty sticky's two controls are disabled with `Add text first`. Reduce the window to 1,000 wide, select the Square: the Objects panel's Typeface select and Bulleted list button do the same. |
| N14-S2 | Place F in a sticky; Bold on `room` and Link `https://example.com/` on `Print` while editing, then Done. Double-click, select `Launch`, choose Bookish: only it changes, Bold and the link stay. Done: the control reads `Mixed`; open the menu: no tick. Double-click, put the caret in line 2, choose Technical: all the text changes. |
| N14-S3 | Place F with line 3 as `- Invite speakers and confirm their travel dates and hotel` typed as a bullet. Double-click, put the caret at the end of line 2 and press ⇧⌘8. Only line 2 changes to a bullet. Line 3 keeps its existing bullet. The button is pressed with the caret on line 2. Enter, type `Second`: an item. Enter, Enter: the empty item goes, a plain line stays. Type `- a`, Enter, `b`: items. Caret just after `b`'s prefix, Backspace: plain. Caret on `a`, Tab five times: level stops at 5; Shift+Tab six times: stops at 1. Done: items hang, line 3 wraps under its own text, the sticky grows. |
| N14-S4 | Place one sticky with three plain lines. Double-click, caret in line 1, type at the end Enter, `1. one`, Enter, `two`, Enter, `three`: 1 to 3. Caret after item 1's text, Enter, type `new`: 1 to 4. Select `two` with its line break and delete it: renumbered 1 to 3. Select line 1 only, ⇧⌘7: 1 and the rest continue. Done; press Bulleted list: every line is a bullet; press again: none. |
| N14-S5 | Square with three bullets, the first long, centred: each is centred with its bullet. Align right. Double-click, Bold one item's text, Strikethrough another's, Link a third's to `https://example.com/`, Done. Formatting and underline are on the words only; clicking the linked words opens the link. Drag a corner to 120 wide: the long item wraps, and shown items keep their bullets. |
| N14-S6 | Draw a 4 × 4 table, fill the W4 fixture (`Task, Owner, Status, Due`; then its three rows). Click A2, Shift-click B3, Typeface Bookish, Bulleted list: four cells. Double-click A2: both controls are in the bar; caret at the end, Enter, type `x`: an item; Tab: B2 is edited; Done. Select A2:B3, Cell actions, Copy cells; click D4, Paste into cells; if the notice says to try the keyboard shortcut, click D4 once and press Cmd/Ctrl+V: faces and items arrive. Export selected cells as CSV: decoded fields start with `• ` (A2 and its added item are one quoted field). |
| N14-S7 | In a fresh browser context, Network open, new board: no font request. Place a sticky, select it, open Objects and choose Scribbled in the Typeface select, then Bulleted list: only Caveat files are requested. Undo and Redo both changes. Save, reload, Save a copy to file, open it in a second fresh context: unchanged. In a third fresh context with the Caveat response held for two seconds, Export PNG waits and shows the face; Export PDF: faces and items as on the canvas. |
| N14-S8 | Team board, Ana owner, Ben editor, Mia viewer. Ana places sticky A with Scribbled and a list. Ben places sticky B (Sticky tool, type one line, Done), double-clicks A after Ana finishes and adds an item: both converge. Mia selects A: neither control, and ⇧⌘8 does nothing. Ana saves a selection as a template and places it: faces stay. A room seeded at schema 19 from the baseline build's runtime, reopened on the candidate: after one edit and its save acknowledgement it serves schema 20. |

| Criterion | Evidence that shows it |
| --- | --- |
| 0001-W28-AC01 | N14-S1, N14-S2, N14-S6, N14-S7, X14-W1, X14-W2 |
| 0001-W28-AC02 | N14-S3, N14-S4, N14-S5, N14-S6, X14-W3, X14-W4 |
| 0001-W28-AC03 | N14-S7, N14-S8, X14-W5, X14-W6, S486, S487 |

## Guide rows

Add one row to Part 1 and one to Part 2 of `docs/guides/try-board.md`.

| Guide | Try | Expected |
| --- | --- | --- |
| Part 1 | Choose the Sticky tool, click the canvas, type `Plan`, Enter, `Book the big meeting room for Friday`, choose Done. Open Typeface and choose Bookish. Double-click the sticky, click at the end of the second line and press ⇧⌘8 (Ctrl+Shift+8). Press Enter, type `Another`, choose Done. | The text changes to the serif face. The second and third lines are bullets, and the long one wraps under its own text. |
| Part 2 | Ana (owner) and Ben (editor) open the same board. Ana adds a sticky, types two lines, chooses Done and chooses Scribbled. Ben selects it and chooses Bulleted list. Mia (viewer) opens the board and clicks the sticky. | Everyone sees the handwriting face and both bullets. Mia has no Typeface or Bulleted list control. |

## Existing checks

- Tests pinning `system-ui`, the bar's control order, the 39 screen parts, the Table cell formatting CSS block, the `marks` key lists and the lock, inventory and notices versions are amended where, and only where, the contracts change them. X5-U17's, T-U28's and W27's CSS and App pins keep their other assertions.
- `marks.test` and `text-runs.test` keep every current assertion for text without a face or an item.

## Focused check commands

Use names beginning with the IDs.

- **X14-W1** typeface rules: validation at schema 19 and 20, merge, remap, normalize, upgrade.
- **X14-W2** controls: state and mixed, actions on objects, ranges and cells, disabled reasons, module counts.
- **X14-W3** grammar, commands, numbering and keys in `text-lists.ts`, with runs and links kept.
- **X14-W4** layout: hang, wrap, alignments, wide markers, cap, right-to-left cells, marker never underlined.
- **X14-W5** travel: file, template, clipboard, export wait, font build output (file set and `fonts.css` against the packages).
- **X14-W6** `room.test` loads a stored schema 19 board, built in the old shape (never by deleting keys from a current board) with styled cells and existing Y.Text identities, without the stack, and adopts schema 20 in one change.
- **S486** room adoption to schema 20, refusal of a face below it, history deduplication, repair (both runners).
- **S487** two peers editing a face and a list; viewer refusal; undo.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node --test tests/typefaces.test.mjs tests/text-lists.test.mjs tests/marks.test.mjs tests/text-runs.test.mjs tests/document.test.mjs tests/table-format.test.mjs tests/tables.test.mjs tests/text-links.test.mjs tests/text-link-rules.test.mjs tests/board-file.test.mjs tests/storage.test.mjs tests/team-templates.test.mjs tests/board-catalog.test.mjs tests/board-export.test.mjs tests/modules.test.mjs tests/find.test.mjs tests/room.test.mjs
npm run test:server:node -- tests/server/typefaces.test.ts -t 'S486|S487'
npm run test:server:workerd -- tests/server/typefaces.test.ts -t 'S486|S487'
npm run build
npm run build:fixtures
npm run build:server
npm run audit:licenses
git diff --check
```

The independent review runs this scenario on the exact candidate in Chrome, and once on the baseline, where its rows must fail. Regression slices: W27 links in text and W4 cell formatting. Check Safari for the faces and the list keys. No broader matrix is preauthorized.

## Implementation record

Append the branch, prerequisite revision, validated source revision, commands and results, exclusions and final tip.

### Implementer handoff

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0001-W28-typefaces-and-lists` |
| Behavior baseline | `3292468` |
| Committed G2 prerequisite | `40398dc5d752884ba5a13f5f3eae785bb554bfd6` |
| Amendment A1 | `875ba5fa422c808de9cb7edb7c7fd91b376cc712` |
| Validated source and tests | `18a2ac21829097463836b6ee5e5559e7b48e0cf3` |
| Toolchain | Node 26.13.0 and npm 11.20.0 |
| Dependencies added | `@fontsource/caveat@5.3.0`, `@fontsource/jetbrains-mono@5.3.0`, `@fontsource/source-serif-4@5.3.1`, all OFL-1.1 |

Schema 20 carries typeface runs on rich-text objects and table cells. Lists
use saved text prefixes. Edits preserve mark and link ranges, and the shared
adapter preserves word identities across prefix changes. Picture export
waits for the captured text's fonts before measuring that captured board.
The CSS and font copies are generated in the build output. No font files
are tracked. The `App.tsx` file matched the prerequisite revision.

| Command | Result |
| --- | --- |
| `npm ci --ignore-scripts --no-audit --no-fund` | Exit 0. 121 packages added. |
| `npm run typecheck` | Exit 0 across five workspace scripts. |
| Focused `node --test` command above | Exit 0. 377 passed, 0 failed, 0 skipped across 17 files. This includes 16 X14 checks. |
| `npm run test:server:node -- tests/server/typefaces.test.ts -t 'S486\|S487'` | Deferred. 0 tests run. |
| `npm run test:server:workerd -- tests/server/typefaces.test.ts -t 'S486\|S487'` | Deferred. 0 tests run. |
| `npm run build` | Exit 0. Application bundle and 56 font files. |
| `npm run build:fixtures` | Exit 0. Fixture and regression bundles and 56 font files. |
| `npm run build:server` | Exit 0. Node and Worker bundles with notices verified. |
| `npm run audit:licenses` | Exit 0. Accepted lock, inventory, font output and notices verified for the application, Node and Worker artifacts. X14-W5 also audited both web build settings. |
| `git diff --check` | Exit 0. No whitespace errors. |

Chrome N14-S1–S8, baseline negatives, A–J, the W27 and W4 browser regression
slices, and Safari remain for the independent review. The Supabase CLI and
broader suites were unrun. Amendment A1 resolved the three escalations.
The configured codebase graph executable was absent. Source discovery used
targeted repository reads. The public-boundary hooks passed. Git could
not acquire an automatic packed-ref maintenance lock, and the source
branch ref was verified after the commit.

The commit containing this record is the final branch tip at handoff.

#### Changed files

The following paths changed from the G2 prerequisite through the validated
source revision. The handoff updates this brief.

```text
apps/server/src/templates.ts
apps/web/index.html
apps/web/package.json
apps/web/src/board-file.ts
apps/web/src/geometry.ts
apps/web/src/icons.tsx
apps/web/src/scene/inline-editor.tsx
apps/web/src/scene/note-body.tsx
apps/web/src/scene/shape-body.tsx
apps/web/src/scene/table-body.tsx
apps/web/src/state/use-editing-commands.ts
apps/web/src/state/use-export.ts
apps/web/src/state/use-geometry-edits.ts
apps/web/src/state/use-object-layouts.ts
apps/web/src/state/use-page-keys.ts
apps/web/src/state/use-selection.ts
apps/web/src/storage.ts
apps/web/src/table-cell-clipboard.ts
apps/web/src/table-format.ts
apps/web/src/table.ts
apps/web/src/team/templates-rules.ts
apps/web/src/text-lists.ts
apps/web/src/text-runs.ts
apps/web/src/typeface-fonts.ts
apps/web/src/ui/content-field.tsx
apps/web/src/ui/context-bar.tsx
apps/web/src/ui/format-preview.tsx
apps/web/src/ui/objects-panel.tsx
apps/web/src/ui/table-format-controls.tsx
apps/web/src/ui/typeface-control.tsx
apps/web/style.css
docs/architecture/0001-interaction-v56.md
docs/briefs/0001-W28-typefaces-and-lists.md
docs/guides/try-board.md
package-lock.json
packages/board-room/src/edits.ts
packages/board-room/src/history.ts
packages/board-room/src/room.ts
packages/board-rules/src/document.ts
packages/board-rules/src/list-lines.ts
packages/board-rules/src/marks.ts
packages/board-rules/src/objects/shape.ts
packages/board-rules/src/objects/table.ts
packages/board-rules/src/typefaces.ts
packages/board-sync/src/codec.ts
packages/board-sync/src/document-adapter.ts
packages/board-sync/src/undo.ts
scripts/build-web.mjs
scripts/check-notices.mjs
scripts/serve-web.mjs
tests/README.md
tests/activities.test.mjs
tests/board-catalog.test.mjs
tests/board-export.test.mjs
tests/board-file.test.mjs
tests/connector-styles.test.mjs
tests/connectors.test.mjs
tests/document.test.mjs
tests/find.test.mjs
tests/images.test.mjs
tests/link-cards.test.mjs
tests/mind-map.test.mjs
tests/modules.test.mjs
tests/pages.test.mjs
tests/room-imports.test.mjs
tests/room-videos.test.mjs
tests/room.test.mjs
tests/server/drawing-layout.test.ts
tests/server/mind-maps.test.ts
tests/server/pages.test.ts
tests/server/shared.test.ts
tests/server/tables.test.ts
tests/server/text-links.test.ts
tests/server/typefaces.test.ts
tests/shapes.test.mjs
tests/storage.test.mjs
tests/strokes.test.mjs
tests/table-format.test.mjs
tests/tables.test.mjs
tests/team-import.test.mjs
tests/team-templates.test.mjs
tests/text-link-rules.test.mjs
tests/text-lists.test.mjs
tests/typefaces.test.mjs
tests/video.test.mjs
vitest.node.config.ts
vitest.workerd.config.ts
```

### Full unit-suite follow-up

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0001-W28-typefaces-and-lists` |
| Previous record tip | `ffe88741a9bd5a0ea8f82a7fe4d8ad4152489dbe` |
| Validated source and tests | `a67b21c1d1b5f3d330cd29e0aac194969caf0930` |
| Toolchain | Node 26.13.0 and npm 11.20.0 |
| Dependencies | No additions or changes |

The editor field restores the UTF-16 range after its controlled value
is committed. Each pending restoration belongs to the same object or
cell and expected text. Export closes the native modal before restoring
focus and ignores a dismissal from an earlier dialog. The state hooks
and content field load without a React DOM import. Two added checks
cover the editor range restoration and export dismissal. Existing tests
and their harnesses were kept intact.

| Command | Result |
| --- | --- |
| `npm test` | Exit 0. 1,611 passed, 0 failed, 0 skipped across 79 files. |
| `npm run typecheck` | Exit 0 across five workspaces. |
| Focused `node --test` command above | Exit 0. 379 passed, 0 failed, 0 skipped across 17 files, including 18 X14 checks. |
| `npm run build` | Exit 0. Application bundle and 56 font files. |
| `npm run build:fixtures` | Exit 0. Fixture and regression bundles and 56 font files. |
| `npm run build:server` | Exit 0. Node and Worker bundles with notices verified. |
| `npm run audit:licenses` | Exit 0. Application, Node and Worker artifact checks passed. |
| `git diff --check` | Exit 0. No whitespace errors. |

The browser, Safari and server suites and the Supabase CLI were unrun.
The public-boundary hooks passed. Git reported a nonfatal automatic
packed-ref maintenance warning, and the branch ref was verified after
the source commit. The commit containing this follow-up is the final
branch tip at handoff.

#### Follow-up files

- `apps/web/src/state/use-editing-commands.ts`
- `apps/web/src/state/use-export.ts`
- `apps/web/src/state/use-geometry-edits.ts`
- `apps/web/src/text-links.ts`
- `apps/web/src/ui/content-field.tsx`
- `tests/board-export.test.mjs`
- `tests/typefaces.test.mjs`
- `docs/briefs/0001-W28-typefaces-and-lists.md`

### Schema 20 test pin follow-up

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0001-W28-typefaces-and-lists` |
| Previous record tip | `d3ab699714918b299c1d98c918e781cbf4988db5` |
| Validated test revision | `983feb23526e4fa21945bb23efabdcb0a8ca68cc` |
| Toolchain | Node 26.13.0 and npm 11.20.0 |
| Dependencies | No additions or changes |

S429 now expects schema 20 in the single stored-room adoption delta,
matching the live export assertion beside it. P2-U27's title now
reflects the schema 20 and 21 expectations in its body. The two test
edits are in `tests/server/tables.test.ts` and `tests/pages.test.mjs`.
Production code and the intentional older-schema fixtures are unchanged.

| Command | Result |
| --- | --- |
| `npm test` | Exit 0. 1,611 passed, 0 failed, 0 skipped. |
| `npm run typecheck` | Exit 0 across five workspaces. |
| `git diff --check` | Exit 0. No whitespace errors. |

The Node and workerd server suites were unrun in this follow-up. Both
public-boundary hooks passed. Git reported a nonfatal packed-ref
maintenance warning. The branch ref was verified, and the commit
containing this record is the final branch tip at handoff.

### Amendment A2 follow-up

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0001-W28-typefaces-and-lists` |
| Previous record tip | `69a21cf7162d652406a82cea53b727930b0c637d` |
| Amendment A2 contracts | `c7448664f1f9f2f878949363e91556ba050bc756` |
| Validated source and test revision | `5c83297412de2c5fcafd5cba9a392cbd38c460ab` |
| Toolchain | Node 26.13.0 and npm 11.20.0 |
| Dependencies | No additions or changes |

An empty font-load result settles the requested characters in fallback. Later
characters can still load the face. A run with ready and fallback characters uses
the family string after all its characters settle. A rejection still fails the key.

In objects and cells, an inserted or replaced list prefix takes the formatting
of the first character after it, omitting the link. Regression checks cover the
Bookish tick, the Bold state, prefix and word runs, a toggle-off round trip,
and prefix formatting after splitting or indenting a list item.

| Command | Result |
| --- | --- |
| `npm test` | Exit 0. 1,614 passed, 0 failed, 0 skipped. |
| `npm run typecheck` | Exit 0 across five workspaces. |
| Focused `node --test` command above | Exit 0. 382 passed, 0 failed, 0 skipped across 17 files, including 21 X14 checks. |
| `npm run build` | Exit 0. One application bundle and 56 font assets. |
| `npm run build:fixtures` | Exit 0. Two JavaScript bundles and 56 font assets. |
| `npm run build:server` | Exit 0. Two server bundles, Node and Worker, with notices verified. |
| `npm run audit:licenses` | Exit 0. Lock, runtime inventory and distributed notices verified for three artifacts. |
| `git diff --check` | Exit 0. No whitespace errors. |

Chrome, Safari, both server suites and the Supabase CLI were unrun. This
follow-up reused the installed dependencies. The public-boundary hooks passed.
Git reported a nonfatal packed-ref maintenance warning. The branch ref was
verified, and the commit containing this record is the final branch tip at handoff.

#### Amendment A2 files

- `docs/architecture/0001-document-v26.md`
- `docs/architecture/0001-interaction-v56.md`
- `docs/architecture/0001-web-modules-v54.md`
- `apps/web/src/text-lists.ts`
- `apps/web/src/typeface-fonts.ts`
- `packages/board-rules/src/marks.ts`
- `tests/text-lists.test.mjs`
- `tests/typefaces.test.mjs`
- `docs/briefs/0001-W28-typefaces-and-lists.md`
