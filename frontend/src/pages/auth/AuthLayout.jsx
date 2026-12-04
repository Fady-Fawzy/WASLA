// Shares the WASLA logo, jobsite photograph, and page styling across auth screens.
import { Suspense, lazy, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, useMatch } from "react-router";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { EASE_IN, EASE_OUT } from "../../utils/motion";
import { LogIn, Moon, Sun, UserPlus } from "lucide-react";
import waslaLogo from "../../assets/wasla-auth-logo.webp";
import waslaLogoDark from "../../assets/wasla-auth-logo-dark.webp";
import BrandingPanel from "../../components/auth/BrandingPanel";
import ConstructionPlaceholder from "../../components/auth/ConstructionPlaceholder";
import { getTheme, setTheme, subscribeTheme, themeOrigin } from "../../utils/theme";
import { useAuth } from "../../context/AuthContext";
import SignInPage from "./SignInPage";
import SignUpPage from "./SignUpPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./PasswordRecoveryPages";
import "./SignInPage.css";

// The interactive scene is decorative, so it loads in its own chunk after the form paints.
const AnimatedConstruction = lazy(() => import("../../components/auth/AnimatedConstruction"));

const authViewVariants = {
  enter: (direction) => ({
    opacity: 0,
    x: direction * 14,
    y: 8,
  }),
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: { duration: 0.34, delay: 0.08, ease: EASE_OUT },
  },
  exit: (direction) => ({
    opacity: 0,
    x: direction * -10,
    transition: { duration: 0.14, ease: EASE_IN },
  }),
};

function AuthThemeToggle() {
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      className="auth-theme-toggle"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={(e) => setTheme(isDark ? "light" : "dark", themeOrigin(e.currentTarget))}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          className="auth-theme-toggle-icon"
          initial={{ opacity: 0, rotate: -70, scale: 0.65 }}
          animate={{ opacity: 1, rotate: 0, scale: 1 }}
          exit={{ opacity: 0, rotate: 70, scale: 0.65 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {isDark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export default function AuthLayout() {
  const isSignUp = Boolean(useMatch("/auth/sign-up"));
  const isForgot = Boolean(useMatch("/auth/forgot-password"));
  const isReset = Boolean(useMatch("/auth/reset-password"));
  const isRecovery = isForgot || isReset;
  const mode = isSignUp ? "sign-up" : "sign-in";
  const viewKey = isSignUp ? "sign-up" : isForgot ? "forgot" : isReset ? "reset" : "sign-in";
  const headingId = isSignUp
    ? "signup-heading"
    : isForgot
      ? "forgot-heading"
      : isReset
        ? "reset-heading"
        : "signin-heading";
  const pageTitle = isSignUp
    ? "Sign up · WASLA"
    : isForgot
      ? "Forgot password · WASLA"
      : isReset
        ? "Reset password · WASLA"
        : "Sign in · WASLA";
  const auth = useAuth();
  const previousView = useRef(viewKey);
  const switchedRef = useRef(false);
  const [resizing, setResizing] = useState(false);
  const [selectedSignUpType, setSelectedSignUpType] = useState("");
  const [formProgress, setFormProgress] = useState(0);
  const [demoEmailRequest, setDemoEmailRequest] = useState({ email: "", seq: 0 });
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");
  const isRtl = typeof document !== "undefined" && document.dir === "rtl";
  const direction = (viewKey === "sign-up" ? 1 : -1) * (isRtl ? -1 : 1);

  useEffect(() => {
    document.title = pageTitle;
    return () => {
      document.title = "WASLA";
    };
  }, [pageTitle]);

  useEffect(() => {
    if (previousView.current !== viewKey) {
      previousView.current = viewKey;
      switchedRef.current = true;
    }
  }, [viewKey]);

  useEffect(() => {
    let timer = 0;
    function onResize() {
      setResizing(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setResizing(false), 150);
    }
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <main
        className="signin-page"
        data-auth-mode={mode}
        data-auth-resizing={resizing ? "true" : undefined}
        data-auth-recovery={isRecovery ? "true" : undefined}
      >
        <section className="signin-panel" aria-labelledby={headingId}>
          <header className="signin-brand">
            <div className="signin-brand-bar">
              <img
                className="wasla-logo"
                src={theme === "dark" ? waslaLogoDark : waslaLogo}
                alt="WASLA"
                width="360"
                height="240"
                decoding="async"
              />
              <AuthThemeToggle />
            </div>
            <nav className="auth-mode-nav" aria-label="Account access">
              <Link to="/" aria-current={!isSignUp && !isRecovery ? "page" : undefined}>
                <LogIn size={15} aria-hidden="true" />
                <span>Sign in</span>
              </Link>
              <Link to="/auth/sign-up" aria-current={isSignUp ? "page" : undefined}>
                <UserPlus size={15} aria-hidden="true" />
                <span>Sign up</span>
              </Link>
            </nav>
          </header>

          <div className="signin-content">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={viewKey}
                className="auth-view"
                custom={direction}
                variants={authViewVariants}
                initial="enter"
                animate="center"
                exit="exit"
                onAnimationComplete={(definition) => {
                  if (definition === "center" && switchedRef.current) {
                    switchedRef.current = false;
                    document.getElementById(headingId)?.focus({ preventScroll: true });
                  }
                }}
              >
                {viewKey === "sign-in" && (
                  <SignInPage
                    demoEmailRequest={demoEmailRequest}
                    onFormProgress={setFormProgress}
                  />
                )}
                {viewKey === "sign-up" && (
                  <SignUpPage
                    selectedAccountType={selectedSignUpType}
                    onSelectAccountType={setSelectedSignUpType}
                    onFormProgress={setFormProgress}
                  />
                )}
                {viewKey === "forgot" && <ForgotPasswordPage />}
                {viewKey === "reset" && <ResetPasswordPage />}
              </motion.div>
            </AnimatePresence>
          </div>

          <Suspense fallback={<ConstructionPlaceholder />}>
            <AnimatedConstruction
              mode={mode}
              isDevPreview={auth.isDevPreview}
              selectedAccountType={selectedSignUpType}
              formProgress={formProgress}
              onSelectAccountType={setSelectedSignUpType}
              onFillDemoEmail={(email) => setDemoEmailRequest((prev) => ({ email, seq: prev.seq + 1 }))}
            />
          </Suspense>
          <footer className="signin-footer">
            © {new Date().getFullYear()} WASLA
          </footer>
        </section>

        <BrandingPanel mode={mode} />
      </main>
    </MotionConfig>
  );
}
