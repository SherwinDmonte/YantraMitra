import { useCallback, useEffect, useRef, useState } from 'react';

import { parseApiError } from '../lib/api';

/**
 * Load data from the API with loading / error / reload handling.
 *
 *   const { data, loading, error, reload } =
 *     useApi((signal) => service.list(params, { signal }), [page, search]);
 *
 * - `deps` must be primitives (they form the request key).
 * - Cancels the in-flight request when inputs change or the component unmounts.
 * - Keeps the previous data while a new request loads (no flash of empty content).
 * - `loading` is derived: true until a response for the *current* key arrives.
 */
export function useApi(fetcher, deps = []) {
  const [reloadCount, setReloadCount] = useState(0);
  const key = JSON.stringify([...deps, reloadCount]);
  const [state, setState] = useState({ key: null, data: null, error: null });

  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    const controller = new AbortController();
    fetcherRef
      .current(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ key, data, error: null });
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.code === 'ERR_CANCELED') return;
        setState((s) => ({ key, data: s.data, error: parseApiError(err) }));
      });
    return () => controller.abort();
  }, [key]);

  const reload = useCallback(() => setReloadCount((n) => n + 1), []);
  const isCurrent = state.key === key;

  return {
    data: state.data,
    loading: !isCurrent,
    error: isCurrent ? state.error : null,
    reload,
  };
}
