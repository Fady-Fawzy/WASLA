// This React context manages authenticated WASLA sessions and development-only preview switching.
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { isDevPreviewEnabled, resolveRuntimeDataMode } from "../services/demoConfig.js";
import { onSessionExpired } from "../services/api/apiClient.js";
import { canAccountAccessOperationalDashboard } from "../services/schema/waslaSchema.js";
import { accountService, authService } from "../services/domains/index.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const location = useLocation();
  const mode = resolveRuntimeDataMode(location?.search ?? "");
  const isDevPreview = mode === "dev-preview" && isDevPreviewEnabled();

  const [status, setStatus] = useState(isDevPreview ? "unauthenticated" : "loading");
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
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
        return current;
      }
      setUser(current);
      setStatus("unauthenticated");
      return null;
    } catch (problem) {
      if (problem?.name === "AbortError") return null;
      setUser(null);
      setStatus("unauthenticated");
      return null;
    }
  }, [mode]);

  useEffect(() => {
    const controller = new AbortController();
    refreshSession(controller.signal);
    return () => controller.abort();
  }, [refreshSession]);

  useEffect(() => {
    return onSessionExpired((expired) => {
      setUser(null);
      setStatus("unauthenticated");
      setError(expired?.message || "Your session has expired. Sign in again.");
    });
  }, []);

  const signIn = useCallback(async (credentials) => {
    setError("");
    const result = await authService.signIn({ ...credentials, mode });
    setUser(result.user);
    setStatus("authenticated");
    return result;
  }, [mode]);

  const signOut = useCallback(async () => {
    try {
      await authService.signOut({ mode });
    } finally {
      setUser(null);
      setStatus("unauthenticated");
      setError("");
    }
  }, [mode]);

  const switchPreviewUser = useCallback(async (userId) => {
    if (!isDevPreview) {
      throw Error("Preview identity switching is only available in local development.");
    }
    const list = await accountService.listAccounts({ mode: "dev-preview" });
    const target = list.items.find((acc) => acc.userId === Number(userId));
    if (!target) throw Error("Preview account not found.");
    setUser(target);
    setStatus("authenticated");
    setError("");
    return target;
  }, [isDevPreview]);

  const canAccessRole = useCallback(
    (expectedRole) => canAccountAccessOperationalDashboard(user, expectedRole),
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        mode,
        error,
        isDevPreview,
        previewAccounts,
        signIn,
        signOut,
        registerClient: (input) => authService.registerClient(input, { mode }),
        registerSupplier: (input) => authService.registerSupplier(input, { mode }),
        requestPasswordRecovery: (email) => authService.requestPasswordRecovery(email, { mode }),
        refreshSession,
        switchPreviewUser,
        canAccessRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw Error("useAuth must be used inside an AuthProvider.");
  return ctx;
}
