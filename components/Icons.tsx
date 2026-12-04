import type { Lift, Severity } from "@/lib/analysis/types";

type P = { size?: number; className?: string };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
});

export function Mark({ size = 28, className }: P) {
  // A loaded barbell seen from the side
  return (
    <svg {...base(size)} className={className} strokeWidth={2.4}>
      <path d="M2 12h20" />
      <rect x="4" y="5" width="3" height="14" rx="1" fill="currentColor" stroke="none" />
      <rect x="17" y="5" width="3" height="14" rx="1" fill="currentColor" stroke="none" />
      <rect x="7.5" y="7.5" width="2" height="9" rx="0.8" fill="currentColor" stroke="none" />
      <rect x="14.5" y="7.5" width="2" height="9" rx="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function LiftIcon({ lift, size = 40 }: { lift: Lift; size?: number }) {
  // Simple stick figures at the hardest point of each lift
  const common = { ...base(size), viewBox: "0 0 48 48", strokeWidth: 2.6 };
  if (lift === "squat")
    return (
      <svg {...common}>
        <circle cx="25" cy="8.5" r="3.4" />
        <path d="M12 15h26" />
        <path d="M23 14l-6 13" />
        <path d="M17 27h13l-3 13h6" />
        <path d="M23 16l6-1" />
      </svg>
    );
  if (lift === "bench")
    return (
      <svg {...common}>
        <path d="M6 34h32M12 34v8M32 34v8" />
        <circle cx="10" cy="29" r="3.2" />
        <path d="M14 31h16l4-6 4 9" />
        <path d="M20 31l1-9M20 22h0" />
        <path d="M12 21h18" />
      </svg>
    );
  return (
    <svg {...common}>
      <circle cx="31" cy="12" r="3.2" />
      <path d="M28 15l-12 9" />
      <path d="M16 24l8 7-3 10" />
      <path d="M26 17l-1 15" />
      <circle cx="25" cy="36" r="6" />
      <path d="M6 41h36" />
    </svg>
  );
}

export function SeverityIcon({ severity, size = 18 }: { severity: Severity; size?: number }) {
  const b = base(size);
  if (severity === "good")
    return (
      <svg {...b}>
        <circle cx="12" cy="12" r="10" />
        <path d="M7.5 12.5l3 3 6-6.5" />
      </svg>
    );
  if (severity === "info")
    return (
      <svg {...b}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 11v6M12 7.5v.5" />
      </svg>
    );
  if (severity === "warn")
    return (
      <svg {...b}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 7v6M12 16.5v.5" />
      </svg>
    );
  return (
    <svg {...b}>
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18v.5" />
    </svg>
  );
}

export function Back({ size = 22 }: P) {
  return (
    <svg {...base(size)}>
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

export function Camera({ size = 22 }: P) {
  return (
    <svg {...base(size)}>
      <rect x="2.5" y="6.5" width="13" height="11" rx="2.5" />
      <path d="M15.5 10.5l6-3.5v10l-6-3.5" />
    </svg>
  );
}

export function Upload({ size = 22 }: P) {
  return (
    <svg {...base(size)}>
      <path d="M12 16V4M7 9l5-5 5 5" />
      <path d="M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4" />
    </svg>
  );
}

export function Lock({ size = 16 }: P) {
  return (
    <svg {...base(size)}>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function Trash({ size = 18 }: P) {
  return (
    <svg {...base(size)}>
      <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
    </svg>
  );
}

export function Chevron({ size = 18 }: P) {
  return (
    <svg {...base(size)}>
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}
