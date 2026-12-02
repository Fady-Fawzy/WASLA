import { Eye, EyeOff } from "lucide-react";

export default function PasswordToggle({ visible, onToggle, disabled, label = "password" }) {
  const Icon = visible ? EyeOff : Eye;

  return (
    <button
      type="button"
      className="password-toggle"
      aria-label={visible ? `Hide ${label}` : `Show ${label}`}
      aria-pressed={visible}
      onClick={onToggle}
      disabled={disabled}
    >
      <Icon size={18} className="password-toggle-icon" aria-hidden="true" />
    </button>
  );
}
