# 0006 — Board file contract

CONTRACT VERSION: 0006 board file v9 (2026-11-28)

Draft for [0011-W4 v1](../briefs/0011-W4-format-table-cells.md). Inherit [board file v8](0006-board-file-v8.md). Outer file version 3, media validation, size limits, filename and import flows remain in force. The embedded document accepts its declared schema 1–19 through [document v25](0001-document-v25.md). A new export writes schema 19 and import upgrades eligible earlier documents before adoption. Preserve both table style addresses, including empty styled cells, and inline runs, including safe links. A malformed v19 table blocks import as invalid board data. Test round-trip, v18 upgrade, malformed styles/runs and the existing format boundary.
