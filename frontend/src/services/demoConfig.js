// This public configuration controls deliberate demo identity switching.
const env = import.meta.env ?? {};
export const ENABLE_DEMO_ENGINEER_SWITCHER = env.VITE_DEMO_ENGINEER_SWITCHER == null
  ? Boolean(env.DEV)
  : env.VITE_DEMO_ENGINEER_SWITCHER === "true";

// No real Worker identity exists yet. Production always fails closed, even with a public flag.
export function workerDemoEnabled(environment = {}) {
  return environment.DEV === true && environment.PROD !== true &&
    environment.VITE_DEMO_WORKER_SWITCHER !== "false";
}
export const ENABLE_DEMO_WORKER_SWITCHER = workerDemoEnabled(env);
