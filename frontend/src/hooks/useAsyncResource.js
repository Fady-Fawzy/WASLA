// This hook manages asynchronous resource loading, reload triggers and abort cleanup.
import { useCallback, useEffect, useState } from "react";

export function useAsyncResource(loader, deps = [], { immediate = true, initialData = null } = {}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(immediate));
  const [error, setError] = useState(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!immediate) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    Promise.resolve(loader(controller.signal))
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((problem) => {
        if (!controller.signal.aborted && problem?.name !== "AbortError") {
          setError(problem);
          setLoading(false);
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [immediate, version, ...deps]);

  return { data, loading, error, reload, setData };
}
