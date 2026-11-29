BRIEF VERSION: 0011-W4 v1 (2026-11-28)
# 0011-W4 — Format table cells

Status: Draft for G2. Implementation starts on an explicitly launched milestone branch after this brief and its contracts are committed.

## Outcome

On single-user and team boards, style a cell, rectangle, set of cells, rows, columns, or the whole table. Edit a text range's color, bold, strikethrough or link. Copy the chosen cells and paste them into an existing cell selection, growing the table when needed. Export chosen cells as CSV. Preserve the existing table arrangement, full-table interchange and text-link behavior.

## Requirements

Read [AGENTS.md](../../AGENTS.md), [CONTRIBUTING.md](../../CONTRIBUTING.md), [DESIGN.md](../../DESIGN.md) and these versioned contracts. Inherited rules, limits and dependencies continue to apply except where the current packet specifies a change.

| Owner | Governs |
| --- | --- |
| [Document v25](../architecture/0001-document-v25.md) | Schema 19, sparse cell styles, inline runs, validation and table lifecycle |
| [Interaction v55](../architecture/0001-interaction-v55.md) | Selection, formatting/editing UI, link actions, paste, clipboard/CSV commands and notices |
| [Web modules v53](../architecture/0001-web-modules-v53.md) | Rendering/focus/commands, clipboard format and precedence, module ownership |
| [Sync v21](../architecture/0003-sync-v21.md) | Shared data, admission, concurrency, recovery and Undo |
| [Storage v8](../architecture/0001-storage-v8.md) | Local reload and limits |
| [Board file v9](../architecture/0006-board-file-v9.md) | File export/import, outer version 3 |
| [Team templates v7](../architecture/0008-team-templates-v7.md) | Template capture, preview and instantiation |
| [API v19](../architecture/0003-api-v19.md) | Board and template input schema pins |

Behavior baseline is public `9cc0ba7`. Record the committed G2 prerequisite base separately. The design choices were approved 2026-11-28 and are captured as public requirements in interaction v55. Fit controls using the existing measured bar and keep the existing editor, selection and arrangement affordances. The color and size presets use the current Board values. Typefaces, lists, external rich paste, and modification of merge geometry by paste are outside this brief. Existing service, storage-layout and outer board-file version numbers stay in force. The edit message gains one optional guarded-paste property. Outside the named new controls, the existing screens' markup stays exactly as at the base; comparison removes only the declared schema change for unchanged no-table fixtures. No dependency, service, database migration, environment setting or generated asset is required.

## Implementation boundary

Work on one branch and worktree. New source files have the project's SPDX header. Keep changes limited to these paths and the duties specified by the contracts.

- **New** `apps/web/src/table-format.ts`, `apps/web/src/table-cell-clipboard.ts`, `apps/web/src/ui/table-format-controls.tsx`, `tests/table-format.test.mjs`.
- **Board rules** `packages/board-rules/src/{document,marks,text-link}.ts`, `packages/board-rules/src/objects/{table,registry}.ts`.
- **Shared document and room** `packages/board-sync/src/{codec,document-adapter,session,undo}.ts`, `packages/board-room/src/{conflicts,edit-session,edits,history,protocol,repair,room,snapshots}.ts`. Repair, history and snapshot edits are limited to style/mark validity and current schema adoption.
- **Server boundaries** `apps/server/src/routes/boards.ts`, `apps/server/src/templates.ts`.
- **Web** `apps/web/src/{App.tsx,table.ts,table-selection.ts,table-arrange.ts,table-csv.ts,clipboard.ts,text-runs.ts,text-links.ts,geometry.ts,board-export.ts,icons.tsx,storage.ts,board-file.ts}`, `apps/web/src/state/{use-board-document,use-editing-commands,use-canvas-input,use-page-keys,use-text-entry,use-text-links,use-object-layouts,use-editor-placement,use-hosted-board,use-geometry-edits,use-export}.ts`, `apps/web/src/ui/{context-bar,table-controls,content-field,format-preview}.tsx`, `apps/web/src/scene/{inline-editor,table-body,board-drawing,export-drawing}.tsx`, `apps/web/src/team/hosted-board.ts`, `apps/web/src/team/templates-rules.ts`, `apps/web/src/team/templates-section.tsx`, `apps/web/style.css`.
- **Focused regressions** `tests/{document,tables,table-csv,table-arrange,board-file,storage,team-templates,text-link-rules,text-links,board-export,modules,find}.test.mjs`, `tests/server/{tables,imports,templates,history,text-links}.test.ts`, plus `tests/README.md` and `docs/guides/try-board.md` for the affected commands only.
- **Schema pins only** `tests/{board-catalog,connector-styles,connectors,images,link-cards,mind-map,pages,room-imports,room-videos,room,shapes,strokes,team-import,video}.test.mjs` and `tests/server/{drawing-layout,mind-maps,pages,shared}.test.ts`. Move current/live pins only. Keep intentional old-version and unsupported-version fixtures with their test meaning. Escalate if another path is needed.

## Acceptance and review scenarios

Use a fresh board per row. Choose the Table tool and drag until the size indicator is 4 × 4 at 100% zoom. Release, click once for a whole table and again for a cell when needed. Type values by row: `Task, Owner, Status, Due`; `Ship CSV import, Ana, In review, Dec 2`; `Release notes, Ben, Doing, Dec 4`; `Demo rehearsal, Mia, To do, Dec 6`. Repeat applicable team scenarios with independent owner, editor and viewer sessions. Normalize the declared schema version when comparing unrelated existing fixtures without tables. A legacy table comparison also asserts that the only shape additions are the required empty styles and marks.

| ID | Exercise and verify |
| --- | --- |
| N13-S1 | Click the table then A2, Shift-click B3. Use Fill → Blue and Bold, and check only those four cells. Plain-click A1, then Cmd/Ctrl-click C4, choose Large and check only those cells and Mixed sizes on the whole table. Use row 2 and column C grabbers with Align → Centre and Right. Clear A1, apply Blue and Large, then add a long value with Edit text and verify retained appearance and wrapped height. Reset fixture and Merge A2:B3, apply Violet to the merged anchor and verify only its span. |
| N13-S2 | Double-click A3 and select “Release”. Open and dismiss Text color, then choose Blue, press Bold and Strikethrough, and use Link, address `https://example.com/release`, Apply. The menu returns the same range; “ notes” stays plain. Done commits one step. Undo restores the preceding plain span, Redo restores the formatted/link span. Save and reload; double-click A3 and put a caret in the link to exercise edit/remove and address refusal. Use collapsed-caret Bold in plain text to cover whole-cell style. Verify the safe link hover/card without visiting external pages. |
| N13-S3 | In the fresh fixture format D4 with Violet and Right, and bold A2:B3. Copy the four cells with the standard shortcut, select D4 and paste with the standard shortcut. Exact new rows/columns: D4 is `Ship CSV import`, E4 `Ana`, D5 `Release notes`, E5 `Ben`. Both the original source and D4 appearance survive. Verify row and column targets separately, one Undo and one Redo, whole-table Copy/export and W2 blank-canvas import. |
| N13-S4 | On a fresh fixture clear C3 text. Cmd/Ctrl-select A1 and C3, copy, then select B2 and paste. B2 becomes `Task`, D4 clears, B3 still reads `Ben`, and C2 still reads `In review`. Verify the packet addresses and two-entry mask. Reset, merge B2:C2, copy A1:B1 and paste into B2; refusal preserves the merge and board. Repeat with a disjoint destination set and on a table whose last column is 20 when the copy would add column 21. Verify selection, save state and Undo are unchanged on each refusal. |
| N13-S5 | Select only A2 and B3 and export partial CSV with Cell actions and again from canvas focus with the CSV shortcut. Expect the inherited encoding for `Ship CSV import,` then `,Ben`. Repeat a selected range with Unicode, quote, newline and a formula-like literal; compare exact bytes with W2 safe serialization. Copy and Export cause no document change. Whole-table shortcut opens the dialog while its Export as CSV button downloads the original whole-table file. On the team viewer repeat the scope’s modifier selection and Copy cells. Verify partial paste and formatting are unavailable and CSV cannot download. |
| N13-S6 | On a team fixture, owner styles A2 and editor edits D2; both appear in both sessions. Paste growth is one saved room revision and mirrors at both peers. Undo/Redo select the whole surviving table. Edit an added cell from the other session before the author undoes the growth, and assert the refusal leaves that peer's changes. Move a formatted row, recover by reload, and compare styled content and a styled blank through board-file export/import and team template instantiation on disposable boards. |
| N13-S7 | On the same-origin local fixture exercise keyboard and menu Copy into native Paste. For Paste into cells menu, verify direct application when the packet is readable, or the exact keyboard fallback with unchanged board when permission or browser transport withholds it. Use two independent fresh copies and record the route and resulting bytes. Verify native fields keep their input handling. |

| Criterion | Evidence that shows it |
| --- | --- |
| 0011-W4-AC01 | N13-S1, X13-W1 |
| 0011-W4-AC02 | N13-S2, X13-W2 |
| 0011-W4-AC03 | N13-S3, N13-S4, N13-S7, X13-W3, S482, S483 |
| 0011-W4-AC04 | N13-S5, X13-W4 |
| 0011-W4-AC05 | N13-S6, X13-W5, S482, S483, S484 |

## Existing checks and guide dispositions

- W3 verifies selection movement, Merge/Split and the existing arrange commands. X12-W13 keeps the App line budget and CSS checks; amend the App substring expectations using TF-W5. In modules.test update the 38 screen modules to 39 with table-format-controls.tsx, preserve the 264-line guard, and append the seven TF-W5 substitutions to the exact composition guard. F1-U14 keeps its extracted handler and existing canvas focus assertions. Keep its saved ID and topology assertions; current table fixtures carry empty mark lists and style arrays when they represent schema 19. Read v18 fixtures through their declared paths.
- W2’s full-table Copy, CSV/TSV import, drop, export and refusal checks keep their assertions. X5-U17 retains existing control order with the new group after it; viewer whole-table action stays unavailable. X5-U18 retains the dialog shortcut at whole-table focus and tests the new partial shortcut on cell-level canvas focus. X5-U19–X5-U22 retain nested file/text/object and read-only behavior with no cell MIME. In N5-S5 add TF-I4’s selected-cell CSV direct result and retain the current whole-table dialog. N5-S7 retains whole-table focus order, N5-S8 local and team saves, and N5-S9 retains full-table viewer copy and no CSV. Add viewer cell selection/copy separately. N6-S5 retains the Export dialog commands invoked from the board panel (its existing “There are no tables to export.” case for cell selections). Its shortcut case uses partial CSV instead. N6-S7 retains its whole-table CSV button and whole-table dialog shortcut. X6-U11 keeps non-table assertions and adds cell-level gate, handled, blocked and fall-through cases. Updating one entry in the guide does not change the older brief files.
- W27's object text link range, toolbar, clipboard and follow checks keep their assertions. Add table-cell link range and rendered link behavior to the new scoped check, including existing viewer restrictions on editing. Keep the W27 CSS suffix exactly, via TF-W5's new block location.
- T-U28, T-U29, S480 and S481 retain their earlier persisted-merge assertions with the current pins and exact legacy dispositions in TF-S4. The two board-catalog future-version fixtures move from 19 to 20; add 19 as a current round-trip fixture.
- The unguarded waiting/receipt tests in room.test and existing S109/S116/S117/S119 retain the original edit envelope, update-byte digest, generic dependency queue, unchanged replay, mismatch refusal, restore and role behavior. Guarded requests add separate cases in S482/S483, never changing those assertions. S479 uses live schema 19 and keeps its declared schema 16 preview and history/link assertions.

Append two rows to the guide, keeping its unrelated rows. Update the W2 CSV row if it says a selected cell exports the whole table.

| Guide | Try | Expected |
| --- | --- | --- |
| Part 1 | Choose the Table tool and drag until it shows 4 × 4, then release. Double-click A2, type `Draft`, and select it. Click Bold, then Done. Click the table then A2 if needed, Shift-click B3, and open Cell actions. Choose Copy cells. If the browser reports it could not copy, focus the canvas with the range still selected and press Cmd/Ctrl+C. Select D4 and press Cmd/Ctrl+V. | Bold remains on the word after Done. The copied 2 × 2 range lands from D4, adding one row and one column. The pasted cells are selected, and one Undo reverses that paste. |
| Part 2 | On a shared board, the editor and owner open the same 4 × 4 table. The editor selects A2:B3 and applies Blue fill, and the owner enters text in D4. On the viewer session, click the table then A2, Shift-click B3, open Cell actions and invoke Copy cells. | Both edits converge. The viewer can copy the chosen cells and has no paste, format or export action. |

## Focused check commands

Use the checked-in toolchain. Typecheck and build only affected workspace entry points. The following commands are the proposed G2 evidence set, with filtered room commands. Use case names beginning with the new IDs below in existing or newly permitted focused files. Intentional old-version and future-version fixtures retain their test meaning.

- **X13-W1** covers style defaults, exact selection, measured layout, mixed/focus and no-op.
- **X13-W2** covers grapheme marks, editor exits, links and clipboard priority in native fields.
- **X13-W3** covers payload validation, sparse projection, stale/merged/limit guards and exact no-op rules.
- **X13-W4** covers CSV bytes, shortcut priority and read-only.
- **X13-W5** covers schema 18-to-19 adoption, canonical storage, file, template and style remap.
- **S482** covers guarded paste and inverse, exact frame cap, disjoint and competing cell edits, stale axes/merges, same-value identity changes, undeclared shared-state writes, zero-write no-op, and guarded receipt replay after later peer edits. Use an actual BoardSession and both room runners.
- **S483** covers guarded history state and refusal when a peer alters a new axis or its styled empty cell.
- **S484** covers legacy history deduplication, current-schema admission and file/template persistence pins in the server harness.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node --test tests/table-format.test.mjs tests/tables.test.mjs tests/table-arrange.test.mjs tests/table-csv.test.mjs tests/text-link-rules.test.mjs tests/document.test.mjs tests/board-file.test.mjs tests/storage.test.mjs tests/team-templates.test.mjs tests/board-catalog.test.mjs tests/modules.test.mjs tests/find.test.mjs tests/text-links.test.mjs tests/board-export.test.mjs tests/room.test.mjs
npm run test:server:node -- tests/server/tables.test.ts tests/server/imports.test.ts tests/server/templates.test.ts tests/server/history.test.ts tests/server/text-links.test.ts -t 'S479|S480|S481|S482|S483|S484'
npm run test:server:workerd -- tests/server/tables.test.ts tests/server/imports.test.ts tests/server/templates.test.ts tests/server/history.test.ts tests/server/text-links.test.ts -t 'S479|S480|S481|S482|S483|S484'
npm run test:server:node -- -t 'S109|S116|S117|S119'
npm run test:server:workerd -- -t 'S109|S116|S117|S119'
npm run build
npm run build:server
git diff --check
```

The independent review checks the exact candidate and the affected cases against the pre-change baseline. Report the actual command, result and exclusions for each required check. Select the regression slices at G2: W3 range/merge, W2 whole-table clipboard/CSV, and W27 unchanged link behavior. Check desktop Chrome and Safari's native cell clipboard, with the explicit menu fallback where clipboard access is withheld. No broader matrix is preauthorized. Verify denial, state recovery, format/link release, visual fit and the absence of unrelated file changes in the review.

## Amendment A1 — Guarded append order-key capacity

When hosted paste or its Redo cannot append a valid order key without rewriting existing keys, refuse before sending using the existing table/board limit notice (interaction v55 TF-I3 and sync v21 TF-S5). Test in S482 with a valid 64-character terminal key and show that the board, selection, history and transport stay unchanged. This is limited to guarded suffix growth; other arrange commands retain the inherited allocator.

## Amendment A2 — Viewer axis selection paths

Also allow `apps/web/src/scene/table-buttons.tsx` and `apps/web/src/state/use-table-arrange.ts` only to expose the viewer’s approved axis selection and preserve the no-write, no-drag, and no-insertion behavior (TF-I3, TF-W4). Exercise modifier axis selection and unavailable mutation controls in X13-W4 or N13-S5.

## Implementation record

Append the milestone branch, prerequisite revision, behavior baseline, validated source/test revision, allowed commands and results, exclusions, dependency changes, and final branch tip. The independent reviewer records its own exact candidate separately.

### Implementation handoff (2026-11-28)

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0011-W4-format-table-cells` |
| Public main prerequisite | `0beab439827f8c55024b4a95229436515dddd990` |
| Behavior baseline | `9cc0ba785d93a2b71a1e6d4ba8e53bf94418e779` |
| Maintainer amendments | A1 `a6faeed2292888793067d64243d85b5acd213375` and A2 `e0db1b17436949bacef77800c7bf6087cf309d2d` |
| Validated source and tests | `7c74d7f8861728b56bbe73bb725d552056f1d4dc` |
| Toolchain | Node 26.13.0 from the official release with its SHA-256 checked, npm 11.20.0 |
| Dependencies | No additions or version changes |

The implementation includes schema 19 cell styles and marks, staged cell
editing, partial CSV, viewer selection and Copy, and guarded hosted paste
and history. The focused local tests exercise the guard in memory, including
the exact `BoardSession` replay frame and refusal when one of its original
units has since changed. The configured codebase graph executable was absent,
so source discovery used narrow repository searches.

The install, typecheck, affected builds and whitespace check passed. The
focused command passed 356 tests with zero failures and zero skips, including
the W2, W3 and W27 regression slices and A2 viewer grabbers.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
node --test tests/table-format.test.mjs tests/tables.test.mjs tests/table-arrange.test.mjs tests/table-csv.test.mjs tests/text-link-rules.test.mjs tests/document.test.mjs tests/board-file.test.mjs tests/storage.test.mjs tests/team-templates.test.mjs tests/board-catalog.test.mjs tests/modules.test.mjs tests/find.test.mjs tests/text-links.test.mjs tests/board-export.test.mjs tests/room.test.mjs
npm run build
npm run build:server
git diff --check
```

All four server commands exited with code 1 in global setup with `ENOENT`
for `tests/server/.stack.json`. No `BOARD_TEST_STACK` override was configured.
No server cases ran in either runner. This includes S482–S484 and the A1
terminal order-key check. The independent review owns those checks.

```sh
npm run test:server:node -- tests/server/tables.test.ts tests/server/imports.test.ts tests/server/templates.test.ts tests/server/history.test.ts tests/server/text-links.test.ts -t 'S479|S480|S481|S482|S483|S484'
npm run test:server:workerd -- tests/server/tables.test.ts tests/server/imports.test.ts tests/server/templates.test.ts tests/server/history.test.ts tests/server/text-links.test.ts -t 'S479|S480|S481|S482|S483|S484'
npm run test:server:node -- -t 'S109|S116|S117|S119'
npm run test:server:workerd -- -t 'S109|S116|S117|S119'
```

Chrome and Safari native clipboard transport, the menu fallback, visual
fit and the team scenarios remain for independent review. Full suites,
broader browser, performance, accessibility and security checks, a new VM
and a team-stack startup were outside this implementation run. The
public-boundary hooks passed. Git reported a permission error during
automatic packed-ref maintenance and successfully wrote the source commit.
The commit containing this record is the final branch tip at handoff.

### S482 server-only follow-up (2026-11-28)

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0011-W4-format-table-cells` |
| G2 prerequisite | `0beab439827f8c55024b4a95229436515dddd990` |
| Behavior baseline | `9cc0ba785d93a2b71a1e6d4ba8e53bf94418e779` |
| Previous implementation tip | `b26264698f59c4c958c3edcd54a23277ad909229` |
| Follow-up test revision | `8a254794682ded53d03b80c7f031ae92f5e46bbe` |
| Toolchain | Node 26.13.0 |
| Dependencies | No changes |

Independent server validation of the previous implementation completed seven
passes and one failure in each named W4 filter on Node and workerd. S482 timed
out waiting for the original guarded frame to resend. The room size gate
refuses before parsing the request ID. BoardSession handles that unscoped
refusal by dropping outstanding work and rejoining. S482 now sends its over-cap
probe on the raw replay peer, checks the refusal and unchanged edit count,
and checks that the author's request is waiting at disconnect and saved on
byte-identical replay. The successful inverse and preservation of the later
peer's edit remain part of S482. Production code is unchanged.

```sh
node --check tests/server/tables.test.ts
node --test --test-name-pattern='X13-W3 (the shared guard|BoardSession)' tests/table-format.test.mjs
git diff --check
```

The syntax and whitespace checks passed. Both selected X13-W3 tests passed.
A `node --input-type=module` diagnostic used a real Room, in-memory SQLite and
BoardSession. It passed the over-cap refusal with unchanged edit and receipt
counts, exact receipt replay, guarded undo and redo preserving the later peer
edit, and admission at the cap. The diagnostic's first setup counted its table
seed in the author's history. Seeding from the peer corrected the fixture.
The public-boundary hooks passed. Git reported a permission error during
automatic packed-ref maintenance and successfully wrote the test commit.

The server filters, builds and browser checks were outside this follow-up.
The corrected S482 awaits a fresh server-only run on Node and workerd with
the local stack. The commit containing this follow-up record is the final
branch tip at handoff.

### Unnamed editing and palette highlight follow-up (2026-11-28)

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0011-W4-format-table-cells` |
| G2 prerequisite | `0beab439827f8c55024b4a95229436515dddd990` |
| Behavior baseline | `9cc0ba785d93a2b71a1e6d4ba8e53bf94418e779` |
| Previous implementation tip | `4c0d30e5cdb71284ad275316ca0fccda6a5ed93a` |
| Validated source and tests | `c65a542a25881f0a1cbbd3895a2f6f6ea8eee1ff` |
| Toolchain | Node 26.13.0, npm 11.20.0 |
| Dependencies | No changes |

- The staged edit, format command and paste preflight validate an invalid local
  title with a validation-only placeholder, following the CSV preflight's
  convention. The edited board keeps its draft title. Table and document limits
  still apply. Hosted canonical validation and Save retain their title checks.
  The focused regression drives the cell commit and canvas clipboard handlers
  on an unnamed board, verifies one 4 × 4 to 5 × 5 paste and its Undo, and checks
  strict hosted and file persistence preflights.
- The cell editor reuses its existing selection mirror while the Text color
  menu owns focus. The highlight is behind the text and hidden on menu close.
  This uses the current cell range and the existing menu focus restoration.
  The object link highlight CSS suffix and App composition checks passed.

| Exact command | Result |
| --- | --- |
| `node --version && npm --version` | `v26.13.0` and `11.20.0` |
| `node --test --test-name-pattern='X13-W2 unnamed' tests/table-arrange.test.mjs` | 1 passed, 0 failed |
| `node --test --test-name-pattern='X13-W[12]\|X13-W3 validates\|X12-W13\|X11-W(14\|20)\|state hooks keep\|App composition changes' tests/table-format.test.mjs tests/table-arrange.test.mjs tests/text-links.test.mjs tests/modules.test.mjs` | 9 passed, 0 failed, 0 skipped |
| `npm run typecheck` | Passed |
| `npm run build` | Web build passed |
| `git diff --check` and `git diff --cached --check` | Passed |

The public-boundary hooks passed. Git reported a permission error during
automatic packed-ref maintenance and successfully wrote the source commit.
Server builds and server suites, browser checks, and broader tests were
excluded from this web-only follow-up. The independent Chrome check owns the
exact unnamed Guide Part 1 walkthrough and the focused palette appearance and
keyboard checks. The earlier W27 paste-as-plain failure also reproduced on the
behavior baseline and remains outside this fix. The commit containing this
record is the final branch tip at handoff.

### G3 integration schema pins (2026-11-28)

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0011-W4-format-table-cells` |
| Integration base | `14e0c3e1f38f88606435a981a8bf6cb47e31c7fb` |
| Upstream parent | `22af74eb28d1b2db0c3730386b9a8d06e647ec1f` |
| Accepted build parent | `2a3d629dbb930e6ba497516562bea9c6381db413` |
| Validated source and tests | `f28203a8336fbe7e23cbbb03bdff6afe97fcdf7e` |
| Toolchain | Node 26.13.0 |
| Dependencies | No changes |

Main Checks run `46212054079` surfaced five stale assertions. G3 CI was the
first to expose the activity test path for this milestone. The three activity
cases still check exact built-in schema 7 bytes, schema 7 readback, titles,
object counts, and the sole module export. They now assert that a new file uses
outer version 3 and carries the same board's canonical schema 19 document with
empty assets, per board-file v9. MM-U2 and P2-U27 refuse schema 20 and retain
schema 19 acceptance. The upstream pages CSS assertions, application files, and
fixture bytes are unchanged.

```sh
node --version
node --test --test-name-pattern='^(retrospective|brainstorm|kanban): exact file bytes|^(MM-U2|P2-U27) ' tests/activities.test.mjs tests/mind-map.test.mjs tests/pages.test.mjs
git diff --check
git diff --cached --check
```

The version check returned `v26.13.0`. The five selected cases passed, with
zero failures and zero skips. Both whitespace checks and public-boundary hooks
passed. Git reported a permission error during automatic packed-ref maintenance
and successfully wrote the test commit. Builds, broader tests, browser checks,
and hosted checks were excluded from this test-only follow-up. The commit
containing this record is the final branch tip at handoff.

### Post-G3 S429 adoption pin (2026-11-28)

| Item | Revision or result |
| --- | --- |
| Milestone branch | `codex/0011-W4-format-table-cells` |
| Predecessor | `7c94102d667d832a940dd8f993b016edb05568a4` |
| Test revision | `fd5b5a35527be27a1a0d27f97e9832475cd9925a` |
| Dependencies | No changes |

Main Checks run `46212054079` reported 176 passes and one failure in Node
shard 1. S429 expected the sole live Yjs adoption delta field to carry schema
18. The assertion now requires 19, consistent with document v25, sync v21,
and the adjacent live export assertion. The one-field count, legacy fixtures,
receipt and history assertions, and restore checks are unchanged.

`git diff --check` and `git diff --cached --check` passed. Both public-boundary
hooks passed. Git reported a permission error during automatic packed-ref
maintenance and successfully wrote the test commit. No tests or builds ran in
this worktree for this follow-up. Verification of S429 on Node and workerd
remains with the independent review session. The commit containing this
record is the final branch tip at handoff.
