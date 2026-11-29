// SPDX-License-Identifier: Apache-2.0
import { requireActive } from "./lifecycle.ts";
import * as Y from "yjs";
import type { BoardV12 } from "nextphase-board-rules/document.ts";
import type { Access } from "./access.ts";
import type { RoomEnvironment } from "./interfaces.ts";
import { evaluate, evaluatePaste } from "./edits.ts";
import { tablePaste, type TablePaste } from "nextphase-board-sync/document-adapter.ts";
import { snapshot } from "./snapshots.ts";
import { meta, setMeta } from "./storage.ts";
import { base64, bytes, send, unbase64, type Connection, type EditMessage } from "./protocol.ts";
import { keepAnchors } from "./comments.ts";
import type { Thread } from "nextphase-board-sync/comments.ts";
import { endPresence } from "./presence.ts";
type LiveBoard = { doc: Y.Doc; board: BoardV12; saved(): void };

// Called only inside the room's queue. This module owns edit authorization,
// receipts and waiting edits; the room owns lifecycle and transport framing.
export class EditSession {
  env: RoomEnvironment;
  access: Access;
  host: LiveBoard;
  constructor(env: RoomEnvironment, access: Access, host: LiveBoard) {
    this.env = env; this.access = access; this.host = host;
  }
  async handle(connection: Connection, message: EditMessage, text: string) {
    await requireActive(this.env, this.host.board.boardId);
    const grant = this.access.get(connection.attachment().id);
    const refuse = (reason: string, needed?: string) => send(connection, {
      kind: "refused", requestId: message.requestId, reason, ...(needed ? { needed } : {}),
    });
    if (!grant || grant.epoch !== message.epoch || grant.epoch !== connection.attachment().epoch) { refuse("epoch_changed"); return; }
    if (grant.role === "viewer") { refuse("role_too_low", "editor"); return; }
    if (message.restoreGeneration !== meta(this.env.storage, "restore_generation")) { refuse("restore_changed"); return; }
    const guarded = Object.hasOwn(message, "tablePaste");
    const guard = guarded ? tablePaste(message.tablePaste) : null;
    if (guarded && !guard) { refuse("invalid_update"); return; }
    let update: Uint8Array;
    try { update = unbase64(message.update); } catch { refuse("invalid_update"); return; }
    const digest = await this.env.hash(guard ? bytes(text) : update);
    await requireActive(this.env, this.host.board.boardId);
    const receipt = this.env.storage.all("SELECT * FROM receipts WHERE person_id = ? AND request_id = ?", connection.attachment().id, message.requestId)[0];
    if (receipt) {
      if (receipt.kind !== "edit" || receipt.digest !== digest) refuse("request_id_reused");
      else send(connection, { kind: "saved", requestId: message.requestId, revision: Number(receipt.revision),
        update: base64(Y.encodeStateAsUpdate(this.host.doc)) });
      return;
    }
    const samePerson = new Set(this.env.connections()
      .filter((peer) => peer.attachment().id === connection.attachment().id)
      .map((peer) => peer.attachment().connectionId));
    const pending = this.env.storage.all("SELECT * FROM waiting WHERE request_id = ?", message.requestId)
      .find((row) => samePerson.has(String(row.connection_id)));
    if (pending) {
      if (guard || await this.env.hash(pending.update as Uint8Array) !== digest) refuse("request_id_reused");
      else send(connection, { kind: "received", requestId: message.requestId });
      return;
    }
    const result = await this.save(connection, message.requestId, update, digest, guard ?? undefined);
    if (result === "waiting") {
      const id = connection.attachment().connectionId;
      const waiting = this.env.storage.all("SELECT * FROM waiting WHERE connection_id = ? ORDER BY sequence", id);
      const size = bytes(text).length;
      if (waiting.length >= 64) this.resync(connection, "waiting_count");
      else if (waiting.reduce((n, row) => n + Number(row.message_bytes), size) > 4194304) this.resync(connection, "waiting_bytes");
      else {
        const sequence = Number(this.env.storage.all("SELECT MAX(sequence) AS n FROM waiting")[0]?.n ?? 0) + 1;
        this.env.storage.exec("INSERT INTO waiting VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id, sequence, size,
          this.env.now(), this.env.now() + 30000, message.requestId, update, message.restoreGeneration);
        send(connection, { kind: "received", requestId: message.requestId });
      }
    } else if (result === "saved") await this.retryWaiting();
  }
  private async save(connection: Connection, requestId: string, update: Uint8Array, digest: string, guard?: TablePaste) {
    await requireActive(this.env, this.host.board.boardId);
    const result = guard ? await evaluatePaste(this.host.doc, this.host.board, update, guard) :
      evaluate(this.host.doc, this.host.board, update, this.env.storage);
    if (result.kind === "waiting") return "waiting";
    if (result.kind === "refused") { send(connection, { kind: "refused", requestId, reason: result.reason }); return "refused"; }
    const revision = meta(this.env.storage, "revision") + 1;
    let detached: Thread[] = [];
    try {
      this.env.storage.transaction(() => {
        this.env.storage.exec('INSERT INTO edits VALUES (?, ?, ?, ?)', revision, connection.attachment().id, requestId, result.update);
        this.env.storage.exec("INSERT INTO receipts VALUES (?, ?, ?, ?, 'edit')", connection.attachment().id, requestId, digest, revision);
        detached = keepAnchors(this.env, this.host.board, result.board);
        setMeta(this.env.storage, "revision", revision);
        setMeta(this.env.storage, "last_edit_at", this.env.now());
        for (const object of result.identifiers) this.env.storage.exec(
          "INSERT OR IGNORE INTO identifiers VALUES (?, ?, ?)", object.id, object.generation, revision);
        if (revision % 100 === 0) snapshot(this.env.storage, result.doc, result.board, revision);
      });
    } catch (error) { result.doc.destroy(); throw error; }
    this.host.doc.destroy();
    this.host.doc = result.doc;
    this.host.board = result.board;
    send(connection, { kind: "saved", requestId, revision, ...(result.changed ? { update: base64(result.update) } : {}) });
    for (const other of this.env.connections()) if (other.attachment().connectionId !== connection.attachment().connectionId) {
      send(other, { kind: "update", revision, update: base64(result.update), connection: connection.attachment().connectionId });
    }
    for (const thread of detached) for (const peer of this.env.connections()) {
      send(peer, { kind: "comment_changed", threadId: thread.id, thread });
    }
    this.host.saved();
    return "saved";
  }
  private async retryWaiting() {
    let progress = true;
    while (progress) {
      progress = false;
      for (const row of this.env.storage.all("SELECT * FROM waiting ORDER BY sequence")) {
        const connection = this.env.connections().find((item) => item.attachment().connectionId === row.connection_id);
        if (!connection) { this.env.storage.exec("DELETE FROM waiting WHERE connection_id = ?", row.connection_id); continue; }
        if (connection.attachment().expiresAt <= this.env.now()) {
          this.env.storage.exec("DELETE FROM waiting WHERE connection_id = ?", row.connection_id);
          endPresence(connection, this.env.connections());
          connection.close(4401);
          continue;
        }
        if (Number(row.deadline) <= this.env.now()) { this.resync(connection, "waiting_timeout"); continue; }
        if (row.restore_generation !== meta(this.env.storage, "restore_generation")) {
          this.env.storage.exec("DELETE FROM waiting WHERE connection_id = ? AND sequence = ?", row.connection_id, row.sequence);
          send(connection, { kind: "refused", requestId: row.request_id, reason: "restore_changed" }); continue;
        }
        const update = row.update as Uint8Array;
        const result = await this.save(connection, String(row.request_id), update, await this.env.hash(update));
        if (result !== "waiting") {
          this.env.storage.exec("DELETE FROM waiting WHERE connection_id = ? AND sequence = ?", row.connection_id, row.sequence);
          progress ||= result === "saved";
        }
      }
    }
  }
  resync(connection: Connection, reason: string) {
    this.env.storage.exec("DELETE FROM waiting WHERE connection_id = ?", connection.attachment().connectionId);
    send(connection, { kind: "resync", reason, stateVector: base64(Y.encodeStateVector(this.host.doc)) });
  }
}
