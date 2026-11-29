// SPDX-License-Identifier: Apache-2.0
import { followNotice, pagePeople, removedPage, votingPageReason, type ChangeOrigin } from "./page-presence";
import { BoardReactions } from "./reactions";
import { BoardSpotlight } from "./spotlight";
import { BoardVoting } from "./voting";
import { BoardTimer } from "./timer";
import { BoardLifecycle, lifecycleNavigation } from "./lifecycle";
import { BoardPictures } from "./pictures";
import { BoardHistory, historyNavigation } from "./history";
import { BoardSession, type Transport, type Role, type SessionEvent, type TimerSnapshot, type TimerFrame, type TimerAction, type VoteProjection, type VoteFrame, type VoteCommand, type SpotlightCommand, type SpotlightFrame, type ReactionId } from "nextphase-board-sync/session.ts";
import type { TableOrderHint } from "nextphase-board-sync/document-adapter.ts";
import type { BoardV14 } from "nextphase-board-rules/document.ts";
import type { CommentOperation } from "./comments/rules";
import { api, ApiError } from "./api";
import { auth, type AuthSession } from "./auth";
import { clearNotificationMemory, notificationDrafts, notificationRequests } from "./notification-navigation";
import { socketOrigin } from "./config";
import type { TeamLink } from "./links";
import { chooseFollow, fitFollow, isPresenceRefusal, presenceToSend, SHOW_CURSORS_KEY, type Presence, type PresenceInput } from "./presence";
import type { View } from "../view";
import { CELL_LIMIT_REFUSED } from "../table-cell-clipboard";
import { attemptOutcome, isSpecialClose, renewalDelay, retryDelay, saveState, words,
  changeCounts, countChanges, dismissNotice, emptyLossRecord, isOutstanding, lossNotices, updateLossRecord,
  type AttemptEvent, type NoticeReason, type Outcome } from "./notices";

export type { ReactionId, Reacted, ReactionEvent } from "nextphase-board-sync/session.ts";
export type { SpotlightProjection, SpotlightSession, SpotlightOwn, SpotlightAction, SpotlightCause, SpotlightFrame, SpotlightReason, SpotlightCommand, VoteProjection, VoteFrame, VoteCommand, VoteSession, VoteOwn, VoteTarget, BallotTarget, VoteAction, VoteCause, VoteReason, TimerSnapshot, TimerFrame, TimerAction, TimerCause } from "nextphase-board-sync/session.ts";

type Attempt = { outcome: Outcome | null; joined: boolean; cancelled: boolean; timer: ReturnType<typeof setTimeout>;
  socket?: WebSocket; acceptance: boolean };
export type HostedSnapshot = {
  board?: BoardV14; role?: Role; connected: boolean; workspace: string; workspaceId: string;
  workspaceOwner?: boolean; outcome: Outcome | null; toast: string; toastId: number; generation: number;
};
export type PresenceSnapshot = {
  self?: Presence; others: Presence[]; followed: string | null; showCursors: boolean; requested?:number;
};
export class HostedBoard {
  readonly reactions = new BoardReactions(this);
  sendReaction(reaction: ReactionId, x: number, y: number) { return this.snapshot.connected && !this.stopped && !this.ended && !!this.session?.react(reaction, x, y); }
  readonly lifecycle = new BoardLifecycle();
  readonly pictures = new BoardPictures(() => this.boardId);
  readonly history = new BoardHistory(this);
  readonly timer = new BoardTimer(this);
  readonly spotlight=new BoardSpotlight(this);
  readSpotlight(id:string){return this.snapshot.connected&&!!this.session?.spotlightRead(id);}
  sendSpotlight(command:Omit<SpotlightCommand,'kind'|'epoch'|'restoreGeneration'>){return this.snapshot.connected&&!!this.session?.spotlightCommand(command);}
  spotlightChanged(){this.publishPresence({});}
  requestFreshPresence(){this.publishPresence({requested:(this.presence.requested??0)+1});}
  clearManualFollow(){if(this.presence.followed)this.publishPresence({followed:null});}
  readonly voting = new BoardVoting(this);
  readVote(id:string){return this.snapshot.connected&&!!this.session?.voteRead(id);}
  sendVote(command:Omit<VoteCommand,'kind'|'epoch'|'restoreGeneration'>){return this.snapshot.connected&&!!this.session?.voteCommand(command);}
  votingChanged(spatial=false){
    if(spatial){
      const blank=(p:Presence)=>({...p,cursor:null,selection:[],view:{x:0,y:0,width:1,height:1}});
      this.spotlight.workshopChanged();this.publishPresence({others:this.presence.others.map(blank),followed:null});
    }
    this.publish();
  }
  surface: 'timer'|'history'|'comments'|'share'|'people'|null = null;
  hideComments?: () => void;
  showSurface(surface: 'timer'|'history'|'comments'|'share'|'people') {
    this.surface = surface;
    if(surface !== 'timer')this.timer.hide();
    if(surface !== 'history')this.history.open = false;
    if(surface !== 'comments')this.hideComments?.();
    this.publish();
  }
  hideTimerPeers() { this.showSurface('timer'); }
  readTimer(id:string) { return this.snapshot.connected && !!this.session?.timerRead(id); }
  sendTimer(id:string,action:TimerAction,timer:TimerSnapshot,duration?:number) { return this.snapshot.connected && !!this.session?.timerCommand(id,action,timer,duration); }
  unavailable = false;
  trashReturned = false;
  panReturning = false;
  private restoredGeneration?: number;
  historyChanged() { this.change = { origin: "reload" }; this.spotlight.preview();this.voting.preview(); this.publish(); }
  historyDenied() { this.confirmUnavailable(); }
  get paintBoard() {
    const live = this.snapshot.board;
    return this.history.previewing && live ? this.history.document ?? { ...live, objects: [], retiredGenerations: [] } : live;
  }
  get previewEditor() { return this.history.previewing && this.history.canManage; }

  commentDrafts = new Map<string, { reply: import("./comments/card").Draft; editing: { id: string; draft: import("./comments/card").Draft } | null }>();
  unreadMentions = new Map<string, Set<string>>();
  private mentionRead = 0;
  async refreshMentions() {
    if (!this.comments.ready) return;
    const read = ++this.mentionRead;
    try {
      const result = await api<{ notices: { boardId: string; threadId: string; comment: { id: string }; read: boolean }[] }>("/notifications");
      if (this.stopped || this.ended || read !== this.mentionRead) return;
      this.unreadMentions.clear();
      for (const notice of result.notices) if (notice.boardId === this.boardId && !notice.read) {
        const ids = this.unreadMentions.get(notice.threadId) ?? new Set<string>(); ids.add(notice.comment.id); this.unreadMentions.set(notice.threadId, ids);
      }
      this.publishComments();
    } catch { /* A read failure never declares an unread mention read. */ }
  }
  async displayed(comments: string[]) {
    await api(`/boards/${this.boardId}/mentions/displayed`, "POST", { comments });
    await this.refreshMentions();
  }
  private commentListeners = new Set<(event?: SessionEvent) => void>();
  subscribeComments = (listener: (event?: SessionEvent) => void) => {
    this.commentListeners.add(listener);
    return () => { this.commentListeners.delete(listener); };
  };
  private publishComments(event?: SessionEvent) {
    for (const listener of this.commentListeners) listener(event);
  }
  get comments() {
    return { restoreGeneration: this.session?.restoreGeneration, threads: this.session?.threads, requests: this.session?.commentRequests,
      ended: this.ended,
      ready: !this.history.previewing && !this.history.locked && !this.history.rejoining && this.snapshot.connected && !!this.session?.commentsReady && !this.ended && !this.stopped,
      person: this.session?.self?.person ?? "", label: this.session?.self?.label ?? "" };
  }
  comment(operation: CommentOperation) {
    return this.comments.ready ? this.session!.comment(operation) : "join_required";
  }
  retryComment(requestId: string) {
    return this.comments.ready ? this.session!.retryComment(requestId) : "join_required";
  }
  private presenceListeners = new Set<() => void>();
  private received = new Map<string, number>();
  private receiveOrder = 0;
  presence: PresenceSnapshot = { others: [], followed: null, showCursors: true };
  subscribePresence = (listener: () => void) => {
    this.presenceListeners.add(listener);
    return () => { this.presenceListeners.delete(listener); };
  };
  getPresence = () => this.presence;
  private publishPresence(change: Partial<PresenceSnapshot>) {
    this.presence = { ...this.presence, ...change };
    for (const listener of this.presenceListeners) listener();
  }
  private clearPresence() {
    this.reactions.clear();
    this.received.clear();
    this.publishPresence({ self: undefined, others: [], followed: null });
  }
  setPresence(input: PresenceInput) {
    if (this.snapshot.connected && !this.stopped && !this.ended) { this.session?.setPresence(input);this.spotlight.localPresenceSent(); }
  }
  sendPresence(cursor: PresenceInput["cursor"], selection: Iterable<string>, view: View,
    size: { w: number; h: number }, active: boolean, page = this.page) {
    this.setPresence(presenceToSend(cursor, selection, view, size, active, page));
  }
  followView(size: { w: number; h: number }) {
    if(this.voting.running)return undefined;
    const target=this.spotlight.motion?this.spotlight.target?.connection:this.presence.followed;
    const followed = this.presence.others.find((other) => other.connection === target);
    if (followed?.page && followed.page !== this.page) {
      if (!this.snapshot.board?.pages.some(p => p.id === followed.page) || !this.openPage?.(followed.page, true)) return undefined;
      this.pageNotice?.(followNotice(followed.label, this.snapshot.board.pages.find(p => p.id === followed.page)!.name));
    }
    return followed ? fitFollow(followed.view, size) : undefined;
  }
  follow(person: string) {
    if(this.spotlight.followReason)return;
    if(this.spotlight.target?.person===person){this.spotlight.following?this.spotlight.leave():this.spotlight.command("follow");return;}
    this.spotlight.localAction();this.spotlight.dismiss();
    const connection = chooseFollow(this.presence.others.filter((other) => other.person === person), this.received);
    if (connection) this.publishPresence({ followed: connection.connection });
  }
  stopFollowing = () => {
    this.spotlight.localAction();
    if (this.presence.followed) this.publishPresence({ followed: null });
  };
  toggleCursors = () => {
    const showCursors = !this.presence.showCursors;
    this.publishPresence({ showCursors });
    try { localStorage.setItem(SHOW_CURSORS_KEY, String(showCursors)); } catch { /* Keep the tab's choice in memory. */ }
  };
  private session?: BoardSession<string>;
  private attempt?: Attempt;
  private retry?: ReturnType<typeof setTimeout>;
  private renewal?: ReturnType<typeof setTimeout>;
  private stopped = false;
  private ended = false;
  private failures = 0;
  private losses = emptyLossRecord();
  private recoveringIds: string[] = [];
  private heldExpiry = 0;
  private token?: AuthSession;
  private accepted = false;
  private listeners = new Set<() => void>();
  private local: () => void;
  private link: TeamLink;
  snapshot: HostedSnapshot = { connected: false, workspace: "Workspace", workspaceId: "",
    outcome: null, toast: "", toastId: 0, generation: 0 };
  boardId = "";
  page = "";
  pageNotice?: (text: string) => void;
  openPage?: (id: string, following?: boolean) => View | undefined;
  addressObject?: string;
  onLinkedPage?: (value?: string, object?: string) => void;
  pendingPage?: { value?: string; object?: string };
  openLinkedPage(value?: string, object?: string) {
    if (this.pendingPage) this.pendingPage = { value, object };
    else this.onLinkedPage?.(value, object);
  }
  historyTable?: string;
  keepTableSelection = false;
  onTableChange?: HostedBoard["onPageChange"];
  onPageChange?: (before: BoardV14, after: BoardV14, change: ChangeOrigin, preview: boolean) => void;
  historyPage?: string;
  pageChanged() { this.publishPresence({}); this.voting.pageChanged(); }
  pagePeople(page: string) { return pagePeople(this.presence.self, this.presence.others, page); }
  votePageReason(page: string) { return votingPageReason(this.voting.projection?.session, page); }
  removedPage(before: BoardV14, after: BoardV14, page: string, change: ChangeOrigin) { return removedPage(before, after, page, change, this.presence.others); }
  change: { origin: "own" | "remote" | "reload"; connection?: string } = { origin: "reload" };
  constructor(link: TeamLink, local: () => void) {
    this.link = link;
    this.pendingPage = link.kind === "board" ? { value: link.page, object: link.object } : {};
    this.lifecycle.subscribe(() => this.publish());
    this.trashReturned = link.kind === "board" && lifecycleNavigation.restoredBoard === link.board;
    delete lifecycleNavigation.restoredBoard;
    try { this.presence.showCursors = localStorage.getItem(SHOW_CURSORS_KEY) !== "false"; }
    catch { /* Unavailable storage defaults to showing cursors. */ }
    this.local = local;
    if (link.kind === "board") { this.boardId = link.board; this.commentDrafts = notificationDrafts(this.boardId); }
  }
  get canEdit() { return !this.history.previewing && !this.history.locked && !this.history.rejoining && this.snapshot.connected && !this.session?.recovering && this.snapshot.role !== "viewer" && !this.ended; }
  private get trackedRequests() {
    const requests = this.session?.requests;
    return requests && new Map([...requests].filter(([, request]) => !request.tablePaste || request.state !== "refused" ||
      ["epoch_changed", "role_too_low", "restore_changed"].includes(request.reason ?? "")));
  }
  get counts() { return changeCounts(this.session?.requests.values() ?? [], this.losses.losses.values()); }
  get notices() { return lossNotices(this.losses); }
  get endingCount() {
    const name = this.snapshot.outcome?.name;
    const reason = name === "accessRemoved" || name === "disabled" ? "access_removed"
      : name === "signedOut" ? "signed_out" : "sign_in_expired";
    return this.counts.byReason[reason];
  }
  dismiss(reason: NoticeReason) {
    this.losses = dismissNotice(this.losses, reason); this.publish();
  }
  get status() {
    return saveState(this.snapshot.connected, this.snapshot.role, this.session?.requests.values() ?? [], this.losses.losses.values());
  }
  get undoReason() { if (this.history.previewing || this.history.locked) return "History preview is read-only."; return this.session?.history.past.length ? "" : "Nothing to undo."; }
  get redoReason() { if (this.history.previewing || this.history.locked) return "History preview is read-only."; return this.session?.history.future.length ? "" : "Nothing to redo."; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private publish(change: Partial<HostedSnapshot> = {}) {
    if (this.stopped) return;
    if (this.session) {
      this.losses = updateLossRecord(this.losses, this.trackedRequests!, undefined, this.recoveringIds);
    }
    this.snapshot = { ...this.snapshot, ...change,
      toastId: this.snapshot.toastId + (change.toast === undefined ? 0 : 1) };
    if (change.board && this.session) this.change = this.session.change;
    this.reactions.sync();
    for (const listener of this.listeners) listener();
    this.publishComments();
  }
  toast(message: string) { this.publish({ toast: message }); }
  start() { window.addEventListener("offline", this.offline); void this.connect(); }
  private offline = () => {
    if (this.snapshot.connected && this.attempt && !this.stopped && !this.ended) {
      this.session?.interrupt(); this.finish(this.attempt, { kind: "close", code: 1006 });
    }
  };
  private current(attempt: Attempt) { return !this.stopped && !this.ended && !attempt.cancelled && !attempt.outcome && this.attempt === attempt; }
  private beginAttempt() {
    if (this.attempt) { this.attempt.cancelled = true; clearTimeout(this.attempt.timer); }
    const attempt: Attempt = { outcome: null, joined: false, cancelled: false, acceptance: false,
      timer: setTimeout(() => {
        if (!this.current(attempt) || attempt.outcome) return;
        this.finish(attempt, { kind: "failure", reason: "no_answer" });
      }, 15000) };
    this.attempt = attempt;
    this.spotlight.disconnect();this.timer.disconnect();this.voting.disconnect();
    this.clearPresence();
    this.lifecycle.clear();
    this.publish({ connected: false, workspaceOwner:false });
    return attempt;
  }
  private async ticket() {
    const attempt = this.beginAttempt();
    try {
      if (this.link.kind === "invite" && !this.accepted) {
        attempt.acceptance = true;
        const reply = await api<{ boardId: string | null }>(`/invitations/${this.link.invitation}/accept`, "POST");
        if (!this.current(attempt)) throw Error("Abandoned attempt");
        this.accepted = true;
        this.boardId = reply.boardId ?? this.link.board ?? "";
        if (this.boardId) this.commentDrafts = notificationDrafts(this.boardId);
        attempt.acceptance = false;
        if (!this.boardId) { this.stop(); this.local(); throw Error("No destination board"); }
      }
      const details = await api<{ workspaceId: string; role: Role }>(`/boards/${this.boardId}`);
      if (!this.current(attempt)) throw Error("Abandoned attempt");
      const list = await api<{ workspaces: { id: string; name: string; role: string }[] }>("/workspaces");
      if (!this.current(attempt)) throw Error("Abandoned attempt");
      this.publish({ workspaceId: details.workspaceId, role: details.role, workspaceOwner: list.workspaces.some(workspace => workspace.id === details.workspaceId && workspace.role === "owner"),
        workspace: list.workspaces.find((workspace) => workspace.id === details.workspaceId)?.name ?? "Workspace" });
      const { data } = await auth.getSession();
      this.token = data.session ?? undefined;
      this.heldExpiry = this.token?.expires_at ?? 0;
      const reply = await api<{ ticket: string }>(`/boards/${this.boardId}/join-tickets`, "POST");
      if (!this.current(attempt)) throw Error("Abandoned attempt");
      return reply.ticket;
    } catch (error) {
      if (this.current(attempt)) {
        const failure = error instanceof ApiError ? error : new ApiError(0, "join_failed");
        this.finish(attempt, { kind: "failure", status: failure.status, reason: failure.reason, acceptance: attempt.acceptance });
      }
      throw error;
    }
  }
  private open(ticket: string): Promise<Transport> {
    const attempt = this.attempt!;
    if (!this.current(attempt) || attempt.outcome) return Promise.reject(Error("Abandoned attempt"));
    const socket = new WebSocket(`${socketOrigin}/boards/${this.boardId}/join?ticket=${encodeURIComponent(ticket)}`);
    attempt.socket = socket;
    let handlers: Parameters<Transport["listen"]>[0] | undefined;
    return new Promise((resolve, reject) => {
      socket.onopen = () => {
        if (!this.current(attempt) || attempt.outcome) { socket.close(1000); reject(Error("Abandoned attempt")); return; }
        resolve({ send: (text) => socket.send(text), close: (code,reason) => socket.close(code,reason), listen: (value) => { handlers = value; } });
      };
      socket.onmessage = (event) => {
        if (!this.current(attempt) || attempt.outcome) return;
        handlers?.message(String(event.data));
        if (JSON.parse(String(event.data)).kind === "joined") {
          attempt.joined = true;
          clearTimeout(attempt.timer);
          this.failures = 0;
          this.scheduleRenewal();
        }
      };
      socket.onclose = (event) => {
        if (!this.current(attempt) || attempt.outcome) return;
        handlers?.close(event.code);
        if (attempt.joined || isSpecialClose(event.code)) this.finish(attempt, { kind: "close", code: event.code });
        else void this.probe(attempt);
        reject(Error("WebSocket closed"));
      };
      // Browsers give no status for an upgrade refusal; close supplies its outcome.
      socket.onerror = () => {};
    });
  }
  private async probe(attempt: Attempt) {
    try {
      await api(`/boards/${this.boardId}`);
      if (this.current(attempt)) this.finish(attempt, { kind: "failure", reason: "join_failed" });
    } catch (error) {
      if (this.current(attempt)) {
        const failure = error instanceof ApiError ? error : new ApiError(0, "no_answer");
        this.finish(attempt, { kind: "failure", status: failure.status, reason: failure.reason });
      }
    }
  }
  private finish(attempt: Attempt, event: AttemptEvent) {
    if (!this.current(attempt) || attempt.outcome) return;
    if (event.kind === "failure" && event.status === 404 && this.snapshot.board) { this.confirmUnavailable(); return; }
    const hadHistory = this.history.open || this.history.previewing;
    const outcome = attemptOutcome(attempt.outcome, event, !!this.snapshot.board, this.counts.waiting);
    attempt.outcome = outcome;
    clearTimeout(attempt.timer);
    clearTimeout(this.renewal);
    this.timer.disconnect();
    if(event.kind==='close'&&event.code===4403)this.voting.accessChanged();else this.voting.disconnect();
    if (outcome.retry) this.session?.interrupt();
    else {
      this.ended = true;
      const reason = outcome.name === "expired" ? "sign_in_expired" : "access_removed";
      this.session?.discard(reason);
      this.clearDiscussion();
      if (hadHistory) this.history.denied = true;
    }
    attempt.socket?.close(outcome.retry?4410:1000,outcome.retry?"retry_recovery":undefined);
    this.clearPresence();
    this.publish({ connected: false, outcome, ...(!outcome.retry && hadHistory ? { board: undefined } : {}) });
    if (!outcome.retry) return;
    const delay = outcome.retry === "now" ? 0 : retryDelay(this.failures++);
    this.retry = setTimeout(() => { void this.connect(); }, delay);
  }
  private async connect() {
    if (this.stopped || this.ended) return;
    try {
      if (this.session) { await this.session.reconnect(); return; }
      const session = await BoardSession.join({
        ticket: () => this.ticket(), open: (ticket) => this.open(ticket),
        clock: { now: Date.now, after: (ms, run) => { const timer = setTimeout(run, ms); return () => clearTimeout(timer); } },
      });
      if (this.stopped || this.ended || this.attempt?.outcome) { session.close(); return; }
      this.session = session;
      for (const [id, request] of notificationRequests(this.boardId)) session.commentRequests.set(id, request);
      session.subscribe((event) => this.changed(session, event));
      session.subscribeReactions(event => { if (!this.stopped && !this.ended && session === this.session) this.reactions.receive(event); });
      session.subscribeSpotlight(event=>{if(!this.stopped&&!this.ended&&session===this.session)this.spotlight.receive(event as SpotlightFrame|{kind:"spotlight_closed"|"spotlight_invalid";recover?:boolean});});
      session.subscribeVoting(event=>{if(!this.stopped&&!this.ended&&session===this.session)this.voting.receive(event as VoteFrame|{kind:"vote_invalid"|"vote_closed"});});
      session.subscribeTimer(event => { if(!this.stopped && !this.ended && session===this.session)this.timer.receive(event as TimerFrame|{kind:"timer_invalid"|"timer_closed"}); });
      this.joined(session);
    } catch {
      // The route, timeout, or transport already classified the attempt. In
      // particular a failed upgrade must finish its details probe first.
    }
  }
  private joined(session: BoardSession<string>) {
    const restored = this.restoredGeneration !== undefined && this.restoredGeneration !== session.restoreGeneration;
    this.restoredGeneration = session.restoreGeneration;
    this.history.rejoined(restored);
    if (this.panReturning) { this.history.panEpoch++; this.panReturning = false; }
    this.recoveringIds = [...session.requests].filter(([, request]) => isOutstanding(request)).map(([id]) => id);
    this.received.clear();
    for (const connection of session.present.keys()) this.received.set(connection, ++this.receiveOrder);
    this.publishPresence({ self: session.self, others: [...session.present.values()], followed: null });
    this.publish({ board: session.board, role: session.role, connected: true, outcome: null,
      generation: this.snapshot.generation + 1 });
    this.spotlight.joined(session.spotlightSnapshot);
    this.voting.joined(session.votingSnapshot,session.restoreGeneration);
    this.timer.joined(session.timerSnapshot,session.restoreGeneration);
    this.updateSession(this.token ?? null);
    void this.refreshMentions();
    if (historyNavigation.open === this.boardId) { delete historyNavigation.open; this.history.show(); }
  }
  private readonly refusedArrivals = new Set<string>();
  arrivalRefused(id: string): boolean { return this.refusedArrivals.delete(id); }
  private changed(session: BoardSession<string>, event: SessionEvent) {
    if (this.stopped || this.ended || session !== this.session) return;
    if (event.kind === "history_restoring") { this.spotlight.clear();this.timer.disconnect();this.voting.disconnect(); this.history.restoring(typeof event.actor === "string" ? event.actor : null); return; }
    if (event.kind.startsWith("comment")) { this.publishComments(event); if (event.kind === "comment_changed" || event.kind === "comments_snapshot" && event.done) void this.refreshMentions(); return; }
    if (event.kind === "present" || event.kind === "left") {
      const connection = String(event.connection);
      if (event.kind === "present") this.received.set(connection, ++this.receiveOrder);
      else this.received.delete(connection);
      this.spotlight.presence(event.kind==="present"?connection:"");
      this.publishPresence({ others: [...session.present.values()],
        followed: event.kind === "left" && this.presence.followed === connection ? null : this.presence.followed });
      return;
    }
    if (event.kind === "refused" && isPresenceRefusal({ reason: event.reason, requestId: event.requestId })) return;
    if (event.kind === "joined") this.joined(session);
    else if (event.kind === "refused") {
      const request = typeof event.requestId === "string" ? session.requests.get(event.requestId) : undefined;
      if (request?.tablePaste && !["epoch_changed", "role_too_low", "restore_changed"].includes(String(event.reason))) {
        this.publish({ board: session.board });
        return;
      }
      this.spotlight.clear();this.clearPresence();
      const arrival = typeof event.requestId === "string" && session.requests.get(event.requestId)?.arrivalOf;
      if (arrival) {
        this.refusedArrivals.add(arrival);
        this.publish({ connected: false });
      } else this.publish({ connected: false, toast: words.refusedEdit(String(event.reason)) });
    } else if (event.kind === "join_failed") {
      if (this.attempt && !this.attempt.outcome && !this.attempt.socket) {
        this.finish(this.attempt, { kind: "failure", reason: "join_failed" });
      }
    } else if (event.kind === "close") {
      if (this.attempt && (this.attempt.joined || isSpecialClose(Number(event.code)))) {
        this.finish(this.attempt, { kind: "close", code: Number(event.code) });
      }
    } else if (event.kind === "recovered") {
      const requests = this.recoveringIds.map((id) => session.requests.get(id)!);
      this.publish({ board: session.board, toast: words.recovered(countChanges(requests)) });
      this.recoveringIds = [];
    } else this.publish({ board: session.board });
  }
  edit(board: BoardV14, group?: string, movedPages?: readonly string[], page?: string, tableHint?: TableOrderHint, arrivalOf?: string) {
    if (!this.canEdit || !this.session || JSON.stringify(board) === JSON.stringify(this.session.board)) return false;
    return this.deliberate(() => this.session!.edit(board, group, movedPages, page, tableHint, arrivalOf));
  }
  pasteCells(...args: Parameters<BoardSession<string>["pasteCells"]>) {
    if (!this.canEdit || !this.session) return Promise.resolve("role_too_low");
    return this.session.pasteCells(...args);
  }
  inverse(direction: "undo" | "redo", current?: () => boolean) {
    if (!this.canEdit || !this.session) return;
    const session = this.session;
    const next = session.history.nextPaste(direction);
    const guarded = session.guardedInverse(direction);
    if (guarded && next) {
      void guarded.then(reason => {
        if (this.session !== session) return;
        if (reason) {
          if (reason === "table_order_limit") this.toast(CELL_LIMIT_REFUSED);
          else if (reason === "message_too_large" || reason === "document_too_large") this.toast(words.refusedEdit("message_too_large"));
          else if (!["board_restored", "access_changed"].includes(reason))
            this.toast(direction === "undo" ? words.undoChanged : words.redoChanged);
        } else if (!current || current()) {
          this.historyPage = next.step.page;
          this.historyTable = next.guard.table;
          this.publish({ board: session.board });
        }
      });
      return;
    }
    const result = this.deliberate(() => {
      const result = this.session![direction]();
      const history = this.session!.requests.has(result) ? this.session!.history : undefined;
      this.historyPage = history?.page;
      this.historyTable = history?.table;
      return result;
    });
    if (typeof result === "string") this.toast(result === "nothing_to_undo"
      ? direction === "undo" ? "Nothing to undo." : "Nothing to redo."
      : ["changed_by_others", "undo_invalid"].includes(result)
        ? direction === "undo" ? words.undoChanged : words.redoChanged : "");
  }
  private deliberate(run: () => string): boolean | string {
    const result = run();
    if (!this.session!.requests.has(result)) return result;
    this.losses = updateLossRecord(this.losses, this.trackedRequests!, result);
    this.publish({ board: this.session!.board });
    return true;
  }
  updateSession(session: AuthSession | null) {
    this.token = session ?? undefined;
    if (session && this.snapshot.connected && session.expires_at! > this.heldExpiry && this.attempt?.socket?.readyState === WebSocket.OPEN) {
      this.attempt.socket.send(JSON.stringify({ kind: "renew", token: session.access_token }));
      this.heldExpiry = session.expires_at!;
      this.scheduleRenewal();
    }
  }
  private scheduleRenewal() {
    clearTimeout(this.renewal);
    const remaining = this.heldExpiry - Date.now() / 1000;
    if (remaining <= 0) return;
    this.renewal = setTimeout(() => {
      void (async () => {
        try {
          const { data } = await auth.getSession();
          if ((data.session?.expires_at ?? 0) > this.heldExpiry) this.updateSession(data.session);
          else {
            const refreshed = await auth.refreshSession();
            if (refreshed.error || !refreshed.data.session) this.expire();
            else this.updateSession(refreshed.data.session);
          }
        } catch { this.expire(); }
      })();
    }, renewalDelay(remaining));
  }
  expire() { this.end("expired"); }
  signedOut() { this.end("signedOut"); }
  confirmUnavailable() {
    if (this.ended || this.stopped) return;
    this.ended = true; this.unavailable = true;
    if (this.attempt) { this.attempt.cancelled = true; clearTimeout(this.attempt.timer); }
    clearTimeout(this.retry); clearTimeout(this.renewal);
    this.session?.discard("access_removed"); this.session?.unavailable?.(); this.attempt?.socket?.close(1000);
    this.clearDiscussion(); this.session = undefined; this.lifecycle.clear(); this.clearPresence();
    this.losses = emptyLossRecord(); this.recoveringIds = []; this.token = undefined;
    delete historyNavigation.open; delete historyNavigation.source; delete historyNavigation.returnBoard;
    this.publish({ board: undefined, connected: false, role: undefined, workspaceOwner:false, workspace:"", workspaceId:"", toast:"", outcome:{name:"accessRemoved",retry:false} });
  }
  private clearDiscussion() {
    this.spotlight.clear();this.timer.clear();this.voting.clear(); this.surface = null;
    this.history.clear();
    ++this.mentionRead;
    this.commentDrafts.clear(); this.unreadMentions.clear(); clearNotificationMemory(this.boardId);
    this.session?.commentRequests.clear(); this.session?.threads.clear();
  }
  private end(name: "expired" | "signedOut") {
    if (this.ended || this.stopped) return;
    this.ended = true;
    this.session?.discard(name === "expired" ? "sign_in_expired" : "signed_out"); this.attempt?.socket?.close(1000);
    this.clearDiscussion();
    if (this.attempt) { this.attempt.cancelled = true; clearTimeout(this.attempt.timer); }
    clearTimeout(this.retry); clearTimeout(this.renewal);
    this.clearPresence();
    this.publish({ connected: false, outcome: { name, retry: false } });
  }
  stop() {
    this.reactions.clear();
    if (this.stopped) return;
    window.removeEventListener("offline", this.offline);
    this.losses = emptyLossRecord();
    this.unreadMentions.clear();
    this.clearPresence();
    this.history.clear();
    this.spotlight.clear();this.timer.clear();this.voting.clear();
    this.lifecycle.clear();
    this.stopped = true;
    if (this.attempt) { this.attempt.cancelled = true; clearTimeout(this.attempt.timer); }
    clearTimeout(this.retry); clearTimeout(this.renewal);
    this.session?.close(); this.attempt?.socket?.close(1000);
    if (!this.ended && this.session) {
      const retained = notificationRequests(this.boardId);
      retained.clear();
      for (const [id, request] of this.session.commentRequests) retained.set(id, request);
    }
  }
}
