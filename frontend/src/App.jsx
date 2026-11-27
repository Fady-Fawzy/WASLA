import { lazy, Suspense, useCallback, useLayoutEffect, useState } from "react";
import { Link, useLocation, useMatch } from "react-router";
import { AuthProvider } from "./context/AuthContext";
import { plannedAreas } from "./routes/plannedAreas";
import LogoIntro from "./components/auth/LogoIntro";
import AuthLayout from "./pages/auth/AuthLayout";

const INTRO_LAST_SHOWN = "wasla.intro.lastShown";
const AdminPage = lazy(() => import("./pages/admin/AdminPage"));
const ClientPage = lazy(() => import("./pages/client/ClientPage"));
const EngineerPage = lazy(() => import("./pages/engineer/EngineerPage"));
const WorkerPage = lazy(() => import("./pages/worker/WorkerPage"));
const WorkerDemoSession = lazy(() => import("./pages/worker/WorkerDemoSession"));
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
  const worker = useMatch("/worker/*");
  const { pathname } = useLocation();
  const reserved = plannedAreas.find(area => ["Supplier"].includes(area.label) &&
    (pathname === area.path || pathname.startsWith(area.path + "/")));
  if (reserved) return <main style={{ padding: "2rem" }}><h1>{reserved.label} workspace</h1>
    <p>This role is reserved for a future implementation. Authentication and permissions require backend integration.</p>
    <Link to="/">Return to sign in</Link></main>;
  if (!admin && !client && !engineer && !worker) return <AuthEntry />;
  const Workspace = admin ? AdminPage : client ? ClientPage : engineer ? EngineerPage : WorkerPage;
  return <Suspense fallback={<p role="status">Loading workspace…</p>}>
    {engineer || worker ? <WorkerDemoSession><Workspace /></WorkerDemoSession> : <Workspace />}
  </Suspense>;
}
