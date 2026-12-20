/**
 * Tab bar — a phone-style bottom tab bar. The chosen tab's icon fills in and lifts, and a
 * liquid blob slides under it: it stretches while it travels and a small droplet trails
 * behind and merges back in when it stops. In the middle sits a floating action button in
 * a notch; it turns into an × and fans three actions out above it in an arc, over a dimmed
 * screen.
 *
 * Keyboard: Tab reaches every button, Left and Right move between tabs, the action button
 * opens a menu you can walk with the arrow keys, and Esc or a tap on the dim screen closes
 * it. With reduced motion the blob jumps and the actions simply fade in.
 *
 *   <TabBar
 *     tabs={[
 *       { id: "home", label: "Home", icon: <HomeLine />, iconActive: <HomeSolid /> },
 *       { id: "trips", label: "Trips", icon: <CaseLine />, iconActive: <CaseSolid /> },
 *       …
 *     ]}
 *     actions={[{ id: "trip", label: "New trip", icon: <PlaneIcon /> }, …]}
 *     onChange={(id) => setScreen(id)}
 *     onAction={(id) => console.log(id)}
 *   />
 *
 * Place it at the bottom of your app (for example in a position: fixed wrapper). The dim
 * screen is position: fixed too, so inside a mockup give the frame a transform to hold it.
 * No libraries: React, requestAnimationFrame, an SVG filter and one CSS file (tab-bar.css).
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import "./tab-bar.css";

export type TabBarTab = { id: string; label: string; icon: ReactNode; iconActive?: ReactNode };
export type TabBarAction = { id: string; label: string; icon: ReactNode };

type Props = {
  tabs: TabBarTab[];
  /** up to 3 actions fanned out from the centre button; leave empty for no button */
  actions?: TabBarAction[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  onAction?: (id: string) => void;
  /** the centre button's name for screen readers */
  fabLabel?: string;
  label?: string;
  className?: string;
};

const ANGLES = [-150, -90, -30]; // degrees: up-left, up, up-right

export function TabBar({ tabs, actions = [], value, defaultValue, onChange, onAction, fabLabel = "Create", label = "Main", className = "" }: Props) {
  const raw = useId();
  const uid = raw.replace(/[^a-zA-Z0-9]/g, "");
  const [inner, setInner] = useState(defaultValue ?? tabs[0]?.id);
  const current = value ?? inner;
  const [fab, setFab] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const goTo = useRef<((i: number, snap?: boolean) => void) | null>(null);

  const half = actions.length ? Math.ceil(tabs.length / 2) : tabs.length;
  const index = Math.max(0, tabs.findIndex((t) => t.id === current));

  const select = (id: string) => {
    if (value === undefined) setInner(id);
    onChange?.(id);
  };

  // the blob: a spring on x, a softer spring for the trailing droplet, stretch from speed
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const main = el.querySelector<HTMLElement>(".tbb-blob-a")!;
    const drop = el.querySelector<HTMLElement>(".tbb-blob-b")!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const a = { x: 0, v: 0 }, b = { x: 0, v: 0 };
    let goal = 0, raf = 0, last = 0;

    const paint = () => {
      const s = Math.min(0.55, Math.abs(a.v) * 0.035);
      main.style.transform = `translate3d(${a.x.toFixed(2)}px,0,0) scale(${(1 + s).toFixed(3)},${(1 - s * 0.45).toFixed(3)})`;
      drop.style.transform = `translate3d(${b.x.toFixed(2)}px,0,0) scale(${(0.62 + Math.min(0.3, Math.abs(a.x - b.x) * 0.006)).toFixed(3)})`;
    };
    const step = (now: number) => {
      raf = 0;
      if (document.hidden) { a.x = b.x = goal; a.v = b.v = 0; paint(); return; }
      const f = last ? Math.min(2, Math.max(0.25, (now - last) / 16.67)) : 1;
      last = now;
      let moving = false;
      for (const [p, k, d] of [[a, 0.12, 0.72], [b, 0.05, 0.82]] as const) {
        p.v += ((goal - p.x) * k - p.v * 2 * Math.sqrt(k) * d) * f;
        p.x += p.v * f;
        if (Math.abs(goal - p.x) < 0.2 && Math.abs(p.v) < 0.2) { p.x = goal; p.v = 0; } else moving = true;
      }
      paint();
      if (moving) raf = requestAnimationFrame(step);
      else last = 0;
    };
    const centre = (i: number) => {
      const t = el.querySelectorAll<HTMLElement>(".tbb-tab")[i];
      return t ? t.offsetLeft + t.offsetWidth / 2 : 0;
    };
    goTo.current = (i, snap = false) => {
      goal = centre(i);
      if (snap || reduce) { a.x = b.x = goal; a.v = b.v = 0; paint(); return; }
      if (!raf) raf = requestAnimationFrame(step);
    };
    const ro = new ResizeObserver(() => {
      const i = Array.from(el.querySelectorAll(".tbb-tab")).findIndex((t) => t.getAttribute("aria-current") === "page");
      goTo.current?.(Math.max(0, i), true);
      el.classList.add("is-ready");
    });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); goTo.current = null; };
  }, []);

  useEffect(() => { goTo.current?.(index); }, [index]);

  // the action menu: focus the first action, Esc closes
  useEffect(() => {
    if (!fab) return;
    const first = root.current?.querySelector<HTMLElement>(".tbb-action");
    const t = setTimeout(() => first?.focus({ preventScroll: true }), 40);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setFab(false);
      root.current?.querySelector<HTMLElement>(".tbb-fab")?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); document.removeEventListener("keydown", onKey); };
  }, [fab]);

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const n = tabs.length;
    const to = (i + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    bar.current?.querySelectorAll<HTMLElement>(".tbb-tab")[to]?.focus();
  };

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(".tbb-action"));
    const i = list.indexOf(document.activeElement as HTMLElement);
    const move = (d: number) => { e.preventDefault(); list[(i + d + list.length) % list.length]?.focus(); };
    if (e.key === "ArrowRight" || e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(-1);
    else if (e.key === "Tab") { setFab(false); }
  };

  const tabButton = (t: TabBarTab, i: number) => (
    <button
      key={t.id}
      type="button"
      className="tbb-tab"
      aria-current={i === index ? "page" : undefined}
      onClick={() => select(t.id)}
      onKeyDown={(e) => onTabKey(e, i)}
    >
      <span className="tbb-icon" aria-hidden>
        <span className="tbb-icon-line">{t.icon}</span>
        <span className="tbb-icon-fill">{t.iconActive ?? t.icon}</span>
      </span>
      <span className="tbb-label">{t.label}</span>
    </button>
  );

  return (
    <div ref={root} className={`tbb ${className}`} data-fab={fab ? "" : undefined} style={{ "--tbb-goo": `url(#${uid}goo)` } as CSSProperties}>
      <svg className="tbb-defs" aria-hidden width="0" height="0">
        <filter id={`${uid}goo`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="b" />
          <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -10" />
        </filter>
      </svg>

      {actions.length > 0 && (
        <>
          <div className="tbb-scrim" aria-hidden onClick={() => setFab(false)} />
          <div id={`${uid}menu`} className="tbb-menu" role="menu" aria-label={fabLabel} onKeyDown={onMenuKey} inert={!fab}>
            {actions.slice(0, 3).map((a, i) => {
              const rad = ((ANGLES[actions.length === 1 ? 1 : actions.length === 2 ? i * 2 : i]) * Math.PI) / 180;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="menuitem"
                  className="tbb-action"
                  style={{ "--tx": `${(Math.cos(rad) * 96).toFixed(1)}px`, "--ty": `${(Math.sin(rad) * 96).toFixed(1)}px`, "--i": i } as CSSProperties}
                  onClick={() => { setFab(false); onAction?.(a.id); }}
                >
                  <span className="tbb-action-dot" aria-hidden>{a.icon}</span>
                  <span className="tbb-action-label">{a.label}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      <nav ref={bar} className="tbb-bar" aria-label={label}>
        <span className="tbb-bg" aria-hidden data-notch={actions.length ? "" : undefined} />
        <span className="tbb-blobs" aria-hidden><span className="tbb-blob tbb-blob-b" /><span className="tbb-blob tbb-blob-a" /></span>
        {tabs.slice(0, half).map((t, i) => tabButton(t, i))}
        {actions.length > 0 && (
          <span className="tbb-fab-slot">
            <button
              type="button"
              className="tbb-fab"
              aria-label={fabLabel}
              aria-haspopup="menu"
              aria-expanded={fab}
              aria-controls={`${uid}menu`}
              onClick={() => setFab((f) => !f)}
            >
              <svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
            </button>
          </span>
        )}
        {tabs.slice(half).map((t, i) => tabButton(t, i + half))}
      </nav>
    </div>
  );
}
