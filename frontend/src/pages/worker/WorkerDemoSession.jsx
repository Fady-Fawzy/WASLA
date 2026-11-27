// Shared in-memory preview only. No authentication, browser storage or backend persistence.
import { createContext, useContext, useRef, useState } from "react";
import { ENABLE_DEMO_WORKER_SWITCHER } from "../../services/demoConfig";
import { createWorkerDemo } from "./demoData";
import { reviewWorkerCompletion, updateWorkerDemo } from "./workerState";

const WorkerDemoContext = createContext(null);

export default function WorkerDemoSession({ children }) {
  const [state, setState] = useState(() => ENABLE_DEMO_WORKER_SWITCHER ? createWorkerDemo() : null);
  const current = useRef(state);
  const [workerId, setWorkerId] = useState(() => ENABLE_DEMO_WORKER_SWITCHER ? "WRK-01" : null);
  function execute(actor, command, reviewer = false) {
    if (!ENABLE_DEMO_WORKER_SWITCHER || !state) throw Error("Worker demo access is development-only.");
    // Compute before setting state so callers can handle validation errors in their existing forms.
    const next = reviewer ? reviewWorkerCompletion(current.current, actor, command) : updateWorkerDemo(current.current, actor, command);
    current.current = next;
    setState(next);
  }
  return <WorkerDemoContext.Provider value={{ state, workerId, setWorkerId, execute }}>{children}</WorkerDemoContext.Provider>;
}

export function useWorkerDemoSession() {
  const session = useContext(WorkerDemoContext);
  if (!session) throw Error("Worker review demo session is unavailable.");
  return session;
}
