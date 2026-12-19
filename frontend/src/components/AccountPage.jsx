import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, NavLink, useBlocker, useLocation } from "react-router";
import { ArrowLeft, ArrowRight, BadgeCheck, Camera, Check, Eye, EyeOff, KeyRound, Moon, RotateCcw, Settings2, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { FIELD_LIMITS as limits } from "../services/schema/waslaSchema";
import { dateText, money } from "../pages/admin/operations";
import { AccountExitContext } from "../hooks/useAccountExit";
import { getTheme, setTheme, subscribeTheme, themeOrigin } from "../utils/theme";
import { Dialog } from "./DashboardUI";
import "./AccountPage.css";

const fields = {
  name: ["Full name", "text", limits.Uname, "name"],
  email: ["Email address", "email", limits.Uemail, "email"],
  phone: ["Phone number", "tel", limits.Uphone_number, "tel"],
  address: ["Address", "text", limits.Caddress, "street-address"],
  taxRegNo: ["Tax registration number", "text", limits.Stax_reg_no],
  specialization: ["Specialization", "text", limits.ENGspecialization],
  yearsOfExp: ["Years of experience", "number"],
  skills: ["Skills", "textarea"],
};
const workFields = { Administrator: [], Client: ["address"], Supplier: ["address", "taxRegNo"], Engineer: ["specialization", "yearsOfExp"], Worker: ["skills"] };
const rolePaths = { Administrator: "admin", Client: "client", Supplier: "supplier", Engineer: "engineer", Worker: "worker" };

async function readPhoto(file) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw Error("Choose a JPG, PNG or WebP image under 5 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    const size = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, 192, 192);
    ctx.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size, 0, 0, 192, 192);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally { bitmap.close(); }
}

function portrait(account, avatar) {
  return avatar ? <img src={avatar} width="64" height="64" alt="" /> : account.initials;
}

function ProfileEditor({ model }) {
  const { account, role, isPreview } = model;
  const [changes, setChanges] = useState({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const fileInput = useRef(null);
  const form = useRef(null);
  const accountExit = useContext(AccountExitContext);
  const [pendingAction, setPendingAction] = useState(null);
  // Fields just written by a save briefly confirm themselves, so the person sees exactly what was stored.
  const [savedKeys, setSavedKeys] = useState([]);
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    if (!savedKeys.length) return undefined;
    const timer = setTimeout(() => setSavedKeys([]), 1600);
    return () => clearTimeout(timer);
  }, [savedKeys]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (dirty || busy) && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (!dirty && !busy) {
      if (blocker.state === "blocked") blocker.proceed();
      else if (pendingAction) { setPendingAction(null); pendingAction(); }
    }
  }, [dirty, busy, pendingAction, blocker]);
  function keepEditing() {
    if (blocker.state === "blocked") blocker.reset();
    setPendingAction(null);
  }
  useEffect(() => {
    if (!dirty && !busy) return;
    accountExit.current = action => setPendingAction(() => action);
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => { accountExit.current = null; window.removeEventListener("beforeunload", warn); };
  }, [dirty, busy, accountExit]);
  const value = (key) => Object.hasOwn(changes, key) ? changes[key] : account[key] ?? "";
  function update(key, next) {
    setFeedback(null);
    setChanges((old) => {
      const copy = { ...old, [key]: next };
      if (String(next ?? "") === String(account[key] ?? "")) delete copy[key];
      return copy;
    });
  }
  async function choosePhoto(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try { update("avatar", await readPhoto(file)); }
    catch (error) { setFeedback({ error: true, text: error.message || "Could not read this image." }); }
    finally { setBusy(false); }
  }
  async function save(leave = false) {
    if (busy || !Object.keys(changes).length) return;
    setBusy(true);
    try {
      await model.save(changes);
      setSavedKeys(Object.keys(changes));
      setChanges({});
      setFeedback({ text: isPreview ? "Profile saved for this preview tab." : "Profile saved." });
    } catch (error) {
      if (leave) keepEditing();
      setFeedback({ error: true, text: error.message || "Could not save your changes." });
    }
    finally { setBusy(false); }
  }
  function field(key) {
    const [label, type, maxLength, autoComplete] = fields[key];
    const Control = type === "textarea" ? "textarea" : "input";
    const fieldLabel = role === "Supplier" && key === "name" ? "Supplier name"
      : role === "Client" && key === "name" ? "Account name" : label;
    return <label key={key} className={"acct-field acct-field-" + key}
      data-edited={Object.hasOwn(changes, key) || undefined} data-saved={savedKeys.includes(key) || undefined}>
      {fieldLabel}
      <Control name={key} value={value(key)} type={type === "textarea" ? undefined : type}
        autoComplete={autoComplete} maxLength={maxLength} min={type === "number" ? 0 : undefined}
        max={type === "number" ? 2147483647 : undefined} step={type === "number" ? 1 : undefined}
        required={!["phone", "skills"].includes(key)} readOnly={key === "email" && !isPreview} onChange={(event) => update(key, event.target.value)} />
    </label>;
  }
  return <><form ref={form} className="acct-sheet" onSubmit={event => { event.preventDefault(); save(); }}>
    <fieldset disabled={busy}>
      <legend>Profile details</legend>
      {isPreview && <div className="acct-photo-row" data-edited={Object.hasOwn(changes, "avatar") || undefined} data-saved={savedKeys.includes("avatar") || undefined}>
        <span className="acct-photo">{portrait(account, value("avatar"))}</span>
        <div><strong>Profile photo</strong><small>JPG, PNG or WebP · Up to 5 MB</small>
          <div className="acct-inline">
            <button type="button" onClick={() => fileInput.current.click()}><Camera size={15} aria-hidden="true" /> Change photo</button>
            {value("avatar") && <button type="button" onClick={() => update("avatar", null)}>Remove photo</button>}
          </div>
          <input hidden ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Profile photo file" onChange={choosePhoto} />
        </div>
      </div>}
      <div className="acct-fields">{["name", "email", "phone", ...workFields[role]].map(field)}</div>
    </fieldset>
    <div className="acct-footer" data-dirty={dirty}>
      <span role={feedback?.error ? "alert" : "status"}>{feedback?.text || (dirty ? (Object.keys(changes).length === 1 ? "1 unsaved change" : Object.keys(changes).length + " unsaved changes") : "")}</span>
      <button className="ad-secondary" type="button" disabled={!dirty || busy} onClick={() => { setChanges({}); setFeedback(null); }}>Discard changes</button>
      <button className="wasla-primary" type="submit" disabled={!dirty || busy}><Check size={16} aria-hidden="true" />{busy ? "Please wait…" : "Save changes"}</button>
    </div>
  </form>
    {(blocker.state === "blocked" || pendingAction) && <Dialog title="Save your profile changes?" close={() => { if (!busy) keepEditing(); }}>
      <div className="ad-detail-body">
        <p>Your edits will be lost if you leave without saving.</p>
        <div className="acct-dialog-actions">
          <button type="button" className="wasla-primary" disabled={busy} onClick={() => {
            if (form.current.checkValidity()) save(true);
            else { keepEditing(); requestAnimationFrame(() => form.current?.reportValidity()); }
          }}>Save and leave</button>
          <button type="button" className="ad-secondary" disabled={busy} onClick={() => setChanges({})}>Discard and leave</button>
          <button type="button" className="ad-secondary" disabled={busy} onClick={keepEditing}>Keep editing</button>
        </div>
      </div>
    </Dialog>}
  </>;
}

function AccountSettings({ model, base, search }) {
  const [feedback, setFeedback] = useState("");
  const theme = useSyncExternalStore(subscribeTheme, getTheme, getTheme);
  function change(home, message) {
    try { model.setHomeActivity(home); setFeedback(message); }
    catch { setFeedback("Your browser could not save this preference."); }
  }
  function changeTheme(dark, control) {
    const next = setTheme(dark ? "dark" : "light", themeOrigin(control));
    setFeedback(next === "dark" ? "Dark mode enabled across WASLA." : "Light mode enabled across WASLA.");
  }
  function restoreDefaults() {
    setTheme("light");
    change(true, "Default preferences restored.");
  }
  return <div className="acct-sheet acct-settings">
    <section><h2>Workspace preferences</h2>
      <label className="acct-toggle">
        <span>
          <strong className="acct-toggle-title"><Moon size={15} aria-hidden="true" /> Dark mode</strong>
          <small>Switch every WASLA page and portal to a dark charcoal palette.</small>
        </span>
        <input type="checkbox" checked={theme === "dark"} onChange={e => changeTheme(e.target.checked, e.currentTarget)} />
      </label>
      <label className="acct-toggle"><span><strong>{model.role === "Administrator" ? "Overview briefing" : "Overview activity"}</strong><small>Show this section on your overview in this tab.</small></span>
        <input type="checkbox" checked={model.showHomeActivity} onChange={e => change(e.target.checked, "Preference saved.")} />
      </label>
      <button type="button" className="ad-secondary" disabled={model.showHomeActivity && theme === "light"} onClick={restoreDefaults}><RotateCcw size={15} aria-hidden="true" /> Restore default</button>
      <span className="acct-status" role="status">{feedback}</span>
    </section>
    <section><KeyRound size={22} aria-hidden="true" /><h2>Password &amp; security</h2>
      <p>Update your password directly by confirming your current password.</p>
      <Link className="ad-secondary" to={base + "/reset-password" + search}>Reset password <ArrowRight size={15} aria-hidden="true" /></Link>
    </section>
  </div>;
}

function PasswordResetForm({ model, base, search }) {
  const auth = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [show, setShow] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, []);

  function toggle(key) {
    setShow((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!currentPassword) {
      setFeedback({ error: true, text: "Enter your current password." });
      return;
    }
    if (newPassword.length < limits.UpasswordMin || newPassword.length > limits.UpasswordMax) {
      setFeedback({ error: true, text: `Password must be between ${limits.UpasswordMin} and ${limits.UpasswordMax} characters.` });
      return;
    }
    if (!/\p{L}/u.test(newPassword) || !/\p{Nd}/u.test(newPassword)) {
      setFeedback({ error: true, text: "Password must include at least one letter and one number." });
      return;
    }
    if (newPassword === currentPassword) {
      setFeedback({ error: true, text: "New password must be different from your current password." });
      return;
    }
    if (confirmPassword !== newPassword) {
      setFeedback({ error: true, text: "Passwords do not match." });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await auth.changeMyPassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback({
        text: res?.isPreview || model.isPreview
          ? "Password validated in preview mode (no database connected)."
          : "Password updated successfully.",
      });
    } catch (error) {
      setFeedback({ error: true, text: error?.message || "Could not update your password." });
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = Boolean(currentPassword && newPassword && confirmPassword) && !busy;

  return <form className="acct-sheet acct-password-form" onSubmit={submit} noValidate>
    <fieldset disabled={busy}>
      <legend>Reset password</legend>
      <p className="acct-password-hint">Enter your current password, then choose a new password (10–128 characters with at least one letter and one number).</p>
      <div className="acct-password-fields">
        <div className="acct-field">
          <label htmlFor="acct-currentPassword">Current password</label>
          <span className="acct-pw-shell">
            <input
              id="acct-currentPassword"
              name="currentPassword"
              type={show.current ? "text" : "password"}
              autoComplete="current-password"
              maxLength={1024}
              value={currentPassword}
              onChange={(e) => { setCurrentPassword(e.target.value); setFeedback(null); }}
              required
            />
            <button type="button" className="acct-pw-eye" aria-label={show.current ? "Hide current password" : "Show current password"} onClick={() => toggle("current")}>
              {show.current ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </span>
        </div>
        <div className="acct-field">
          <label htmlFor="acct-newPassword">New password</label>
          <span className="acct-pw-shell">
            <input
              id="acct-newPassword"
              name="newPassword"
              type={show.next ? "text" : "password"}
              autoComplete="new-password"
              maxLength={limits.UpasswordMax}
              value={newPassword}
              onChange={(e) => { setNewPassword(e.target.value); setFeedback(null); }}
              required
            />
            <button type="button" className="acct-pw-eye" aria-label={show.next ? "Hide new password" : "Show new password"} onClick={() => toggle("next")}>
              {show.next ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </span>
        </div>
        <div className="acct-field">
          <label htmlFor="acct-confirmPassword">Confirm new password</label>
          <span className="acct-pw-shell">
            <input
              id="acct-confirmPassword"
              name="confirmPassword"
              type={show.confirm ? "text" : "password"}
              autoComplete="new-password"
              maxLength={limits.UpasswordMax}
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setFeedback(null); }}
              required
            />
            <button type="button" className="acct-pw-eye" aria-label={show.confirm ? "Hide confirm new password" : "Show confirm new password"} onClick={() => toggle("confirm")}>
              {show.confirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
            </button>
          </span>
        </div>
      </div>
    </fieldset>
    <div className="acct-footer" data-dirty={canSubmit}>
      <span role={feedback?.error ? "alert" : "status"}>{feedback?.text || ""}</span>
      <Link className="ad-secondary" to={base + "/settings" + search}><ArrowLeft size={15} aria-hidden="true" /> Back to settings</Link>
      <button className="wasla-primary" type="submit" disabled={!canSubmit}><Check size={16} aria-hidden="true" />{busy ? "Updating…" : "Update password"}</button>
    </div>
  </form>;
}

export default function AccountPage({ section, model, data = {} }) {
  const { account, role } = model;
  const { search } = useLocation();
  const base = "/" + rolePaths[role];
  const facts = [
    ["Account reference", account.displayRef], ["Member since", account.createdAt && dateText(account.createdAt)],
    ["Job title", account.title],
    ["Monthly salary", account.salary != null && money(account.salary)],
    ["Supplier rating", role === "Supplier" && (account.rating == null ? "Not yet rated" : account.rating + " / 5")],
    ["Availability", role === "Worker" && ((account.accStatus ?? "Active") !== "Active" ? "Inactive" : account.availability ? "Available" : "Assigned")],
    ["Current task", role === "Worker" && (data.assignedTask?.name ?? "None")],
    ["Assigned on", account.assignmentDate && dateText(account.assignmentDate)],
    ["Main engineer projects", role === "Engineer" && (data.assignedProjects?.map(p => p.displayRef + " (" + p.status + ")").join(", ") || "None")],
  ].filter(([,v]) => v);
  return <div className="acct-page">
    <h1>{section === "settings" ? "Settings" : section === "reset-password" ? "Reset password" : "My profile"}</h1>
    <nav className="acct-tabs" aria-label="Account pages">
      <NavLink to={base + "/profile" + search}><UserRound size={16} aria-hidden="true" /> Profile</NavLink>
      <NavLink to={base + "/settings" + search}><Settings2 size={16} aria-hidden="true" /> Settings</NavLink>
    </nav>
    <div className="acct-grid">
      <aside className="acct-card" aria-label="Account summary">
        <div className="acct-identity"><span className="acct-photo">{portrait(account, account.avatar)}</span>
          <small>{role} workspace</small><h2>{account.name}</h2><span className="acct-badge"><BadgeCheck size={15} aria-hidden="true" />{account.accStatus}</span>
        </div>
        <dl>{facts.map(([label,v]) => <div key={label}><dt>{label}</dt><dd>{v}</dd></div>)}</dl>
      </aside>
      {section === "settings" ? (
        <AccountSettings model={model} base={base} search={search} />
      ) : section === "reset-password" ? (
        <PasswordResetForm model={model} base={base} search={search} />
      ) : (
        <ProfileEditor model={model} />
      )}
    </div>
  </div>;
}
