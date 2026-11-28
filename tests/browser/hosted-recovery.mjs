// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";

// Start with an interrupted board edit and a signed-in Files tab in the same
// browser context. Signing out in Files must leave only the board's ending.
export async function checkCrossTabSignOut(board, files) {
  await files.locator(".home-account").click();
  await files.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  const ending = board.getByRole("dialog", { name: "Sign in again" });
  await ending.getByRole("heading", { name: "Sign in again", exact: true }).waitFor();
  assert.equal(await ending.locator("p").innerText(),
    "You signed out. Sign in again to keep working on this board. 1 change may not have been saved.");
  assert.equal(await board.locator(".scene, .team-notice-column, .history-shell").count(), 0);
  const boardLink = board.url();
  await ending.getByRole("button", { name: "Sign in again", exact: true }).click();
  await board.locator("#team-email").waitFor();
  assert.equal(board.url(), boardLink);
}

// Start with a rejoined board after a fenced edit, with a loss notice and the
// history status both present. Use a real pointer action to catch occlusion.
export async function checkRestoredNoticeDismissal(board) {
  await board.getByRole("status").filter({ hasText: "Rejoined" }).waitFor();
  const notice = board.locator(".team-loss-notice");
  await notice.getByRole("button", { name: "Dismiss", exact: true }).click();
  await notice.waitFor({ state: "detached" });
  assert.equal(await board.locator(".scene").evaluate(element => element === document.activeElement), true);
  assert.equal(await board.getByRole("status").filter({ hasText: "Rejoined" }).isVisible(), true);
}

// Start with the leave question focused over an interrupted hosted board.
export async function checkLeaveDialogEscape(board) {
  const question = board.getByRole("alertdialog");
  const spotlight = board.locator(".spotlight-banner");
  await spotlight.waitFor();
  const boardLink = board.url();
  await board.keyboard.press("Escape");
  await question.waitFor({ state: "detached" });
  assert.equal(await spotlight.isVisible(), true);
  assert.equal(await board.locator(".scene").evaluate(element => element === document.activeElement), true);
  assert.equal(board.url(), boardLink);
}
