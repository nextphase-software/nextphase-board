// SPDX-License-Identifier: Apache-2.0
import { resetVoting } from "./voting.ts";
import { mentionProblem } from "nextphase-board-sync/mentions.ts";
import { textProblem } from "nextphase-board-sync/comments.ts";
import type { RoomEnvironment } from "./interfaces.ts";
import { base64, bytes, RoomError, unbase64 } from "./protocol.ts";
import { resetTimer } from "./timer.ts";
import { meta, binaryColumns, insert, setMeta, tables, type Row } from "./storage.ts";
export type Envelope = {
  format: "nextphase-board-room-backup"; version: 1; boardId: string; createdAt: string;
  tables: Record<string, Row[]>;
};
const metaKeys = ["storage_version","board_id","last_edit_at","revision","watermark","restore_generation","restore_pending","mention_order","mention_cleanup","history_ordinal","history_revision","history_capture_sha256","history_capture_bytes","history_next_at","comment_sequence","copied"];
const names = Object.keys(tables).filter((table) => !["waiting", "tickets", "workshop_timer", "workshop_vote", "workshop_vote_ballots"].includes(table));
export function backup(env: RoomEnvironment, board: string): Envelope {
  if (meta(env.storage, "restore_pending") || meta(env.storage, "explicit_recovery_pending")) throw new RoomError(503, "restore_pending");
  const total = Number(env.storage.all("SELECT SUM(length(data)) AS total FROM picture_parts WHERE hash IN (SELECT hash FROM pictures)")[0].total);
  if (4 * Math.ceil(total / 3) > env.backupLimit) throw new RoomError(413, "backup_too_large");
  const output = { format: "nextphase-board-room-backup" as const, version: 1 as const,
    boardId: board, createdAt: new Date(env.now()).toISOString(), tables: {} as Record<string, Row[]> };
  for (const name of names) {
    output.tables[name] = env.storage.all(name === "picture_parts" ? "SELECT * FROM picture_parts WHERE hash IN (SELECT hash FROM pictures)" : `SELECT * FROM "${name}"`).filter(row => name !== "meta" || !["explicit_recovery_pending", "explicit_recovery_generation"].includes(String(row.key))).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) =>
        [key, key === binaryColumns[name] ? base64(value as Uint8Array) : value])));
  }
  if (bytes(JSON.stringify(output)).length > env.backupLimit) throw new RoomError(413, "backup_too_large");
  return output;
}
export function decodeBackup(value: unknown, board: string): Envelope {
  const envelope = value as Envelope;
  if (!envelope || Object.keys(envelope).sort().join() !== ["format","version","boardId","createdAt","tables"].sort().join() || envelope.format !== "nextphase-board-room-backup" || envelope.version !== 1 ||
    envelope.boardId !== board || typeof envelope.createdAt !== "string" || !envelope.tables ||
    !Array.isArray(envelope.tables.meta)) throw new RoomError(400, "bad_request");
  const version = envelope.tables.meta.find((row) => row && row.key === "storage_version")?.value;
  const legacy = version === 7 || version === 8;
  const pictureNames = ["pictures", "picture_parts"];
  const accepted = legacy && pictureNames.every(name => !(name in envelope.tables))
    ? names.filter(name => !pictureNames.includes(name)) : names;
  if (!legacy && version !== 9 || legacy && pictureNames.some(name => name in envelope.tables &&
    (!Array.isArray(envelope.tables[name]) || envelope.tables[name].length > 0)) || Object.keys(envelope.tables).sort().join() !== [...accepted].sort().join()) {
    throw new RoomError(400, "bad_request");
  }
  const decoded = { ...envelope, tables: {} as Record<string, Row[]> };
  try {
    for (const name of accepted) {
      if (!Array.isArray(envelope.tables[name])) throw Error();
      decoded.tables[name] = envelope.tables[name].map((row) => {
        const columns = tables[name];
        if (!row || Object.keys(row).sort().join() !== [...columns].sort().join()) throw Error();
        const result: Row = { ...row };
        for (const [key, value] of Object.entries(result)) {
          if (key === binaryColumns[name]) result[key] = unbase64(value);
          else if (value !== null && typeof value !== "number" && typeof value !== "string") throw Error();
        }
        if (name === "meta" && (typeof result.key !== "string" || !metaKeys.includes(result.key))) throw Error();
        if (name === "comments" && (typeof result.text !== "string" || typeof result.mentions !== "string" ||
          textProblem(result.text) || mentionProblem(result.text, JSON.parse(result.mentions)))) throw Error();
        return result;
      });
    }
  } catch { throw new RoomError(400, "bad_request"); }
  return decoded;
}
export function replace(env: RoomEnvironment, envelope: Envelope) {
  env.storage.transaction(() => {
    for (const name of Object.keys(tables)) env.storage.exec(`DELETE FROM "${name}"`);
    for (const name of names) for (const row of envelope.tables[name] ?? []) insert(env.storage, name, row);
    resetTimer(env.storage);
    resetVoting(env.storage);
    env.storage.exec("DELETE FROM mention_pending");
    env.storage.exec("DELETE FROM mention_targets");
    setMeta(env.storage, "mention_cleanup", 0);
    setMeta(env.storage, "mention_order", 0);
    // Room.restore already raised the fence, above any explicit recovery's floors.
    setMeta(env.storage, "logical_restore_pending", 1);
    setMeta(env.storage, "restore_pending", 1);
  });
}
