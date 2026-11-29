BRIEF VERSION: 0003-B3 v2 (2026-11-29)
# 0003-B3 — Recover a marked room before a logical restore

Status: Implemented and independently reviewed, awaiting maintainer merge

## Outcome

On the Node runner, an operator can put an older data folder back, mark it, and run a logical
restore before anything opens the board. The room then unlocks on a generation below the live
one, so mention clearing, mention delivery and saved-board copies for it are ignored until the
generation passes the live value. The fault came in with `e96078e`, which stopped Node raising
the fence a second time for a pending logical restore. That second raise had been the only step
that repaired this case, because the replacement deletes the explicit recovery marker.

A board with no file in the put-back folder cannot be marked and has the same fault, so the
restore itself must not depend on the marker.

## Read first

[Persistence v7](../architecture/0003-hosted-persistence-v7.md) ("Operator whole-room restore"),
[persistence v9](../architecture/0003-hosted-persistence-v9.md) ("Explicit physical/time recovery
marker") and [sync v5](../architecture/0003-sync-v5.md) ("Joining").

## Acceptance criteria

1. A logical restore raises the fence once, above the independent, room, live directory and live
   mention generations and any held recovery reservation, then replaces the room. This holds with
   or without the explicit marker. Its reply exceeds every floor. Without a later raise before
   unlock, the room accepts the reply's value.
2. A failed checkpoint read, an invalid marker or reservation, or a failed fence write refuses
   the restore with content and recovery keys unchanged. A marked room stays locked; an unmarked
   room keeps serving. Retry succeeds once the cause is gone. An invalid backup is still refused
   before any fence or write.
3. Without put-back storage, the reply is still one above the current generation on both runners,
   including across restarts and access outages.
4. The marked-volume, held-reservation and unmarkable-board regressions fail on `fbcd0fe`. Focused
   tests also cover the pending logical-restore marker being written and removed, and an accepted
   history restore on a marked room. A Node server check covers the operator route.
5. Persistence v9 and the server README describe this behavior and name `logical_restore_pending`;
   sync v5 describes the reply and the accepted generation correctly.

No format, API, dependency or schema change.

## Validation and limits

Run the new unit tests on the baseline and candidate, the unit suite, typecheck and
`build:server`, then both server runners. Hosted deployment is outside this brief.

## Implementation record

Branch: `claude/0003-B3-recover-marked-room`, published for Checks as
`codex/0003-B3-recover-marked-room`. Base: `fbcd0fe`. Validated product source: `b1cd7f0`.
Validated tests: `7f227af`, which changes no product source.

| Check (Node 26.13.0, npm 11.20.0) | Result |
| --- | --- |
| `node --test tests/operator-restore.test.mjs` with the three room files at `fbcd0fe` | Criteria 1 and 2 regressions fail as expected |
| The same file on the candidate | 17 of 17 passed |
| `npm test` | 1,572 passed |
| `npm run typecheck`; `npm run build:server` | Passed |
| S116, S168 and S485 on Node | Passed; S485 failed with `room.ts` at `fbcd0fe` |
| Checks run 46286894863 on `7f227af` | All seven jobs passed at attempt 3: Node 482 passed, 3 skipped; workerd 475 passed, 8 skipped |

Checks needed two reruns of workerd part 2. In attempt 1, S352 failed while the test setup created
an account. In attempt 2, the Supabase stack did not start and no test ran. Neither cause was found.
The full suites were also run locally on `b1cd7f0`: workerd 477 passed, 1 failed, 5 skipped, and
Node stopped after 430 passes and 1 failure when Vite's stack-trace formatter crashed. The failure
was S31 on both, which also fails locally with the room files at `fbcd0fe` and passes in Checks.

Known limits, unchanged by this brief: opening a marked board whose fence file is older than a held
reservation can still accept a lower generation; the Workers fence raises one step per call; and a
bare `restore_pending` from an older build raises twice. OR-U11 and OR-U16 check that an unmarked
room stays unlocked, not that an open connection stays open.

No dependencies were added. Browser, hosted and speed checks beyond the local suites were not run.
