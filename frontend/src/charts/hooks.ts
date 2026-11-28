import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

/**
 * Container width in CSS px, tracked with ResizeObserver, so charts lay out in real pixels (labels keep their size on a
 * 320px phone instead of shrinking with a scaled viewBox). Falls back to `fallback` where ResizeObserver is absent (jsdom).
 */
export function useContainerWidth(fallback = 640): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(fallback);
  // Measure before first paint so a narrow phone never flashes a chart laid out at the fallback width (transient overflow).
  useLayoutEffect(() => {
    const w = ref.current?.getBoundingClientRect().width;
    if (w && w > 0) setWidth(Math.max(240, Math.round(w)));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setWidth(Math.max(240, Math.round(w)));
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, []);
  return [ref, width];
}

export interface TipState<T> {
  x: number;
  y: number;
  data: T;
}

/** A hovered/focused mark and where to anchor its tooltip (container coordinates). */
export function useTip<T>(): { tip: TipState<T> | null; show: (x: number, y: number, data: T) => void; hide: () => void } {
  const [tip, setTip] = useState<TipState<T> | null>(null);
  const show = useCallback((x: number, y: number, data: T) => {
    setTip({ x, y, data });
  }, []);
  const hide = useCallback(() => {
    setTip(null);
  }, []);
  return { tip, show, hide };
}

/**
 * Roving tabindex across a chart's marks: one tab stop; arrows / Home / End move between marks; Escape clears the
 * tooltip. Marks register themselves by index so focus can be moved without touching the DOM tree.
 */
export function useRoving(count: number, onActivate?: (index: number) => void) {
  const [active, setActive] = useState(0);
  const refs = useRef<(Element | null)[]>([]);
  const move = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(count - 1, next));
      setActive(clamped);
      const el = refs.current[clamped];
      if (el instanceof SVGElement || el instanceof HTMLElement) el.focus();
      onActivate?.(clamped);
    },
    [count, onActivate],
  );
  const onKeyDown = useCallback(
    (event: KeyboardEvent, index: number) => {
      const keys: Record<string, number> = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: count - 1 };
      const next = keys[event.key];
      if (next === undefined) return;
      event.preventDefault();
      move(next);
    },
    [count, move],
  );
  const register = useCallback(
    (index: number) => (el: Element | null) => {
      refs.current[index] = el;
    },
    [],
  );
  return { active, setActive, onKeyDown, register };
}
