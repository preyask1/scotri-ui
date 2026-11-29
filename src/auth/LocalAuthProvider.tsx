// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AuthContext } from "./AuthContext";
import { AuthCard } from "./AuthCard";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { LoginForm } from "./LoginForm";
import { LoginPage } from "./LoginPage";
import { SetPasswordPage } from "./SetPasswordPage";
import { AuthApiError, changePassword, getSession, logout, logoutAll } from "./authApi";
import { announceAuth, listenAuth } from "./broadcast";
import { wipeLocalData } from "./localData";
import { currentReturnTo, safeReturnTo } from "./returnTo";
import { COOKIE_SESSION, setSessionExpiredHandler } from "./sessionExpiry";
import { PRODUCT } from "../brand";

interface SessionUser {
  subject: string;
  username: string;
  displayName: string;
  roles: string[];
  mustChangePassword: boolean;
}

type Phase =
  | { kind: "loading" }
  | { kind: "signed-out"; notice?: string }
  | { kind: "error"; message: string }
  | { kind: "signed-in"; user: SessionUser };

const LOGIN_PATH = "/login";
const SET_PASSWORD_PATH = "/set-password";

const returnToFromSearch = (): string | null => safeReturnTo(new URLSearchParams(window.location.search).get("returnTo"));

/** Signed in = GET /v1/me answers. The result is "signed-in" with who it is, or why not. */
async function readSession(): Promise<Phase> {
  try {
    const me = await getSession();
    return {
      kind: "signed-in",
      user: {
        subject: me.subject,
        username: me.username ?? me.subject,
        displayName: me.display_name || me.username || me.subject,
        roles: me.roles ?? [],
        mustChangePassword: me.must_change_password === true,
      },
    };
  } catch (e) {
    if (e instanceof AuthApiError) {
      if (e.status === 401) return { kind: "signed-out" };
      if (e.reason === "account_disabled") return { kind: "signed-out", notice: `Your account is disabled. Contact your ${PRODUCT} admin.` };
      return { kind: "error", message: e.message };
    }
    return { kind: "error", message: "Something went wrong. Try again." };
  }
}

/**
 * Production sign-in: Scotri's own username and password (plan §3, §6). The session is an HttpOnly cookie the
 * API sets, so this app never holds a token: "signed in" means `GET /v1/me` answers. This renders the login,
 * set-password and forced change-password screens, and while signed in the app plus one re-login overlay
 * that api/scotriClient.ts opens when a call finds its session gone (the page and its draft stay).
 */
export function LocalAuthProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [onSetPassword, setOnSetPassword] = useState(() => window.location.pathname === SET_PASSWORD_PATH);
  // set while the overlay is open: settles the calls waiting on the re-login
  const [reauth, setReauth] = useState<{ resolve: (signedIn: boolean) => void } | null>(null);
  // the latest state, for the callbacks below that outlive a render (tab messages, the overlay's sign-in)
  const phaseRef = useRef(phase);
  const reauthRef = useRef(reauth);
  useEffect(() => {
    phaseRef.current = phase;
    reauthRef.current = reauth;
  });

  const refresh = useCallback(async (): Promise<Phase> => {
    const next = await readSession();
    setPhase(next);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void readSession().then((next) => {
      if (!cancelled) setPhase(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // A signed-out visit to any address goes to /login, carrying where it was for after sign-in. A layout
  // effect, so the address changes in the same commit that shows the login form.
  useLayoutEffect(() => {
    if (phase.kind !== "signed-out" || onSetPassword) return;
    if (window.location.pathname !== LOGIN_PATH) {
      const back = currentReturnTo();
      const target = back === "/" ? LOGIN_PATH : `${LOGIN_PATH}?returnTo=${encodeURIComponent(back)}`;
      window.history.replaceState(null, "", target);
    }
  }, [phase, onSetPassword]);

  // The address after sign-in: back where the person was (safeReturnTo), never off-site.
  const leaveLogin = useCallback(() => {
    if (window.location.pathname === LOGIN_PATH || window.location.pathname === SET_PASSWORD_PATH) {
      window.history.replaceState(null, "", returnToFromSearch() ?? "/");
    }
    setOnSetPassword(false);
  }, []);

  const signedIn = useCallback(
    async (alsoTell = true) => {
      const next = await refresh();
      if (next.kind === "signed-in") {
        leaveLogin();
        if (alsoTell) announceAuth("signed-in");
      }
    },
    [refresh, leaveLogin],
  );

  const leave = useCallback(() => {
    // Gone from this browser: the next person on a shared computer finds nothing (auth/localData.ts).
    wipeLocalData();
    window.location.assign(LOGIN_PATH);
  }, []);

  const signOut = useCallback(() => {
    void logout()
      .catch(() => undefined) // the session is cleared here either way; an expired one has nothing to clear
      .finally(() => {
        announceAuth("signed-out");
        leave();
      });
  }, [leave]);

  const signOutEverywhere = useCallback(() => {
    void logoutAll()
      .catch(() => undefined)
      .finally(() => {
        announceAuth("signed-out");
        leave();
      });
  }, [leave]);

  // The one session-expiry handler: open the overlay and wait for the person to sign in again. A layout
  // effect, so it is in place in the same commit that shows the signed-in page: a call made straight after
  // that render must not find the handler missing and skip the overlay.
  useLayoutEffect(() => {
    if (phase.kind !== "signed-in") return;
    setSessionExpiredHandler(
      () =>
        new Promise<boolean>((resolve) => {
          setReauth({ resolve });
        }),
    );
    return () => setSessionExpiredHandler(null);
  }, [phase.kind]);

  // Other tabs of this app: a sign-out signs this one out; a sign-in lets a signed-out or locked tab in.
  useEffect(
    () =>
      listenAuth((message) => {
        if (message === "signed-out") {
          if (phaseRef.current.kind === "signed-in") leave();
        } else if (phaseRef.current.kind !== "signed-in" || reauthRef.current) {
          void (async () => {
            const next = await refresh();
            if (next.kind !== "signed-in") return;
            leaveLogin();
            reauthRef.current?.resolve(true);
            setReauth(null);
          })();
        }
      }),
    [refresh, leaveLogin, leave],
  );

  /** The overlay's sign-in succeeded: the same person carries on, anyone else starts over. */
  const reauthenticated = useCallback(async () => {
    const before = phaseRef.current;
    const next = await refresh();
    if (next.kind !== "signed-in") return;
    if (before.kind === "signed-in" && before.user.subject !== next.user.subject) {
      leave(); // another person: the draft on this page is not theirs
      return;
    }
    announceAuth("signed-in");
    reauthRef.current?.resolve(true);
    setReauth(null);
  }, [refresh, leave]);

  const user = phase.kind === "signed-in" ? phase.user : null;
  const value = useMemo(
    () => ({
      mode: "local" as const,
      token: COOKIE_SESSION,
      setToken: () => {},
      hasToken: user !== null,
      account: user?.displayName ?? "",
      accountId: user?.subject ?? "",
      username: user?.username,
      roles: user?.roles,
      signOut,
      signOutEverywhere,
      changePassword,
    }),
    [user, signOut, signOutEverywhere],
  );

  if (onSetPassword) return <SetPasswordPage onDone={() => signedIn()} />;
  if (phase.kind === "loading") return <AuthCard title={`Welcome to ${PRODUCT}`} subtitle="Checking your sign-in…" busy />;
  if (phase.kind === "error") {
    return (
      <AuthCard title={`Can't reach ${PRODUCT}`}>
        <p role="alert" className="mt-3 text-center text-sm text-bad">
          {phase.message}
        </p>
        <button className="btn btn-primary mt-6 h-11 w-full text-[15px]" onClick={() => void refresh()}>
          Try again
        </button>
      </AuthCard>
    );
  }
  if (phase.kind === "signed-out") return <LoginPage onSignedIn={() => signedIn()} notice={phase.notice} />;
  if (phase.user.mustChangePassword) {
    return (
      <AuthCard title="Choose a new password" subtitle="Your password was set by an admin. Choose your own to continue.">
        <ChangePasswordForm onChange={changePassword} onDone={() => void refresh()} idPrefix="forced" />
        <button type="button" onClick={signOut} className="btn btn-ghost mt-3 h-10 w-full">
          Sign out
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
      {reauth && <ReloginOverlay username={phase.user.username} onSignedIn={reauthenticated} onSignOut={signOut} />}
    </AuthContext.Provider>
  );
}

/** "Your session ended": sign in again over the page, which stays as it was (draft, open conversation,
 * scroll position). The calls that failed are retried once this succeeds. */
function ReloginOverlay({ username, onSignedIn, onSignOut }: { username: string; onSignedIn: () => void | Promise<void>; onSignOut: () => void }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-canvas/70 px-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="relogin-title" className="animate-pop-in w-full max-w-sm rounded-3xl border border-line bg-surface p-8 shadow-pop">
        <h2 id="relogin-title" className="font-display text-xl font-semibold tracking-tight">
          Your session ended
        </h2>
        <p className="mb-5 mt-2 text-sm leading-relaxed text-muted">Sign in again to carry on where you were. Your draft is kept.</p>
        <LoginForm onSignedIn={onSignedIn} lockedUsername={username} showRemember={false} />
        <button type="button" onClick={onSignOut} className="btn btn-ghost mt-3 h-10 w-full">
          Sign out instead
        </button>
      </div>
    </div>
  );
}
