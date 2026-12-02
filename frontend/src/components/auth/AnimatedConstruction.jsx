// Interactive WASLA architectural skyline diorama:
// - Silky 60fps requestAnimationFrame physics & continuous choreography (zero React per-frame jank)
// - Autonomous construction crew: tower crane with damped-spring pendulum, animated site workers,
//   external construction hoist lift, Supplier delivery truck with rolling wheels, ambient city van
// - Day/Night sky toggle (Sun/Moon): drifting birds by day, stars + shooting star + moving crane
//   night-shift floodlights in Dark mode
// - Mathematically locked zero-layout-shift HUD + instant seamless manual takeover
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ArrowDownToLine, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Truck } from "lucide-react";
import { getTheme, setTheme, subscribeTheme } from "../../utils/theme";

const TROLLEY_MIN = 486;
const TROLLEY_MAX = 614;
const SITE_MIN = 478;
const SITE_MAX = 582;
const SITE_DROP_X = 528;
const STAGING_X = 605;
const TRUCK_HUB_X = 748;
const TRUCK_PALLET_X = 612;
const MAX_FLOORS = 4;
const MAX_STOCK = 3;
const JIB_Y = 32;
const TROLLEY_BOTTOM_Y = JIB_Y + 4; // 36
const HOOK_OFFSET = 22;
const PODIUM_TOP_Y = 124;
const FLOOR_HEIGHT = 15;
const REST_CABLE = 24;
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

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutSine(t) {
  const c = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

function easeInOutCubic(t) {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function getPickupCable(stockCount) {
  const beamIdx = Math.max(0, stockCount - 1);
  const topBeamY = 152 - beamIdx * 4.4;
  return Math.max(30, Math.round(topBeamY - TROLLEY_BOTTOM_Y - HOOK_OFFSET));
}

function getDropCable(floorCount) {
  const roofY = PODIUM_TOP_Y - floorCount * FLOOR_HEIGHT;
  return Math.max(16, roofY - TROLLEY_BOTTOM_Y - HOOK_OFFSET);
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

  // Direct SVG refs updated at 60fps inside requestAnimationFrame (zero React re-render overhead)
  const svgRef = useRef(null);
  const trolleyRef = useRef(null);
  const pendulumRef = useRef(null);
  const cableRef = useRef(null);
  const hookRef = useRef(null);
  const truckTrackRef = useRef(null);
  const truckDirRef = useRef(null);
  const truckWheelFrontRef = useRef(null);
  const truckWheelRearRef = useRef(null);
  const dropGuideRef = useRef(null);
  const hoistCageRef = useRef(null);
  const roofWorkerRef = useRef(null);
  const groundWorkerRef = useRef(null);
  const cityCarRef = useRef(null);
  const cityCarDirRef = useRef(null);
  const birdFlockRef = useRef(null);
  const shootingStarRef = useRef(null);

  // Discrete React UI states (only updated on real milestones)
  const [manual, setManual] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [carryingBeam, setCarryingBeam] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [floors, setFloors] = useState(1);
  const [steelStock, setSteelStock] = useState(1);
  const [truckPhase, setTruckPhase] = useState("idle"); // "idle" | "arriving" | "unloading" | "returning"
  const [sparkPos, setSparkPos] = useState({ key: 0, x: SITE_DROP_X, y: PODIUM_TOP_Y - FLOOR_HEIGHT });
  const [cabPingKey, setCabPingKey] = useState(0);
  const [activeRoleId, setActiveRoleId] = useState(null);
  const [hint, setHint] = useState("");
  const [autoNote, setAutoNote] = useState("Loading steel…");
  const [atMinX, setAtMinX] = useState(false);
  const [atMaxX, setAtMaxX] = useState(false);

  // Continuous 60fps simulation engine state
  const simRef = useRef({
    manual: false,
    dragging: false,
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
    truckDir: 1,
    truckInteractive: false,

    // Living diorama ambient actors
    hoistY: 146,
    roofWorkerX: 506,
    roofWorkerY: PODIUM_TOP_Y - FLOOR_HEIGHT,
    groundWorkerX: 584,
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
    if (truckDirRef.current) {
      truckDirRef.current.style.transform = `scaleX(${sim.truckDir})`;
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
    if (roofWorkerRef.current) {
      const bob = Math.abs(Math.sin(sim.elapsed * 4.4)) * -0.55;
      roofWorkerRef.current.style.transform = `translate(${sim.roofWorkerX.toFixed(2)}px, ${(sim.roofWorkerY + bob).toFixed(2)}px)`;
    }
    if (groundWorkerRef.current) {
      const bob = sim.truckStage === "idle" ? Math.abs(Math.sin(sim.elapsed * 3.6 + 1)) * -0.45 : 0;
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
        const roofY = PODIUM_TOP_Y - sim.floors * FLOOR_HEIGHT;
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
    if (sim.truckStage !== "idle") return;
    sim.truckStage = "arriving";
    sim.truckT = 0;
    sim.truckDir = 1;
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

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    if (reducedMotion) {
      setAutoNote("Static preview · use controls");
    }

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now) => {
      const dt = Math.min(0.2, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!reducedMotion) {
        sim.elapsed += dt;
      }

      // 1. Update Supplier delivery truck smoothly in BOTH Auto & Manual modes
      if (sim.truckStage === "arriving") {
        const duration = reducedMotion ? 0.12 : 1.75;
        sim.truckT += dt / duration;
        const u = easeInOutCubic(sim.truckT);
        sim.truckX = lerp(TRUCK_HUB_X, TRUCK_PALLET_X, u);
        sim.truckOpacity = clamp((TRUCK_HUB_X - sim.truckX) / 22, 0, 1);
        sim.truckDir = 1;
        if (sim.truckT >= 1) {
          sim.truckStage = "unloading";
          sim.truckT = 0;
          sim.truckX = TRUCK_PALLET_X;
          sim.truckOpacity = 1;
          setTruckPhase("unloading");
        }
      } else if (sim.truckStage === "unloading") {
        const duration = reducedMotion ? 0.1 : 0.72;
        sim.truckT += dt / duration;
        const targetBeams =
          sim.truckT >= 0.62 ? 3 : sim.truckT >= 0.36 ? 2 : sim.truckT >= 0.14 ? 1 : sim.steelStock;
        if (targetBeams > sim.steelStock) {
          sim.steelStock = Math.min(MAX_STOCK, targetBeams);
          setSteelStock(sim.steelStock);
        }
        if (sim.truckT >= 1) {
          if (sim.steelStock < MAX_STOCK) {
            sim.steelStock = MAX_STOCK;
            setSteelStock(MAX_STOCK);
          }
          if (sim.manual && sim.floors < MAX_FLOORS && !sim.carryingBeam) {
            sim.carryingBeam = true;
            setCarryingBeam(true);
          }
          if (sim.truckInteractive) {
            setHint("Restocked +3 beams · ready to hoist");
          } else {
            setAutoNote("Restocked +3 beams");
          }
          sim.truckStage = "returning";
          sim.truckT = 0;
          sim.truckDir = -1;
          setTruckPhase("returning");
        }
      } else if (sim.truckStage === "returning") {
        const duration = reducedMotion ? 0.12 : 1.55;
        sim.truckT += dt / duration;
        const u = easeInOutCubic(sim.truckT);
        sim.truckX = lerp(TRUCK_PALLET_X, TRUCK_HUB_X, u);
        sim.truckOpacity = clamp((TRUCK_HUB_X - sim.truckX) / 22, 0, 1);
        sim.truckDir = -1;
        if (sim.truckT >= 1) {
          sim.truckStage = "idle";
          sim.truckT = 0;
          sim.truckX = TRUCK_HUB_X;
          sim.truckOpacity = 0;
          sim.truckDir = 1;
          setTruckPhase("idle");
        }
      }

      // 2. Update Crane rig (Autonomous fluid choreography OR Manual silky control)
      if (!sim.manual && !reducedMotion) {
        if (sim.autoStage === "introWait") {
          sim.autoT += dt / 0.55;
          if (sim.autoT >= 1) {
            if (sim.floors >= MAX_FLOORS) {
              sim.autoStage = "celebrate";
              sim.autoT = 0;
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
          sim.autoT += dt / 1.45;
          const u = easeInOutSine(sim.autoT);
          sim.trolleyX = lerp(sim.stageStartX, STAGING_X, u);
          sim.cableLen = lerp(sim.stageStartCable, REST_CABLE, easeInOutSine(Math.min(1, sim.autoT * 1.4)));
          if (sim.autoT >= 1) {
            sim.trolleyX = STAGING_X;
            sim.cableLen = REST_CABLE;
            sim.autoT = 0;
            if (sim.floors >= MAX_FLOORS) {
              sim.autoStage = "celebrate";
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
          if (sim.steelStock > 0) {
            sim.autoStage = "dipPickup";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
            sim.stageTargetCable = getPickupCable(sim.steelStock);
            setAutoNote("Loading steel beam…");
          } else if (sim.truckStage === "idle") {
            startTruckDelivery(false);
          }
        } else if (sim.autoStage === "dipPickup") {
          sim.autoT += dt / 1.05;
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
          sim.autoT += dt / 2.1;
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
          sim.autoT += dt / 1.0;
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
          sim.autoT += dt / 0.9;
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
        } else if (sim.autoStage === "celebrate") {
          sim.autoT += dt / 4.4;
          if (sim.autoT >= 1) {
            sim.floors = 0;
            sim.steelStock = 1;
            sim.carryingBeam = false;
            setFloors(0);
            setSteelStock(1);
            setCarryingBeam(false);
            sim.autoStage = "dipPickup";
            sim.autoT = 0;
            sim.stageStartCable = sim.cableLen;
            sim.stageTargetCable = getPickupCable(1);
            setAutoNote("New tower · loading steel…");
          }
        }
      } else if (sim.manual) {
        const followRate = reducedMotion ? 60 : sim.dragging ? 26 : 10;
        const alpha = 1 - Math.exp(-followRate * dt);
        sim.trolleyX = lerp(sim.trolleyX, sim.manualTargetX, alpha);
        if (Math.abs(sim.trolleyX - sim.manualTargetX) < 0.05) {
          sim.trolleyX = sim.manualTargetX;
        }

        if (sim.manualAction === "lowering") {
          const duration = reducedMotion ? 0.08 : 0.55;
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
                setHint("Steel empty · click Restock");
              }
            } else {
              setHint("Slide crane left over site frame");
            }
            sim.manualAction = "retracting";
            sim.manualT = 0;
            sim.manualStartCable = sim.cableLen;
          }
        } else if (sim.manualAction === "retracting") {
          const duration = reducedMotion ? 0.08 : 0.45;
          sim.manualT += dt / duration;
          sim.cableLen = lerp(sim.manualStartCable, REST_CABLE, easeInOutSine(sim.manualT));
          if (sim.manualT >= 1) {
            sim.cableLen = REST_CABLE;
            sim.manualAction = "idle";
            setDropping(false);
            if (sim.steelStock > 0 && sim.floors < MAX_FLOORS) {
              sim.carryingBeam = true;
              setCarryingBeam(true);
            }
          }
        } else {
          sim.cableLen = lerp(sim.cableLen, REST_CABLE, 1 - Math.exp(-9 * dt));
        }
      }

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
        const targetLag = clamp(-rawVelX * 0.065 + clampedAccel * 0.004, -10, 10);
        const springK = 28;
        const damping = 5.8;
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
        const hoistWave = (Math.sin(sim.elapsed * 0.62 - Math.PI / 2) + 1) / 2;
        const targetHoistY = lerp(148, hoistTopY, easeInOutSine(hoistWave));
        sim.hoistY = lerp(sim.hoistY, targetHoistY, 1 - Math.exp(-5 * dt));

        // Roof worker walks calmly inspecting active deck (steps near center on handover)
        const targetWorkerX =
          sim.floors >= MAX_FLOORS
            ? 508 + Math.sin(sim.elapsed * 0.5) * 10
            : 526 + Math.sin(sim.elapsed * 0.78) * 34;
        sim.roofWorkerX = lerp(sim.roofWorkerX, targetWorkerX, 1 - Math.exp(-4 * dt));
        sim.roofWorkerY = lerp(sim.roofWorkerY, targetRoofY, 1 - Math.exp(-7 * dt));

        // Ground logistics coordinator steps beside pallet to greet arriving truck
        const targetGroundX =
          sim.truckStage !== "idle" ? 589 : 582 + Math.sin(sim.elapsed * 0.55) * 5;
        sim.groundWorkerX = lerp(sim.groundWorkerX, targetGroundX, 1 - Math.exp(-4.5 * dt));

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
      }

      syncDomFromSim(sim);
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const activeRole = SITE_ROLES.find((r) => r.id === activeRoleId) ?? null;
  const isComplete = floors >= MAX_FLOORS;
  const needsRestock = steelStock <= 0 && !isComplete;
  const truckBusy = truckPhase !== "idle";
  const currentRoofY = PODIUM_TOP_Y - floors * FLOOR_HEIGHT;
  const completionPct = Math.round((floors / MAX_FLOORS) * 100);
  const elevationMeters = 6 + floors * 6;

  function updateEdgeLimits(targetX) {
    setAtMinX(targetX <= TROLLEY_MIN);
    setAtMaxX(targetX >= TROLLEY_MAX);
  }

  function enterManualMode() {
    const sim = simRef.current;
    if (!sim.manual) {
      sim.manual = true;
      sim.manualTargetX = clamp(sim.trolleyX, TROLLEY_MIN, TROLLEY_MAX);
      sim.manualAction = "idle";
      setManual(true);
      setDropping(false);
      updateEdgeLimits(sim.manualTargetX);
      if (sim.steelStock > 0 && sim.floors < MAX_FLOORS && !sim.carryingBeam) {
        sim.carryingBeam = true;
        setCarryingBeam(true);
      }
    }
  }

  function clientToSvgX(clientX) {
    const svg = svgRef.current;
    if (!svg) return simRef.current.trolleyX;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return simRef.current.trolleyX;
    return ((clientX - rect.left) / rect.width) * 900;
  }

  function handlePointerDownJib(event) {
    const sim = simRef.current;
    if (sim.manualAction !== "idle") return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    enterManualMode();
    sim.dragging = true;
    setDragging(true);
    setHint("");
    const target = clamp(clientToSvgX(event.clientX), TROLLEY_MIN, TROLLEY_MAX);
    sim.manualTargetX = target;
    updateEdgeLimits(target);
  }

  function handlePointerMoveJib(event) {
    const sim = simRef.current;
    if (!sim.dragging) return;
    const target = clamp(clientToSvgX(event.clientX), TROLLEY_MIN, TROLLEY_MAX);
    sim.manualTargetX = target;
    updateEdgeLimits(target);
  }

  function handlePointerUpJib(event) {
    const sim = simRef.current;
    if (!sim.dragging) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    sim.dragging = false;
    setDragging(false);
  }

  function nudgeTrolley(delta) {
    const sim = simRef.current;
    if (sim.manualAction !== "idle") return;
    enterManualMode();
    setHint("");
    const target = clamp(sim.manualTargetX + delta, TROLLEY_MIN, TROLLEY_MAX);
    sim.manualTargetX = target;
    updateEdgeLimits(target);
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
    updateEdgeLimits(dropX);

    const canPlace = dropX >= SITE_MIN && dropX <= SITE_MAX;
    if (sim.floors >= MAX_FLOORS && canPlace) {
      setHint("Building complete · click Rebuild");
      return;
    }
    if (canPlace && sim.steelStock <= 0) {
      setHint("Out of steel · click Restock");
      return;
    }

    sim.carryingBeam = sim.steelStock > 0 && sim.floors < MAX_FLOORS;
    setCarryingBeam(sim.carryingBeam);
    sim.manualAction = "lowering";
    sim.manualT = 0;
    sim.manualStartCable = sim.cableLen;
    sim.manualTargetCable = canPlace ? getDropCable(sim.floors) : 90;
    sim.manualCanPlace = canPlace;
    setDropping(true);
    setHint("");
  }

  function handleRebuild() {
    const sim = simRef.current;
    sim.manual = true;
    sim.manualAction = "idle";
    sim.floors = 0;
    sim.steelStock = 2;
    sim.carryingBeam = true;
    sim.manualTargetX = SITE_DROP_X;
    setManual(true);
    setDropping(false);
    setFloors(0);
    setSteelStock(2);
    setCarryingBeam(true);
    setActiveRoleId(null);
    updateEdgeLimits(SITE_DROP_X);
    setHint("Site cleared · drop beams to build");
  }

  function handleToggleAuto() {
    const sim = simRef.current;
    if (sim.manualAction !== "idle") return;
    if (sim.manual) {
      sim.manual = false;
      sim.autoStage = "moveToStaging";
      sim.autoT = 0;
      sim.stageStartX = sim.trolleyX;
      sim.stageStartCable = sim.cableLen;
      if (sim.carryingBeam && sim.floors < MAX_FLOORS && sim.steelStock > 0) {
        sim.autoStage = "hoistAndGlide";
        sim.autoT = 0.35;
        sim.stageStartX = sim.trolleyX;
        sim.stageStartCable = sim.cableLen;
        setAutoNote(`Hoisting Floor ${sim.floors + 1}/${MAX_FLOORS}…`);
      } else {
        setAutoNote("Resuming live crew…");
      }
      setManual(false);
      setHint("");
      setActiveRoleId(null);
    } else {
      enterManualMode();
      setHint("Manual mode · drag crane or Drop");
    }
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
    if (role.id === "Applicant" && !isComplete && simRef.current.manual && simRef.current.manualAction === "idle") {
      triggerDrop(SITE_DROP_X);
    }
  }

  function handleBuildingKeyDown(event, role) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleSelectBuilding(role);
    }
  }

  function handleSceneKeyDown(event) {
    if (event.key === "ArrowLeft") {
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
      className="construction-scene"
      data-mode={mode}
      data-manual={manual ? "true" : undefined}
      data-dragging={dragging ? "true" : undefined}
      data-energy={Math.min(4, Math.max(0, Number(formProgress) || 0))}
      aria-label="Interactive WASLA construction site"
      onKeyDown={handleSceneKeyDown}
    >
      <svg
        ref={svgRef}
        className="construction-svg"
        viewBox="0 0 900 180"
        preserveAspectRatio="xMidYMax meet"
        focusable="false"
      >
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
          onClick={() => setTheme(isDark ? "light" : "dark")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setTheme(isDark ? "light" : "dark");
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
            <g ref={hoistCageRef} className="sky-hoist-cage-rig">
              <rect className="sky-hoist-cage" x="461" y="-8" width="8.5" height="8" rx="1" />
              <line className="sky-hoist-bar" x1="462.5" y1="-4.5" x2="468" y2="-4.5" />
            </g>
          </g>

          {/* Architectural Elevation Measure Tick */}
          <g className="sky-elevation-gauge" aria-hidden="true">
            <line x1="457" y1={currentRoofY} x2="468" y2={currentRoofY} />
            <text x="454" y={currentRoofY + 3} textAnchor="end">+{elevationMeters}m</text>
          </g>

          {/* 3. Field Crew (Engineer / Worker) — Interactive Buildable Construction Site */}
          <g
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
              <line className="sky-worker-legs" x1="-1.2" y1="-3.5" x2="-1.6" y2="0" />
              <line className="sky-worker-legs" x1="1.2" y1="-3.5" x2="1.6" y2="0" />
              <rect className="sky-worker-vest" x="-2.4" y="-8" width="4.8" height="4.8" rx="1.2" />
              <circle className="sky-worker-head" cx="0" cy="-9.5" r="1.6" />
              <path className="sky-worker-helmet" d="M-2.2-9.8a2.2 2.2 0 0 1 4.4 0Z" />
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
            <line ref={dropGuideRef} className="sky-drop-guide" x1="528" y1="84" x2="528" y2="107" style={{ opacity: 0 }} />
          </g>

          {/* Animated Ground Logistics Coordinator near the steel staging pallet */}
          <g ref={groundWorkerRef} className="sky-worker-rig" aria-hidden="true">
            <line className="sky-worker-legs" x1="-1.2" y1="-3.5" x2="-1.5" y2="0" />
            <line className="sky-worker-legs" x1="1.2" y1="-3.5" x2="1.5" y2="0" />
            <rect className="sky-worker-vest" x="-2.4" y="-8" width="4.8" height="4.8" rx="1.2" />
            <circle className="sky-worker-head" cx="0" cy="-9.5" r="1.6" />
            <path className="sky-worker-helmet" d="M-2.2-9.8a2.2 2.2 0 0 1 4.4 0Z" />
          </g>

          {/* Live staging pallet showing real remaining steel beams (0..3) */}
          <g className="sky-staging-beams" aria-hidden="true">
            <line className="sky-pallet-base" x1="590" y1="157" x2="620" y2="157" />
            {stockBeams.map((i) => (
              <rect
                key={i}
                className="sky-stock-beam"
                x={593 + i * 1.2}
                y={152 - i * 4.4}
                width={24 - i * 2.4}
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
        <g className="crane-frame">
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
            </g>

            <rect
              className="crane-drag-rail"
              x="472"
              y="14"
              width="156"
              height="36"
              rx="6"
              onPointerDown={handlePointerDownJib}
              onPointerMove={handlePointerMoveJib}
              onPointerUp={handlePointerUpJib}
              onPointerCancel={handlePointerUpJib}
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
                  className="crane-trolley-body crane-trolley-handle"
                  x="-11"
                  y="-3"
                  width="22"
                  height="7"
                  rx="2"
                  onPointerDown={handlePointerDownJib}
                  onPointerMove={handlePointerMoveJib}
                  onPointerUp={handlePointerUpJib}
                  onPointerCancel={handlePointerUpJib}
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
                      className="crane-hook-rig"
                      onClick={() => triggerDrop(manual ? undefined : SITE_DROP_X)}
                    >
                      <rect className="crane-pulley" x="-4.5" y="-3" width="9" height="6" rx="1.5" />
                      <path className="crane-sling" d="M0 3v4m-16 9 16-9 16 9" />
                      {carryingBeam && (
                        <>
                          <rect className="crane-load" x="-22" y="16" width="44" height="6" rx="1.5" />
                          <line className="crane-load-highlight" x1="-18" y1="18" x2="18" y2="18" />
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
          <g ref={truckDirRef} className="sky-truck-dir">
            {(truckPhase === "arriving" || truckPhase === "returning") && (
              <path className="sky-truck-beam" d="M-17 148.5l-18-3.5v10l18-2.5Z" />
            )}
            <rect className="sky-truck-bed" x="-4" y="147" width="26" height="7" rx="1.2" />
            {truckPhase === "arriving" && (
              <g className="sky-truck-cargo">
                <rect x="-1" y="143.5" width="20" height="3" rx="0.8" />
                <rect x="1" y="140" width="16" height="3" rx="0.8" />
                <rect x="3" y="136.5" width="12" height="3" rx="0.8" />
              </g>
            )}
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

      {/* Zero-layout-shift fixed-height HUD bar */}
      <div className="sky-hud">
        <div className="sky-hud-status" role="status" aria-live="polite">
          {hint ? (
            <>
              <span className="sky-hud-badge" data-complete={isComplete ? "true" : undefined}>
                {isComplete ? "100%" : `Steel ${steelStock}/${MAX_STOCK}`}
              </span>
              <span className="sky-hud-copy" title={hint}>{hint}</span>
            </>
          ) : activeRole ? (
            <>
              <span className="sky-hud-badge">{activeRole.label}</span>
              <span className="sky-hud-copy" title={activeRole.summary}>{activeRole.summary}</span>
              {mode === "sign-in" && isDevPreview && activeRole.demoEmail && typeof onFillDemoEmail === "function" && (
                <button
                  type="button"
                  className="sky-hud-link"
                  onClick={() => onFillDemoEmail(activeRole.demoEmail)}
                >
                  Demo email
                </button>
              )}
              {mode === "sign-up" && activeRole.signupType && (
                <span className="sky-hud-selected">Selected</span>
              )}
            </>
          ) : (
            <>
              <span className="sky-hud-badge" data-complete={isComplete ? "true" : undefined}>
                {!manual && <span className="sky-live-dot" aria-hidden="true" />}
                {isComplete ? "100%" : `${completionPct}% · ${steelStock}/${MAX_STOCK}`}
              </span>
              <span className="sky-hud-copy" title={!manual ? autoNote : undefined}>
                {!manual
                  ? autoNote
                  : isComplete
                    ? "4/4 floors · handover ready"
                    : "Drag crane · Click buildings"}
              </span>
            </>
          )}
        </div>

        <div className="sky-hud-controls" role="group" aria-label="Tower crane and supply controls">
          <button
            type="button"
            className="sky-ctrl-btn"
            aria-label="Move crane trolley left"
            disabled={dropping || (manual && atMinX)}
            onClick={() => nudgeTrolley(-22)}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          {isComplete ? (
            <button
              type="button"
              className="sky-ctrl-btn sky-ctrl-btn--primary"
              onClick={handleRebuild}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Rebuild</span>
            </button>
          ) : needsRestock ? (
            <button
              type="button"
              className="sky-ctrl-btn sky-ctrl-btn--primary"
              disabled={truckBusy}
              onClick={dispatchSupplyTruck}
            >
              <Truck size={13} aria-hidden="true" />
              <span>{truckBusy ? "En route" : "Restock"}</span>
            </button>
          ) : (
            <button
              type="button"
              className="sky-ctrl-btn sky-ctrl-btn--primary"
              disabled={dropping}
              onClick={() => triggerDrop(manual ? undefined : SITE_DROP_X)}
            >
              <ArrowDownToLine size={13} aria-hidden="true" />
              <span>{dropping ? "Placing" : "Drop beam"}</span>
            </button>
          )}
          <button
            type="button"
            className="sky-ctrl-btn"
            aria-label="Move crane trolley right"
            disabled={dropping || (manual && atMaxX)}
            onClick={() => nudgeTrolley(22)}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sky-ctrl-btn"
            title="Dispatch supplier delivery truck"
            aria-label="Dispatch supplier delivery truck"
            disabled={truckBusy || isComplete || steelStock >= MAX_STOCK}
            onClick={dispatchSupplyTruck}
          >
            <Truck size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="sky-ctrl-btn"
            title={manual ? "Resume automatic site cycle" : "Pause automatic site cycle"}
            aria-label={manual ? "Resume automatic site cycle" : "Pause automatic site cycle"}
            disabled={dropping}
            onClick={handleToggleAuto}
          >
            {manual ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </section>
  );
}

export default AnimatedConstruction;
