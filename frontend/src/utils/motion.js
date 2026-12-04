// Shared motion values for motion/react, kept in step with the CSS tokens in src/styles/motion.css.

export const EASE_OUT = [0.22, 1, 0.36, 1];
export const EASE_IN = [0.4, 0, 1, 1];

// Seconds, matching --dur-* in motion.css.
export const DURATION = {
  press: 0.09,
  fast: 0.15,
  base: 0.2,
  slow: 0.26,
  page: 0.3,
  emphasis: 0.65,
};

export const STAGGER = 0.04;
export const MAX_STAGGER_ITEMS = 6;

/** Entrance tween: ease-out, so the motion lands softly. */
export function enter(duration = DURATION.base, delay = 0) {
  return delay ? { duration, delay, ease: EASE_OUT } : { duration, ease: EASE_OUT };
}

/** Exit tween: quicker and ease-in, so leaving content gets out of the way. */
export function leave(duration = DURATION.fast) {
  return { duration, ease: EASE_IN };
}

/** Delay for the nth item of a list; stops growing after a few items so long lists never lag. */
export function staggerDelay(index, step = STAGGER) {
  return Math.min(Math.max(index, 0), MAX_STAGGER_ITEMS) * step;
}

/** Used when the user prefers reduced motion. */
export const INSTANT = { duration: 0 };

/** Lights the edge of a section the person just jumped to (see `[data-landed]` in revivalMotion.css). */
export function markLanding(element) {
  if (!element) return;
  element.removeAttribute("data-landed");
  void element.offsetWidth; // restart the animation when landing on the same section twice
  element.setAttribute("data-landed", "");
  window.setTimeout(() => element.removeAttribute("data-landed"), 1900);
}
