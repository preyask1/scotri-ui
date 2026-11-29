// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.
import type { ReactNode, SVGProps } from "react";

/** One consistent 20px, 1.6-stroke icon set so every screen speaks the same visual language. */
const PATHS = {
  plus: "M10 4.5v11M4.5 10h11",
  search: "M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM14 14l3.5 3.5",
  sidebar: "M3.5 5.5A2 2 0 0 1 5.5 3.5h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9ZM8 3.5v13",
  book: "M4 4.5h8.5A3.5 3.5 0 0 1 16 8v7.5H7.5A3.5 3.5 0 0 1 4 12V4.5ZM8 8.5h4.5M8 11.5h3",
  inbox: "M3.5 11.5 5.7 5a1.5 1.5 0 0 1 1.4-1h5.8a1.5 1.5 0 0 1 1.4 1l2.2 6.5M3.5 11.5v3a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-3M3.5 11.5h3.8l.7 1.5h4l.7-1.5h3.8",
  chart: "M4 16V9.5M10 16V4M16 16v-4.5",
  map: "M3.5 5.5 7.5 4v10.5l-4 1.5V5.5ZM7.5 4l5 1.5V16l-5-1.5M12.5 5.5l4-1.5v10.5l-4 1.5",
  activity: "M2.5 10h3.5l2-5 4 10 2-5h3.5",
  shield: "M10 2.5l6 2.25v4.5c0 3.75-2.55 6.9-6 8.25-3.45-1.35-6-4.5-6-8.25v-4.5L10 2.5Z",
  settings:
    "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM10 2.5v1.6M10 15.9v1.6M17.5 10h-1.6M4.1 10H2.5M15.3 4.7l-1.1 1.1M5.8 14.2l-1.1 1.1M15.3 15.3l-1.1-1.1M5.8 5.8 4.7 4.7",
  sun: "M10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM10 1.5v2M10 16.5v2M18.5 10h-2M3.5 10h-2M15.6 4.4l-1.4 1.4M5.8 14.2l-1.4 1.4M15.6 15.6l-1.4-1.4M5.8 5.8 4.4 4.4",
  moon: "M17 10.5A7.5 7.5 0 0 1 8.13 2.67 7.5 7.5 0 1 0 17 10.5Z",
  send: "M10 15.5v-11M10 4.5l-4.5 4.5M10 4.5l4.5 4.5",
  paperclip: "M15.5 9.5 10 15a3.5 3.5 0 0 1-5-5l6-6a2.3 2.3 0 0 1 3.3 3.3l-6 6a1.2 1.2 0 0 1-1.7-1.7L12 6.2",
  copy: "M7.5 7.5v-2a1.5 1.5 0 0 1 1.5-1.5h5.5A1.5 1.5 0 0 1 16 5.5V11a1.5 1.5 0 0 1-1.5 1.5h-2M5.5 7.5h5A1.5 1.5 0 0 1 12 9v5.5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 4 14.5V9a1.5 1.5 0 0 1 1.5-1.5Z",
  check: "M4.5 10.5 8.5 14.5 15.5 6",
  edit: "M12.5 4.5l3 3M4 16l.8-3.4L13.2 4.2a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2L7.4 15.2 4 16Z",
  trash: "M4.5 6h11M8 6V4.5A1 1 0 0 1 9 3.5h2a1 1 0 0 1 1 1V6M6 6l.6 9a1.5 1.5 0 0 0 1.5 1.4h3.8a1.5 1.5 0 0 0 1.5-1.4L14 6",
  close: "M5 5l10 10M15 5 5 15",
  chevronDown: "M5 7.5l5 5 5-5",
  chevronRight: "M7.5 5l5 5-5 5",
  columns: "M3.5 5a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 16.5 5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15zM10 3.5v13",
  retry: "M16 10a6 6 0 1 1-1.8-4.3M16 3.5v3.2h-3.2",
  stop: "M6.5 6.5h7v7h-7z",
  link: "M8.5 11.5a3 3 0 0 0 4.2 0l2.6-2.6a3 3 0 0 0-4.2-4.2l-.9.9M11.5 8.5a3 3 0 0 0-4.2 0l-2.6 2.6a3 3 0 0 0 4.2 4.2l.9-.9",
  file: "M5.5 2.5h5.8L15.5 6.7v9.3A1.5 1.5 0 0 1 14 17.5H5.5A1.5 1.5 0 0 1 4 16V4a1.5 1.5 0 0 1 1.5-1.5ZM11 2.5V7h4.5",
  ticket: "M3.5 7a1.5 1.5 0 0 1 1.5-1.5h10A1.5 1.5 0 0 1 16.5 7v1.5a1.5 1.5 0 0 0 0 3V13a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 13v-1.5a1.5 1.5 0 0 0 0-3V7ZM8.5 7v6",
  spark: "M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6L10 2.5ZM15.5 13.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4Z",
  steps: "M5 4.5v11M5 4.5h.01M5 10h.01M5 15.5h.01M9 4.5h7M9 10h7M9 15.5h5",
  alert: "M10 7v3.5M10 13.5h.01M8.7 3.8 2.8 14.2A1.5 1.5 0 0 0 4.1 16.5h11.8a1.5 1.5 0 0 0 1.3-2.3L11.3 3.8a1.5 1.5 0 0 0-2.6 0Z",
  arrowDown: "M10 4.5v11M10 15.5l-4.5-4.5M10 15.5l4.5-4.5",
  arrowUp: "M10 15.5v-11M10 4.5 5.5 9M10 4.5 14.5 9",
  arrowLeft: "M15.5 10h-11M4.5 10 9 5.5M4.5 10 9 14.5",
  arrowRight: "M4.5 10h11M15.5 10 11 5.5M15.5 10 11 14.5",
  home: "M3.5 9.5 10 3.5l6.5 6M5 8.5V16h3.5v-4.5h3V16H15V8.5",
  logout: "M8 16.5H5.5A1.5 1.5 0 0 1 4 15V5a1.5 1.5 0 0 1 1.5-1.5H8M12.5 13.5 16 10l-3.5-3.5M16 10H8",
  command: "M7 7h6v6H7zM7 7V5.5A1.5 1.5 0 1 0 5.5 7H7ZM13 7V5.5A1.5 1.5 0 1 1 14.5 7H13ZM7 13v1.5A1.5 1.5 0 1 1 5.5 13H7ZM13 13v1.5a1.5 1.5 0 1 0 1.5-1.5H13Z",
  bold: "M6 4.5h4.2a2.8 2.8 0 0 1 0 5.6H6zM6 10.1h4.8a2.7 2.7 0 0 1 0 5.4H6z",
  italic: "M8 4.5h6M6 15.5h6M11.5 4.5l-3 11",
  strike: "M4 10h12M13.5 6.2C13 5 11.8 4.5 10 4.5c-2 0-3.3.9-3.3 2.3 0 1.2.8 1.8 3.3 2.2M6.5 13.8c.5 1.2 1.8 1.7 3.5 1.7 2.2 0 3.5-.9 3.5-2.4 0-.5-.2-.9-.5-1.1",
  heading: "M5 4.5v11M15 4.5v11M5 10h10",
  listBullet: "M8 5.5h8M8 10h8M8 14.5h8M4.5 5.5h.01M4.5 10h.01M4.5 14.5h.01",
  listNumber: "M8.5 5.5H16M8.5 10H16M8.5 14.5H16M4 4.5l1-.5v3M3.8 11.8c0-.7.5-1.1 1.1-1.1s1 .4 1 .9c0 .6-.6 1-2.1 2.3H6M3.8 15.3h2l-1 1.1c.6 0 1 .3 1 .8s-.5.8-1.1.8-.9-.2-1-.5",
  quote: "M5 6.5h3.5v3.5c0 2-1 3-3 3.5M11.5 6.5H15v3.5c0 2-1 3-3 3.5",
  code: "M7 6l-4 4 4 4M13 6l4 4-4 4",
  codeblock: "M4.5 3.5h11A1 1 0 0 1 16.5 4.5v11a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1ZM8 8l-2 2 2 2M12 8l2 2-2 2",
  table: "M3.5 5.5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9ZM3.5 8.5h13M3.5 12h13M8.5 8.5v8",
  type: "M3.5 15.5 7.5 4.5l4 11M5 12h5M13 15.5l2.5-6 2 6M13.8 13.5h3.4",
  eye: "M2 10s3-5.5 8-5.5S18 10 18 10s-3 5.5-8 5.5S2 10 2 10ZM10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  undo: "M6 7.5H12a4 4 0 0 1 0 8H8M6 7.5l2.5-2.5M6 7.5l2.5 2.5",
  filter: "M3.5 5h13M6 10h8M8.5 15h3",
  feedback: "M4 4.5h12A1.5 1.5 0 0 1 17.5 6v6.5A1.5 1.5 0 0 1 16 14H9.5L6 17v-3H4A1.5 1.5 0 0 1 2.5 12.5V6A1.5 1.5 0 0 1 4 4.5Z",
  star: "M10 2.8l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5L2.8 8.1l5-.7L10 2.8Z",
  user: "M10 9.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM3.8 16.8c.5-3 3-4.8 6.2-4.8s5.7 1.8 6.2 4.8",
  reply: "M8 5 3.5 9.5 8 14M3.5 9.5H12a4.5 4.5 0 0 1 4.5 4.5v1",
  pin: "M8 2.5h4l.4 4.6 2.1 2.1v1.3H10.7V15L10 16.5l-.7-1.5v-4.5H5.5V9.1l2.1-2.1z",
  archive: "M3.5 4.5h13v3h-13zM4.5 7.5V15a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5V7.5M8.5 10.5h3",
  download: "M10 3.5v9M10 12.5l-3.5-3.5M10 12.5l3.5-3.5M4 15.5h12",
  print: "M6 7V3.5h8V7M6 13.5H4.5A1 1 0 0 1 3.5 12.5v-4a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H14M6 11h8v5.5H6z",
  more: "M4.5 10a1 1 0 1 0 2 0 1 1 0 0 0-2 0ZM9 10a1 1 0 1 0 2 0 1 1 0 0 0-2 0ZM13.5 10a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z",
  sound: "M3.5 8v4h3l4 3.5v-11L6.5 8h-3ZM13.5 7.5a3.5 3.5 0 0 1 0 5M15.6 5.4a6.5 6.5 0 0 1 0 9.2",
  soundOff: "M3.5 8v4h3l4 3.5v-11L6.5 8h-3ZM13.5 8l4 4M17.5 8l-4 4",
  bell: "M10 3a4.5 4.5 0 0 0-4.5 4.5c0 4-1.5 5.5-1.5 5.5h12s-1.5-1.5-1.5-5.5A4.5 4.5 0 0 0 10 3ZM8.4 16a1.7 1.7 0 0 0 3.2 0",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "h-4 w-4", ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true" {...rest}>
      <path d={PATHS[name]} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The header every secondary page shares, so Learnings, Usage and Assigned read as one product. */
export function PageHeader({
  icon,
  title,
  description,
  actions,
}: {
  icon: IconName;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-fg shadow-card">
          <Icon name={icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1 className="page-title">{title}</h1>
          {description && <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">{description}</p>}
        </div>
      </div>
      {actions}
    </header>
  );
}

/** Page frame: scroll container + centred column, used by every non-chat page. */
export function Page({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="ambient flex-1 overflow-y-auto" tabIndex={0} role="region" aria-label="Content">
      <div className={`mx-auto px-5 py-8 sm:px-8 sm:py-10 animate-fade-in ${wide ? "max-w-5xl" : "max-w-3xl"}`}>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-fg/[0.06] text-muted">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <p className="font-display text-base font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm leading-relaxed text-muted">{children}</p>}
    </div>
  );
}

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-bad/25 bg-bad/10 px-3.5 py-2.5 text-sm text-bad"
    >
      <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

/** A friendly, non-error message: what Scotri can't help with, said in its own words, with what to try instead. */
export function NoticeBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-fg shadow-lift"
    >
      <Icon name="spark" className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
      <div className="min-w-0 break-words leading-relaxed">{children}</div>
    </div>
  );
}

export function SkeletonRows({ rows = 3, className = "h-[68px]" }: { rows?: number; className?: string }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton ${className}`} style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

/** Pill-style segmented control (e.g. Mine / Team). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: IconName }[];
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg bg-fg/[0.06] p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-all duration-150 ${
              active ? "bg-surface text-fg shadow-card" : "text-muted hover:text-fg"
            }`}
          >
            {o.icon && <Icon name={o.icon} className="h-3.5 w-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
