// Provides the forgot-password and reset-password screens connected to WASLA auth contracts.
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router";
import { ArrowLeft, ArrowRight, Loader2, LockKeyhole, Mail } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import PasswordToggle from "../../components/auth/PasswordToggle";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isExpiredOrInvalidTokenError(error) {
  if (!error || error.isPendingBackend) return false;
  if (error.code === "INVALID_RESET_TOKEN" || error.code === "EXPIRED_RESET_TOKEN") return true;
  if (error.status === 410) return true;
  const msg = String(error.message ?? "");
  return error.status === 400 && /token|expired|link/i.test(msg);
}

export function ForgotPasswordPage() {
  const auth = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState(() => location.state?.recoveryEmail ?? "");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emailRef = useRef(null);

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmed = email.trim();
    if (!trimmed) {
      setError("Enter your email address.");
      setNotice(null);
      emailRef.current?.focus();
      return;
    }
    if (trimmed.length > FIELD_LIMITS.Uemail) {
      setError(`Email address cannot exceed ${FIELD_LIMITS.Uemail} characters.`);
      setNotice(null);
      emailRef.current?.focus();
      return;
    }
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError("Enter a valid email address.");
      setNotice(null);
      emailRef.current?.focus();
      return;
    }

    setError("");
    setNotice(null);
    setIsSubmitting(true);

    try {
      await auth.requestPasswordRecovery(trimmed);
      setSubmitted(true);
    } catch (problem) {
      setNotice({
        type: problem?.isPendingBackend ? "info" : "error",
        message: problem?.message || "Unable to send recovery instructions. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="login-form">
        <header className="signin-header">
          <h1 id="forgot-heading" tabIndex={-1}>Check your email</h1>
          <p>
            If an active account is registered with that email address, password recovery instructions have been sent.
          </p>
        </header>

        <p className="signin-notice" role="status" aria-live="polite">
          Follow the link in the message to choose a new password. If you do not receive an email, check your spam folder or contact WASLA Administration.
        </p>

        <div className="auth-recovery-stack">
          <Link className="signin-button auth-link-button" to="/">
            Return to sign in
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className="forgot-link"
            onClick={() => {
              setSubmitted(false);
              setNotice(null);
            }}
          >
            Try another email address
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <header className="signin-header">
        <h1 id="forgot-heading" tabIndex={-1}>Forgot password</h1>
        <p>Enter the email address for your WASLA account to request password recovery instructions.</p>
      </header>

      <div className="form-fields">
        <div className="field-group">
          <label htmlFor="recovery-email">Email address</label>
          <div className={`input-shell${error ? " has-error" : ""}`}>
            <Mail size={18} aria-hidden="true" />
            <input
              ref={emailRef}
              id="recovery-email"
              name="email"
              type="email"
              inputMode="email"
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={FIELD_LIMITS.Uemail}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError("");
                if (notice) setNotice(null);
              }}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "recovery-email-error" : undefined}
              disabled={isSubmitting}
              required
            />
          </div>
          {error && (
            <p id="recovery-email-error" className="field-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="auth-recovery-stack">
        <button type="submit" className="signin-button" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 size={18} className="signin-spinner" aria-hidden="true" />
              Sending instructions...
            </>
          ) : (
            <>
              Send recovery instructions
              <ArrowRight size={18} aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      <p
        className={`signin-notice${notice ? ` signin-notice--${notice.type}` : ""}`}
        role={notice?.type === "error" ? "alert" : "status"}
        aria-live={notice?.type === "error" ? "assertive" : "polite"}
      >
        {notice?.message || ""}
      </p>

      <div className="auth-recovery-foot">
        <Link className="forgot-link auth-back-link" to="/">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </form>
  );
}

export function ResetPasswordPage() {
  const auth = useAuth();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("token") ?? "").trim();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordRef = useRef(null);
  const confirmRef = useRef(null);

  useEffect(() => {
    setTokenInvalid(false);
    setCompleted(false);
    setNotice(null);
  }, [token]);

  useEffect(() => () => {
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirm(false);
  }, []);

  if (!token || tokenInvalid) {
    return (
      <div className="login-form">
        <header className="signin-header">
          <h1 id="reset-heading" tabIndex={-1}>Reset link unavailable</h1>
          <p>
            This password reset link is missing, invalid, or has expired. Request a new recovery link to reset your password.
          </p>
        </header>

        <div className="auth-recovery-stack">
          <Link className="signin-button auth-link-button" to="/auth/forgot-password">
            Request a new recovery link
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>

        <div className="auth-recovery-foot">
          <Link className="forgot-link auth-back-link" to="/">
            <ArrowLeft size={16} aria-hidden="true" />
            Return to sign in
          </Link>
        </div>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="login-form">
        <header className="signin-header">
          <h1 id="reset-heading" tabIndex={-1}>Password updated</h1>
          <p>Your WASLA password has been updated. You can now sign in with your new password.</p>
        </header>

        <div className="auth-recovery-stack">
          <Link className="signin-button auth-link-button" to="/">
            Return to sign in
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  function validate() {
    const next = {};
    if (!password) {
      next.password = "Enter a new password.";
    } else if (password.length < FIELD_LIMITS.UpasswordMin || password.length > FIELD_LIMITS.UpasswordMax) {
      next.password = `Password must be between ${FIELD_LIMITS.UpasswordMin} and ${FIELD_LIMITS.UpasswordMax} characters.`;
    } else if (!/\p{L}/u.test(password) || !/\p{Nd}/u.test(password)) {
      next.password = "Password must include at least one letter and one number.";
    }

    if (!confirmPassword) {
      next.confirmPassword = "Confirm your new password.";
    } else if (confirmPassword !== password) {
      next.confirmPassword = "Passwords do not match.";
    }
    return next;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setNotice(null);
      if (nextErrors.password) passwordRef.current?.focus();
      else if (nextErrors.confirmPassword) confirmRef.current?.focus();
      return;
    }

    setErrors({});
    setNotice(null);
    setIsSubmitting(true);

    try {
      await auth.resetPassword({ token, password });
      setPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch (problem) {
      if (isExpiredOrInvalidTokenError(problem)) {
        setTokenInvalid(true);
        return;
      }
      setNotice({
        type: problem?.isPendingBackend ? "info" : "error",
        message: problem?.message || "Unable to update your password. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function clearField(field) {
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    if (notice) setNotice(null);
  }

  return (
    <form className="login-form" onSubmit={handleSubmit} noValidate>
      <header className="signin-header">
        <h1 id="reset-heading" tabIndex={-1}>Reset password</h1>
        <p>Choose a new password with at least 10 characters, including a letter and a number.</p>
      </header>

      <div className="form-fields">
        <div className="field-group">
          <label htmlFor="reset-password">New password</label>
          <div className={`input-shell${errors.password ? " has-error" : ""}`}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              ref={passwordRef}
              id="reset-password"
              name="newPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              maxLength={FIELD_LIMITS.UpasswordMax}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                clearField("password");
              }}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "reset-password-error" : undefined}
              disabled={isSubmitting}
              required
            />
            <PasswordToggle
              visible={showPassword}
              onToggle={() => setShowPassword((visible) => !visible)}
              disabled={isSubmitting}
              label="new password"
            />
          </div>
          {errors.password && (
            <p id="reset-password-error" className="field-error" role="alert">
              {errors.password}
            </p>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="reset-confirm-password">Confirm new password</label>
          <div className={`input-shell${errors.confirmPassword ? " has-error" : ""}`}>
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              ref={confirmRef}
              id="reset-confirm-password"
              name="confirmPassword"
              type={showConfirm ? "text" : "password"}
              autoComplete="new-password"
              maxLength={FIELD_LIMITS.UpasswordMax}
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearField("confirmPassword");
              }}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={errors.confirmPassword ? "reset-confirm-error" : undefined}
              disabled={isSubmitting}
              required
            />
            <PasswordToggle
              visible={showConfirm}
              onToggle={() => setShowConfirm((visible) => !visible)}
              disabled={isSubmitting}
              label="confirm new password"
            />
          </div>
          {errors.confirmPassword && (
            <p id="reset-confirm-error" className="field-error" role="alert">
              {errors.confirmPassword}
            </p>
          )}
        </div>
      </div>

      <div className="auth-recovery-stack">
        <button type="submit" className="signin-button" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 size={18} className="signin-spinner" aria-hidden="true" />
              Updating password...
            </>
          ) : (
            <>
              Update password
              <ArrowRight size={18} aria-hidden="true" />
            </>
          )}
        </button>
      </div>

      <p
        className={`signin-notice${notice ? ` signin-notice--${notice.type}` : ""}`}
        role={notice?.type === "error" ? "alert" : "status"}
        aria-live={notice?.type === "error" ? "assertive" : "polite"}
      >
        {notice?.message || ""}
      </p>

      <div className="auth-recovery-foot">
        <Link className="forgot-link auth-back-link" to="/">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
