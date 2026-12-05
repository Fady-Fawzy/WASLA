// Interactive WASLA architectural skyline diorama:
// - Silky 60fps requestAnimationFrame physics & continuous choreography (zero React per-frame jank)
// - Autonomous construction crew: tower crane with damped-spring pendulum, animated site workers,
//   external construction hoist lift, Supplier delivery truck with rolling wheels, ambient city van
// - Day/Night sky toggle (Sun/Moon): drifting birds by day, stars + shooting star + moving crane
//   night-shift floodlights in Dark mode
// - Pointer-led rig, quiet architectural detail and a persistent completed handover
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribeTheme, themeOrigin } from "../../utils/theme";
import { advanceDampedMotion, cinematicEase, getAutoResumeState, getCycleOpacity, getPointerTarget, sampleUnloading } from "./constructionMotion";

const TROLLEY_MIN = 486;
const TROLLEY_MAX = 614;
const SITE_MIN = 478;
const SITE_MAX = 582;
const SITE_DROP_X = 528;
const STAGING_X = 605;
const TRUCK_HUB_X = 748;
const TRUCK_PALLET_X = 650;
const MAX_FLOORS = 4;
const MAX_STOCK = 3;
const JIB_Y = 32;
const TROLLEY_BOTTOM_Y = JIB_Y + 4; // 36
const HOOK_OFFSET = 16;
const PODIUM_TOP_Y = 124;
const FLOOR_HEIGHT = 15;
const REST_CABLE = 7;
const CAR_STOPS = [110, 274, 386, 210];

const SITE_ROLES = [
  {
    id: "Client",
    label: "Client",
    summary: "Project requests & quotations",
    demoEmail: "projects@northline.example",
    signupType: "Client",
  },
  {
    id: "Administrator",
    label: "Admin",
    summary: "Approvals, procurement & finance",
    demoEmail: "nour.hassan@wasla.example",
    signupType: null,
  },
  {
    id: "Applicant",
    label: "Field crew",
    summary: "Engineers & workers on site",
    demoEmail: "omar.sami@wasla.example",
    signupType: "Applicant",
  },
  {
    id: "Supplier",
    label: "Supplier",
    summary: "Material requests & steel dispatch",
    demoEmail: "sales@atlas.example",
    signupType: "Supplier",
  },
];

const NIGHT_STARS = [
  [124, 16, 1.1, "0s"],
  [212, 24, 1.4, "0.9s"],
  [318, 14, 1.0, "1.8s"],
  [428, 22, 1.3, "0.4s"],
  [544, 13, 1.0, "2.2s"],
  [734, 16, 1.3, "1.2s"],
  [842, 26, 1.1, "2.7s"],
  [688, 11, 0.95, "1.6s"],
  [168, 32, 0.9, "3.1s"],
];

const HANDOVER_SPARKLES = [
  { x: 492, y: -12, delay: "0s" },
  { x: 512, y: -22, delay: "0.22s" },
  { x: 544, y: -24, delay: "0.42s" },
  { x: 562, y: -14, delay: "0.14s" },
  { x: 527, y: -28, delay: "0.32s" },
];

// Static architectural detail stays outside the simulation and shares its day/night palette.
function SiteEnvironment() {
  return (
    <g className="sky-environment" aria-hidden="true">
      <path className="sky-pavement" d="M20 159h860l14 11H8Z" />
      <path className="sky-road-markings" d="M38 172h824" />
      {[104, 274, 527, 773].map((x) => <ellipse key={x} className="sky-contact-shadow" cx={x} cy="158" rx="58" ry="3.5" />)}
      <path className="sky-depth-face" d="M150 92l12 7v59h-12ZM322 54l12 8v96h-12ZM826 116l12 6v36h-12Z" />
      <g className="sky-rooftop-detail">
        <rect x="94" y="70" width="17" height="12" rx="2" />
        <path d="M91 82h23M96 70v-4h13v4M100 82v9m7-9v9M254 42V28m-5 5h10m-8-4h6" />
        <path className="sky-solar-panel" d="M119 85l4-8h17l-3 8Zm7-8-3 8m10-8-3 8m-9-4h17" />
      </g>
      <g className="sky-facade-lines">
        <path d="M72 111h72m-72 18h72m-72 18h72M240 69h70m-70 20h70m-70 20h70m-70 20h70m-70 20h70M251 55v103m32-103v103M725 136h96" />
      </g>
      <g className="sky-site-fence">
        <path d="M440 158v-16h26m122 0h36v16M440 148h26m122 0h36" />
        {[442, 450, 458, 592, 600, 608, 616].map((x) => <path key={x} d={`M${x} 143l5 5`} />)}
      </g>
      {[22, 177, 348, 852, 875].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i % 2 ? 153 : 155})`}>
          <ellipse className="sky-contact-shadow" cx="0" cy="3" rx="10" ry="2" />
          <path className="sky-tree-trunk" d="M0 1v-18m0 8-4-4m4 7 4-5" />
          <path className="sky-tree-crown" d="M-7-10q-5-5 0-9-1-8 6-9 6-1 8 6 7 3 3 10-1 7-9 5Z" />
          <rect className="sky-planter" x="-6" y="-1" width="12" height="4" rx="1" />
        </g>
      ))}
      <g className="sky-site-cones">
        {[428, 633, 698].map((x) => <path key={x} d={`M${x} 157l3-8 3 8Zm-2 1h10m-7-4h4`} />)}
      </g>
      <g className="sky-material-rack">
        <path d="M840 156v-17h24v17m-24-12h24m-24 6h24M843 140h18m-18 6h18m-18 6h18" />
      </g>
    </g>
  );
}

function SiteWorker({ bodyRef, clipboard = false }) {
  return (
    <g transform="scale(1.18)">
      <g ref={bodyRef} className="sky-worker-figure">
        <line className="sky-worker-legs sky-worker-leg-front" x1="-1" y1="-4" x2="-1.8" y2="0" />
        <line className="sky-worker-legs sky-worker-leg-back" x1="1" y1="-4" x2="1.8" y2="0" />
        <line className="sky-worker-arms sky-worker-arm-back" x1="1.8" y1="-7" x2="3.2" y2="-3.4" />
        <rect className="sky-worker-vest" x="-2.4" y="-8.5" width="4.8" height="5" rx="1.1" />
        <path className="sky-worker-reflector" d="M-1.3-8v3.8m2.6-3.8v3.8M-2.2-5.2h4.4" />
        <line className="sky-worker-arms sky-worker-arm-front" x1="-1.8" y1="-7" x2="-3.1" y2="-3.5" />
        {clipboard && <path className="sky-worker-clipboard" d="M-4.2-5.4h2.5v3.6h-2.5Z" />}
        <circle className="sky-worker-head" cx="0" cy="-10" r="1.6" />
        <path className="sky-worker-helmet" d="M-2.2-10.3a2.2 2.2 0 0 1 4.4 0Zm-.6.5h5.6" />
      </g>
    </g>
  );
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutSine(t) {
  return cinematicEase(t);
}

function easeInOutCubic(t) {
  return cinematicEase(t);
}

function getPickupCable(stockCount) {
  const beamIdx = Math.max(0, stockCount - 1);
  const topBeamY = 152 - beamIdx * 4.4;
  return topBeamY - TROLLEY_BOTTOM_Y - HOOK_OFFSET;
}

function getDropCable(floorCount) {
  const nextDeckY = PODIUM_TOP_Y - (floorCount + 1) * FLOOR_HEIGHT;
  return nextDeckY - TROLLEY_BOTTOM_Y - HOOK_OFFSET;
}

function AnimatedConstruction({
  mode = "sign-in",
  isDevPreview = false,
  selectedAccountType = "",
  formProgress = 0,
  onSelectAccountType,
  onFillDemoEmail,
}) {
  const idPrefix = useId();
  const sunGlowId = `${idPrefix}-sun-glow`;
  const groundFadeId = `${idPrefix}-ground-fade`;
  const glassGradId = `${idPrefix}-glass-grad`;
  const beaconGlowId = `${idPrefix}-beacon-glow`;
  const floodGradId = `${idPrefix}-flood-grad`;
  const poleFloodId = `${idPrefix}-pole-flood`;

  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "light");
  const isDark = theme === "dark";
  // The new theme comes out of (or goes back into) the sun / moon that was pressed.
  const switchThemeFrom = (el) => setTheme(isDark ? "light" : "dark", themeOrigin(el));

  // Direct SVG refs updated at 60fps inside requestAnimationFrame (zero React re-render overhead)
  const svgRef = useRef(null);
  const sceneRef = useRef(null);
  const resumeLoopRef = useRef(() => {});
  const siteRef = useRef(null);
  const craneFrameRef = useRef(null);
  const distantCameraRef = useRef(null);
  const skyCameraRef = useRef(null);
  const trolleyRef = useRef(null);
  const pendulumRef = useRef(null);
  const cableRef = useRef(null);
  const hookRef = useRef(null);
  const truckTrackRef = useRef(null);
  const loaderArmRef = useRef(null);
  const loaderJointRef = useRef(null);
  const loaderHookRef = useRef(null);
  const loaderLoadRef = useRef(null);
  const bedBeamsRef = useRef([]);
  const truckWheelFrontRef = useRef(null);
  const truckWheelRearRef = useRef(null);
  const dropGuideRef = useRef(null);
  const hoistCageRef = useRef(null);
  const roofWorkerRef = useRef(null);
  const groundWorkerRef = useRef(null);
  const roofWorkerBodyRef = useRef(null);
  const groundWorkerBodyRef = useRef(null);
  const hoistWheelRef = useRef(null);
  const workLightRef = useRef(null);
  const cityCarRef = useRef(null);
  const cityCarDirRef = useRef(null);
  const birdFlockRef = useRef(null);
  const shootingStarRef = useRef(null);

  // Discrete React UI states (only updated on real milestones)
  const [manual, setManual] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [carryingBeam, setCarryingBeam] = useState(false);
  const [paused, setPaused] = useState(false);
  const [floors, setFloors] = useState(1);
  const [steelStock, setSteelStock] = useState(1);
  const [truckPhase, setTruckPhase] = useState("idle"); // "idle" | "arriving" | "unloading" | "returning"
  const [sparkPos, setSparkPos] = useState({ key: 0, x: SITE_DROP_X, y: PODIUM_TOP_Y - FLOOR_HEIGHT });
  const [cabPingKey, setCabPingKey] = useState(0);
  const [activeRoleId, setActiveRoleId] = useState(null);
  const [hint, setHint] = useState("");
  const [autoNote, setAutoNote] = useState("Loading steel…");

  // Continuous 60fps simulation engine state
  const simRef = useRef({
    manual: false,
    dragging: false,
    gesture: null,
    suppressClick: false,
    pointerInside: false,
    focusInside: false,
    paused: false,
    resumePending: false,
    followVelocity: 0,
    driftX: 0,
    driftY: 0,
    driftTargetX: 0,
    driftTargetY: 0,
    floors: 1,
    steelStock: 1,
    carryingBeam: false,
    elapsed: 0,

    // Crane rig continuous values
    trolleyX: STAGING_X,
    prevTrolleyX: STAGING_X,
    velX: 0,
    sway: 0,
    swayVel: 0,
    cableLen: REST_CABLE,

    // Autonomous choreography state machine
    autoStage: "introWait",
    autoT: 0,
    stageStartX: STAGING_X,
    stageStartCable: REST_CABLE,
    stageTargetCable: REST_CABLE,

    // Manual action state machine
    manualTargetX: SITE_DROP_X,
    manualAction: "idle",
    manualT: 0,
    manualStartCable: REST_CABLE,
    manualTargetCable: REST_CABLE,
    manualCanPlace: false,

    // Independent Supplier delivery truck continuous state machine
    truckStage: "idle",
    truckT: 0,
    truckX: TRUCK_HUB_X,
    truckOpacity: 0,
    deliveryCount: 0,
    unloaded: 0,
    dropLevel: 0,
    deposited: false,
    truckInteractive: false,

    // Living diorama ambient actors
    hoistY: 146,
    roofWorkerX: 506,
    roofWorkerY: PODIUM_TOP_Y - FLOOR_HEIGHT,
    groundWorkerX: 584,
    roofStride: 0,
    groundStride: 0,
    roofWalk: 0,
    groundWalk: 0,
    roofDirection: 1,
    groundDirection: 1,
    carStopIdx: 0,
    carFromX: CAR_STOPS[0],
    carToX: CAR_STOPS[1],
    carX: CAR_STOPS[0],
    carDir: 1,
    carPhase: "wait", // "wait" | "drive"
    carT: 0,
  });

  useEffect(() => {
    if (mode === "sign-up" && selectedAccountType) {
      setActiveRoleId(selectedAccountType);
    } else if (mode === "sign-in") {
      setActiveRoleId((prev) => (prev === selectedAccountType ? null : prev));
    }
  }, [mode, selectedAccountType]);

  function syncDomFromSim(sim) {
    if (skyCameraRef.current) {
      skyCameraRef.current.style.transform = `translate(${(sim.driftX * 0.7).toFixed(2)}px, ${(sim.driftY * 0.4).toFixed(2)}px)`;
    }
    if (distantCameraRef.current) {
      distantCameraRef.current.style.transform = `translateX(${sim.driftX.toFixed(2)}px)`;
    }
    if (siteRef.current) {
      siteRef.current.style.opacity = getCycleOpacity(sim.autoStage, sim.autoT).toFixed(3);
    }
    if (workLightRef.current) {
      const welding = !sim.manual && sim.autoStage === "lowerPlace" && sim.autoT > 0.7;
      workLightRef.current.style.opacity = welding ? (0.35 + Math.sin(sim.elapsed * 26) ** 2 * 0.45).toFixed(2) : "0";
    }
    if (trolleyRef.current) {
      trolleyRef.current.style.transform = `translateX(${sim.trolleyX.toFixed(2)}px)`;
    }
    if (pendulumRef.current) {
      pendulumRef.current.style.transform = `rotate(${sim.sway.toFixed(2)}deg)`;
    }
    if (cableRef.current) {
      cableRef.current.style.transform = `scaleY(${sim.cableLen.toFixed(2)})`;
    }
    if (hookRef.current) {
      hookRef.current.style.transform = `translateY(${sim.cableLen.toFixed(2)}px)`;
    }
    if (truckTrackRef.current) {
      truckTrackRef.current.style.transform = `translateX(${sim.truckX.toFixed(2)}px)`;
      truckTrackRef.current.style.opacity = sim.truckOpacity.toFixed(3);
    }
    if (sim.truckOpacity > 0) {
      const remaining = sim.deliveryCount - sim.unloaded;
      const unloading = sim.truckStage === "unloading";
      const load = sampleUnloading(unloading ? sim.truckT : 0, 9, 144 - (remaining - 1) * 4, STAGING_X - TRUCK_PALLET_X, 152 - sim.dropLevel * 4.4);
      const jointX = -8 + load.x * 0.35;
      const jointY = Math.min(117, load.y - 18);
      loaderArmRef.current?.setAttribute("d", `M-3 145 L${jointX} ${jointY} L${load.x} ${load.y - 8}`);
      loaderJointRef.current?.setAttribute("transform", `translate(${jointX} ${jointY})`);
      loaderHookRef.current?.setAttribute("transform", `translate(${load.x} ${load.y})`);
      if (loaderLoadRef.current) loaderLoadRef.current.style.opacity = load.carrying ? "1" : "0";
      const onboard = remaining - Number(unloading && (load.carrying || sim.deposited));
      bedBeamsRef.current.forEach((beam, level) => {
        if (beam) beam.style.visibility = level < onboard ? "visible" : "hidden";
      });
    }
    const wheelDeg = ((sim.truckX - TRUCK_PALLET_X) * 21).toFixed(1);
    if (truckWheelFrontRef.current) {
      truckWheelFrontRef.current.style.transform = `rotate(${wheelDeg}deg)`;
    }
    if (truckWheelRearRef.current) {
      truckWheelRearRef.current.style.transform = `rotate(${wheelDeg}deg)`;
    }
    if (hoistCageRef.current) {
      hoistCageRef.current.style.transform = `translateY(${sim.hoistY.toFixed(2)}px)`;
    }
    if (hoistWheelRef.current) hoistWheelRef.current.style.transform = `rotate(${(sim.hoistY * 6).toFixed(1)}deg)`;
    for (const [ref, stride, walk, direction] of [
      [roofWorkerBodyRef, sim.roofStride, sim.roofWalk, sim.roofDirection],
      [groundWorkerBodyRef, sim.groundStride, sim.groundWalk, sim.groundDirection],
    ]) {
      if (!ref.current) continue;
      ref.current.style.setProperty("--worker-step", `${(Math.sin(stride) * walk * 26).toFixed(2)}deg`);
      ref.current.style.transform = `scaleX(${direction})`;
    }
    if (roofWorkerRef.current) {
      const bob = Math.abs(Math.sin(sim.roofStride)) * sim.roofWalk * -0.45;
      roofWorkerRef.current.style.transform = `translate(${sim.roofWorkerX.toFixed(2)}px, ${(sim.roofWorkerY + bob).toFixed(2)}px)`;
    }
    if (groundWorkerRef.current) {
      const bob = Math.abs(Math.sin(sim.groundStride)) * sim.groundWalk * -0.4;
      groundWorkerRef.current.style.transform = `translate(${sim.groundWorkerX.toFixed(2)}px, ${(158 + bob).toFixed(2)}px)`;
    }
    if (cityCarRef.current) {
      cityCarRef.current.style.transform = `translateX(${sim.carX.toFixed(2)}px)`;
    }
    if (cityCarDirRef.current) {
      cityCarDirRef.current.style.transform = `scaleX(${sim.carDir})`;
    }
    if (birdFlockRef.current) {
      const cycle = (sim.elapsed * 14) % 980;
      const bx = -40 + cycle;
      const by = Math.sin(sim.elapsed * 1.3) * 3.2;
      birdFlockRef.current.style.transform = `translate(${bx.toFixed(2)}px, ${by.toFixed(2)}px)`;
    }
    if (shootingStarRef.current) {
      // Appears briefly for 0.85s every 10.5s in Dark mode
      const period = 10.5;
      const local = sim.elapsed % period;
      if (local < 0.85) {
        const u = easeInOutCubic(local / 0.85);
        const sx = lerp(810, 690, u);
        const sy = lerp(10, 42, u);
        const op = Math.sin(Math.PI * u) * 0.85;
        shootingStarRef.current.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
        shootingStarRef.current.style.opacity = op.toFixed(3);
      } else {
        shootingStarRef.current.style.opacity = "0";
      }
    }
    if (dropGuideRef.current) {
      const showGuide =
        sim.manual &&
        sim.trolleyX >= SITE_MIN &&
        sim.trolleyX <= SITE_MAX &&
        sim.floors < MAX_FLOORS &&
        sim.steelStock > 0;
      dropGuideRef.current.style.opacity = showGuide ? "0.52" : "0";
      if (showGuide) {
        const roofY = PODIUM_TOP_Y - (sim.floors + 1) * FLOOR_HEIGHT;
        const topY = TROLLEY_BOTTOM_Y + sim.cableLen + HOOK_OFFSET + 2;
        dropGuideRef.current.setAttribute("x1", sim.trolleyX.toFixed(1));
        dropGuideRef.current.setAttribute("x2", sim.trolleyX.toFixed(1));
        dropGuideRef.current.setAttribute("y1", topY.toFixed(1));
        dropGuideRef.current.setAttribute("y2", String(roofY - 2));
      }
    }
  }

  function startTruckDelivery(interactive) {
    const sim = simRef.current;
    if (sim.truckStage !== "idle" || sim.steelStock >= MAX_STOCK) return;
    sim.truckStage = "arriving";
    sim.truckT = 0;
    sim.deliveryCount = MAX_STOCK - sim.steelStock;
    sim.unloaded = 0;
    sim.deposited = false;
    sim.truckInteractive = interactive;
    setTruckPhase("arriving");
    if (interactive) {
      setActiveRoleId("Supplier");
      setHint("Supplier truck delivering steel…");
    } else {
      setAutoNote("Truck delivering steel…");
    }
  }

  // Unified silky 60fps requestAnimationFrame engine for the entire living diorama
  useEffect(() => {
    const sim = simRef.current;
    syncDomFromSim(sim);

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    const onMotionChange = (event) => { reducedMotion = event.matches; };
    motionQuery.addEventListener("change", onMotionChange);

    let rafId = 0;
    let lastTs = performance.now();
    let running = false;
    let onScreen = true;

    // The loop runs only while the scene is visible and not paused; it stops itself otherwise, so a
    // paused or scrolled-away scene costs no frames at all. (Hidden tabs already get no frames.)
    const start = () => {
      if (running || sim.paused || !onScreen) return;
      running = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(step);
    };
    resumeLoopRef.current = start;

    const step = (now) => {
      if (sim.paused || !onScreen) {
        running = false;
        return;
      }
      const dt = Math.min(0.04, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!reducedMotion) {
        sim.elapsed += dt;
      }
      const cameraX = reducedMotion ? 0 : sim.driftTargetX + Math.sin(sim.elapsed * 0.12) * 1.8;
      const cameraY = reducedMotion ? 0 : sim.driftTargetY + Math.sin(sim.elapsed * 0.16) * 0.7;
      sim.driftX = lerp(sim.driftX, cameraX, 1 - Math.exp(-2.2 * dt));
      sim.driftY = lerp(sim.driftY, cameraY, 1 - Math.exp(-2.2 * dt));

      // 1. Update Supplier delivery truck smoothly in BOTH Auto & Manual modes
      if (sim.truckStage === "arriving") {
        const duration = reducedMotion ? 0.12 : 3.4;
        sim.truckT += dt / duration;
        const u = easeInOutCubic(sim.truckT);
        sim.truckX = lerp(TRUCK_HUB_X, TRUCK_PALLET_X, u);
        sim.truckOpacity = clamp((TRUCK_HUB_X - sim.truckX) / 22, 0, 1);
        if (sim.truckT >= 1) {
          sim.truckStage = "unloading";
          sim.dropLevel = Math.max(0, sim.steelStock - Number(sim.carryingBeam));
          sim.truckT = 0;
          sim.truckX = TRUCK_PALLET_X;
          sim.truckOpacity = 1;
          setTruckPhase("unloading");
        }
      } else if (sim.truckStage === "unloading") {
        const duration = reducedMotion ? 0.12 : 2.6;
        sim.truckT += dt / duration;
        if (!sim.deposited && sim.truckT >= 0.78) {
          sim.deposited = true;
          sim.steelStock = Math.min(MAX_STOCK, sim.steelStock + 1);
          setSteelStock(sim.steelStock);
        }
        if (sim.truckT >= 1) {
          sim.unloaded += 1;
          sim.truckT = 0;
          sim.deposited = false;
          sim.dropLevel = Math.max(0, sim.steelStock - Number(sim.carryingBeam));
          if (sim.unloaded >= sim.deliveryCount) {
            if (sim.truckInteractive) setHint("Steel delivery complete");
            else setAutoNote("Steel delivery complete");
            sim.truckStage = "returning";
            setTruckPhase("returning");
          }
        }
      } else if (sim.truckStage === "returning") {
        const duration = reducedMotion ? 0.12 : 3.0;
        sim.truckT += dt / duration;
        const u = easeInOutCubic(sim.truckT);
        sim.truckX = lerp(TRUCK_PALLET_X, TRUCK_HUB_X, u);
        sim.truckOpacity = clamp((TRUCK_HUB_X - sim.truckX) / 22, 0, 1);
        if (sim.truckT >= 1) {
          sim.truckStage = "idle";
          sim.truckT = 0;
          sim.truckX = TRUCK_HUB_X;
          sim.truckOpacity = 0;
          setTruckPhase("idle");
        }
      }

      // 2. Update Crane rig (Autonomous fluid choreography OR Manual silky control)
      if (!sim.manual && !reducedMotion) {
        if (sim.autoStage === "introWait") {
          sim.autoT += dt / 1.2;
          if (sim.autoT >= 1) {
            if (sim.floors >= MAX_FLOORS) {
              Object.assign(sim, getAutoResumeState(sim));
              setAutoNote("4/4 floors · handover!");
            } else if (sim.steelStock <= 0) {
              sim.autoStage = "waitTruck";
              sim.autoT = 0;
              startTruckDelivery(false);
            } else if (Math.abs(sim.trolleyX - STAGING_X) > 2) {
              sim.autoStage = "moveToStaging";
              sim.autoT = 0;
              sim.stageStartX = sim.trolleyX;
              sim.stageStartCable = sim.cableLen;
              setAutoNote("Returning to pallet…");
            } else {
              sim.autoStage = "dipPickup";
              sim.autoT = 0;
              sim.stageStartCable = sim.cableLen;
              sim.stageTargetCable = getPickupCable(sim.steelStock);
              setAutoNote("Loading steel beam…");
            }
          }
        } else if (sim.autoStage === "moveToStaging") {
          sim.autoT += dt / 2.4;
          const u = easeInOutSine(sim.autoT);
          sim.trolleyX = lerp(sim.stageStartX, STAGING_X, u);
          sim.cableLen = lerp(sim.stageStartCable, REST_CABLE, easeInOutSine(Math.min(1, sim.autoT * 1.4)));
          if (sim.autoT >= 1) {
            sim.trolleyX = STAGING_X;
            sim.cableLen = REST_CABLE;
            sim.autoT = 0;
            if (sim.floors >= MAX_FLOORS) {
              Object.assign(sim, getAutoResumeState(sim));
              setAutoNote("4/4 floors · handover!");
            } else if (sim.steelStock <= 0) {
              sim.autoStage = "waitTruck";
              if (sim.truckStage === "idle") startTruckDelivery(false);
            } else {
              sim.autoStage = "dipPickup";
              sim.stageStartCable = REST_CABLE;
              sim.stageTargetCable = getPickupCable(sim.steelStock);
              setAutoNote("Loading steel beam…");
            }
          }
        } else if (sim.autoStage === "waitTruck") {
          sim.trolleyX = lerp(sim.trolleyX, STAGING_X, 1 - Math.exp(-6 * dt));
          sim.cableLen = lerp(sim.cableLen, REST_CABLE, 1 - Math.exp(-8 * dt));
          if (sim.steelStock > 0 && sim.truckStage !== "unloading") {
            sim.autoStage = "dipPickup";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
            sim.stageTargetCable = getPickupCable(sim.steelStock);
            setAutoNote("Loading steel beam…");
          } else if (sim.truckStage === "idle") {
            startTruckDelivery(false);
          }
        } else if (sim.autoStage === "dipPickup") {
          sim.autoT += dt / 1.8;
          sim.cableLen = lerp(sim.stageStartCable, sim.stageTargetCable, easeInOutSine(sim.autoT));
          if (sim.autoT >= 1) {
            sim.cableLen = sim.stageTargetCable;
            sim.carryingBeam = true;
            setCarryingBeam(true);
            sim.autoStage = "hoistAndGlide";
            sim.autoT = 0;
            sim.stageStartX = sim.trolleyX;
            sim.stageStartCable = sim.cableLen;
            setAutoNote(`Hoisting Floor ${sim.floors + 1}/${MAX_FLOORS}…`);
          }
        } else if (sim.autoStage === "hoistAndGlide") {
          sim.autoT += dt / 3.6;
          const hoistU = easeInOutCubic(sim.autoT / 0.46);
          const glideU = easeInOutSine((sim.autoT - 0.26) / 0.74);
          sim.cableLen = lerp(sim.stageStartCable, REST_CABLE, hoistU);
          sim.trolleyX = lerp(sim.stageStartX, SITE_DROP_X, glideU);
          if (sim.autoT >= 1) {
            sim.trolleyX = SITE_DROP_X;
            sim.cableLen = REST_CABLE;
            sim.autoStage = "lowerPlace";
            sim.autoT = 0;
            sim.stageStartCable = REST_CABLE;
            sim.stageTargetCable = getDropCable(sim.floors);
            setAutoNote(`Placing Floor ${sim.floors + 1}/${MAX_FLOORS}…`);
          }
        } else if (sim.autoStage === "lowerPlace") {
          sim.autoT += dt / 1.8;
          sim.cableLen = lerp(sim.stageStartCable, sim.stageTargetCable, easeInOutSine(sim.autoT));
          if (sim.autoT >= 1) {
            const nextFloors = Math.min(MAX_FLOORS, sim.floors + 1);
            const nextStock = Math.max(0, sim.steelStock - 1);
            sim.floors = nextFloors;
            sim.steelStock = nextStock;
            sim.carryingBeam = false;
            setFloors(nextFloors);
            setSteelStock(nextStock);
            setCarryingBeam(false);
            const roofY = PODIUM_TOP_Y - nextFloors * FLOOR_HEIGHT;
            setSparkPos((prev) => ({ key: prev.key + 1, x: SITE_DROP_X, y: roofY }));

            if (nextFloors < MAX_FLOORS && nextStock === 0 && sim.truckStage === "idle") {
              startTruckDelivery(false);
            } else if (nextFloors >= MAX_FLOORS) {
              setAutoNote("4/4 floors · handover!");
            } else {
              setAutoNote(`Floor ${nextFloors}/${MAX_FLOORS} complete`);
            }

            sim.autoStage = "retractAfterPlace";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
          }
        } else if (sim.autoStage === "retractAfterPlace") {
          sim.autoT += dt / 1.5;
          sim.cableLen = lerp(sim.stageStartCable, REST_CABLE, easeInOutSine(sim.autoT));
          if (sim.autoT >= 1) {
            sim.cableLen = REST_CABLE;
            sim.autoStage = "moveToStaging";
            sim.autoT = 0;
            sim.stageStartX = sim.trolleyX;
            sim.stageStartCable = REST_CABLE;
            if (sim.floors < MAX_FLOORS && sim.steelStock > 0) {
              setAutoNote("Returning to pallet…");
            }
          }
        } else if (sim.autoStage === "parkCrane") {
          sim.autoT += dt / 3.4;
          sim.cableLen = lerp(sim.stageStartCable, 15, cinematicEase(sim.autoT / 0.6));
          sim.trolleyX = lerp(sim.stageStartX, STAGING_X, cinematicEase((sim.autoT - 0.18) / 0.82));
          if (sim.autoT >= 1) {
            sim.autoStage = "handover";
            sim.autoT = 0;
            sim.trolleyX = STAGING_X;
            sim.cableLen = 15;
            setAutoNote("Project complete · final inspection");
          }
        } else if (sim.autoStage === "celebrate") {
          sim.autoT += dt / 7;
          if (sim.autoT >= 1) {
            sim.floors = 0;
            sim.steelStock = 1;
            sim.carryingBeam = false;
            setFloors(0);
            setSteelStock(1);
            setCarryingBeam(false);
            sim.autoStage = "revealSite";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
            sim.stageTargetCable = getPickupCable(1);
            setAutoNote("New tower · loading steel…");
          }
        } else if (sim.autoStage === "revealSite") {
          sim.autoT += dt / 1.6;
          if (sim.autoT >= 1) {
            sim.autoStage = "dipPickup";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
            sim.stageTargetCable = getPickupCable(sim.steelStock);
          }
        }
      } else if (sim.manual) {
        const follow = advanceDampedMotion({ position: sim.trolleyX, velocity: sim.followVelocity }, sim.manualTargetX, dt);
        sim.trolleyX = reducedMotion ? sim.manualTargetX : clamp(follow.position, TROLLEY_MIN, TROLLEY_MAX);
        sim.followVelocity = reducedMotion ? 0 : follow.velocity;
        if (Math.abs(sim.trolleyX - sim.manualTargetX) < 0.05) {
          sim.trolleyX = sim.manualTargetX;
        }

        if (sim.manualAction === "steering") {
          const overDeck = sim.trolleyX >= SITE_MIN && sim.trolleyX <= SITE_MAX;
          const deckCable = getDropCable(sim.floors);
          const cableTarget = overDeck ? Math.min(sim.manualTargetCable, deckCable) : sim.manualTargetCable;
          sim.cableLen = reducedMotion ? cableTarget : lerp(sim.cableLen, cableTarget, 1 - Math.exp(-15 * dt));
          if (sim.gesture?.canLand && overDeck && sim.carryingBeam && sim.cableLen >= deckCable - 0.7) {
            sim.manualCanPlace = true;
            sim.manualT = 1;
            sim.manualStartCable = sim.cableLen;
            sim.manualTargetCable = deckCable;
            sim.manualAction = "lowering";
          }
        } else if (sim.manualAction === "settling") {
          const deckCable = getDropCable(sim.floors);
          sim.cableLen = reducedMotion ? deckCable : lerp(sim.cableLen, deckCable, 1 - Math.exp(-15 * dt));
          if (Math.abs(sim.trolleyX - sim.manualTargetX) < 0.7 && Math.abs(sim.cableLen - deckCable) < 0.7) {
            sim.manualCanPlace = true;
            sim.manualT = 1;
            sim.manualStartCable = sim.cableLen;
            sim.manualTargetCable = deckCable;
            sim.manualAction = "lowering";
          }
        } else if (sim.manualAction === "aligning") {
          sim.cableLen = lerp(sim.cableLen, REST_CABLE, 1 - Math.exp(-5 * dt));
          if (Math.abs(sim.trolleyX - sim.manualTargetX) < 0.6 && Math.abs(sim.followVelocity) < 2) {
            sim.manualAction = "lowering";
            sim.manualT = 0;
            sim.manualStartCable = sim.cableLen;
          }
        } else if (sim.manualAction === "lowering") {
          const duration = reducedMotion ? 0.08 : 1.2;
          sim.manualT += dt / duration;
          sim.cableLen = lerp(sim.manualStartCable, sim.manualTargetCable, easeInOutSine(sim.manualT));
          if (sim.manualT >= 1) {
            if (sim.manualCanPlace) {
              const nextFloors = Math.min(MAX_FLOORS, sim.floors + 1);
              const nextStock = Math.max(0, sim.steelStock - 1);
              sim.floors = nextFloors;
              sim.steelStock = nextStock;
              sim.carryingBeam = false;
              setFloors(nextFloors);
              setSteelStock(nextStock);
              setCarryingBeam(false);
              const roofY = PODIUM_TOP_Y - nextFloors * FLOOR_HEIGHT;
              const sparkX = clamp(Math.round(sim.trolleyX), 488, 568);
              setSparkPos((prev) => ({ key: prev.key + 1, x: sparkX, y: roofY }));
              if (nextFloors >= MAX_FLOORS) {
                setHint("4/4 floors · ready for handover!");
              } else if (nextStock === 0) {
                startTruckDelivery(false);
                setHint("More steel is on its way");
              }
            } else {
              setHint("Slide crane left over site frame");
            }
            sim.manualAction = "retracting";
            sim.manualT = 0;
            sim.manualStartCable = sim.cableLen;
          }
        } else if (sim.manualAction === "retracting") {
          const duration = reducedMotion ? 0.08 : 1.0;
          sim.manualT += dt / duration;
          sim.cableLen = lerp(sim.manualStartCable, REST_CABLE, easeInOutSine(sim.manualT));
          if (sim.manualT >= 1) {
            sim.cableLen = REST_CABLE;
            sim.manualAction = "idle";

            if (sim.steelStock > 0 && sim.floors < MAX_FLOORS) {
              sim.carryingBeam = true;
              setCarryingBeam(true);
            }
          }
        } else {
          sim.cableLen = lerp(sim.cableLen, REST_CABLE, 1 - Math.exp(-9 * dt));
        }
      }

      if (sim.resumePending && sim.manualAction === "idle") resumeAutomatic();

      // 3. Organic damped-spring pendulum physics (sub-stepped for unconditional smoothness)
      const rawVelX = (sim.trolleyX - sim.prevTrolleyX) / dt;
      const accelX = (rawVelX - sim.velX) / dt;
      sim.prevTrolleyX = sim.trolleyX;
      sim.velX = rawVelX;

      if (reducedMotion) {
        sim.sway = 0;
        sim.swayVel = 0;
      } else {
        const clampedAccel = clamp(accelX, -900, 900);
        const targetLag = clamp(-rawVelX * 0.038 + clampedAccel * 0.002, -6, 6);
        const springK = 28;
        const damping = 8.5;
        const subSteps = Math.max(1, Math.ceil(dt / 0.02));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s += 1) {
          const angularAccel = springK * (targetLag - sim.sway) - damping * sim.swayVel;
          sim.swayVel += angularAccel * subDt;
          sim.sway = clamp(sim.sway + sim.swayVel * subDt, -12, 12);
        }
        if (Math.abs(sim.sway) < 0.02 && Math.abs(sim.swayVel) < 0.05 && Math.abs(rawVelX) < 0.1) {
          sim.sway = 0;
          sim.swayVel = 0;
        }
      }

      // 4. Living Diorama Actors: Construction Hoist Elevator, Site Crew Workers, City Inspection Van
      const targetRoofY = PODIUM_TOP_Y - sim.floors * FLOOR_HEIGHT;
      const hoistTopY = Math.min(146, targetRoofY + 2);
      if (!reducedMotion) {
        // External material lift smoothly rides between ground (148) and current top floor
        const hoistWave = (Math.sin(sim.elapsed * 0.32 - Math.PI / 2) + 1) / 2;
        const targetHoistY = sim.autoStage === "handover" ? 148 : lerp(148, hoistTopY, easeInOutSine(hoistWave));
        sim.hoistY = lerp(sim.hoistY, targetHoistY, 1 - Math.exp(-5 * dt));

        // Roof worker walks calmly inspecting active deck (steps near center on handover)
        const previousRoofX = sim.roofWorkerX;
        const previousGroundX = sim.groundWorkerX;
        const inspectionPhase = sim.elapsed % 16;
        const inspectionRoute = inspectionPhase < 6 ? cinematicEase(inspectionPhase / 6)
          : inspectionPhase < 8 ? 1 : inspectionPhase < 14 ? 1 - cinematicEase((inspectionPhase - 8) / 6) : 0;
        const targetWorkerX = sim.floors >= MAX_FLOORS ? 516 + inspectionRoute * 23 : 492 + inspectionRoute * 65;
        sim.roofWorkerX = lerp(sim.roofWorkerX, targetWorkerX, 1 - Math.exp(-4 * dt));
        sim.roofWorkerY = lerp(sim.roofWorkerY, targetRoofY, 1 - Math.exp(-7 * dt));

        // Ground logistics coordinator steps beside pallet to greet arriving truck
        const targetGroundX =
          sim.truckStage !== "idle" ? 599 : 574 + inspectionRoute * 10;
        sim.groundWorkerX = lerp(sim.groundWorkerX, targetGroundX, 1 - Math.exp(-4.5 * dt));
        const roofDistance = sim.roofWorkerX - previousRoofX;
        const groundDistance = sim.groundWorkerX - previousGroundX;
        sim.roofStride += Math.abs(roofDistance) * 0.85;
        sim.groundStride += Math.abs(groundDistance) * 0.85;
        sim.roofWalk = lerp(sim.roofWalk, clamp(Math.abs(roofDistance) / dt / 7, 0, 1), 1 - Math.exp(-6 * dt));
        sim.groundWalk = lerp(sim.groundWalk, clamp(Math.abs(groundDistance) / dt / 7, 0, 1), 1 - Math.exp(-6 * dt));
        if (Math.abs(roofDistance) / dt > 0.6) sim.roofDirection = roofDistance >= 0 ? 1 : -1;
        if (Math.abs(groundDistance) / dt > 0.6) sim.groundDirection = groundDistance >= 0 ? 1 : -1;

        // Ambient city engineer van glides calmly between Client, Admin & Courtyard stops
        if (sim.carPhase === "wait") {
          sim.carT += dt / 3.2;
          if (sim.carT >= 1) {
            sim.carT = 0;
            sim.carPhase = "drive";
            sim.carFromX = sim.carX;
            sim.carStopIdx = (sim.carStopIdx + 1) % CAR_STOPS.length;
            sim.carToX = CAR_STOPS[sim.carStopIdx];
            sim.carDir = sim.carToX >= sim.carFromX ? 1 : -1;
          }
        } else {
          const dist = Math.max(40, Math.abs(sim.carToX - sim.carFromX));
          const driveDur = dist / 44; // calm ~44px/s city cruise
          sim.carT += dt / driveDur;
          sim.carX = lerp(sim.carFromX, sim.carToX, easeInOutCubic(sim.carT));
          if (sim.carT >= 1) {
            sim.carX = sim.carToX;
            sim.carT = 0;
            sim.carPhase = "wait";
          }
        }
      } else {
        sim.roofWorkerY = targetRoofY;
        sim.hoistY = hoistTopY;
        sim.roofWalk = 0;
        sim.groundWalk = 0;
      }

      syncDomFromSim(sim);
      rafId = window.requestAnimationFrame(step);
    };

    // Off screen (a phone scrolled to the form), the CSS loops pause too: they repaint the SVG each frame.
    const scene = sceneRef.current;
    const observer = scene && "IntersectionObserver" in window
      ? new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting;
          if (onScreen) delete scene.dataset.offscreen;
          else scene.dataset.offscreen = "true";
          start();
        })
      : null;
    if (observer) observer.observe(scene);

    start();
    return () => {
      window.cancelAnimationFrame(rafId);
      running = false;
      resumeLoopRef.current = () => {};
      observer?.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  const activeRole = SITE_ROLES.find((r) => r.id === activeRoleId) ?? null;
  const isComplete = floors >= MAX_FLOORS;
  const truckBusy = truckPhase !== "idle";
  const currentRoofY = PODIUM_TOP_Y - floors * FLOOR_HEIGHT;
  const elevationMeters = 6 + floors * 6;

  function enterManualMode() {
    const sim = simRef.current;
    if (!sim.manual) {
      sim.manual = true;
      sim.manualTargetX = clamp(sim.trolleyX, TROLLEY_MIN, TROLLEY_MAX);
      sim.followVelocity = sim.velX;
      sim.manualAction = "idle";
      setManual(true);


    }
    sim.resumePending = false;
  }

  function resumeAutomatic() {
    const sim = simRef.current;
    if (sim.pointerInside || sim.focusInside || sim.dragging || sim.paused) return;
    if (sim.manualAction !== "idle") {
      sim.resumePending = true;
      return;
    }
    if (!sim.manual) return;
    Object.assign(sim, getAutoResumeState(sim));
    sim.resumePending = false;
    setManual(false);
    setHint("");
    setActiveRoleId(null);
  }

  function handleScenePointerMove(event) {
    const sim = simRef.current;
    if (event.pointerType === "touch" || sim.gesture || sim.dragging || sim.manualAction !== "idle") return;
    if (sim.autoStage === "revealSite" || (sim.autoStage === "celebrate" && sim.autoT > 0.72)) return;
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    sim.pointerInside = true;
    enterManualMode();
    sim.manualTargetX = getPointerTarget(event.clientX, rect, TROLLEY_MIN, TROLLEY_MAX);
    sim.driftTargetX = ((event.clientX - rect.left) / rect.width - 0.5) * 7;
    sim.driftTargetY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 3, -1.5, 1.5);
  }

  function handleScenePointerLeave() {
    const sim = simRef.current;
    if (!sim.dragging) sim.gesture = null;
    sim.pointerInside = false;
    sim.driftTargetX = 0;
    sim.driftTargetY = 0;
    resumeAutomatic();
  }

  function cranePoint(event) {
    const matrix = craneFrameRef.current?.getScreenCTM();
    return matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function startGesture(event) {
    const sim = simRef.current;
    sim.suppressClick = false;
    if (!event.isPrimary || event.button !== 0 || sim.manualAction !== "idle" || sim.paused || sim.floors >= MAX_FLOORS) return;
    if (event.pointerType === "touch" && getComputedStyle(event.currentTarget).touchAction !== "none" &&
        !event.target.closest(".crane-gesture-target")) return;
    const point = cranePoint(event);
    if (!point) return;
    sim.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, startY: point.y, cable: sim.cableLen, canLand: false };
  }

  function steerGesture(event) {
    const sim = simRef.current;
    const gesture = sim.gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    if (!sim.dragging) {
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 3) return;
      enterManualMode();
      sim.dragging = true;
      sim.suppressClick = true;
      sim.manualAction = "steering";
      sim.carryingBeam = sim.steelStock > 0;
      setCarryingBeam(sim.carryingBeam);
      if (!sim.carryingBeam) startTruckDelivery(false);
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (sim.manualAction !== "steering") return;
    const point = cranePoint(event);
    if (!point) return;
    sim.manualTargetX = clamp(point.x, TROLLEY_MIN, TROLLEY_MAX);
    const dy = point.y - gesture.startY;
    sim.manualTargetCable = clamp(gesture.cable + dy, REST_CABLE, getPickupCable(1));
    gesture.canLand = dy >= 4 && point.x >= SITE_MIN && point.x <= SITE_MAX &&
      sim.manualTargetCable >= getDropCable(sim.floors) - 0.5;
  }

  function finishGesture(event) {
    const sim = simRef.current;
    const gesture = sim.gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    sim.gesture = null;
    if (!sim.dragging) return;
    sim.dragging = false;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (sim.manualAction === "steering") {
      if (event.type === "pointerup" && gesture.canLand && sim.carryingBeam) {
        // A quick drag can finish before the rendered trolley catches up.
        sim.manualAction = "settling";
        sim.manualTargetCable = getDropCable(sim.floors);
      } else {
        sim.manualAction = "idle";
      }
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    sim.pointerInside = event.pointerType !== "touch" && event.clientX >= bounds.left && event.clientX <= bounds.right &&
      event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    resumeAutomatic();
  }

  function nudgeTrolley(delta) {
    const sim = simRef.current;
    if (sim.manualAction !== "idle") return;
    enterManualMode();
    setHint("");
    const target = clamp(sim.manualTargetX + delta, TROLLEY_MIN, TROLLEY_MAX);
    sim.manualTargetX = target;

  }

  function dispatchSupplyTruck() {
    startTruckDelivery(true);
  }

  function triggerDrop(overrideX) {
    const sim = simRef.current;
    if (sim.manualAction !== "idle") return;
    enterManualMode();
    const dropX = typeof overrideX === "number" ? clamp(overrideX, TROLLEY_MIN, TROLLEY_MAX) : sim.manualTargetX;
    sim.manualTargetX = dropX;


    const canPlace = dropX >= SITE_MIN && dropX <= SITE_MAX;
    if (sim.floors >= MAX_FLOORS && canPlace) {
      setHint("Click the completed building to begin a new tower");
      return;
    }
    if (canPlace && sim.steelStock <= 0) {
      setHint("Click the warehouse for steel");
      return;
    }

    sim.carryingBeam = sim.steelStock > 0 && sim.floors < MAX_FLOORS;
    setCarryingBeam(sim.carryingBeam);
    sim.manualAction = "aligning";
    sim.manualT = 0;
    sim.manualStartCable = sim.cableLen;
    sim.manualTargetCable = canPlace ? getDropCable(sim.floors) : 90;
    sim.manualCanPlace = canPlace;

    setHint("");
  }

  function handleRebuild() {
    const sim = simRef.current;
    if (sim.autoStage === "celebrate" || sim.autoStage === "revealSite") return;
    sim.manual = false;
    sim.manualAction = "idle";
    sim.autoStage = "celebrate";
    sim.autoT = 0.72;
    setManual(false);
    setActiveRoleId(null);
  }

  function handleCraneCabClick() {
    setCabPingKey((k) => k + 1);
    setHint(`Tower crane · Elevation +${elevationMeters}m`);
  }

  function handleSelectBuilding(role) {
    setActiveRoleId(role.id);
    setHint("");
    if (mode === "sign-up" && role.signupType && typeof onSelectAccountType === "function") {
      onSelectAccountType(role.signupType);
    }
    if (role.id === "Supplier" && simRef.current.steelStock < MAX_STOCK && simRef.current.truckStage === "idle") {
      startTruckDelivery(simRef.current.manual);
      return;
    }
    if (role.id === "Applicant" && simRef.current.manualAction === "idle") {
      if (isComplete) handleRebuild();
      else triggerDrop(SITE_DROP_X);
    }
  }

  function handleBuildingKeyDown(event, role) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSelectBuilding(role);
    }
  }

  function handleSceneKeyDown(event) {
    if (event.key === " " && event.target === event.currentTarget) {
      event.preventDefault();
      simRef.current.paused = !simRef.current.paused;
      setPaused(simRef.current.paused);
      resumeLoopRef.current();
    } else if (event.key === "Enter" && event.target === event.currentTarget) {
      event.preventDefault();
      if (isComplete) handleRebuild();
      else triggerDrop(SITE_DROP_X);
    } else if (event.key === "Escape") {
      simRef.current.paused = false;
      resumeLoopRef.current();
      simRef.current.pointerInside = false;
      simRef.current.focusInside = false;
      setPaused(false);
      event.currentTarget.blur();
      resumeAutomatic();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      nudgeTrolley(-22);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      nudgeTrolley(22);
    } else if ((event.key === "r" || event.key === "R") && steelStock < MAX_STOCK && !truckBusy) {
      event.preventDefault();
      dispatchSupplyTruck();
    }
  }

  const builtFloors = Array.from({ length: floors }, (_, index) => index);
  const palletCount = Math.max(0, steelStock - (carryingBeam ? 1 : 0));
  const stockBeams = Array.from({ length: palletCount }, (_, index) => index);

  return (
    <section
      ref={sceneRef}
      className="construction-scene"
      role="group"
      tabIndex={0}
      data-mode={mode}
      data-manual={manual ? "true" : undefined}
      data-dragging={dragging ? "true" : undefined}
      data-paused={paused ? "true" : undefined}
      data-energy={Math.min(4, Math.max(0, Number(formProgress) || 0))}
      aria-label="Interactive WASLA construction site"
      aria-describedby={`${idPrefix}-instructions`}
      onKeyDown={handleSceneKeyDown}
      onPointerMove={handleScenePointerMove}
      onPointerLeave={handleScenePointerLeave}
      onFocusCapture={(event) => {
        if (!event.target.matches(":focus-visible")) return;
        simRef.current.focusInside = true;
        enterManualMode();
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          simRef.current.focusInside = false;
          resumeAutomatic();
        }
      }}
    >
      <svg
        ref={svgRef}
        className="construction-svg"
        onPointerDown={startGesture}
        onPointerMove={steerGesture}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        onLostPointerCapture={event => {
          // Touch initially captures the child that was pressed. Its loss bubbles
          // here when the SVG takes ownership of the drag.
          if (event.target === event.currentTarget) finishGesture(event);
        }}
        onClickCapture={event => {
          if (event.detail && simRef.current.suppressClick) event.stopPropagation();
        }}
        viewBox="0 0 900 180"
        preserveAspectRatio="xMidYMax meet"
        focusable="false"
      >
        <title>Drag sideways to aim. Pull down over the open floor to place steel.</title>
        <defs>
          <radialGradient id={sunGlowId} cx="68%" cy="76%" r="50%">
            <stop offset="0%" className="sky-glow-core" />
            <stop offset="55%" className="sky-glow-mid" />
            <stop offset="100%" className="sky-glow-edge" />
          </radialGradient>

          <linearGradient id={groundFadeId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" className="sky-ground-stop" stopOpacity="0" />
            <stop offset="10%" className="sky-ground-stop" stopOpacity="0.9" />
            <stop offset="90%" className="sky-ground-stop" stopOpacity="0.9" />
            <stop offset="100%" className="sky-ground-stop" stopOpacity="0" />
          </linearGradient>

          <linearGradient id={glassGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className="sky-facade-top" />
            <stop offset="100%" className="sky-facade-bottom" />
          </linearGradient>

          <radialGradient id={beaconGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e07d5e" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#e07d5e" stopOpacity="0" />
          </radialGradient>

          {/* Volumetric night-shift crane spotlight cone */}
          <linearGradient id={floodGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8cf96" stopOpacity="0.34" />
            <stop offset="65%" stopColor="#f0b37e" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#f0b37e" stopOpacity="0" />
          </linearGradient>

          {/* Site tower floodlight pole glow */}
          <linearGradient id={poleFloodId} x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0%" stopColor="#f8cf96" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#f0b37e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Warm architectural horizon glow */}
        <ellipse className="sky-horizon-glow" cx="590" cy="148" rx="350" ry="86" fill={`url(#${sunGlowId})`} />

        <g ref={skyCameraRef}>
        {/* Night stars + whisper-subtle shooting star (Dark mode) */}
        <g className="sky-stars" aria-hidden="true">
          {NIGHT_STARS.map(([cx, cy, r, delay], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} style={{ animationDelay: delay }} />
          ))}
          <g ref={shootingStarRef} className="sky-shooting-star" style={{ opacity: 0 }}>
            <line x1="0" y1="0" x2="22" y2="-6" />
            <circle cx="0" cy="0" r="1.2" />
          </g>
        </g>

        {/* Daytime gliding architectural birds (Light mode) */}
        <g ref={birdFlockRef} className="sky-birds" aria-hidden="true">
          <path className="sky-bird" d="M0 24q3-3 6 0q3-3 6 0" />
          <path className="sky-bird sky-bird--b" d="M16 31q2.5-2.5 5 0q2.5-2.5 5 0" />
          <path className="sky-bird sky-bird--c" d="M-14 29q2-2 4 0q2-2 4 0" />
        </g>

        {/* Interactive Celestial Sun / Moon control — toggles site-wide Light/Dark theme */}
        <g
          className="sky-celestial"
          transform="translate(48 26)"
          role="button"
          tabIndex={0}
          aria-label={isDark ? "Switch site to daytime (Light mode)" : "Switch site to night shift (Dark mode)"}
          onClick={(e) => switchThemeFrom(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              switchThemeFrom(e.currentTarget);
            }
          }}
        >
          <circle className="sky-celestial-hit" r="20" />
          {isDark ? (
            <g className="sky-moon">
              <circle className="sky-celestial-halo" r="14" />
              <path
                className="sky-moon-body"
                d="M4.5-8.5a9.5 9.5 0 1 0 7 15.8A7.8 7.8 0 0 1 4.5-8.5Z"
              />
            </g>
          ) : (
            <g className="sky-sun">
              <circle className="sky-celestial-halo" r="15" />
              <g className="sky-sun-rays">
                <line x1="0" y1="-13" x2="0" y2="-10" />
                <line x1="0" y1="10" x2="0" y2="13" />
                <line x1="-13" y1="0" x2="-10" y2="0" />
                <line x1="10" y1="0" x2="13" y2="0" />
                <line x1="-9.2" y1="-9.2" x2="-7.1" y2="-7.1" />
                <line x1="7.1" y1="7.1" x2="9.2" y2="9.2" />
                <line x1="9.2" y1="-9.2" x2="7.1" y2="-7.1" />
                <line x1="-7.1" y1="7.1" x2="-9.2" y2="9.2" />
              </g>
              <circle className="sky-sun-core" r="6.8" />
            </g>
          )}
        </g>

        {/* Subtle drifting clouds */}
        <g className="sky-clouds" aria-hidden="true">
          <path className="sky-cloud" d="M104 42h54a8 8 0 0 0 0-16h-9a12 12 0 0 0-22-4 10 10 0 0 0-18 6h-5a7 7 0 0 0 0 14Z" />
          <path className="sky-cloud sky-cloud--slow" d="M366 30h44a6.5 6.5 0 0 0 0-13h-7a9.5 9.5 0 0 0-18-3 8 8 0 0 0-14 5h-5a5.5 5.5 0 0 0 0 11Z" />
          <path className="sky-cloud sky-cloud--far" d="M748 28h36a5 5 0 0 0 0-10h-6a8 8 0 0 0-15-2 6.5 6.5 0 0 0-11 4h-4a4 4 0 0 0 0 8Z" />
        </g>

        {/* Layer 1: Distant architectural skyline */}
        </g>
        <g ref={distantCameraRef}>
        <g className="skyline-distant" aria-hidden="true">
          <path
            className="sky-far-fill"
            d="M28 158V112h62v46H28Zm88 0V74h44V62h28v96h-72Zm96 0V92h54v66h-54Zm144 0V86h58v72h-58Zm244 0V96h54v62h-54Zm140 0V82h58v76h-58Zm70 0V104h62v54h-62Z"
          />
          <g className="sky-far-crane" strokeWidth="1.3">
            <path d="M188 158V52h9v106M162 56h72l-9-7h-56Z" />
            <line x1="218" y1="56" x2="218" y2="74" />
          </g>
        </g>
        </g>

        {/* Layer 2: Clickable WASLA role buildings & interactive buildable site */}
        <g className="skyline-near">
          {/* 1. Client — Left Residential Block */}
          <g
            className="sky-building sky-interactive"
            data-selected={activeRoleId === "Client" ? "true" : undefined}
            role="button"
            tabIndex={0}
            aria-label="Client portal: residential block"
            onClick={() => handleSelectBuilding(SITE_ROLES[0])}
            onKeyDown={(e) => handleBuildingKeyDown(e, SITE_ROLES[0])}
          >
            <rect className="sky-mid-fill" x="66" y="92" width="84" height="66" rx="1.5" />
            <rect className="sky-mid-fill" x="80" y="82" width="38" height="10" rx="1" />
            <path className="sky-accent-trim" d="M66 92h84" />
            <g className="sky-windows">
              <rect x="77" y="103" width="9" height="10" rx="1" />
              <rect x="94" y="103" width="9" height="10" rx="1" />
              <rect x="111" y="103" width="9" height="10" rx="1" />
              <rect x="128" y="103" width="9" height="10" rx="1" />
              <rect x="77" y="121" width="9" height="10" rx="1" />
              <rect x="94" y="121" width="9" height="10" rx="1" />
              <rect x="111" y="121" width="9" height="10" rx="1" />
              <rect x="128" y="121" width="9" height="10" rx="1" />
              <rect x="77" y="139" width="9" height="10" rx="1" />
              <rect x="128" y="139" width="9" height="10" rx="1" />
            </g>
            <g className="window-glow">
              <rect x="94" y="103" width="9" height="10" rx="1" />
              <rect x="111" y="121" width="9" height="10" rx="1" />
              <rect className="sky-energy-win sky-energy-1" x="77" y="103" width="9" height="10" rx="1" />
              <rect className="sky-energy-win sky-energy-3" x="128" y="121" width="9" height="10" rx="1" />
            </g>
          </g>

          {/* 2. Administrator — Hero Stepped Operations Tower */}
          <g
            className="sky-building sky-interactive"
            data-selected={activeRoleId === "Administrator" ? "true" : undefined}
            role="button"
            tabIndex={0}
            aria-label="Administrator workspace: operations tower"
            onClick={() => handleSelectBuilding(SITE_ROLES[1])}
            onKeyDown={(e) => handleBuildingKeyDown(e, SITE_ROLES[1])}
          >
            <rect className="sky-front-fill" fill={`url(#${glassGradId})`} x="226" y="54" width="96" height="104" rx="2" />
            <rect className="sky-front-fill" x="242" y="42" width="64" height="12" rx="1.5" />
            <path className="sky-accent-trim" d="M226 54h96M242 42h64" />
            <path
              className="building-detail"
              d="M226 74h96M226 94h96M226 114h96M226 134h96M258 54v104M290 54v104"
            />
            <path className="building-detail" d="M256 42V29M274 42V24M292 42V32" />
            <g className="window-glow">
              <rect x="234" y="80" width="16" height="8" rx="1" />
              <rect x="266" y="100" width="16" height="8" rx="1" />
              <rect x="298" y="60" width="16" height="8" rx="1" />
              <rect className="sky-energy-win sky-energy-1" x="266" y="60" width="16" height="8" rx="1" />
              <rect className="sky-energy-win sky-energy-2" x="234" y="120" width="16" height="8" rx="1" />
              <rect className="sky-energy-win sky-energy-4" x="298" y="100" width="16" height="8" rx="1" />
            </g>
          </g>

          {/* Ambient courtyard villa */}
          <g className="sky-building" aria-hidden="true">
            <rect className="sky-mid-fill" x="342" y="110" width="94" height="48" rx="1.5" />
            <path className="sky-accent-trim" d="M342 110h94" />
            <g className="sky-windows">
              <rect x="355" y="120" width="12" height="9" rx="1" />
              <rect x="375" y="120" width="12" height="9" rx="1" />
              <rect x="395" y="120" width="12" height="9" rx="1" />
              <rect x="415" y="120" width="10" height="9" rx="1" />
              <rect x="355" y="136" width="12" height="9" rx="1" />
              <rect x="375" y="136" width="12" height="9" rx="1" />
              <rect x="395" y="136" width="12" height="9" rx="1" />
            </g>
            <g className="window-glow">
              <rect x="375" y="120" width="12" height="9" rx="1" />
              <rect x="395" y="136" width="12" height="9" rx="1" />
              <rect className="sky-energy-win sky-energy-2" x="355" y="120" width="12" height="9" rx="1" />
            </g>
          </g>

          {/* Site Floodlight Pole (casts warm volumetric glow in Dark mode) */}
          <g className="sky-site-lamp" aria-hidden="true">
            <path className="sky-lamp-pole" d="M448 158V116h6" />
            <rect className="sky-lamp-head" x="451" y="114" width="5" height="3.5" rx="0.8" />
            <path className="sky-lamp-cone" fill={`url(#${poleFloodId})`} d="M456 115l68-22v65l-68-40Z" />
          </g>

          {/* External Construction Material Hoist Elevator on left side of active tower */}
          <g className="sky-hoist" aria-hidden="true">
            <line className="sky-hoist-mast" x1="464" y1="158" x2="464" y2={Math.min(118, currentRoofY - 2)} />
            <line className="sky-hoist-mast" x1="467" y1="158" x2="467" y2={Math.min(118, currentRoofY - 2)} />
            <g transform={`translate(465.5 ${Math.min(115, currentRoofY - 5)})`}>
              <g ref={hoistWheelRef} className="sky-hoist-wheel">
                <circle r="3.1" />
                <path d="M-2.4 0h4.8M0-2.4v4.8" />
              </g>
            </g>
            <g ref={hoistCageRef} className="sky-hoist-cage-rig">
              <rect className="sky-hoist-cage" x="461" y="-8" width="8.5" height="8" rx="1" />
              <line className="sky-hoist-bar" x1="462.5" y1="-4.5" x2="468" y2="-4.5" />
              <path className="sky-hoist-bar" d="M462-7v5m2-5v5m2-5v5m2-5v5" />
            </g>
          </g>

          {/* Architectural Elevation Measure Tick */}
          <g className="sky-elevation-gauge" aria-hidden="true">
            <line x1="457" y1={currentRoofY} x2="468" y2={currentRoofY} />
            <text x="454" y={currentRoofY + 3} textAnchor="end">+{elevationMeters}m</text>
          </g>

          {/* 3. Field Crew (Engineer / Worker) — Interactive Buildable Construction Site */}
          <g
            ref={siteRef}
            className="sky-under-construction sky-interactive"
            data-selected={activeRoleId === "Applicant" ? "true" : undefined}
            data-complete={isComplete ? "true" : undefined}
            role="button"
            tabIndex={0}
            aria-label={`Active construction site (${floors} of ${MAX_FLOORS} floors built)`}
            onClick={() => handleSelectBuilding(SITE_ROLES[2])}
            onKeyDown={(e) => handleBuildingKeyDown(e, SITE_ROLES[2])}
          >
            {/* Base podium */}
            <rect className="sky-front-fill" x="470" y={PODIUM_TOP_Y} width="114" height={158 - PODIUM_TOP_Y} rx="1.5" />
            <path className="sky-accent-trim" d={`M470 ${PODIUM_TOP_Y}h114`} />
            <g className="window-glow">
              <rect x="484" y="133" width="14" height="9" rx="1" />
              <rect x="520" y="133" width="14" height="9" rx="1" />
              <rect x="556" y="133" width="14" height="9" rx="1" />
            </g>

            {/* 4-segment architectural progress fascia on podium */}
            <g className="sky-podium-meter" aria-hidden="true">
              {[0, 1, 2, 3].map((idx) => (
                <rect
                  key={idx}
                  className={idx < floors ? "sky-meter-seg sky-meter-seg--lit" : "sky-meter-seg"}
                  x={491 + idx * 19}
                  y="149.5"
                  width="15"
                  height="2.8"
                  rx="1.2"
                />
              ))}
            </g>

            {/* Dynamically built floors */}
            {builtFloors.map((idx) => {
              const y = PODIUM_TOP_Y - (idx + 1) * FLOOR_HEIGHT;
              const isFinishedFloor = isComplete || idx < floors - 1;
              return (
                <g key={idx} className="sky-built-floor">
                  {isFinishedFloor ? (
                    <>
                      <rect className="sky-front-fill" x="473" y={y} width="108" height={FLOOR_HEIGHT} />
                      <g className={isComplete ? "window-glow" : "sky-windows"}>
                        <rect x="485" y={y + 4} width="16" height="7" rx="1" />
                        <rect x="519" y={y + 4} width="16" height="7" rx="1" />
                        <rect x="553" y={y + 4} width="16" height="7" rx="1" />
                      </g>
                    </>
                  ) : (
                    <>
                      <path
                        className="sky-steel-frame"
                        d={`M474 ${y + FLOOR_HEIGHT}V${y}h106v${FLOOR_HEIGHT}M509 ${y}v${FLOOR_HEIGHT}M545 ${y}v${FLOOR_HEIGHT}`}
                      />
                      <path
                        className="sky-steel-brace"
                        d={`M474 ${y + FLOOR_HEIGHT}l35-${FLOOR_HEIGHT}m0 ${FLOOR_HEIGHT}l-35-${FLOOR_HEIGHT}M545 ${y + FLOOR_HEIGHT}l35-${FLOOR_HEIGHT}`}
                      />
                    </>
                  )}
                </g>
              );
            })}

            {/* Safety railing while building, OR finished roof parapet + waving WASLA handover flag + sparkles at 100% */}
            {isComplete ? (
              <g className="sky-roof-complete">
                <rect className="sky-front-fill" x="486" y={currentRoofY - 8} width="82" height="8" rx="1.5" />
                <path className="sky-accent-trim" d={`M472 ${currentRoofY}h110M486 ${currentRoofY - 8}h82`} />
                <g transform={`translate(527 ${currentRoofY - 8})`}>
                  <line className="sky-flag-pole" x1="0" y1="0" x2="0" y2="-15" />
                  <path className="sky-flag-pennant" d="M0-15l13 3.8L0-7.4Z" />
                </g>
                <g className="sky-handover-sparkles" aria-hidden="true">
                  {HANDOVER_SPARKLES.map((sp, i) => (
                    <path
                      key={i}
                      className="sky-sparkle"
                      d={`M${sp.x} ${currentRoofY + sp.y - 2.6}l0.9 1.7 1.7 0.9-1.7 0.9-0.9 1.7-0.9-1.7-1.7-0.9 1.7-0.9Z`}
                      style={{ animationDelay: sp.delay }}
                    />
                  ))}
                </g>
              </g>
            ) : (
              <path
                className="sky-railing"
                d={`M474 ${currentRoofY - 5}h106M474 ${currentRoofY}v-5M496 ${currentRoofY}v-5M518 ${currentRoofY}v-5M540 ${currentRoofY}v-5M562 ${currentRoofY}v-5M580 ${currentRoofY}v-5`}
              />
            )}

            {/* Animated Site Engineer / Worker walking along the active roof deck */}
            <g ref={roofWorkerRef} className="sky-worker-rig" aria-hidden="true">
              <SiteWorker bodyRef={roofWorkerBodyRef} clipboard />
              <g ref={workLightRef} className="sky-work-light" style={{ opacity: 0 }}>
                <circle cx="4" cy="-2" r="6" />
                <path d="M0-2h8M4-6v8M1-5l6 6m0-6L1 1" />
              </g>
            </g>

            {/* Placement weld spark pulse */}
            {sparkPos.key > 0 && (
              <g key={sparkPos.key} transform={`translate(${sparkPos.x} ${sparkPos.y})`}>
                <g className="sky-weld-spark">
                  <circle r="10" />
                  <path d="M-14 0h28M0-9v9M-9-7l18 7M9-7l-18 7" />
                </g>
              </g>
            )}

            {/* Drop-target guide (updated smoothly via ref in manual mode) */}
            {manual && !isComplete && (
              <path className="sky-landing-mark" d={`M478 ${currentRoofY - FLOOR_HEIGHT - 5}v5h14m73 0h14v-5`} />
            )}
            <line ref={dropGuideRef} className="sky-drop-guide" x1="528" y1="84" x2="528" y2="107" style={{ opacity: 0 }} />
          </g>

          {/* Animated Ground Logistics Coordinator near the steel staging pallet */}
          <g ref={groundWorkerRef} className="sky-worker-rig" aria-hidden="true">
            <SiteWorker bodyRef={groundWorkerBodyRef} />
          </g>

          {/* Live staging pallet showing real remaining steel beams (0..3) */}
          <g className="sky-staging-beams" aria-hidden="true">
            <line className="sky-pallet-base" x1="590" y1="157" x2="620" y2="157" />
            {stockBeams.map((i) => (
              <rect
                key={i}
                className="sky-stock-beam"
                x="593"
                y={152 - i * 4.4}
                width="24"
                height="3.4"
                rx="1"
              />
            ))}
          </g>

          {/* 4. Supplier — Right Material Logistics Hub */}
          <g
            className="sky-building sky-interactive"
            data-selected={activeRoleId === "Supplier" ? "true" : undefined}
            data-dispatching={truckBusy ? "true" : undefined}
            role="button"
            tabIndex={0}
            aria-label="Supplier portal: material logistics hub"
            onClick={() => handleSelectBuilding(SITE_ROLES[3])}
            onKeyDown={(e) => handleBuildingKeyDown(e, SITE_ROLES[3])}
          >
            <rect className="sky-mid-fill" x="720" y="116" width="106" height="42" rx="1.5" />
            <path className="sky-accent-trim" d="M720 116h106" />
            <path className="building-detail" d="M720 134h106" />
            <g className="sky-windows">
              <rect x="732" y="122" width="14" height="7" rx="1" />
              <rect x="754" y="122" width="14" height="7" rx="1" />
              <rect x="776" y="122" width="14" height="7" rx="1" />
              <rect x="798" y="122" width="14" height="7" rx="1" />
              <rect className={truckBusy ? "sky-bay-active" : undefined} x="732" y="141" width="18" height="17" rx="1" />
              <rect x="760" y="141" width="18" height="17" rx="1" />
              <rect x="788" y="141" width="18" height="17" rx="1" />
            </g>
            <g className="window-glow">
              <rect x="754" y="122" width="14" height="7" rx="1" />
              <rect className="sky-energy-win sky-energy-3" x="798" y="122" width="14" height="7" rx="1" />
            </g>
          </g>
        </g>

        {/* Layer 3: Hero Interactive Tower Crane (silky 60fps direct-ref GPU motion + Night Spotlight) */}
        <SiteEnvironment />
        <g ref={craneFrameRef} className="crane-frame">
          <rect className="crane-base" x="624" y="151" width="44" height="7" rx="1.5" />
          <path d="M636 151V26h20v125M636 42l20 18-20 18 20 18-20 18 20 18M636 60h20m-20 36h20m-20 36h20" />
          <path d="M636 26 646 10l10 16" />
          <path className="crane-stay" d="M646 11 494 26M646 11 702 26" />

          <circle className="crane-beacon-halo" cx="646" cy="9" r="9" fill={`url(#${beaconGlowId})`} />
          <circle className="crane-beacon-dot" cx="646" cy="9" r="2.6" />
          {cabPingKey > 0 && (
            <circle key={cabPingKey} className="crane-beacon-ping" cx="646" cy="9" r="4" />
          )}

          <g className="crane-boom">
            <path d="M460 32h252l-10-11H476Z" />
            <path
              className="crane-truss"
              d="M476 32l14-11 14 11 14-11 14 11 14-11 14 11 14-11 14 11 14-11 14 11 14-11 14 11 14-11 14 11"
            />
            <rect className="crane-counterweight" x="684" y="32" width="18" height="11" rx="1.5" />
            <rect className="crane-counterweight" x="671" y="32" width="11" height="8" rx="1" />

            {/* Interactive Operator Cab — click to ping elevation */}
            <g className="crane-cab-group" onClick={handleCraneCabClick}>
              <rect className="crane-cab" x="620" y="26" width="22" height="16" rx="2.5" />
              <rect className="crane-cab-glass" x="624" y="29" width="12" height="8" rx="1" />
              <circle className="sky-worker-head" cx="630" cy="31" r="1.2" />
              <path className="sky-operator" d="M628.5 33h3l1.5 3h-5Z" />
            </g>

            <rect
              className="crane-drag-rail crane-gesture-target"
              x="472"
              y="14"
              width="156"
              height="36"
              rx="6"
            />

            <g transform={`translate(0 ${JIB_Y})`}>
              <g ref={trolleyRef} className="crane-trolley-rig">
                {/* Volumetric Night-Shift Spotlight tracking the trolley across the building! */}
                <path
                  className="crane-night-spotlight"
                  fill={`url(#${floodGradId})`}
                  d="M-5 4 L-44 126 L44 126 L5 4 Z"
                />
                <rect
                  className="crane-trolley-body crane-trolley-handle crane-gesture-target"
                  x="-11"
                  y="-3"
                  width="22"
                  height="7"
                  rx="2"
                />
                {/* Damped-spring pendulum pivot right under trolley */}
                <g transform="translate(0 4)">
                  <g ref={pendulumRef} className="crane-pendulum-rig">
                    <line
                      ref={cableRef}
                      className="crane-cable-rig"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                      vectorEffect="non-scaling-stroke"
                    />
                    <g
                      ref={hookRef}
                      className="crane-hook-rig crane-gesture-target"
                      onClick={() => triggerDrop(manual ? undefined : SITE_DROP_X)}
                    >
                      <rect x="-17" y="-8" width="34" height="31" fill="transparent" stroke="none" />
                      <rect className="crane-pulley" x="-4.5" y="-3" width="9" height="6" rx="1.5" />
                      <path className="crane-sling" d="M0 3v4m-9 9 9-9 9 9" />
                      {carryingBeam && (
                        <>
                          <rect className="crane-load" x="-12" y="16" width="24" height="3.4" rx="0.6" />
                          <line className="crane-load-highlight" x1="-10" y1="17" x2="10" y2="17" />
                        </>
                      )}
                    </g>
                  </g>
                </g>
              </g>
            </g>
          </g>
        </g>

        {/* Layer 4A: Calm ambient city inspection van cruising between Client & Admin towers */}
        <g ref={cityCarRef} className="sky-car-rig" aria-hidden="true">
          <g ref={cityCarDirRef} className="sky-car-dir">
            <path className="sky-car-beam" d="M12 152.5l14-2.5v7l-14-1.8Z" />
            <path className="sky-car-body" d="M-11 155v-4.5l3-3.5h12l4 3.5V155Z" />
            <path className="sky-car-glass" d="M-6.5 148h8.5l2.2 2.4h-12Z" />
            <circle className="sky-car-lamp" cx="11.5" cy="152.5" r="1.1" />
            <circle className="sky-truck-wheel" cx="-6" cy="155.6" r="2.2" />
            <circle className="sky-truck-wheel" cx="6.5" cy="155.6" r="2.2" />
          </g>
        </g>

        {/* Layer 4B: Smooth foreground Supplier Delivery Truck with true rolling wheels */}
        <g ref={truckTrackRef} className="sky-truck-rig" data-phase={truckPhase} aria-hidden="true">
          <g>
            {(truckPhase === "arriving" || truckPhase === "returning") && (
              <path className="sky-truck-beam" d="M-17 148.5l-18-3.5v10l18-2.5Z" />
            )}
            <rect className="sky-truck-bed" x="-4" y="147" width="26" height="7" rx="1.2" />
            <g className="sky-truck-cargo">
              {[0, 1, 2].map(level => <rect key={level} ref={el => { bedBeamsRef.current[level] = el; }} x="-3" y={144 - level * 4} width="24" height="3" rx="0.6" />)}
            </g>
            <path ref={loaderArmRef} className="sky-loader-arm" />
            <circle ref={loaderJointRef} className="sky-loader-joint" r="1.8" />
            <g ref={loaderHookRef} className="sky-truck-cargo">
              <path className="sky-loader-sling" d="M0 -8v3m-7 5 7-5 7 5" />
              <rect ref={loaderLoadRef} x="-12" width="24" height="3" rx="0.6" />
            </g>
            {truckPhase === "returning" && <circle className="sky-reverse-light" cx="21" cy="150" r="1.5" />}
            <path className="sky-truck-cab" d="M-16 154v-9.5l4-3.5h8v13Z" />
            <rect className="sky-truck-windshield" x="-14" y="143" width="5.5" height="4" rx="0.8" />
            <circle className="sky-truck-lamp" cx="-16.5" cy="150.5" r="1.5" />
            {/* Front rolling wheel */}
            <g transform="translate(-10 155.3)">
              <g ref={truckWheelFrontRef}>
                <circle className="sky-truck-wheel" cx="0" cy="0" r="2.7" />
                <line className="sky-wheel-spoke" x1="-1.8" y1="0" x2="1.8" y2="0" />
              </g>
            </g>
            {/* Rear rolling wheel */}
            <g transform="translate(15 155.3)">
              <g ref={truckWheelRearRef}>
                <circle className="sky-truck-wheel" cx="0" cy="0" r="2.7" />
                <line className="sky-wheel-spoke" x1="-1.8" y1="0" x2="1.8" y2="0" />
              </g>
            </g>
          </g>
        </g>

        {/* Ground datum line + copper foundation + scale ticks */}
        <path className="sky-ground-line" d="M8 158h884" stroke={`url(#${groundFadeId})`} strokeWidth="1.5" />
        <path className="sky-foundation-accent" d="M470 158h114" />
        <g className="sky-scale-ticks" aria-hidden="true">
          <line x1="108" y1="158" x2="108" y2="164" />
          <line x1="274" y1="158" x2="274" y2="165" />
          <line x1="527" y1="158" x2="527" y2="166" />
          <line x1="646" y1="158" x2="646" y2="165" />
          <line x1="773" y1="158" x2="773" y2="164" />
        </g>
      </svg>

      <p className="construction-touch-hint">
        {isComplete ? "Tap the finished building to build again" : "Drag across to aim, then down to place steel"}
      </p>

      <p id={`${idPrefix}-instructions`} className="construction-instructions">
        Move your pointer to guide the crane; leave the scene to resume the crew.
        Drag the crane or hook sideways over the building, then down to place steel. You can also click the building to place a beam.
        Keyboard: arrows move the crane, Enter places a beam, R delivers steel, Space pauses motion, Escape resumes.
      </p>
      <span className="construction-instructions">{manual ? "Pointer control" : autoNote}</span>
      <span className="construction-instructions" role="status" aria-live="polite">
        {hint || activeRole?.summary || ""}
      </span>
    </section>
  );
}

export default AnimatedConstruction;
