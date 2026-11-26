// This public configuration controls deliberate demo identity switching.
const env = import.meta.env ?? {};
export const ENABLE_DEMO_ENGINEER_SWITCHER = env.VITE_DEMO_ENGINEER_SWITCHER == null
  ? Boolean(env.DEV)
  : env.VITE_DEMO_ENGINEER_SWITCHER === "true";
