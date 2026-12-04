// Drives the brief "shake" animation auth forms play on invalid submit.
import { useCallback, useEffect, useRef, useState } from "react";

const SHAKE_MS = 360;

export function useShake() {
  const [shaking, setShaking] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const triggerShake = useCallback(() => {
    window.clearTimeout(timerRef.current);
    setShaking(false);
    // Wait a frame so a repeat shake restarts the CSS animation instead of being ignored.
    requestAnimationFrame(() => {
      setShaking(true);
      timerRef.current = window.setTimeout(() => setShaking(false), SHAKE_MS);
    });
  }, []);

  return [shaking, triggerShake];
}
