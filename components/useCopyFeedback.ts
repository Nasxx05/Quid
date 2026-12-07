'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Manage temporary "Copied" UI state for clipboard actions with automatic timer cleanup.
 */
export function useCopyFeedback<T = boolean>(resetMs = 1500) {
  const [copiedValue, setCopiedValue] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (text: string, marker: T) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      try {
        await navigator.clipboard.writeText(text);
        setCopiedValue(marker);
        timerRef.current = setTimeout(() => {
          setCopiedValue((prev) => (prev === marker ? null : prev));
        }, resetMs);
      } catch {
        setCopiedValue(null);
      }
    },
    [resetMs]
  );

  return { copiedValue, copy };
}
