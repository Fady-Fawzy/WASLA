// Sign-in, sign-up and recovery entry, with the logo intro on a fresh visit. Loaded lazily so the
// dashboards never download the auth pages, their scene or their styles.
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import LogoIntro from "../../components/auth/LogoIntro";
import AuthLayout from "./AuthLayout";

const INTRO_LAST_SHOWN = "wasla.intro.lastShown";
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

export default function AuthEntry() {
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
