const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// The knuckle boom clears the truck cab before slewing across to the pallet.
export function sampleUnloading(t, bedX, bedY, palletX, palletY) {
  if (t <= 0 || t >= 1) return { x: 3, y: 125, carrying: false };
  const reach = cinematicEase(t / 0.18);
  if (t < 0.18) return { x: 3 + (bedX - 3) * reach, y: 125 + (bedY - 125) * reach, carrying: false };
  if (t < 0.78) {
    const lift = cinematicEase((t - 0.18) / 0.15);
    const swing = cinematicEase((t - 0.3) / 0.34);
    const lower = cinematicEase((t - 0.62) / 0.16);
    return { x: bedX + (palletX - bedX) * swing, y: bedY + (119 - bedY) * lift + (palletY - 119) * lower, carrying: true };
  }
  const back = cinematicEase((t - 0.78) / 0.22);
  return { x: palletX + (3 - palletX) * back, y: palletY + (125 - palletY) * back - 10 * Math.sin(Math.PI * back), carrying: false };
}

// Zero velocity and acceleration at each end, so a lift can settle before the next shot.
export function cinematicEase(value) {
  const t = clamp(value, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function getPointerTarget(clientX, rect, min, max) {
  const progress = rect.width > 0 ? clamp((clientX - rect.left) / rect.width, 0, 1) : 0.5;
  return min + (max - min) * progress;
}

export function advanceDampedMotion({ position, velocity }, target, seconds) {
  const duration = clamp(seconds, 0, 0.1);
  const steps = Math.max(1, Math.ceil(duration * 120));
  const dt = duration / steps;
  for (let i = 0; i < steps; i += 1) {
    velocity += (64 * (target - position) - 16 * velocity) * dt;
    position += velocity * dt;
  }
  return { position, velocity };
}

// Never restart partway through a tween: its origin must be the rig's actual pose.
export function getAutoResumeState(sim) {
  return {
    manual: false,
    autoStage: sim.floors >= 4 ? "parkCrane" : sim.carryingBeam && sim.steelStock > 0 ? "hoistAndGlide" : "moveToStaging",
    autoT: 0,
    stageStartX: sim.trolleyX,
    stageStartCable: sim.cableLen,
  };
}

export function getCycleOpacity(stage, progress) {
  if (stage === "celebrate") return 1 - cinematicEase((progress - 0.72) / 0.28);
  if (stage === "revealSite") return cinematicEase(progress);
  return 1;
}
