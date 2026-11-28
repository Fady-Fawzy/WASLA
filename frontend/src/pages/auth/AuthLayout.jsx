// Shares the WASLA logo, jobsite photograph, and page styling across auth screens.
import { useEffect, useLayoutEffect, useRef } from "react";
import { Link, useMatch } from "react-router";
import waslaLogo from "../../assets/wasla-auth-logo.webp";
import BrandingPanel from "../../components/auth/BrandingPanel";
import AnimatedConstruction from "../../components/auth/AnimatedConstruction";
import SignInPage from "./SignInPage";
import SignUpPage from "./SignUpPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./PasswordRecoveryPages";
import "./SignInPage.css";

export default function AuthLayout() {
  const isSignUp = Boolean(useMatch("/auth/sign-up"));
  const isForgot = Boolean(useMatch("/auth/forgot-password"));
  const isReset = Boolean(useMatch("/auth/reset-password"));
  const isRecovery = isForgot || isReset;
  const mode = isSignUp ? "sign-up" : "sign-in";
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
  const contentRef = useRef(null);
  const previousHeadingId = useRef(headingId);

  useEffect(() => {
    document.title = pageTitle;
    return () => {
      document.title = "WASLA";
    };
  }, [pageTitle]);

  useLayoutEffect(() => {
    if (previousHeadingId.current !== headingId) {
      previousHeadingId.current = headingId;
      if (contentRef.current) contentRef.current.dataset.switched = "";
      document.getElementById(headingId)?.focus({ preventScroll: true });
    }
  }, [headingId]);

  return (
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
            <Link to="/" aria-current={!isSignUp && !isRecovery ? "page" : undefined}>Sign in</Link>
            <Link to="/auth/sign-up" aria-current={isSignUp ? "page" : undefined}>Sign up</Link>
          </nav>
        </header>

        <div className="signin-content" ref={contentRef}>
          {!isSignUp && !isRecovery && (
            <div className="auth-view"><SignInPage /></div>
          )}
          {isSignUp && (
            <div className="auth-view"><SignUpPage /></div>
          )}
          {isForgot && (
            <div className="auth-view"><ForgotPasswordPage /></div>
          )}
          {isReset && (
            <div className="auth-view"><ResetPasswordPage /></div>
          )}
        </div>

        <AnimatedConstruction />
        <footer className="signin-footer">
          © {new Date().getFullYear()} WASLA
        </footer>
      </section>

      <BrandingPanel mode={mode} />
    </main>
  );
}
