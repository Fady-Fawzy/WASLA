// Collects account registrations and separate staff applications.
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Building2, FileText, Loader2, LockKeyhole, Mail, MapPin, Phone, Truck, UserRound } from "lucide-react";
import { FIELD_LIMITS } from "../../services/schema/waslaSchema";
import { Select } from "../DashboardUI";
import PasswordToggle from "./PasswordToggle";

const PASSWORD_GUIDANCE = "Use 10–128 characters, including at least one letter and one number.";
const PASSWORD_PATTERN = String.raw`(?=.*\p{L})(?=.*\p{Nd}).{10,128}`;
const NON_BLANK = String.raw`.*\S.*`;
const ACCOUNT_TYPES = [
  { value: "Client", label: "Client", description: "Submit work requests and manage approved construction projects.", icon: Building2 },
  { value: "Supplier", label: "Supplier", description: "Respond to company material requests with formal supplier offers.", icon: Truck },
  { value: "Applicant", label: "Job applicant", description: "Apply to join a WASLA project as a worker or engineer.", icon: BriefcaseBusiness },
];

function RegistrationField({
  name, label, as: Control = "input", icon: Icon, optional, trailing, children, error,
  "aria-describedby": hintId, ...controlProps
}) {
  const id = `signup-${name}`;
  const description = [hintId, error && `${id}-error`].filter(Boolean).join(" ");

  return (
    <div className="field-group">
      <label htmlFor={id}>
        {label}{optional && <span className="signup-optional"> Optional</span>}
      </label>
      <div className={error ? "input-shell has-error" : "input-shell"}>
        {Icon && <Icon size={18} aria-hidden="true" />}
        <Control id={id} name={name} aria-describedby={description || undefined} aria-invalid={error ? true : undefined} {...controlProps}>
          {children}
        </Control>
        {trailing}
      </div>
      {error && <p className="field-error" id={`${id}-error`}>{error.message}</p>}
    </div>
  );
}

function registrationDetails(form, accountType) {
  const fields = new FormData(form);
  const text = (name) => (fields.get(name) ?? "").trim();
  if (accountType === "Applicant") {
    return {
      type: accountType, position: text("position"), name: text("name"), email: text("email"),
      phone: text("phone"), skills: text("skills"), experience: text("experience"),
    };
  }
  const base = {
    name: text("name"),
    email: text("email"),
    password: fields.get("password"),
    phone: text("phone"),
    type: accountType,
    address: text("address"),
  };

  if (accountType === "Supplier") {
    return { ...base, taxRegNo: text("taxRegNo") };
  }
  return base;
}

function resolveFormControl(form, name) {
  return form.querySelector(`#signup-${name}`) ?? form.elements.namedItem(name);
}

function validateRegistration(form) {
  const { password, confirmPassword } = form.elements;
  const errors = {};

  for (const field of form.elements) {
    if (field.type === "hidden" && field.dataset.required === "true") {
      if (!field.disabled && !field.value.trim()) {
        const trigger = form.querySelector(`#signup-${field.name}`);
        const label = trigger?.labels?.[0]?.textContent?.trim() || field.dataset.label || field.name;
        errors[field.name] = { label, message: "Please select an item in the list." };
      }
      continue;
    }
    if (!field.willValidate) continue;

    let message = field.validationMessage;
    if (field === password && field.validity.patternMismatch) {
      message = PASSWORD_GUIDANCE;
    }
    if (field === confirmPassword && !message && field.value !== password.value) {
      message = "The passwords do not match.";
    }
    if (message) {
      errors[field.name] = { label: field.labels[0].textContent.trim(), message };
    }
  }

  return errors;
}

function focusField(field) {
  const disclosure = field.closest("details");
  if (disclosure) disclosure.open = true;
  field.focus();
}

export default function SignUpForm({ onSubmit }) {
  const [step, setStep] = useState("type");
  const [accountType, setAccountType] = useState("");
  const [position, setPosition] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [errors, setErrors] = useState({});
  const headingRef = useRef(null);
  const errorSummaryRef = useRef(null);
  const pendingInvalidField = useRef(null);
  const previousStep = useRef(step);
  const choosingType = step === "type";
  const isSupplier = accountType === "Supplier";
  const isApplicant = accountType === "Applicant";
  const accountLabel = ACCOUNT_TYPES.find(({ value }) => value === accountType)?.label;

  useLayoutEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      headingRef.current?.focus();
    }
  }, [step]);

  useLayoutEffect(() => {
    if (!pendingInvalidField.current) return;
    if (errorSummaryRef.current) errorSummaryRef.current.focus();
    else focusField(pendingInvalidField.current);
    pendingInvalidField.current = null;
  }, [errors]);

  function handleInput(event) {
    const { name } = event.target;
    setNotice(null);
    setErrors((current) => {
      if (!current[name] && !(name === "password" && current.confirmPassword)) return current;
      const next = { ...current };
      delete next[name];
      if (name === "password") delete next.confirmPassword;
      return next;
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting) return;

    const form = event.currentTarget;
    if (choosingType) {
      if (!accountType) {
        setErrors({ type: "Choose an account type to continue." });
        form.querySelector("[name=type]").focus();
        return;
      }
      setStep("details");
      return;
    }

    const validationErrors = validateRegistration(form);
    const [firstInvalidName] = Object.keys(validationErrors);
    setErrors(validationErrors);
    if (firstInvalidName) {
      pendingInvalidField.current = resolveFormControl(form, firstInvalidName);
      return;
    }

    if (typeof onSubmit !== "function") {
      setNotice({ message: "Registration is currently unavailable." });
      return;
    }

    const details = registrationDetails(form, accountType);
    setIsSubmitting(true);
    setNotice(null);

    try {
      const result = await onSubmit(details);
      form.reset();
      setAccountType("");
      setPosition("");
      setShowPassword(false);
      setShowConfirmPassword(false);
      setStep("type");
      setNotice({
        message: typeof result?.message === "string"
          ? result.message
          : isApplicant
            ? "Your job application has been submitted for review."
            : isSupplier
            ? "Supplier registration submitted with Pending status."
            : "Client registration submitted with Pending status.",
      });
    } catch (error) {
      setNotice({
        error: true,
        message: error?.message || "We couldn’t complete your registration. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function selectAccountType(event) {
    setAccountType(event.target.value);
    setPosition("");
    setErrors({});
    setNotice(null);
  }

  function returnToAccountType() {
    setPosition("");
    setErrors({});
    setNotice(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setStep("type");
  }

  return (
    <form className="signup-form" data-step={step} noValidate onSubmit={handleSubmit} onInput={handleInput}>
      <header className="signin-header">
        <div className="signup-progress" aria-hidden="true">
          <span data-progress={choosingType ? "1" : "2"} />
        </div>
        <p className="signup-step">Step {choosingType ? "1" : "2"} of 2</p>
        <h1 id="signup-heading" tabIndex={-1} ref={headingRef}>
          {choosingType ? "Choose your account type" : isApplicant ? "Your job application" : "Your details"}
        </h1>
        {!choosingType && <p>{accountLabel}</p>}
      </header>

      {!choosingType && Object.keys(errors).length > 1 && (
        <section className="signup-error-summary" ref={errorSummaryRef} tabIndex={-1} aria-labelledby="signup-errors-heading">
          <h2 id="signup-errors-heading">Check these fields</h2>
          <ul>
            {Object.entries(errors).map(([name, { label, message }]) => (
              <li key={name}>
                <a href={`#signup-${name}`} onClick={(event) => {
                  event.preventDefault();
                  focusField(resolveFormControl(event.currentTarget.closest("form"), name));
                }}>
                  {label} — {message}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {choosingType && (
        <fieldset className="signup-fields signup-types" aria-labelledby="signup-heading">
          {ACCOUNT_TYPES.map(({ value, label, description, icon: Icon }) => (
            <label className="signup-type" key={value}>
              <input
                type="radio"
                name="type"
                value={value}
                checked={accountType === value}
                onChange={selectAccountType}
                aria-describedby={`signup-type-${value}${errors.type ? " signup-type-error" : ""}`}
                aria-invalid={errors.type ? true : undefined}
                aria-label={label}
                required
              />
              <span className="signup-type-icon" aria-hidden="true">
                <Icon size={20} />
              </span>
              <span>
                <strong>{label}</strong>
                <span className="signup-type-description" id={`signup-type-${value}`}>{description}</span>
              </span>
            </label>
          ))}
          {errors.type && <p className="field-error" id="signup-type-error" role="alert">{errors.type}</p>}
        </fieldset>
      )}

      <fieldset className="signup-fields" hidden={choosingType} disabled={choosingType || isSubmitting}>
        <div className="signup-pair">
          <RegistrationField
            name="name"
            label={isSupplier ? "Supplier name" : "Full name"}
            icon={UserRound}
            autoComplete={isSupplier ? "organization" : "name"}
            maxLength={FIELD_LIMITS.Uname}
            pattern={NON_BLANK}
            error={errors.name}
            required
          />
          <RegistrationField
            name="email"
            label="Email address"
            icon={Mail}
            type="email"
            autoComplete="email"
            maxLength={FIELD_LIMITS.Uemail}
            error={errors.email}
            required
          />
        </div>

        {isApplicant ? (
          <div className="signup-role-details">
            <div className="field-group">
              <label htmlFor="signup-position">Position</label>
              <div className={errors.position ? "input-shell has-error" : "input-shell"}>
                <Select
                  id="signup-position"
                  name="position"
                  value={position}
                  onChange={(nextValue) => {
                    setPosition(nextValue);
                    setNotice(null);
                    setErrors((current) => {
                      if (!current.position) return current;
                      const next = { ...current };
                      delete next.position;
                      return next;
                    });
                  }}
                  placeholder="Select a position"
                  options={["Worker", "Engineer"]}
                  required
                  disabled={choosingType || isSubmitting}
                  aria-describedby={errors.position ? "signup-position-error" : undefined}
                  aria-invalid={errors.position ? true : undefined}
                />
              </div>
              {errors.position && <p className="field-error" id="signup-position-error">{errors.position.message}</p>}
            </div>
            <RegistrationField name="skills" label="Skills or specialization" optional maxLength={500} error={errors.skills} />
            <RegistrationField name="experience" label="Years of experience" optional type="number" min={0} max={60} step={1} error={errors.experience} />
          </div>
        ) : (
          <>
            <div className="signup-pair">
              <RegistrationField
                name="password"
                label="Password"
                icon={LockKeyhole}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                maxLength={FIELD_LIMITS.UpasswordMax}
                pattern={PASSWORD_PATTERN}
                title={PASSWORD_GUIDANCE}
                aria-describedby="signup-password-hint"
                error={errors.password}
                required
                trailing={(
                  <PasswordToggle
                    visible={showPassword}
                    onToggle={() => setShowPassword((visible) => !visible)}
                    disabled={isSubmitting}
                    label="password"
                  />
                )}
              />
              <RegistrationField
                name="confirmPassword"
                label="Confirm password"
                icon={LockKeyhole}
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                maxLength={FIELD_LIMITS.UpasswordMax}
                error={errors.confirmPassword}
                required
                trailing={(
                  <PasswordToggle
                    visible={showConfirmPassword}
                    onToggle={() => setShowConfirmPassword((visible) => !visible)}
                    disabled={isSubmitting}
                    label="confirm password"
                  />
                )}
              />
            </div>
            <p className="signup-hint" id="signup-password-hint">{PASSWORD_GUIDANCE}</p>

            {isSupplier && (
              <RegistrationField
                name="taxRegNo"
                label="Tax registration number"
                icon={FileText}
                maxLength={FIELD_LIMITS.Stax_reg_no}
                pattern={NON_BLANK}
                error={errors.taxRegNo}
                required
              />
            )}

            <RegistrationField
              key={accountType || "address"}
              name="address"
              label={isSupplier ? "Business address" : "Address"}
              icon={MapPin}
              autoComplete="street-address"
              maxLength={FIELD_LIMITS.Caddress}
              pattern={NON_BLANK}
              error={errors.address}
              required
            />

          </>
        )}
        {isApplicant ? <p className="signup-hint">WASLA reviews applications before inviting new staff to a workspace.</p> : <p className="signup-hint">
          New registrations start in <strong>Pending</strong> status until reviewed by a WASLA Administrator.
        </p>}

        <details className="signup-additional">
          <summary>Additional details <span className="signup-optional">Optional</span></summary>
          <div className="signup-role-details">
            <RegistrationField
              name="phone"
              label="Phone number"
              icon={Phone}
              type="tel"
              autoComplete="tel"
              maxLength={FIELD_LIMITS.Uphone_number}
              error={errors.phone}
            />
          </div>
        </details>
      </fieldset>

      <div className="signup-actions">
        {!choosingType && (
          <button type="button" className="signup-back" onClick={returnToAccountType} disabled={isSubmitting}>
            <ArrowLeft size={16} aria-hidden="true" /> Back
          </button>
        )}
        <button type="submit" className="signin-button" disabled={isSubmitting}>
          {isSubmitting ? (
            <><Loader2 size={18} className="signin-spinner" aria-hidden="true" /> Submitting…</>
          ) : (
            <>{choosingType ? "Continue" : isApplicant ? "Submit job application" : isSupplier ? "Submit supplier registration" : "Create client account"} <ArrowRight size={18} aria-hidden="true" /></>
          )}
        </button>
      </div>

      <p className={`signin-notice${notice?.error ? " signin-notice--error" : ""}`} role={notice?.error ? "alert" : "status"}>
        {notice?.message || ""}
      </p>
    </form>
  );
}
