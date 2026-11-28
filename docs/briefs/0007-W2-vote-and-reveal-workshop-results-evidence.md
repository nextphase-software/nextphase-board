# 0007-W2 — evidence summary

Brief: [0007-W2-vote-and-reveal-workshop-results.md](0007-W2-vote-and-reveal-workshop-results.md). Reviewed commit `e56e70e96f9ad35d4ec666a3c32a88bb42f4e730`, validated source `15b615190a9a65cc4a3b27b9f2138077e2030489`, compared with `536487da100678d220192593cb6534782d5feabc`.
Environment: node v26.13.0, npm 11.20.0, chrome Google Chrome 156.0.8078.80, docker Docker version 29.9.3, build 5457199aa5.

## Acceptance criteria

| Criterion | Checks | Result |
| --- | --- | --- |
| 0007-W2-AC01 | Y1-S1, Y1-S5, Y1-S9, Y1-S12, Y1-S25, Y1-S43, S257, S258, S259, S263, S267, S268, S269, S270, S271, S272, S277, S301, S302 | PASS |
| 0007-W2-AC02 | Y1-S11, Y1-S19, Y1-S33, Y1-S39, Y1-S42, Y1-S44, S260, S261, S262, S263, S264, S265, S266, S267, S268, S269, S270, S271, S272, S273, S274, S275, S276, S277, S278, S279, S280, S281, S287, S302, S304 | PASS |
| 0007-W2-AC03 | Y1-S17, Y1-S22, Y1-S41, Y1-S44, S278, S279, S280, S281, S282, S283, S284, S285, S286, S287, S288, S289, S290, S291, S292, S293, S294, S295, S296, S297, S298, S299, S300, S301, S302, S303, S304 | PASS |

## Checks

| Check | Result | Counts |
| --- | --- | --- |
| private status before | PASS |  |
| public status before | PASS |  |
| public head before | PASS |  |
| branch before | PASS |  |
| docker before | PASS |  |
| volumes before | PASS |  |
| node | PASS |  |
| npm | PASS |  |
| cand clone | PASS |  |
| cand checkout | PASS |  |
| cand sha | PASS |  |
| base clone | PASS |  |
| base checkout | PASS |  |
| base sha | PASS |  |
| cand install | PASS |  |
| typecheck | PASS |  |
| unit full | PASS | 1008 passed, 0 failed, 0 skipped |
| cand fixtures | PASS |  |
| cand build off | PASS |  |
| cand audit off | PASS |  |
| cand build on | PASS |  |
| cand audit on | PASS |  |
| cand server build | PASS |  |
| cand audit server | PASS |  |
| worker dry | PASS |  |
| base install | PASS |  |
| base fixtures | PASS |  |
| base build off | PASS |  |
| base audit off | PASS |  |
| base build on | PASS |  |
| base audit on | PASS |  |
| base server build | PASS |  |
| base audit server | PASS |  |
| boundary e56e70e | PASS |  |
| 0007 w2 check | PASS |  |
| 0007 w2 check | PASS |  |
| 0007 w1 check | PASS |  |
| 0007 w1 check | PASS |  |
| page helpers | PASS |  |
| page helpers | PASS |  |
| static serve | PASS |  |
| static serve | PASS |  |
| prepare stack | PASS |  |
| prepare stack | PASS |  |
| browser server | PASS |  |
| browser server | PASS |  |
| make signing key | PASS |  |
| make signing key | PASS |  |
| ports before | PASS |  |
| cand volumes before | PASS |  |
| cand signing key | PASS |  |
| boundary 15b6151 | PASS |  |
| fix diff stat | PASS |  |
| fix full | PASS |  |
| diff name | PASS |  |
| diff full | PASS |  |
| diff check | PASS |  |
| record only | PASS |  |
| cand stack start | PASS |  |
| cand schema install | PASS |  |
| cand schema reapply | PASS |  |
| browser prepare | PASS |  |
| browser server start | PASS |  |
| browser live build | PASS |  |
| scenario Y1 | PASS | 43/43 passed |
| scenario Y1 off | PASS | 1/1 passed |
| scenario Z1 | PASS | 35/35 passed |
| scenario Z1 off | PASS | 1/1 passed |
| scenario Z1 end reconnect | PASS | 1/1 passed |
| cand stack stop | PASS |  |
| focus 0007 w2 check | PASS |  |
| focus 0007 w2 check | PASS |  |
| focus page helpers | PASS |  |
| focus page helpers | PASS |  |
| focus static serve | PASS |  |
| focus static serve | PASS |  |
| focus prepare stack | PASS |  |
| focus prepare stack | PASS |  |
| focus browser server | PASS |  |
| focus browser server | PASS |  |
| focus volumes before | PASS |  |
| focus signing key | PASS |  |
| focus stack start | PASS |  |
| focus schema install | PASS |  |
| focus schema reapply | PASS |  |
| focus prepare | PASS |  |
| focus server start | PASS |  |
| focus live build | PASS |  |
| scenario Y1 focus | FAIL | 2/3 passed |
| focus stack stop | PASS |  |
| docker after | PASS |  |
| volumes after | PASS |  |
| clone cand after | PASS |  |
| clone base after | PASS |  |
| public status after | PASS |  |
| public head after | PASS |  |
| branch after | PASS |  |
| private status after | PASS |  |
| port 4183 after | PASS |  |
| port 4184 after | PASS |  |
| port 4185 after | PASS |  |
| port 8796 after | PASS |  |
| focus2 0007 w2 check | PASS |  |
| focus2 0007 w2 check | PASS |  |
| focus2 page helpers | PASS |  |
| focus2 page helpers | PASS |  |
| focus2 static serve | PASS |  |
| focus2 static serve | PASS |  |
| focus2 prepare stack | PASS |  |
| focus2 prepare stack | PASS |  |
| focus2 browser server | PASS |  |
| focus2 browser server | PASS |  |
| focus2 volumes before | PASS |  |
| focus2 signing key | PASS |  |
| focus2 stack start | PASS |  |
| focus2 schema install | PASS |  |
| focus2 schema reapply | PASS |  |
| focus2 prepare | PASS |  |
| focus2 server start | PASS |  |
| focus2 live build | PASS |  |
| scenario Y1 focus2 | PASS | 1/1 passed |
| focus2 stack stop | PASS |  |
| docker after | PASS |  |
| volumes after | PASS |  |
| clone cand after | PASS |  |
| clone base after | PASS |  |
| public status after | PASS |  |
| public head after | PASS |  |
| branch after | PASS |  |
| private status after | PASS |  |
| port 4183 after | PASS |  |
| port 4184 after | PASS |  |
| port 4185 after | PASS |  |
| port 8796 after | PASS |  |
| 193 prerequisite/manifests/locks/notices byte-identical; scope-receipt.json | PASS |  |
| Fresh candidate and baseline installs | PASS |  |
| All five workspace typechecks | PASS |  |
| Full unit suite1008/1008;0 failed/skipped | PASS |  |
| Off build/audit, baseline index/notices equality, input exclusion | PASS |  |
| Fixtures/on build/audit, baseline index and runtime notices v3 | PASS |  |
| Server build/audit and Worker dry run | PASS |  |
| 59 paths/131 hunks; unchanged prior hunks; five confined fix paths; append-only record | PASS |  |
| Y1 43/43, off 1/1, focus 2/3, repaired owner 1/1 | PASS |  |
| Baseline536487d: unit39/Node48/workerd48/browser43 named capability negatives | PASS |  |
| Node300/0/0; workerd296/0/2; all48 voting checks; physical exclusions remain | PASS |  |
| A–J off109 checkpoints, baseline noise/candidate comparisons identical | PASS |  |
| Z1 35/35 + off 1/1 + end/reconnect 1/1; carried W2 15/21, T1 56/60+off | FAIL |  |
| Scenario Y1 | see notes | 29 of 43 lines |
| Scenario Y1-tool-retry | see notes | 11 of 13 lines |
| Scenario Y1-off | see notes | 1 of 1 lines |
| Scenario Z1 | see notes | 30 of 35 lines |
| Scenario Z1-tool-retry | see notes | 3 of 4 lines |
| Scenario Z1-off | see notes | 1 of 1 lines |
| Scenario Z1-end-reconnect | see notes | 1 of 1 lines |
| Scenario W2 | see notes | 15 of 21 lines |
| Scenario T1 | see notes | 56 of 60 lines |
| Scenario T1-off | see notes | 1 of 1 lines |
| Scenario S | see notes | 300 of 300 lines |
| Scenario S | see notes | 296 of 296 lines |
| Scenario Y1 | see notes | 43 of 43 lines |
| Scenario Y1-off | see notes | 1 of 1 lines |
| Scenario Z1 | see notes | 35 of 35 lines |
| Scenario Z1-off | see notes | 1 of 1 lines |
| Scenario Z1-end-reconnect | see notes | 1 of 1 lines |
| Scenario Y1-focus | see notes | 2 of 3 lines |
| Scenario Y1-focus2 | see notes | 1 of 1 lines |

Negative control: on the baseline build, 63 of 63 criterion checks failed or were not reached, as expected.

## Not run

- Server suites: unchanged server, SQL, room and shared code; check-1 evidence retained.
- Baseline negative control: unchanged capability set; check-1 evidence retained.
- Team-off A-J: changed vote hover is never rendered.
- Presence/recovery and Trash scenarios: changed files cannot reach these paths; check-1 classifications retained.
- Safari: maintainer G3 sample.

Raw output fingerprint (SHA-256): `01cafe8b2265d5498a59110c3ac46c70763273e50540c89cd44fd77302aaa4e4`.
