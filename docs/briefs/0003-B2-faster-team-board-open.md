BRIEF VERSION: 0003-B2 v1 (2026-11-28)
# 0003-B2 — Speed up opening a team board

Status: Implemented, independently reviewed and merged

## Outcome

Reduce the delay between opening a hosted board and receiving its first
document snapshot. On an empty board, the room currently repeats live
lifecycle, access and recovery checks for Timer, Voting and Spotlight before
it can send the document.

## Read first

Read [DESIGN.md](../../DESIGN.md), [API v11](../architecture/0003-api-v11.md),
[access v11](../architecture/0003-access-v11.md),
[Timer v1](../architecture/0007-workshop-timer-v1.md),
[Voting v1](../architecture/0007-workshop-voting-v1.md) and
[Presence v3](../architecture/0004-presence-v3.md). Their current-authority
and failure requirements govern this change.

## Acceptance criteria

1. Keep strict room admission before consuming the one-use ticket. Reuse the
   common live authority check for Timer and Voting at that boundary.
2. Keep live authority before opening presence and again at the joined-frame
   boundary. Use the final Spotlight gate, which already checks the recipient
   through Voting and also validates the presenter, for all three projections
   in the same serialized operation. After this gate, synchronously verify
   the recipient still matches the current grant and recovery generation before
   constructing the ballot and sending any joined state. A failed authority
   check, expired token, changed role/epoch or invalid generation cannot send
   the document or workshop state.
3. Preserve workshop state, recipient-only ballots, voting presence redaction,
   capacity, and existing command, read, and publication gates. Keep the API,
   document, storage formats and existing dependencies.
4. On an empty synthetic board, count lifecycle, access replay and role calls
   during joining. Exercise the same first open and three reopens on the
   baseline and candidate with 30 ms added per call to those three RPCs.
   Report calls and elapsed time to the joined frame. Use the count for the
   regression assertion and wall-clock time for comparative evidence.

## Validation and limits

Use the focused server checks on Node and workerd for the RPC budget, strict
outage, revocation during join, reconnect and workshop projections. The local
proxy models round-trip cost, so a hosted timing requires the reviewed revision
on the team preview and a separate authenticated measurement.

## Implementation record

Branch: `codex/0003-B2-faster-team-board-open`. Brief commit: `fb9cf14`.
Validated source and tests: `8169c53cf7c0180044984327fa222d0532d92082`.
Baseline: `7c9e723` with the same timing scenario applied in a disposable checkout.

The fixture measures from requesting a ticket through receipt of the joined
frame, including local decoding of the empty document. The local Supabase
proxy added 30 ms per lifecycle, replay and role RPC on both revisions. Each
run opened a new synthetic board once and reopened it three times while the
prior sockets were still connected.

| Local runner and revision | First open | Reopens | Authority calls, first / reopens |
| --- | ---: | ---: | --- |
| workerd baseline | 2,899 ms | 2,410 / 2,550 / 2,409 ms | 81 / 66, 68, 68 |
| workerd candidate | 1,715 ms | 1,154 / 1,166 / 1,124 ms | 48 / 32, 32, 33 |
| Node candidate | 1,711 ms | 1,155 / 1,142 / 1,137 ms | 48 / 32, 32, 32 |

On workerd, first-open elapsed time fell by 41%, and median reopen elapsed
time fell by 52%. The budget check failed as expected on the baseline
and passed on both candidate runners.

Commands run with Node 26.13.0 and npm 11.20.0:

- `npm run test:server:workerd -- tests/server/timer.test.ts -t 'team board open bounds'`
  on the baseline. The measurement completed and the budget assertion failed.
- `npm run test:server:workerd` and `npm run test:server:node`, each with the
  three server test files `timer.test.ts`, `voting.test.ts` and
  `spotlight.test.ts`, filtered to the two new join cases and S226, S242, S244,
  S246, S257, S329 and S341. Nine passed on each runner. This includes an
  in-flight access revocation and a required authority source outage.
- `npm run typecheck --workspace nextphase-board-room`, `npm run build:server`
  and `git diff --check` passed.

No dependencies were added. Full suites, browser checks and hosted post-fix
timings were outside this implementation run. An independent review of the
candidate and maintainer merge precede the team-preview deployment and
authenticated hosted measurement.

### Follow-up: join check tests (2026-11-29)

Branch: `claude/0003-B2-join-check-tests`. Test-only, on `2a4b704`; no product source changes.
TJ-U01–TJ-U15 in `tests/team-join.test.mjs` cover criteria 1 and 2. With one check at a time removed
from or moved in `packages/board-room/src/room.ts`, a test fails for the admission check, stored timer and
voting validation, the check before presence, the final live check, the final expiry, grant, lock and
connection checks, and a voting projection built before the final live check or the grant check. Changes
that fail no test include removing the final generation check, whose values the live check before it
already compares; making the admission refresh non-strict; removing the grant and expiry checks before
Spotlight recovery; and building only the Spotlight projection before the final live check.

| Check (Node 26.13.1, npm 11.20.0) | Result |
| --- | --- |
| `node --test tests/team-join.test.mjs` | 15 of 15 passed |
| `npm test` | 1,593 passed |
| `npm run typecheck` | Passed |

Server suites, browser and hosted checks were not run for this follow-up. Known limit, older than this
brief: while a presenter is reconnecting, the last check rereads that presenter's role and the access
log, but not the lifecycle or fence, so a change to either during that read does not stop the joined frame.
