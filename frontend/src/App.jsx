import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useMatch } from "react-router";
import { MotionConfig } from "motion/react";
import { AccountExitContext } from "./hooks/useAccountExit";
import { AuthProvider } from "./context/AuthContext";
import { ENABLE_DEMO_SUPPLIER_SWITCHER, ENABLE_DEMO_WORKER_SWITCHER } from "./services/demoConfig";
import LogoIntro from "./components/auth/LogoIntro";
import WorkspaceGate from "./components/common/WorkspaceGate";
import { ProtectedRoute, SystemStatusPage } from "./components/common/ProtectedRoute";
import AuthLayout from "./pages/auth/AuthLayout";

const INTRO_LAST_SHOWN = "wasla.intro.lastShown";
const AdminPage = lazy(() => import("./pages/admin/AdminPage"));
const ClientPage = lazy(() => import("./pages/client/ClientPage"));
const EngineerPage = lazy(() => import("./pages/engineer/EngineerPage"));
const SupplierPage = lazy(() => import("./pages/supplier/SupplierPage"));
const WorkerPage = lazy(() => import("./pages/worker/WorkerPage"));
const INTRO_INTERVAL = 3 * 60 * 60 * 1000;

function isIntroDue() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  try {
    const now = Date.now();
    const lastShown = Number(localStorage.getItem(INTRO_LAST_SHOWN));
    const elapsed = now - lastShown;
    if (lastShown > 0 && elapsed >= 0 && elapsed < INTRO_INTERVAL) return false;
    return true;
  } catch {
    // Go directly to the form when the browser cannot remember the last visit.
    return false;
  }
}

function markIntroShown() {
  try {
    localStorage.setItem(INTRO_LAST_SHOWN, String(Date.now()));
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

function AuthEntry() {
  const { pathname } = useLocation();
  const checkedEntryRef = useRef(false);
  const [showIntro, setShowIntro] = useState(false);
  const finishIntro = useCallback(() => {
    markIntroShown();
    setShowIntro(false);
  }, []);

  useLayoutEffect(() => {
    const normalized = pathname.replace(/\/$/, "") || "/";
    const isSignInEntry = normalized === "/" || normalized === "/auth/sign-in";
    if (!isSignInEntry) {
      setShowIntro(false);
      return;
    }
    if (!checkedEntryRef.current) {
      checkedEntryRef.current = true;
      if (isIntroDue()) {
        markIntroShown();
        setShowIntro(true);
      }
    }
  }, [pathname]);

  return (
    <>
      <div inert={showIntro} style={{ display: "contents" }}>
        <AuthLayout />
      </div>
      {showIntro && <LogoIntro onFinish={finishIntro} />}
    </>
  );
}

export default function App() {
  const accountExitGuard = useRef(null);
  // reducedMotion="user" makes every motion/react animation honour the OS "reduce motion" setting.
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <AccountExitContext.Provider value={accountExitGuard}><AppRoutes /></AccountExitContext.Provider>
      </AuthProvider>
    </MotionConfig>
  );
}

function AppRoutes() {
  const rootAuth = useMatch("/");
  const signInRoute = useMatch("/auth/sign-in");
  const signUpRoute = useMatch("/auth/sign-up");
  const forgotRoute = useMatch("/auth/forgot-password");
  const resetRoute = useMatch("/auth/reset-password");
  const forbiddenRoute = useMatch("/forbidden");
  const pendingRoute = useMatch("/account/pending");
  const inactiveRoute = useMatch("/account/inactive");

  const admin = useMatch("/admin/*");
  const client = useMatch("/client/*");
  const engineer = useMatch("/engineer/*");
  const supplier = useMatch("/supplier/*");
  const worker = useMatch("/worker/*");

  if (rootAuth || signInRoute || signUpRoute || forgotRoute || resetRoute) {
    return <AuthEntry />;
  }
  if (forbiddenRoute) return <SystemStatusPage kind="forbidden" />;
  if (pendingRoute) return <SystemStatusPage kind="pending-account" />;
  if (inactiveRoute) return <SystemStatusPage kind="inactive-account" />;

  if (admin) {
    return (
      <ProtectedRoute expectedRole="Administrator" allowDevUnauthenticated>
        <Suspense fallback={<WorkspaceGate kind="loading" />}><AdminPage /></Suspense>
      </ProtectedRoute>
    );
  }
  if (client) {
    return (
      <ProtectedRoute expectedRole="Client" allowDevUnauthenticated>
        <Suspense fallback={<WorkspaceGate kind="loading" />}><ClientPage /></Suspense>
      </ProtectedRoute>
    );
  }
  if (engineer) {
    return (
      <ProtectedRoute expectedRole="Engineer" allowDevUnauthenticated>
        <Suspense fallback={<WorkspaceGate kind="loading" />}><EngineerPage /></Suspense>
      </ProtectedRoute>
    );
  }
  if (supplier) {
    return (
      <ProtectedRoute expectedRole="Supplier" allowDevUnauthenticated={ENABLE_DEMO_SUPPLIER_SWITCHER}>
        <Suspense fallback={<WorkspaceGate kind="loading" />}><SupplierPage /></Suspense>
      </ProtectedRoute>
    );
  }
  if (worker) {
    return (
      <ProtectedRoute expectedRole="Worker" allowDevUnauthenticated={ENABLE_DEMO_WORKER_SWITCHER}>
        <Suspense fallback={<WorkspaceGate kind="loading" />}><WorkerPage /></Suspense>
      </ProtectedRoute>
    );
  }

  return <SystemStatusPage kind="not-found" />;
}
