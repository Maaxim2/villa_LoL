"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/* ------------------------------------------------------------------ */
/* Floating panel: rendered in <body> so holo panels never clip it.     */
/* ------------------------------------------------------------------ */

type Place = { left: number; top: number; width: number; up: boolean; maxH: number };

function usePopover(open: boolean, close: () => void, minWidth = 0, maxWidth = Infinity) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place>();

  const measure = useCallback(() => {
    const a = anchor.current;
    if (!a) return;
    const r = a.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = Math.min(Math.max(r.width, minWidth), maxWidth, vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - width - 8);
    const below = vh - r.bottom - 12, above = r.top - 12;
    const ph = panel.current?.scrollHeight ?? 320;
    const up = below < Math.min(ph, 320) && above > below;
    setPlace({ left, width, up, top: up ? r.top - 6 : r.bottom + 6, maxH: Math.max(160, (up ? above : below) - 4) });
  }, [minWidth, maxWidth]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    const onScroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) measure(); };
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", onScroll, true);
    return () => { window.removeEventListener("resize", measure); window.removeEventListener("scroll", onScroll, true); };
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!anchor.current?.contains(t) && !panel.current?.contains(t)) close();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open, close]);

  return { anchor, panel, place };
}

function Panel({ place, panelRef, children, className = "", label, id, role, sheet, onClose }: {
  place?: Place; panelRef: React.RefObject<HTMLDivElement | null>; children: ReactNode; className?: string; label: string; id?: string; role?: string;
  /** phone: dock to the bottom of the screen over a dimmed backdrop */
  sheet?: boolean; onClose?: () => void;
}) {
  if (typeof document === "undefined") return null;
  if (sheet)
    return createPortal(
      <div className="hx-backdrop" onClick={onClose}>
        <div ref={panelRef} role={role} aria-label={label} aria-modal="true" className={`hx-pop hx-sheet ${className}`} onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      </div>,
      document.body,
    );
  return createPortal(
    <div
      ref={panelRef}
      id={id}
      role={role}
      aria-label={label}
      className={`hx-pop ${place?.up ? "up" : ""} ${className}`}
      style={place ? { left: place.left, top: place.top, width: place.width, maxHeight: place.maxH } : { visibility: "hidden" }}
    >
      {children}
    </div>,
    document.body,
  );
}

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={`hx-chev ${open ? "open" : ""}`} viewBox="0 0 16 16" width="14" height="14" aria-hidden>
    <path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/* ------------------------------------------------------------------ */
/* Select                                                               */
/* ------------------------------------------------------------------ */

export type Option = { value: string; label: string; hint?: string; img?: string };

const fold = (s: string) => s.normalize("NFD").replace(/[^a-z0-9]/gi, "").toLowerCase();

export function HexSelect({
  value, options: all, onChange, label, placeholder, triggerLabel, variant = "field", id, className = "",
  searchable = false, disabled = false, minMenuWidth = variant === "me" ? 200 : 0,
}: {
  value: string; options: Option[]; onChange: (v: string) => void; label: string; placeholder?: string; triggerLabel?: string;
  variant?: "field" | "me"; id?: string; className?: string; disabled?: boolean; minMenuWidth?: number;
  /** Show a search box on top of the list (long lists such as champions). */
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const options = searchable && q ? all.filter((o) => fold(o.label).includes(fold(q))) : all;
  const close = useCallback(() => setOpen(false), []);
  const { anchor, panel, place } = usePopover(open, close, minMenuWidth);
  const listId = useId();
  const current = all.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return setQ("");
    setActive(Math.max(0, all.findIndex((o) => o.value === value)));
  }, [open, all, value]);

  // The panel is hidden until it is placed, so focus the search box once it is visible.
  useEffect(() => {
    if (open && place && searchable) searchRef.current?.focus({ preventScroll: true });
  }, [open, !!place, searchable]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, panel]);

  const pick = (o: Option) => { if (!disabled) onChange(o.value); setOpen(false); anchor.current?.focus(); };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + d + options.length) % options.length);
    } else if (e.key === "Enter" || (e.key === " " && !searchable)) {
      e.preventDefault();
      if (open && options[active]) pick(options[active]);
      else setOpen(true);
    } else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      setActive(e.key === "Home" ? 0 : options.length - 1);
    } else if (e.key.length === 1 && !searchable) {
      const k = e.key.toLowerCase();
      const i = options.findIndex((o, j) => j > active && o.label.toLowerCase().startsWith(k));
      const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(k));
      if (j >= 0) { setActive(j); if (!open) onChange(options[j].value); }
    }
  };

  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        disabled={disabled}
        className={`hx-select ${variant} ${open ? "open" : ""} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        aria-describedby={`${listId}-value`}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onKey}
      >
        <span id={`${listId}-value`} className={`hx-val ${current ? "" : "ph"}`}>{current?.img && <img className="hx-img" src={current.img} alt="" />}{triggerLabel ?? current?.label ?? placeholder ?? label}</span>
        <Chevron open={open} />
      </button>
      {open && (
        <Panel place={place} panelRef={panel} label={label} id={searchable ? undefined : listId} role={searchable ? undefined : "listbox"} className="hx-list">
          {searchable && (
            <input
              ref={searchRef}
              className="hx-search"
              type="search"
              placeholder="Rechercher"
              aria-label={`Rechercher : ${label}`}
              aria-controls={listId}
              aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
              value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              onKeyDown={onKey}
            />
          )}
          <div id={searchable ? listId : undefined} role={searchable ? "listbox" : undefined} aria-label={searchable ? label : undefined} style={{ display: "contents" }}>
          {searchable && options.length === 0 && <p className="hx-empty">Aucun résultat</p>}
          {options.map((o, i) => (
            <div
              key={o.value}
              id={`${listId}-${i}`}
              data-i={i}
              role="option"
              aria-selected={o.value === value}
              className={`hx-opt ${o.value === value ? "sel" : ""} ${i === active ? "act" : ""}`}
              onPointerEnter={() => setActive(i)}
              onClick={() => pick(o)}
            >
              {o.img ? <img className="hx-img" src={o.img} alt="" loading="lazy" /> : <i className="hx-gem" aria-hidden />}
              <span>{o.label}{o.hint && <small>{o.hint}</small>}</span>
            </div>
          ))}
          </div>
        </Panel>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Date + time picker                                                   */
/* ------------------------------------------------------------------ */

const MONTHS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const DAYS = ["L", "M", "M", "J", "V", "S", "D"];
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const pad = (n: number) => String(n).padStart(2, "0");

export function HexDateTime({ value, onChange, onCommit, label, id }: {
  /** epoch ms */
  value: number; onChange: (t: number) => void;
  /** Called by « Valider » with the chosen time. Closing any other way cancels the edit. */
  onCommit?: (t: number) => void;
  label: string; id?: string;
}) {
  const [open, setOpen] = useState(false);
  const initial = useRef(value);
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => { if (open) initial.current = latest.current; }, [open]);
  const close = useCallback(() => {
    setOpen(false);
    if (onCommit && latest.current !== initial.current) onChange(initial.current);
  }, [onCommit, onChange]);
  const commit = () => {
    setOpen(false);
    initial.current = latest.current;
    onCommit?.(latest.current);
  };
  const { anchor, panel, place } = usePopover(open, close, 300, 340);
  const sel = new Date(value);
  const [view, setView] = useState(() => new Date(sel.getFullYear(), sel.getMonth(), 1));
  useEffect(() => { if (open) setView(new Date(sel.getFullYear(), sel.getMonth(), 1)); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = (view.getDay() + 6) % 7; // monday first
  const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: (Date | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => new Date(view.getFullYear(), view.getMonth(), i + 1))];
  while (cells.length % 7) cells.push(null);
  const today = new Date();

  const set = (d: Date, h = sel.getHours(), m = sel.getMinutes()) => {
    const n = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
    onChange(n.getTime());
  };
  const shift = (k: number) => setView((v) => new Date(v.getFullYear(), v.getMonth() + k, 1));
  const step = (field: "h" | "m", d: number) => {
    const h = sel.getHours(), m = sel.getMinutes();
    if (field === "h") set(sel, (h + d + 24) % 24, m);
    else set(sel, h, (m + d + 60) % 60);
  };

  const [sheet, setSheet] = useState(false);
  useEffect(() => { if (open) setSheet(window.innerWidth < 640); }, [open]);
  const text = sel.toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <button
        ref={anchor}
        id={id}
        type="button"
        className={`hx-select field hx-date ${open ? "open" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${label} : ${text}`}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden className="hx-cal-ico">
          <rect x="2.5" y="4" width="15" height="13" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2.5 8h15M6.5 2v4M13.5 2v4" stroke="currentColor" strokeWidth="1.4" />
          <path d="M10 10.5l1.6 1.6L10 13.7l-1.6-1.6z" fill="currentColor" />
        </svg>
        <span className="hx-val">{text}</span>
        <Chevron open={open} />
      </button>
      {open && (
        <Panel place={place} panelRef={panel} label={label} role="dialog" className="hx-cal" sheet={sheet} onClose={close}>
          <div className="hx-cal-head">
            <button type="button" className="hx-nav" onClick={() => shift(-1)} aria-label="Mois précédent">‹</button>
            <b>{MONTHS[view.getMonth()]} <span>{view.getFullYear()}</span></b>
            <button type="button" className="hx-nav" onClick={() => shift(1)} aria-label="Mois suivant">›</button>
          </div>
          <div className="hx-grid" role="grid">
            {DAYS.map((d, i) => <span key={i} className="hx-dow">{d}</span>)}
            {cells.map((d, i) =>
              d ? (
                <button
                  key={i}
                  type="button"
                  className={`hx-day ${sameDay(d, sel) ? "sel" : ""} ${sameDay(d, today) ? "today" : ""}`}
                  aria-pressed={sameDay(d, sel)}
                  aria-label={d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
                  onClick={() => set(d)}
                >
                  {d.getDate()}
                </button>
              ) : <span key={i} />,
            )}
          </div>
          <div className="hx-time">
            <span className="muted">Heure</span>
            <div className="hx-spin">
              <button type="button" onClick={() => step("h", -1)} aria-label="Heure moins">−</button>
              <b>{pad(sel.getHours())}</b>
              <button type="button" onClick={() => step("h", 1)} aria-label="Heure plus">+</button>
            </div>
            <span className="hx-colon">:</span>
            <div className="hx-spin">
              <button type="button" onClick={() => step("m", -15)} aria-label="Minutes moins">−</button>
              <b>{pad(sel.getMinutes())}</b>
              <button type="button" onClick={() => step("m", 15)} aria-label="Minutes plus">+</button>
            </div>
          </div>
          <div className="hx-cal-foot">
            <button type="button" className="hx-link" onClick={() => onChange(Date.now())}>Maintenant</button>
            <button type="button" className="btn" onClick={commit}>Valider</button>
          </div>
        </Panel>
      )}
    </>
  );
}
