// This hook manages asynchronous resource loading, reload triggers and abort cleanup.
import { useCallback, useEffect, useRef, useState } from "react";

export function useAsyncResource(loader, deps = [], { immediate = true, initialData = null } = {}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(immediate));
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);
  // Callers waiting on a reload. A reload that a newer one supersedes keeps them waiting for the newer one.
  const waitersRef = useRef([]);

  // Resolves once the reload it started has finished (it never rejects: the failure is in `error`), so an
  // action can keep its buttons disabled until the screen shows the saved record.
  const reload = useCallback(
    () =>
      new Promise((resolve) => {
        waitersRef.current.push(resolve);
        setVersion((v) => v + 1);
      }),
    [],
  );

  useEffect(() => {
    if (!immediate) return undefined;
    const controller = new AbortController();
    const settle = (outcome) => {
      const waiting = waitersRef.current;
      waitersRef.current = [];
      waiting.forEach((resolve) => resolve(outcome));
    };
    setLoading(true);
    setError(null);
    Promise.resolve(loader(controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setLoading(false);
          settle({ ok: true });
        }
      })
      .catch((problem) => {
        if (!controller.signal.aborted && problem?.name !== "AbortError") {
          setError(problem);
          setLoading(false);
          settle({ ok: false, error: problem });
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [immediate, version, ...deps]);

  return { data, loading, error, reload, setData };
}
