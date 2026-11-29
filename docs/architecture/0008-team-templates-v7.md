# 0008 — Team templates contract

CONTRACT VERSION: 0008 team templates v7 (2026-11-28)

Draft for [0011-W4 v1](../briefs/0011-W4-format-table-cells.md). Inherit [team templates v6](0008-team-templates-v6.md). Use [document v25](0001-document-v25.md)'s schema 19 wrapper for the current template object list. Existing catalogues with v18 plain table cells upgrade using the document transition and earlier accepted templates keep the v6 read path. Determine legacy versus current table shape before validation; an object advertising the new fields must satisfy the whole current shape. Reject a malformed current table instead of stripping its styles. Copy and preview use current shapes, and instantiation remaps style and text addresses with each table. Inline runs/links survive capture and instantiation. Existing access, import, document limits and media restrictions still apply. Cover current style/mark round-trip, legacy catalogue adoption and invalid v19 shape.
