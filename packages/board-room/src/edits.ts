// SPDX-License-Identifier: Apache-2.0
import { held, isPictureType, isVideoType } from "./pictures.ts";
import * as Y from "yjs";
import { validTypeface } from "nextphase-board-rules/typefaces.ts";
import { readBoard } from "nextphase-board-sync/codec.ts";
import { pasteGeometry, pasteOrders, projectedPaste, sameValue, type TablePaste } from "nextphase-board-sync/document-adapter.ts";
import { pasteIdentity } from "nextphase-board-sync/undo.ts";
import { canonical, validate, type BoardV14 } from "nextphase-board-rules/document.ts";
import { checkTransition } from "nextphase-board-rules/transition.ts";
import { cellKey, isImage, isLink, isTable, isVideo } from "nextphase-board-rules/objects/registry.ts";
import { COLORS } from "nextphase-board-rules/styles.ts";
import { linkAddress } from "nextphase-board-rules/text-link.ts";
import { createEncoder, toUint8Array } from "lib0/encoding";
import { createDecoder } from "lib0/decoding";
import { writeUpdate, readSyncMessage } from "y-protocols/sync";
import type { Storage } from "./storage.ts";
import { promote } from "./conflicts.ts";
import { repair } from "./repair.ts";
export type EditResult = { kind: "waiting" } | { kind: "refused"; reason: string } |
  { kind: "complete"; doc: Y.Doc; board: BoardV14; update: Uint8Array; changed: boolean;
    identifiers: { id: string; generation: string }[] };

function checkedWrites(before: Y.Doc, after: Y.Doc, update: Uint8Array, guard: TablePaste) {
  const original = before.getMap<Y.Map<unknown>>("objects").get(guard.table)!;
  const table = after.getMap<Y.Map<unknown>>("objects").get(guard.table)!;
  const cells = table.get("cells") as Y.Map<Y.Text>;
  const oldCells = original.get("cells") as Y.Map<Y.Text>;
  const { rows, columns, keptRows, keptColumns, suffixRows, suffixColumns } = pasteGeometry(guard);
  const suffixCells = new Set(rows.flatMap(row => columns.flatMap(column =>
    keptRows.includes(row) && keptColumns.includes(column) ? [] : [cellKey({ row, column })])));
  const writeCells = new Set(guard.writes.filter(w => w.after && !sameValue(w.before, w.after)).map(cellKey));
  const undo = guard.mode === "undo";
  const axes = [["rowMap", keptRows, suffixRows, "height"], ["columnMap", keptColumns, suffixColumns, "width"]] as const;
  const append = new Map<object, ReadonlyMap<string, string>>();
  const remove = new Map<object, ReadonlySet<string>>();
  const suffixEntries = new Map<Y.Map<unknown>, string>();
  for (const [name, kept, suffix, size] of axes) {
    const old = original.get(name) as Y.Map<Y.Map<unknown>>, current = table.get(name) as typeof old;
    if (undo) {
      remove.set(old, new Set(suffix));
      for (const id of suffix) {
        const entry = old.get(id);
        if (entry) suffixEntries.set(entry, size);
        if (current.has(id)) return false;
      }
    } else {
      const orders = pasteOrders(old, kept, suffix);
      if (!orders) return false;
      append.set(current, orders);
      for (const [id, order] of orders) {
        const entry = current.get(id);
        if (!entry || entry.get("order") !== order) return false;
        suffixEntries.set(entry, size);
      }
    }
  }
  for (const key of suffixCells) {
    if (undo ? cells.has(key) : !cells.has(key) || !writeCells.has(key) && cells.get(key)!.length !== 0) return false;
  }
  const vector = Y.decodeStateVector(Y.encodeStateVector(before));
  const { structs, ds } = Y.decodeUpdate(update);
  const textItem = (parent: unknown, owner: Y.Map<Y.Text>, keys: Set<string>) => {
    if (!(parent instanceof Y.Text) || parent._item?.parent !== owner) return false;
    const key = parent._item.parentSub;
    return key !== null && keys.has(key) && owner.get(key) === parent;
  };
  function inserted(item: Y.Item, raw: Y.Item) {
    const parent = item.parent, key = item.parentSub;
    if (parent === cells && key !== null) {
      return !undo && suffixCells.has(key) && !item.deleted && raw.content instanceof Y.ContentType && raw.content.type instanceof Y.Text ||
        writeCells.has(key) && !oldCells.has(key) && !item.deleted && raw.content instanceof Y.ContentType && raw.content.type instanceof Y.Text;
    }
    if (parent instanceof Y.Map && key !== null) {
      return !undo && !item.deleted && (append.get(parent)?.has(key) &&
        raw.content instanceof Y.ContentType && raw.content.type instanceof Y.Map ||
        suffixEntries.has(parent) && [suffixEntries.get(parent), "order"].includes(key) && raw.content instanceof Y.ContentAny);
    }
    if (key !== null || !textItem(parent, cells, writeCells)) return false;
    if (raw.content instanceof Y.ContentString) return !item.deleted;
    if (!(raw.content instanceof Y.ContentFormat)) return false;
    const { key: attribute, value } = raw.content;
    if (!["bold", "strike", "color", "typeface", "link"].includes(attribute)) return false;
    if (value === null) return true;
    if (attribute === "bold" || attribute === "strike") return value === true;
    if (attribute === "typeface") return validTypeface(value);
    if (attribute === "color") return COLORS.some(color => color.name === value);
    if (typeof value !== "string") return false;
    const address = linkAddress(value);
    return address.ok && address.href === value;
  }
  for (const raw of structs) {
    const { client, clock } = raw.id;
    if (!(raw instanceof Y.Item) || clock < (vector.get(client) ?? 0)) return false;
    const item = Y.getItem(after.store, raw.id);
    // The integrated item resolves parent through the actual origins, including
    // deleted branches. A dropped or hidden struct cannot acquire permission
    // just because its JSON never reaches the board projection.
    if (!(item instanceof Y.Item) || !inserted(item, raw)) return false;
  }
  const removableText = new Set([...writeCells, ...(undo ? suffixCells : [])]);
  function deleted(item: Y.Item, wasPresent: boolean) {
    const { parent, parentSub: key } = item;
    if (!wasPresent) return item.content instanceof Y.ContentFormat && textItem(parent, cells, writeCells);
    if (parent === oldCells && key !== null) return undo && suffixCells.has(key);
    if (parent instanceof Y.Map && key !== null) {
      return undo && (remove.get(parent)?.has(key) || suffixEntries.has(parent) && [suffixEntries.get(parent), "order"].includes(key));
    }
    return key === null && textItem(parent, oldCells, removableText) &&
      (item.content instanceof Y.ContentString || item.content instanceof Y.ContentFormat);
  }
  for (const [client, intervals] of ds.clients) for (const { clock, len } of intervals) {
    for (let at = clock; at < clock + len;) {
      const wasPresent = at < (vector.get(client) ?? 0);
      const item = Y.getItem((wasPresent ? before : after).store, Y.createID(client, at));
      if (!(item instanceof Y.Item) || wasPresent && item.deleted || !deleted(item, wasPresent)) return false;
      at = item.id.clock + item.length;
    }
  }
  return true;
}

export async function evaluatePaste(doc: Y.Doc, before: BoardV14, update: Uint8Array, guard: TablePaste): Promise<EditResult> {
  const refuse = (reason: string): EditResult => ({ kind: "refused", reason });
  const table = before.objects.find(object => object.id === guard.table);
  if (!table || !isTable(table)) return refuse("changed_by_others");
  const projection = projectedPaste(table, guard);
  if (!projection || await pasteIdentity(doc, guard) !== guard.beforeIdentity) return refuse("changed_by_others");
  const original = doc.getMap<Y.Map<unknown>>("objects").get(guard.table)!;
  const { suffixRows, suffixColumns } = pasteGeometry(guard);
  if (guard.mode === "paste" && ([["rowMap", suffixRows], ["columnMap", suffixColumns]] as const).some(([name, suffix]) =>
    suffix.some(id => (original.get(name) as Y.Map<unknown>)._map.has(id)))) return refuse("changed_by_others");
  const candidate = new Y.Doc({ gc: false });
  try {
    for (const root of ["board", "objects", "retired"]) candidate.getMap(root);
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(candidate, update);
    if (candidate.store.pendingStructs || candidate.store.pendingDs || !checkedWrites(doc, candidate, update, guard)) return refuse("invalid_update");
    const after = readBoard(candidate);
    if (after.schemaVersion !== 20) return refuse("invalid_document");
    try { validate(after); } catch { return refuse("invalid_document"); }
    let canonicalAfter: string;
    try { canonicalAfter = canonical(after); } catch { return refuse("document_too_large"); }
    const projected = { ...before, objects: before.objects.map(object => object.id === table.id ? projection : object) };
    if (canonical(projected, { loadTimeUpgrade: true }) !== canonicalAfter ||
        await pasteIdentity(candidate, guard) !== guard.afterIdentity) return refuse("changed_by_others");
    if (canonical(before, { loadTimeUpgrade: true }) === canonicalAfter) return refuse("paste_no_change");
    // Restore normal room GC. The admitted update, rather than a full diff
    // carrying old deletion intervals, is persisted and sent to both peers.
    const live = new Y.Doc();
    for (const root of ["board", "objects", "retired"]) live.getMap(root);
    Y.applyUpdate(live, Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(live, update);
    return { kind: "complete", doc: live, board: after, changed: true, update, identifiers: [] };
  } catch { return refuse("invalid_update"); }
  finally { candidate.destroy(); }
}

export function evaluate(doc: Y.Doc, before: BoardV14, update: Uint8Array, storage: Storage): EditResult {
  const candidate = new Y.Doc();
  // Establish root types before integrating items, so their parent references
  // are the same maps that the mapping and conflict rules inspect.
  for (const name of ["board", "objects", "retired"]) candidate.getMap(name);
  let retained = false;
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    // Use the standard update reader. Its error callback makes decode failures
    // explicit; the room never treats partially decoded input as a saved edit.
    const encoded = createEncoder();
    writeUpdate(encoded, update);
    const decoder = createDecoder(toUint8Array(encoded));
    readSyncMessage(decoder, createEncoder(), candidate, null, (error) => { throw error; });
    if (candidate.store.pendingStructs || candidate.store.pendingDs) return { kind: "waiting" };
    let changed = promote(doc, candidate, update);
    let after: ReturnType<typeof readBoard>;
    try { after = readBoard(candidate); } catch { return { kind: "refused", reason: "invalid_update" }; }
    if (after.schemaVersion !== 20) return { kind: "refused", reason: "invalid_document" };
    const pages = after.pages;
    if (after.objects.some(o => !pages.some(p => p.id === o.page))) return { kind: "refused", reason: "invalid_document" };
    const repaired = repair(candidate, before, after);
    changed ||= repaired.changed;
    if (repaired.changed) after = readBoard(candidate);
    try {
      validate(after);
      if (after.schemaVersion !== 20) throw Error();
    } catch { return { kind: "refused", reason: "invalid_document" }; }
    try { canonical(after); } catch { return { kind: "refused", reason: "document_too_large" }; }
    try { checkTransition(before, after); } catch { return { kind: "refused", reason: "invalid_transition" }; }
    const previous = new Set(before.objects.map((object) => object.id));
    const identifiers = [...after.objects, ...repaired.removed].filter((object) => !previous.has(object.id));
    for (const object of identifiers) {
      if (!previous.has(object.id) && storage.all(
        "SELECT object_id FROM identifiers WHERE object_id IN (?, ?) OR generation IN (?, ?)",
        object.id, object.generation, object.id, object.generation).length) {
        return { kind: "refused", reason: "identifier_reused" };
      }
    }
    const media = new Map(before.objects.map(o => [o.id, o]));
    for (const object of after.objects) {
      if (!isImage(object) && !isVideo(object) && !isLink(object) || object.asset === null) continue;
      const prior = media.get(object.id);
      if (prior?.type === object.type && "asset" in prior && prior.asset === object.asset &&
          (!isVideo(object) || isVideo(prior) && object.poster === prior.poster)) continue;
      const type = held(storage, object.asset)?.type;
      if (isVideo(object) ? !isVideoType(type) || held(storage, object.poster)?.type !== "image/jpeg" : !isPictureType(type)) {
        return { kind: "refused", reason: "asset_missing" };
      }
    }
    retained = true;
    return { kind: "complete", doc: candidate, board: after, changed, identifiers,
      update: Y.encodeStateAsUpdate(candidate, Y.encodeStateVector(doc)) };
  } catch { return { kind: "refused", reason: "invalid_update" }; }
  finally { if (!retained) candidate.destroy(); }
}
