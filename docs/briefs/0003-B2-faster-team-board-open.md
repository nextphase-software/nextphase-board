BRIEF VERSION: 0003-B2 v1 (2026-11-28)
# 0003-B2 — Speed up opening a team board

Status: Ready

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

Pending.
