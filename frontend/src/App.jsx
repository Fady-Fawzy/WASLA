import { lazy, Suspense, useCallback, useLayoutEffect, useState } from "react";
import { useLocation, useMatch } from "react-router";
import { AuthProvider } from "./context/AuthContext";
import LogoIntro from "./components/auth/LogoIntro";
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

    // Count the opening so skipping or refreshing mid-animation respects the interval.
    localStorage.setItem(INTRO_LAST_SHOWN, String(now));
    return true;
  } catch {
    // Go directly to the form when the browser cannot remember the last visit.
    return false;
  }
}

function AuthEntry() {
  const { pathname } = useLocation();
  const [showIntro, setShowIntro] = useState(false);
  const finishIntro = useCallback(() => setShowIntro(false), []);

  useLayoutEffect(() => {
    if (isIntroDue()) setShowIntro(true);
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
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}

function AppRoutes() {
  const admin = useMatch("/admin/*");
  const client = useMatch("/client/*");
  const engineer = useMatch("/engineer/*");
  const supplier = useMatch("/supplier/*");
  const worker = useMatch("/worker/*");
  if (!admin && !client && !engineer && !supplier && !worker) return <AuthEntry />;
  const Workspace = admin ? AdminPage : client ? ClientPage : engineer ? EngineerPage : supplier ? SupplierPage : WorkerPage;
  return <Suspense fallback={<p role="status">Loading workspace…</p>}><Workspace /></Suspense>;
}
