"use client";

import Link from "next/link";
import { useRef, useState } from "react";

/**
 * Scrollbarer Screen mit großer Überschrift, die beim Scrollen in die
 * schwebende Leiste wandert — wie in iOS-Settings.
 */
export function Screen({
  title,
  subtitle,
  action,
  back,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  /** Zurück-Pfeil links über der Überschrift, für untergeordnete Seiten. */
  back?: { label: string; href: string };
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const raf = useRef(0);

  return (
    <main className="absolute inset-0 flex flex-col">
      <header
        className="material relative z-20 shrink-0 px-5 pb-2"
        style={{
          paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))",
          boxShadow: collapsed ? "0 0.5px 0 var(--separator)" : "none",
          transition: "box-shadow 200ms ease",
        }}
      >
        {back && !collapsed && (
          <Link
            href={back.href}
            className="text-body -ml-1 mb-0.5 inline-flex items-center gap-0.5 font-medium active:opacity-60"
            style={{ color: "var(--color-accent)" }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
              <path
                d="M14.5 5.5 8 12l6.5 6.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {back.label}
          </Link>
        )}

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            {back && collapsed && (
              <Link
                href={back.href}
                aria-label={`Zurück zu ${back.label}`}
                className="float-left mt-0.5 mr-1.5 active:opacity-60"
                style={{ color: "var(--color-accent)" }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden>
                  <path
                    d="M14.5 5.5 8 12l6.5 6.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            )}
            <h1
              className="text-display truncate"
              style={{
                fontSize: collapsed ? "1.3125rem" : undefined,
                letterSpacing: collapsed ? "-0.015em" : undefined,
                transition: "font-size 220ms ease, letter-spacing 220ms ease",
              }}
            >
              {title}
            </h1>
            {subtitle && !collapsed && (
              <p className="text-footnote vibrant-secondary mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          {action}
        </div>
      </header>

      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4"
        style={{ paddingBottom: "calc(5.5rem + var(--spacing-safe-bottom))" }}
        onScroll={(e) => {
          // Auf rAF gedrosselt, damit Scrollen flüssig bleibt.
          const top = e.currentTarget.scrollTop;
          cancelAnimationFrame(raf.current);
          raf.current = requestAnimationFrame(() => setCollapsed(top > 12));
        }}
      >
        {children}
      </div>
    </main>
  );
}

export function EmptyState({
  title,
  description,
  phase,
}: {
  title: string;
  description: string;
  phase?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <h2 className="text-headline">{title}</h2>
      <p className="text-body vibrant-secondary mt-1.5 max-w-xs">{description}</p>
      {phase && (
        <span
          className="text-caption mt-4 rounded-full px-3 py-1 font-semibold"
          style={{ background: "var(--color-accent-soft)", color: "var(--color-accent)" }}
        >
          {phase}
        </span>
      )}
    </div>
  );
}
