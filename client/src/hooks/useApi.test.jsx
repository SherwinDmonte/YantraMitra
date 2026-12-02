import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';

import { useApi } from './useApi';

describe('useApi', () => {
  test('loads data, then reloads on demand', async () => {
    let n = 0;
    const fetcher = vi.fn(async () => ({ n: (n += 1) }));
    const { result } = renderHook(() => useApi(fetcher, []));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.data).toEqual({ n: 1 }));
    expect(result.current.loading).toBe(false);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toEqual({ n: 2 }));
  });

  test('aborts the previous request when the inputs change (no stale data)', async () => {
    const signals = [];
    const fetcher = vi.fn(
      (signal) =>
        new Promise((resolve) => {
          signals.push(signal);
          setTimeout(() => resolve(`page ${signals.length}`), 20);
        }),
    );
    const { result, rerender } = renderHook(({ page }) => useApi(fetcher, [page]), {
      initialProps: { page: 1 },
    });
    rerender({ page: 2 });
    await waitFor(() => expect(result.current.data).toBe('page 2'));
    expect(signals[0].aborted).toBe(true);
  });

  test('reports errors as a readable message', async () => {
    const fetcher = vi.fn(async () => {
      throw Object.assign(new Error('x'), {
        response: { status: 404, data: { message: 'Not found' } },
      });
    });
    const { result } = renderHook(() => useApi(fetcher, []));
    await waitFor(() => expect(result.current.error?.message).toBe('Not found'));
  });
});
