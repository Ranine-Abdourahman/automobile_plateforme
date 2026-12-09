import type { ReactNode } from "react";

/**
 * Line icons drawn for this project, on a 24 × 24 grid. They are decorative:
 * the text next to an icon always carries the meaning (UI-04).
 */
const PATHS = {
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  "arrow-right": <path d="M5 12h14m-6-6 6 6-6 6" />,
  "arrow-left": <path d="M19 12H5m6-6-6 6 6 6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  send: <path d="M4 12 20 4l-4 16-4.5-6.5zm7.5 1.5L20 4" />,
  shield: (
    <>
      <path d="M12 3 5 6v5.5c0 4.2 2.8 7.6 7 9.5 4.2-1.9 7-5.3 7-9.5V6z" />
      <path d="m9 12 2.2 2.2L15 10.5" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.200 1.9 7 5.5" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  file: (
    <>
      <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z" />
      <path d="M14 3.5v4h4M9.500 13h6M9.500 16.500h6" />
    </>
  ),
  wallet: (
    <>
      <rect x="3.500" y="6.500" width="17" height="12.500" rx="2" />
      <path d="M3.500 10.500h17M15.500 14.800h2" />
    </>
  ),
  package: (
    <>
      <path d="m12 3.500 7.500 4v9L12 20.500l-7.500-4v-9z" />
      <path d="M4.500 7.500 12 11.500l7.500-4M12 11.500v9" />
    </>
  ),
  flag: <path d="M6 21V4.500h11l-2 3.800 2 3.700H6" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.500v2.500M12 18v2.500M3.500 12H6M18 12h2.500M6 6l1.800 1.800M16.200 16.200 18 18M6 18l1.800-1.800M16.200 7.800 18 6" />
    </>
  ),
  list: <path d="M8.500 7h11M8.500 12h11M8.500 17h11M4.500 7h.01M4.500 12h.01M4.500 17h.01" />,
  inbox: (
    <>
      <path d="M4 13.500 6.500 5.500h11L20 13.500V18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
      <path d="M4 13.500h4.500l1 2.500h5l1-2.500H20" />
    </>
  ),
  building: (
    <>
      <rect x="5" y="3.500" width="14" height="17" rx="1.500" />
      <path d="M9 8h1.500M13.500 8H15M9 12h1.500M13.500 12H15M10.500 20.500v-4h3v4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M3.500 12h17M12 3.500c2.500 2.600 2.500 14.400 0 17M12 3.500c-2.500 2.600-2.500 14.400 0 17" />
    </>
  ),
  alert: (
    <>
      <path d="M12 4 3.500 19h17z" />
      <path d="M12 10v4.500M12 16.800h.01" />
    </>
  ),
  lock: (
    <>
      <rect x="5.500" y="10.500" width="13" height="9.500" rx="2" />
      <path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500" />
    </>
  ),
  truck: (
    <>
      <path d="M2.500 6.500h11v10h-11zM13.500 10h4l3 3.200v3.300h-7z" />
      <circle cx="7" cy="17.500" r="1.800" />
      <circle cx="17" cy="17.500" r="1.800" />
    </>
  ),
  /* Categories */
  car: (
    <>
      <path d="M3.500 16.500v-3.200c0-.8.600-1.500 1.400-1.600l1.800-.300 1.800-3.300c.300-.500.800-.800 1.400-.800h4.700c.500 0 1 .200 1.300.700l2.300 3.300 1.300.300c.700.200 1.200.800 1.200 1.500v3.400z" />
      <circle cx="7.500" cy="16.500" r="1.900" />
      <circle cx="16.500" cy="16.500" r="1.900" />
      <path d="M7 11.400h10.500" />
    </>
  ),
  pickup: (
    <>
      <path d="M2.500 16.500v-4h8.500V8h3.800c.500 0 1 .300 1.300.700l1.900 3.100 2.300.500c.700.100 1.200.700 1.200 1.400v2.800z" />
      <circle cx="7" cy="16.500" r="1.900" />
      <circle cx="17" cy="16.500" r="1.900" />
      <path d="M11 12.500h7" />
    </>
  ),
  bus: (
    <>
      <rect x="3" y="5.500" width="18" height="11.500" rx="2" />
      <path d="M3 11.500h18M8 5.500v6M13 5.500v6M17.500 5.500v6" />
      <circle cx="7.500" cy="17.500" r="1.700" />
      <circle cx="16.500" cy="17.500" r="1.700" />
    </>
  ),
  motorcycle: (
    <>
      <circle cx="5.500" cy="15.500" r="3" />
      <circle cx="18.500" cy="15.500" r="3" />
      <path d="M5.500 15.500 9 9.500h4.500l2 3M18.500 15.500 15 8H12.500M9 9.500 7.500 8H5.500M11.500 15.500h-6M13.500 9.500l-2 6" />
    </>
  ),
  machinery: (
    <>
      <path d="M3 18.500h11M4 15h9v-4.500H8.500L7 7.500H4z" />
      <path d="M11 10.500 15.500 5l4.500 5.500-1.500 4h-3z" />
      <circle cx="5.500" cy="18.500" r="1.500" />
      <circle cx="11.500" cy="18.500" r="1.500" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}

const CATEGORY_ICONS: Record<string, IconName> = {
  "car-suv": "car",
  "pickup-van": "pickup",
  truck: "truck",
  "bus-minibus": "bus",
  motorcycle: "motorcycle",
  machinery: "machinery",
};

/** The icon of a vehicle category; an unknown category gets the generic car. */
export function categoryIcon(categoryCode: string): IconName {
  return CATEGORY_ICONS[categoryCode] ?? "car";
}

/**
 * The mark of the platform, drawn for this project: a road that rises towards
 * the right, in the three colours of the palette. It takes nothing from the
 * reference image (UI-02); the name next to it is a parameter (BD-12).
 */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false" className={`shrink-0 ${className}`}>
      <rect width="40" height="40" rx="10" fill="var(--color-brand-navy)" />
      <path d="M9 29 18 11h5l-9 18z" fill="var(--color-brand-blue)" />
      <path d="M19 29 28 11h4l-9 18z" fill="var(--color-brand-orange)" />
    </svg>
  );
}
