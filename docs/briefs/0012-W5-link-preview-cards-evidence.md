# 0012-W5 — evidence summary

Brief: [0012-W5-link-preview-cards.md](0012-W5-link-preview-cards.md). Reviewed commit `547423950e6e6e98a2e1160e15723b96ce57005d`, validated source `b5a08bb132cf88d5528529b914e8a8fc774d5ff7`, compared with `6029f6ab5dce161e26046283afde614312b3f804`.
Environment: node 26.13.0 for npm, builds and Vitest. Headless scenario launcher used host 26.13.1., npm 11.20.0, chrome 158.0.8127.89, stack isolated loopback team and browser fixtures.

## Acceptance criteria

| Criterion | Checks | Result |
| --- | --- | --- |
| 0012-W5-AC01 | N10-S1, N10-S2, N10-S3, N10-S4, N10-S6, S477 | PASS |
| 0012-W5-AC02 | N10-S1, N10-S3, N10-S5, N10-S6, N10-S8, S468, S469, S470, S471, S472, S473, S474, S475, S476, S478 | PASS |
| 0012-W5-AC03 | N10-S7, N10-S8, S470, S474 | PASS |

## Checks

| Check | Result | Counts |
| --- | --- | --- |
| docker preflight | PASS |  |
| v1 | Recorded |  |
| install candidate pinned | PASS |  |
| v3 | PASS |  |
| v4 | PASS |  |
| v5 off | PASS |  |
| v5 preview | PASS |  |
| v5 license | PASS |  |
| v6 fixtures | PASS |  |
| v6 on | PASS |  |
| v6 same | PASS |  |
| v6 different | PASS |  |
| v6 license | PASS |  |
| v7 build | PASS |  |
| v7 license | PASS |  |
| v7 dry | PASS |  |
| v7 metadata | PASS |  |
| v8 diff check | Recorded |  |
| v8 name status | Recorded |  |
| v8 wiring | Recorded |  |
| v8 css | Recorded |  |
| server log call search | Recorded |  |
| web network source | Recorded |  |
| boundary 5474239 | PASS |  |
| s170 once 1 | PASS |  |
| s170 once 2 | PASS |  |
| s170 once 3 | FAIL |  |
| aj candidate | PASS |  |
| aj candidate diff | FAIL |  |
| aj schema delta | Recorded |  |
| cleanup | Recorded |  |
| v5 invalid 1 | PASS (invalid setting rejected) |  |
| v5 invalid 2 | PASS (invalid setting rejected) |  |
| v5 invalid 3 | PASS (invalid setting rejected) |  |
| v5 invalid 4 | PASS (invalid setting rejected) |  |
| boundary b5a08bb | PASS |  |
| install baseline pinned | PASS |  |
| aj base 1 | PASS |  |
| aj base 2 | PASS |  |
| aj repeat diff | PASS |  |
| v12 negative unit | PASS (expected negative control) |  |
| v12 negative node | PASS (expected negative control) |  |
| v12 negative workerd | PASS (expected negative control) |  |
| server 1 speed node | Recorded |  |
| server 1 speed workerd | Recorded |  |
| server 1 link node | Recorded |  |
| server 1 link workerd | Recorded |  |
| server 1 realtime node rerun | Recorded |  |
| server 1 realtime workerd | Recorded |  |
| Validation summary | Recorded |  |
| Workflow job manifest | Recorded |  |
| Scenario process cleanup | Recorded |  |
| Browser design pairs | Recorded |  |
| Guide walk | Recorded |  |
| Review focus | Recorded |  |
| Scenario N10 | see notes | 4 of 9 lines |
| Scenario N10 | see notes | 8 of 9 lines |
| Scenario N10 | see notes | 0 of 0 lines |
| Scenario N10 | see notes | 1 of 1 lines |
| Scenario N10 | see notes | 0 of 0 lines |
| Scenario S | see notes | 178 of 178 lines |
| Scenario S | see notes | 154 of 155 lines |
| Scenario S | see notes | 138 of 138 lines |
| Scenario S | see notes | 137 of 137 lines |
| Scenario S | see notes | 154 of 154 lines |
| Scenario S | see notes | 174 of 174 lines |
| Scenario S | see notes | 155 of 155 lines |
| Scenario W11 | see notes | 1 of 9 lines |
| Scenario W11 | see notes | 10 of 11 lines |
| Scenario W11 | see notes | 0 of 0 lines |
| Scenario N5 | see notes | 4 of 7 lines |
| Scenario N5 | see notes | 4 of 5 lines |
| Scenario N7 | see notes | 0 of 5 lines |
| Scenario N7 | see notes | 2 of 5 lines |
| Scenario N7 | see notes | 0 of 9 lines |
| Scenario X1 | see notes | 21 of 25 lines |
| Scenario T8 | see notes | 1 of 23 lines |

Negative control: on the baseline build, 18 of 19 criterion checks failed or were not reached, as expected; these passed there too: S478.

## Cloud checks: GitHub Actions run [45735347434](https://github.com/nextphase-software/nextphase-board/actions/runs/45735347434) on `5474239` — failure

| Job | Result | Counts toward the verdict |
| --- | --- | --- |
| Typecheck, unit tests and builds | success | no (information only) |
| Server suite (workerd 3/3) | success | yes |
| Server suite (workerd 1/3) | success | yes |
| Server suite (node 3/3) | success | yes |
| Server suite (node 1/3) | success | yes |
| Server suite (workerd 2/3) | success | yes |
| Server suite (node 2/3) | failure | no (information only) |

## Cloud checks: GitHub Actions run [45735347434](https://github.com/nextphase-software/nextphase-board/actions/runs/45735347434) on `5474239` — success

| Job | Result | Counts toward the verdict |
| --- | --- | --- |
| Server suite (node 2/3) | success | yes |
| Server suite (workerd 3/3) | success | no (information only) |
| Typecheck, unit tests and builds | success | no (information only) |
| Server suite (workerd 2/3) | success | no (information only) |
| Server suite (node 1/3) | success | no (information only) |
| Server suite (node 3/3) | success | no (information only) |
| Server suite (workerd 1/3) | success | no (information only) |

## Cloud checks: GitHub Actions run [45729454572](https://github.com/nextphase-software/nextphase-board/actions/runs/45729454572) on `191a48e` — failure

| Job | Result | Counts toward the verdict |
| --- | --- | --- |
| Typecheck, unit tests and builds | failure | no (information only) |
| Server suite (node 2/3) | failure | no (information only) |
| Server suite (node 1/3) | failure | no (information only) |
| Server suite (node 3/3) | failure | no (information only) |
| Server suite (workerd 3/3) | failure | no (information only) |
| Server suite (workerd 2/3) | success | no (information only) |
| Server suite (workerd 1/3) | failure | no (information only) |

## Not run

- Separate browser board-file reopen with request count
- Native external OS text-field paste

Raw output fingerprint (SHA-256): `dbb20a6487e76e5e3304e5f8ed441f3d224e9751f586650d640b1130b2900819`.
