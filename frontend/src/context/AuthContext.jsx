// This React context manages authenticated WASLA sessions and development-only preview switching.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { isDevPreviewEnabled, resolveRuntimeDataMode } from "../services/demoConfig.js";
import { onSessionExpired } from "../services/api/apiClient.js";
import { canAccountAccessOperationalDashboard, canAccountAuthenticate } from "../services/schema/waslaSchema.js";
import { isValidRole } from "../routes/routeAccess.js";
import { accountService, authService } from "../services/domains/index.js";
import { updateMyProfile } from "../services/domains/profileService.js";
import { clearChatDrafts } from "../utils/chatDrafts.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const location = useLocation();
  const mode = resolveRuntimeDataMode(location?.search ?? "");
  const isDevPreview = mode === "dev-preview" && isDevPreviewEnabled();

  const [status, setStatus] = useState(isDevPreview ? "unauthenticated" : "loading");
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [previewAccounts, setPreviewAccounts] = useState([]);

  const refreshSession = useCallback(async (signal) => {
    if (mode !== "api") {
      try {
        const list = await accountService.listAccounts({ mode: "dev-preview" });
        setPreviewAccounts(list.items);
      } catch {
        setPreviewAccounts([]);
      }
      setStatus((prev) => (prev === "loading" ? "unauthenticated" : prev));
      return null;
    }

    setStatus("loading");
    try {
      const current = await authService.getCurrentUser({ mode: "api", signal });
      if (current && canAccountAccessOperationalDashboard(current)) {
        setUser(current);
        setStatus("authenticated");
        setError("");
        setSessionExpired(false);
        return current;
      }
      setUser(current ?? null);
      setStatus("unauthenticated");
      return null;
    } catch (problem) {
      if (problem?.name === "AbortError") return null;
      setUser(null);
      // Only a 401 means there is no session. Anything else (server down, network gone) means it could
      // not be checked: the workspace stays closed and offers a retry instead of asking to sign in again.
      if (problem?.status === 401) {
        setStatus("unauthenticated");
        setError("");
      } else {
        setStatus("unreachable");
        setError(problem?.message || "Unable to reach the WASLA service right now.");
      }
      return null;
    }
  }, [mode]);

  const retrySession = useCallback(() => refreshSession(), [refreshSession]);

  useEffect(() => {
    const controller = new AbortController();
    refreshSession(controller.signal);
    return () => controller.abort();
  }, [refreshSession]);

  // Tracks the latest status for the 401 listener below without re-subscribing on every change.
  const statusRef = useRef(status);
  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    return onSessionExpired((expired) => {
      // A 401 only means "your session expired" if there was a session. The initial /auth/me check
      // and a failed sign-in also return 401; those must not show an expiry notice.
      const wasSignedIn = statusRef.current === "authenticated";
      setUser(null);
      setStatus("unauthenticated");
      if (!wasSignedIn) return;
      setSessionExpired(true);
      setError(expired?.message || "Your session has expired. Sign in again.");
    });
  }, []);

  const signIn = useCallback(async (credentials) => {
    setError("");
    setSessionExpired(false);
    const result = await authService.signIn({ ...credentials, mode });
    if (!canAccountAuthenticate(result?.user)) {
      const accountStatus = result?.user?.accStatus ?? "Pending";
      setUser(result?.user ?? null);
      setStatus("unauthenticated");
      const err = new Error(`Your account is currently ${accountStatus}. Only active accounts can sign in.`);
      err.accountStatus = accountStatus;
      throw err;
    }
    if (!isValidRole(result.user.role)) {
      setUser(null);
      setStatus("unauthenticated");
      throw new Error("Your account does not have an assigned WASLA workspace role.");
    }
    setUser(result.user);
    setStatus("authenticated");
    return result;
  }, [mode]);

  const signOut = useCallback(async () => {
    try {
      await authService.signOut({ mode });
    } catch {
      // Clear local session state even if the remote sign-out endpoint is unreachable.
    } finally {
      clearChatDrafts();
      setUser(null);
      setStatus("unauthenticated");
      setSessionExpired(false);
      setError("");
    }
  }, [mode]);

  const switchPreviewUser = useCallback(async (userId) => {
    if (!isDevPreview) {
      throw new Error("Preview identity switching is only available in local development.");
    }
    const list = await accountService.listAccounts({ mode: "dev-preview" });
    const target = list.items.find((acc) => acc.userId === Number(userId));
    if (!target) throw new Error("Preview account not found.");
    clearChatDrafts();
    setUser(target);
    setStatus("authenticated");
    setSessionExpired(false);
    setError("");
    return target;
  }, [isDevPreview]);

  const canAccessRole = useCallback(
    (expectedRole) => canAccountAccessOperationalDashboard(user, expectedRole),
    [user],
  );

  // Memoized so consumers re-render only when auth state actually changes, not on every provider render.
  const value = useMemo(() => ({
    status,
    user,
    mode,
    error,
    sessionExpired,
    isDevPreview,
    previewAccounts,
    signIn,
    signOut,
    saveMyProfile: async (changes) => {
      const updated = await updateMyProfile(user, changes);
      setUser((current) => current?.userId === updated.userId ? updated : current);
      return updated;
    },
    registerClient: (input) => authService.registerClient(input, { mode }),
    registerSupplier: (input) => authService.registerSupplier(input, { mode }),
    registerApplicant: (input) => authService.registerApplicant(input, { mode }),
    changeMyPassword: (input) => authService.changeOwnPassword(input, { mode }),
    requestPasswordRecovery: (email) => authService.requestPasswordRecovery(email, { mode }),
    resetPassword: (input) => authService.resetPassword(input, { mode }),
    refreshSession,
    retrySession,
    switchPreviewUser,
    canAccessRole,
  }), [
    status, user, mode, error, sessionExpired, isDevPreview, previewAccounts,
    signIn, signOut, refreshSession, retrySession, switchPreviewUser, canAccessRole,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside an AuthProvider.");
  return ctx;
}
