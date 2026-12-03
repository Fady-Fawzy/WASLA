import { AnimatePresence, motion } from "motion/react";
import { EASE_OUT } from "../../utils/motion";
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
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={visible ? "visible" : "hidden"}
          className="password-toggle-wrap"
          initial={{ opacity: 0, scale: 0.72, rotate: -18 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.72, rotate: 18 }}
          transition={{ duration: 0.14, ease: EASE_OUT }}
        >
          <Icon size={18} className="password-toggle-icon" aria-hidden="true" />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
