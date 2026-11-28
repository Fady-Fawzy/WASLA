import { createContext, useContext } from "react";

export const AccountExitContext = createContext(null);

export function useAccountExit() {
  const guard = useContext(AccountExitContext);
  return (action) => {
    if (guard?.current) guard.current(action);
    else action();
  };
}
