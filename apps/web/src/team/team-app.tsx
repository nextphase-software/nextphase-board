// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "../App";
import { auth, type AuthSession } from "./auth";
import { HostedBoard } from "./hosted-board";
import { People } from "./people";
import { PresenceLayer } from "./presence-layer";
import { ReactionTool } from "./reactions-layer";
import { CommentTool } from "./comments/tool";
import { CommentsLayer } from "./comments/layer";
import { boardLink, parseLink, type TeamLink } from "./links";
import { pageLink } from "../page-links.ts";
import { words } from "./notices";
import { SignIn } from "./sign-in";
import { ShareDialog } from "./share-dialog";
import { LifecycleDialog } from "./trash";
import { lifecycleNavigation } from "./lifecycle";
import { EndBoardDialog, UnavailableEnding, LeaveBoardQuestion, TeamPage, type PendingLeave } from "./pages";
import { clearNotificationMemory } from "./notification-navigation";
import { HistoryPanel, HistoryDenied, HistoryRejoinBanner } from "./history-panel";
import { historyNavigation } from "./history";
import { VotingOverlay } from "./voting-overlay";
import { TimerControl } from "./timer-panel";
import { Home } from "./home";
import { holdName, type HeldNames } from "./home-rules";
import { TemplatesSection } from "./templates-section";

export type TeamParts = {
  templatesSection?: typeof TemplatesSection;
  votingLayer?: typeof VotingOverlay; hosted?: HostedBoard; timerControl?: ReactNode; saveControl?: ReactNode; account?: ReactNode; banner?: ReactNode;
  people?: ReactNode; presenceLayer?: typeof PresenceLayer; backToFiles?: () => void;
  nameSent?: (title: string) => void;
  reactionTool?: typeof ReactionTool; commentTool?: typeof CommentTool; commentsLayer?: typeof CommentsLayer;
};
export function TeamApp() {
  const [fragment, setFragment] = useState(location.hash);
  const [session, setSession] = useState<AuthSession | null>(null), [ready, setReady] = useState(false);
  const [signIn, setSignIn] = useState(false), [epoch, setEpoch] = useState(0);
  const [forceGate, setForceGate] = useState(false);
  const [authEnding, setAuthEnding] = useState<{ name: "signedOut" | "expired"; count: number } | null>(null);
  const accountId = useRef("");
  const active = useRef<HostedBoard | null>(null), ownSignOut = useRef(false);
  const names = useRef<HeldNames>(new Map());
  const [leave, setLeave] = useState<PendingLeave | null>(null);
  const askLeave = (run: () => void) => {
    if (active.current?.counts.waiting) setLeave({ opener: document.activeElement, run: () => { setLeave(null); run(); } });
    else run();
  };
  const restartRoute = () => {
    setFragment(location.hash);
    setEpoch(value => value + 1);
  };
  const leaveHandler = useRef(askLeave);
  leaveHandler.current = askLeave;
  useEffect(() => {
    const change = () => {
      setAuthEnding(null);
      const board = active.current, destination = location.hash;
      const target = parseLink(destination);
      if (board && target.kind === "board" && target.board === board.boardId) {
        board.openLinkedPage(target.page, target.object);
        return;
      }
      if (board?.counts.waiting) {
        const ownLink = board.page ? pageLink(location.href, board.page, board.boardId) : boardLink(location.href, board.boardId);
        history.pushState(null, "", ownLink);
        if (board.page && board.addressObject) history.replaceState(null, "", pageLink(location.href, board.page, board.boardId, board.addressObject));
        leaveHandler.current(() => { board.stop(); active.current = null; location.hash = destination; });
        return;
      }
      active.current?.stop(); active.current = null; setForceGate(false); setFragment(destination);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (active.current?.counts.waiting) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("hashchange", change);
    const { data } = auth.onAuthStateChange((event, next) => {
      // Auth holds its lock in this callback. Session work runs after it returns.
      queueMicrotask(() => {
        if (accountId.current !== (next?.user.id ?? "")) {
          names.current.clear(); clearNotificationMemory(); delete lifecycleNavigation.restoredBoard; delete lifecycleNavigation.focusWorkspace; delete lifecycleNavigation.unavailable; delete historyNavigation.open; delete historyNavigation.source; delete historyNavigation.returnBoard;
          const board = active.current;
          board?.signedOut();
          const outcome = board?.snapshot.outcome;
          // Keep only the ending message across the route remount that clears the board.
          setAuthEnding(event === "SIGNED_OUT" && !ownSignOut.current && board?.snapshot.board &&
            outcome && (outcome.name === "signedOut" || outcome.name === "expired")
            ? { name: outcome.name, count: board.endingCount } : null);
          accountId.current = next?.user.id ?? ""; restartRoute();
        }
        setSession(next); setReady(true);
        if (event === "SIGNED_OUT") {
          names.current.clear();
          if (!ownSignOut.current) active.current?.signedOut();
        } else active.current?.updateSession(next);
      });
    });
    return () => { window.removeEventListener("beforeunload", beforeUnload); window.removeEventListener("hashchange", change); data.subscription.unsubscribe(); active.current?.stop(); };
  }, []);
  async function signOut(local = false) {
    ownSignOut.current = true;
    active.current?.signedOut();
    clearNotificationMemory();
    delete lifecycleNavigation.restoredBoard; delete lifecycleNavigation.focusWorkspace; delete lifecycleNavigation.unavailable;
    names.current.clear();
    active.current?.stop(); active.current = null;
    setAuthEnding(null); setForceGate(local); setSession(null); restartRoute();
    try { await auth.signOut(local ? { scope: "local" } : undefined); }
    finally { ownSignOut.current = false; }
  }
  const link = parseLink(fragment);
  const closeBoard = () => askLeave(() => { active.current?.stop(); active.current = null; location.hash = "#/files"; });
  const account = session ? <div className="team-account">{words.signedInAs(session.user.email ?? "")}
    <button onClick={() => askLeave(() => { void signOut(); })}>Sign out</button></div> : undefined;
  if (link.kind === "home" || link.kind === "trash") {
    if (!ready) return <main className="team-page"><span role="status">Loading boards…</span></main>;
    if (!session) return <SignIn gate home close={() => {}} />;
    return <Home key={fragment + epoch} trash={link.kind === "trash"} workspaceId={link.workspace} email={session.user.email ?? ""}
      names={names.current} signOut={() => { void signOut(); }} />;
  }
  if (link.kind !== "local") {
    if (!ready) return <TeamPage outcome={null} close={closeBoard} signIn={() => {}} />;
    if (!session && authEnding) return <EndBoardDialog outcome={{ name: authEnding.name, retry: false }}
      count={authEnding.count} workspace="" close={closeBoard} signIn={() => { void signOut(true); }} />;
    const route = link.kind === "board" ? `#/b/${link.board}` : fragment;
    return <HostedRoute key={`${route}:${epoch}`} forceGate={forceGate} link={link} session={session} active={active} account={account}
      leave={leave} stay={() => setLeave(null)} names={names.current} close={closeBoard} signInAgain={() => { void signOut(true); }} restart={() => { setForceGate(false); restartRoute(); }} />;
  }
  return <><App key={fragment} team={{ account, backToFiles: session ? closeBoard : undefined, saveControl: !session
    ? <button onClick={() => setSignIn(true)}>Sign in</button> : undefined }} />
    {signIn && <SignIn close={() => setSignIn(false)} />}</>;
}
function HostedRoute({ link, session, active, account, close, signInAgain, restart, forceGate, names, leave, stay }: {
  leave: PendingLeave | null; stay: () => void; forceGate: boolean; link: TeamLink; session: AuthSession | null; active: React.RefObject<HostedBoard | null>;
  account: ReactNode; close: () => void; signInAgain: () => void; restart: () => void; names: HeldNames;
}) {
  const hosted = useRef<HostedBoard | null>(null), unsubscribe = useRef<(() => void) | undefined>(undefined);
  // Record names actually sent by this tab, not remote titles seen while an edit is pending.
  const sentTitles = useRef(new Set<string>());
  const [, redraw] = useState(0), [share, setShare] = useState(false), [toast, setToast] = useState("");
  useEffect(() => {
    if (!session || hosted.current || forceGate || link.kind === "bad") return;
    // An invitation with no destination still opens the local board.
    const board = new HostedBoard(link, () => { location.hash = ""; });
    hosted.current = board; active.current = board;
    let savedTitle: string | undefined;
    unsubscribe.current = board.subscribe(() => {
      const title = board.snapshot.board?.title;
      if (title !== undefined) {
        if (savedTitle === undefined) savedTitle = title; // The first joined title.
        if (board.status === "Saved") {
          if (title !== savedTitle) holdName(names, board.boardId, title, [savedTitle, ...sentTitles.current]);
          savedTitle = title; sentTitles.current.clear();
        }
      }
      redraw((value) => value + 1);
    });
    board.updateSession(session); board.start();
    redraw((value) => value + 1);
  }, [session?.user.id]);
  useEffect(() => () => {
    unsubscribe.current?.(); hosted.current?.stop();
    if (active.current === hosted.current) active.current = null;
  }, []);
  const board = hosted.current, snapshot = board?.snapshot;
  const waiting = board?.counts.waiting ?? 0;
  useEffect(() => { if (leave && !waiting) stay(); }, [leave, waiting]);
  useEffect(() => {
    setToast(snapshot?.toast ?? "");
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [snapshot?.toastId]);
  if (forceGate) return <SignIn gate close={restart} />;
  if (link.kind === "bad") return <TeamPage outcome={{ name: "notFound", retry: false }} close={close} signIn={signInAgain} />;
  const outcome = snapshot?.outcome ?? null;
  if (board?.unavailable) return <UnavailableEnding home={() => { names.delete(board.boardId); clearNotificationMemory(board.boardId); lifecycleNavigation.unavailable = true; board.stop(); active.current = null; location.hash = "#/files"; }} />;
  if (board?.history.denied || outcome?.name === "notFound") return <HistoryDenied back={close} />;
  const ending = outcome && ["expired", "signedOut", "accessRemoved"].includes(outcome.name);
  if ((!session && !snapshot?.board) || outcome?.name === "expired" && !snapshot?.board) {
    return <SignIn gate close={restart} notice={outcome?.name === "expired" ? words.expired : outcome?.name === "signedOut" ? words.signedOut : ""} />;
  }
  const replacesBoard = outcome && ["notFound", "cantJoin", "disabled", "full"].includes(outcome.name);
  if (!board || !snapshot?.board || replacesBoard) return <TeamPage outcome={outcome} close={close} signIn={signInAgain} count={board?.endingCount} />;
  const banner = outcome && !outcome.retry ? "" : !snapshot.connected
    ? outcome?.name === "restoring" ? words.restoring : waiting ? words.reconnectingWaiting(waiting) : words.reconnecting
    : snapshot.role === "viewer" ? words.viewOnly(snapshot.workspace) : "";
  const notices = board.notices;
  const stackHistoryRejoin = notices.length > 0 && board.history.kept && !board.history.previewing && !board.history.restored;
  return <><App team={{ hosted: board, templatesSection: TemplatesSection, votingLayer: VotingOverlay, account, backToFiles: session ? close : undefined, people: <People hosted={board} />, presenceLayer: PresenceLayer, reactionTool: ReactionTool, commentTool: CommentTool, commentsLayer: CommentsLayer,
    nameSent: (title) => { sentTitles.current.add(title); },
    timerControl: <TimerControl timer={board.timer} voting={board.voting} objects={snapshot.board.objects} preview={board.history.previewing} />,
    saveControl: <button className="primary" onClick={() => { board.showSurface("share"); setShare(true); }}>Share</button>,
    banner: notices.length || banner ? <div className="team-notice-column">
      {notices.map((notice) => <div className="team-loss-notice" role="status" key={notice.reason}>
        <span>{notice.message}</span><button onClick={() => {
          board.dismiss(notice.reason); document.querySelector<HTMLElement>(".scene")?.focus();
        }}>{words.dismiss}</button>
      </div>)}
      {banner && <div className={"team-banner" + (!snapshot.connected ? " team-amber" : "")} role="status">{banner}</div>}
      {stackHistoryRejoin && <HistoryRejoinBanner history={board.history} />}
    </div> : undefined }} />
    <HistoryPanel hosted={board} stackRejoin={stackHistoryRejoin} />
    <LifecycleDialog controller={board.lifecycle} moved={() => board.confirmUnavailable()} />
    {toast && <div className="team-toast" role={toast === "The presenter left the spotlight" ? undefined : "status"}>{toast}</div>}
    {share && !ending && !leave && <ShareDialog hosted={board} email={session?.user.email ?? ""} personId={session?.user.id ?? ""} close={() => setShare(false)} />}
    {leave && waiting > 0 && <LeaveBoardQuestion count={waiting} boardName={snapshot.board.title} pending={leave} stay={stay} />}
    {ending && !leave && <EndBoardDialog outcome={outcome} workspace={snapshot.workspace} close={close} signIn={signInAgain} count={board.endingCount} />}
  </>;
}
