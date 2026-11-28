"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { haptic } from "@/lib/motion";

const TABS = [
  { href: "/", label: "Karte", icon: MapIcon },
  { href: "/reviere", label: "Reviere", icon: TargetIcon },
  { href: "/lauf", label: "Lauf", icon: WalkIcon },
  { href: "/berichte", label: "Berichte", icon: ReportIcon },
];

export function TabBar() {
  const pathname = usePathname();

  return (
    <nav
      className="material fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around pt-1.5"
      style={{
        paddingBottom: "calc(0.375rem + var(--spacing-safe-bottom))",
        boxShadow: "0 -0.5px 0 var(--separator)",
      }}
    >
      {TABS.map((tab) => {
        const active = pathname === tab.href || (tab.href !== "/" && pathname.startsWith(tab.href));
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            onPointerDown={() => haptic(4)}
            className="flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 transition-opacity duration-100 active:opacity-50"
            style={{ color: active ? "var(--color-accent)" : "var(--label-secondary)" }}
            aria-current={active ? "page" : undefined}
          >
            <Icon filled={active} />
            <span className="text-caption font-medium">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

type IconProps = { filled?: boolean };

function base(filled?: boolean) {
  return {
    width: 25,
    height: 25,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: filled ? 2.2 : 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

function MapIcon({ filled }: IconProps) {
  return (
    <svg {...base(filled)}>
      <path d="M9 4.5 3.5 6.6v13l5.5-2.1 6 2.1 5.5-2.1v-13L15 6.6z" />
      <path d="M9 4.5v13M15 6.6v13" />
    </svg>
  );
}

function TargetIcon({ filled }: IconProps) {
  return (
    <svg {...base(filled)}>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

function WalkIcon({ filled }: IconProps) {
  return (
    <svg {...base(filled)}>
      <circle cx="13" cy="4.2" r="1.9" />
      <path d="M11.4 21.5l1.4-5.6-2.6-2.2.9-4.8 3.3 1.6 2.4 2.1" />
      <path d="M10.1 9.1 7.4 11l-.9 3.4M12.8 15.9l2.6 2.3.7 3.3" />
    </svg>
  );
}

function ReportIcon({ filled }: IconProps) {
  return (
    <svg {...base(filled)}>
      <path d="M6.5 3.5h7.8L19 8.2v12.3H6.5z" />
      <path d="M14 3.6v4.7h4.8" />
      <path d="M9.4 17.3v-3.1M12 17.3v-5.4M14.6 17.3v-2" />
    </svg>
  );
}
