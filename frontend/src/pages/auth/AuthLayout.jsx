// Shares the WASLA logo, jobsite photograph, and page styling across auth screens.
import { useEffect, useRef } from "react";
import { Link, useMatch } from "react-router";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { LogIn, UserPlus } from "lucide-react";
import waslaLogo from "../../assets/wasla-auth-logo.webp";
import BrandingPanel from "../../components/auth/BrandingPanel";
import AnimatedConstruction from "../../components/auth/AnimatedConstruction";
import SignInPage from "./SignInPage";
import SignUpPage from "./SignUpPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./PasswordRecoveryPages";
import "./SignInPage.css";

const authViewVariants = {
  enter: (direction) => ({
    opacity: 0,
    x: direction * 26,
    scale: 0.992,
  }),
  center: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] },
  },
  exit: (direction) => ({
    opacity: 0,
    x: direction * -18,
    scale: 0.992,
    transition: { duration: 0.16, ease: [0.4, 0, 1, 1] },
  }),
};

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
  const previousView = useRef(viewKey);
  const switchedRef = useRef(false);
  const direction = viewKey === "sign-up" ? 1 : -1;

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

  return (
    <MotionConfig reducedMotion="user">
      <main
        className="signin-page"
        data-auth-mode={mode}
        data-auth-recovery={isRecovery ? "true" : undefined}
      >
        <section className="signin-panel" aria-labelledby={headingId}>
          <header className="signin-brand">
            <img
              className="wasla-logo"
              src={waslaLogo}
              alt="WASLA"
              width="360"
              height="240"
              decoding="async"
            />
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
                {viewKey === "sign-in" && <SignInPage />}
                {viewKey === "sign-up" && <SignUpPage />}
                {viewKey === "forgot" && <ForgotPasswordPage />}
                {viewKey === "reset" && <ResetPasswordPage />}
              </motion.div>
            </AnimatePresence>
          </div>

          <AnimatedConstruction />
          <footer className="signin-footer">
            © {new Date().getFullYear()} WASLA
          </footer>
        </section>

        <BrandingPanel mode={mode} />
      </main>
    </MotionConfig>
  );
}
