BRIEF VERSION: 0003-B4 v1 (2026-11-29)
# 0003-B4 — Raise a fence older than a held recovery reservation

Status: Implemented and independently reviewed, awaiting maintainer merge

## Outcome

A marked Node room can hold a committed recovery reservation while the data folder's fence file is
older than the board file, or missing. Opening that room reuses the reservation without raising the
fence, then accepts the fence's lower value and unlocks below the live generation. 0003-B3 fixed the
logical restore of such a room; this brief fixes the ordinary open.

## Read first

[Persistence v9](../architecture/0003-hosted-persistence-v9.md), "Explicit physical/time recovery
marker", and [0003-B3](0003-B3-recover-marked-room-before-logical-restore.md).

## Acceptance criteria

1. Opening a marked room whose fence is below its reservation raises the fence once, above the
   reservation and every other floor, and accepts that value.
2. A failed raise keeps the room locked with the content, marker and reservation unchanged. A
   retry recovers. A reservation at the integer limit fails closed on open and on restore.
3. With the fence at or above the reservation nothing changes: no extra raise on reload, and no
   second timer or voting reset.
4. The regressions for criteria 1 and 2 fail on `343848c`.

No format, API, dependency or schema change.

## Validation and limits

Run the new unit tests on the baseline and candidate, the unit suite, typecheck and `build:server`,
then both server runners once in Checks. Hosted deployment is outside this brief.

## Implementation record

Branch: `claude/0003-B4-held-recovery-reservation`, published for Checks as
`codex/0003-B4-held-recovery-reservation`. Base: `343848c`. Validated product source: `2473de1`.
Validated tests: `1fb81a1`, which changes no product source.

| Check (Node 26.13.0, npm 11.20.0) | Result |
| --- | --- |
| `node --test tests/operator-restore.test.mjs` with `timer.ts` at `343848c` | OR-U17 (three cases), U18 and U20 fail as expected; 18 others pass |
| The same file on the candidate | 23 of 23 passed |
| `npm test` | 1,578 passed |
| `npm run typecheck`; `npm run build:server` | Passed on `2473de1` |
| Checks run 46296085657 on `1fb81a1` | All seven jobs passed at attempt 1: Node 482 passed, 3 skipped; workerd 475 passed, 8 skipped |

The fault is covered by unit tests with the real room, storage and recovery code, not by a new server
check. Known limits, unchanged: an unmarked room whose fence file alone is put back accepts the lower
generation, and the Workers fence raises one step per call.

No dependencies were added. Browser, hosted and speed checks were not run.
