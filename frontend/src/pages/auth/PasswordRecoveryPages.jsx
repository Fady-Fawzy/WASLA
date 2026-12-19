// Provides the forgot-password notice and reset-password screens connected to WASLA auth contracts.
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArrowLeft, ArrowRight, Clock3, Loader2, LockKeyhole } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import PasswordToggle from "../../components/auth/PasswordToggle";

function isExpiredOrInvalidTokenError(error) {
  if (!error || error.isPendingBackend) return false;
  if (error.code === "INVALID_RESET_TOKEN" || error.code === "EXPIRED_RESET_TOKEN") return true;
  if (error.status === 410) return true;
  const msg = String(error.message ?? "");
  return error.status === 400 && /token|expired|link/i.test(msg);
}

export function ForgotPasswordPage() {
  return (
    <div className="login-form">
      <header className="signin-header">
        <h1 id="forgot-heading" tabIndex={-1}>Forgot password</h1>
        <p>Self-service password recovery is planned for a future update and is not available yet.</p>
      </header>

      <p className="signin-notice signin-notice--info" role="status" aria-live="polite" style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
        <Clock3 size={18} aria-hidden="true" style={{ flex: "none", marginTop: "2px" }} />
        <span>
          This feature is coming soon. If you cannot access your account, please contact WASLA Administration for assistance. Once signed in, you can reset your password anytime from Settings.
        </span>
      </p>

      <div className="auth-recovery-stack">
        <Link className="signin-button auth-link-button" to="/">
          <ArrowLeft size={18} aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </div>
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
            This password reset link is missing, invalid, or has expired. Contact WASLA Administration for help with your account.
          </p>
        </header>

        <div className="auth-recovery-stack">
          <Link className="signin-button auth-link-button" to="/">
            <ArrowLeft size={18} aria-hidden="true" />
            Back to sign in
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
