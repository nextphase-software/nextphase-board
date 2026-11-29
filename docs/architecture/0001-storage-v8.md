# 0001 — Browser storage contract

CONTRACT VERSION: 0001 storage v8 (2026-11-28)

Draft for [0011-W4 v1](../briefs/0011-W4-format-table-cells.md). Inherit [storage v7](0001-storage-v7.md). Its browser database, stores, records, UI recovery, writer lock and persistence semantics keep their existing definitions. Read declared JSON schema 1–19 using [document v25](0001-document-v25.md); the newer-schema path begins at 20. On adoption upgrade in memory through the existing chain to schema 19. The next valid write stores canonical schema 19 under the existing cap and lifecycle. Styles on empty cells and runs on nonempty cells reappear after reopening. An upgrade does not discard previous valid writes or deem a malformed table a valid local document. Cover v18 upgrade, v19 round-trip, corrupt v19 and schema 20.
