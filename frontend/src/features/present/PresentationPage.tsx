import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useSeries } from "../../app/series-context";
import { DataGate } from "../../components/DataGate";
import type { Dataset } from "../../data/dataset";
import { buildCtx, chaptersFor, ROUTES, type RouteId } from "./chapters";

const isRoute = (v: string | null): v is RouteId =>
  ROUTES.some((r) => r.id === v);
const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * Full-screen guided presentation. It renders the same verified data as the rest of the application (nothing here is a
 * slide image), in one of three timed routes. Navigation is by buttons or keyboard; the arrow keys are left alone while
 * focus is inside an interactive chart so the chart's own keyboard navigation keeps working.
 */
export function PresentationPage() {
  return <DataGate>{(dataset) => <Presentation ds={dataset} />}</DataGate>;
}

function Presentation({ ds }: { ds: Dataset }) {
  const [params, setParams] = useSearchParams();
  const route: RouteId = isRoute(params.get("route"))
    ? (params.get("route") as RouteId)
    : "5";
  const { state: seriesState, ensure: ensureSeries } = useSeries();
  useEffect(() => {
    ensureSeries();
  }, [ensureSeries]);
  const series = seriesState.status === "ready" ? seriesState.series : null;
  const ctx = useMemo(() => buildCtx(ds, series), [ds, series]);
  const slides = useMemo(() => chaptersFor(route), [route]);
  const rawSlide = Number.parseInt(params.get("slide") ?? "1", 10);
  const index =
    Math.min(
      Math.max(Number.isNaN(rawSlide) ? 1 : rawSlide, 1),
      slides.length,
    ) - 1;
  const current = slides[index];

  const [notes, setNotes] = useState(false);
  const [motionOff, setMotionOff] = useState(prefersReducedMotion);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const elapsedRef = useRef(0);
  const go = useCallback(
    (next: number, nextRoute: RouteId = route) => {
      const count = chaptersFor(nextRoute).length;
      const clamped = Math.min(Math.max(next, 0), count - 1);
      setParams(
        { route: nextRoute, slide: String(clamped + 1) },
        { replace: true },
      );
      elapsedRef.current = 0;
      setElapsed(0);
    },
    [route, setParams],
  );

  useEffect(() => {
    document.title = "Presentation · Wardline";
  }, []);

  // Land on the slide heading after every slide change so screen-reader users hear where they are.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, [index, route]);

  // Auto-advance: pause, resume and the slide's own timer. It stops at the last slide.
  const seconds = current?.seconds ?? 0;
  const last = slides.length - 1;
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      elapsedRef.current += 0.25;
      setElapsed(elapsedRef.current);
      if (elapsedRef.current < seconds) return;
      if (index >= last) setPlaying(false);
      else go(index + 1);
    }, 250);
    return () => {
      window.clearInterval(id);
    };
  }, [playing, seconds, index, last, go]);

  useEffect(() => {
    const onChange = (): void => {
      setFullscreen(document.fullscreenElement !== null);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    void (async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await rootRef.current?.requestFullscreen();
      } catch {
        // Full screen unsupported or refused by the browser: the presentation still works windowed.
      }
    })();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target : null;
      const inControl =
        target?.closest(
          'input, select, textarea, button, a, [role="button"]',
        ) !== null && target !== null;
      const inChart = target?.closest('[data-interactive="true"]') != null;
      // Arrow keys belong to a focused chart; Space and Enter belong to a focused control.
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        if (inChart || inControl) return;
        e.preventDefault();
        go(index + (e.key === "ArrowRight" ? 1 : -1));
      } else if (e.key === "PageDown" || (e.key === " " && !inControl)) {
        e.preventDefault();
        go(index + 1);
      } else if (e.key === "PageUp") {
        e.preventDefault();
        go(index - 1);
      } else if (e.key === "Home" && !inChart) {
        e.preventDefault();
        go(0);
      } else if (e.key === "End" && !inChart) {
        e.preventDefault();
        go(slides.length - 1);
      } else if (!inControl && e.key.toLowerCase() === "n") setNotes((v) => !v);
      else if (!inControl && e.key.toLowerCase() === "f") toggleFullscreen();
      else if (!inControl && e.key.toLowerCase() === "p") setPlaying((v) => !v);
      else if (!inControl && e.key.toLowerCase() === "a")
        setMotionOff((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [go, index, slides.length, toggleFullscreen]);

  if (!current) return null;
  const { chapter } = current;
  const Slide = chapter.Slide;
  const total = slides.reduce((a, s) => a + s.seconds, 0);
  const before = slides.slice(0, index).reduce((a, s) => a + s.seconds, 0);

  return (
    <div
      ref={rootRef}
      className="wl-pres"
      data-motion={motionOff ? "off" : "on"}
      data-fullscreen={fullscreen ? "true" : undefined}
    >
      <header className="wl-pres__top">
        <p className="wl-pres__brand">
          Wardline <span>presentation</span>
        </p>
        <div
          className="wl-pres__routes"
          role="radiogroup"
          aria-label="Demonstration route"
        >
          {ROUTES.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={route === r.id}
              title={r.label}
              className="wl-pres__btn"
              onClick={() => {
                go(0, r.id);
              }}
            >
              {r.minutes} min
            </button>
          ))}
        </div>
        <Link className="wl-pres__btn" to="/">
          Exit
        </Link>
      </header>

      <div
        className="wl-pres__progress"
        role="progressbar"
        aria-label={`Chapter ${index + 1} of ${slides.length}`}
        aria-valuemin={1}
        aria-valuemax={slides.length}
        aria-valuenow={index + 1}
        aria-valuetext={`Chapter ${chapter.n}, ${chapter.title}: slide ${index + 1} of ${slides.length}`}
      >
        {slides.map((s, i) => (
          <span
            key={s.chapter.n}
            className="wl-pres__seg"
            data-state={i < index ? "done" : i === index ? "now" : "todo"}
          />
        ))}
      </div>

      <main className="wl-pres__main" id="main">
        <p className="wl-pres__chapter">
          <span className="num">{String(chapter.n).padStart(2, "0")}</span> /{" "}
          {String(15).padStart(2, "0")} ·{" "}
          {ROUTES.find((r) => r.id === route)?.label}
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="wl-pres__h1">
          {chapter.title}
        </h1>
        <div
          key={`${route}-${chapter.n}`}
          className="wl-pres__slide"
          tabIndex={0}
          aria-label="Slide content"
        >
          <Slide ctx={ctx} />
        </div>
        {notes && (
          <aside className="wl-pres__notes" aria-label="Presenter notes">
            <h2>Presenter notes · about {current.seconds} s</h2>
            <ul>
              {chapter.notes(ctx).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </aside>
        )}
      </main>

      <footer className="wl-pres__bar">
        <button
          type="button"
          className="wl-pres__btn"
          onClick={() => {
            go(index - 1);
          }}
          disabled={index === 0}
        >
          ← Previous
        </button>
        <button
          type="button"
          className="wl-pres__btn wl-pres__btn--primary"
          onClick={() => {
            go(index + 1);
          }}
          disabled={index >= slides.length - 1}
        >
          Next →
        </button>
        <span className="wl-pres__count" role="status">
          Slide {index + 1} of {slides.length} ·{" "}
          {clock(before + Math.min(elapsed, seconds))} of {clock(total)}
        </span>
        <button
          type="button"
          className="wl-pres__btn"
          aria-pressed={playing}
          onClick={() => {
            setPlaying((v) => !v);
          }}
        >
          {playing ? "Pause" : "Auto-advance"}
        </button>
        <button
          type="button"
          className="wl-pres__btn"
          aria-pressed={!motionOff}
          onClick={() => {
            setMotionOff((v) => !v);
          }}
        >
          Animation: {motionOff ? "off" : "on"}
        </button>
        <button
          type="button"
          className="wl-pres__btn"
          aria-pressed={notes}
          onClick={() => {
            setNotes((v) => !v);
          }}
        >
          Notes
        </button>
        <button
          type="button"
          className="wl-pres__btn"
          onClick={toggleFullscreen}
          disabled={
            typeof document.documentElement.requestFullscreen !== "function"
          }
        >
          {fullscreen ? "Leave full screen" : "Full screen"}
        </button>
        <p className="wl-pres__keys">
          ← → or Space: move · N notes · F full screen · P auto-advance · A
          animation · arrows stay with a focused chart
        </p>
      </footer>
      {playing && (
        <div
          className="wl-pres__timer"
          aria-hidden="true"
          style={{
            ["--p" as string]: `${Math.min(100, (elapsed / Math.max(1, seconds)) * 100)}%`,
          }}
        />
      )}
    </div>
  );
}
