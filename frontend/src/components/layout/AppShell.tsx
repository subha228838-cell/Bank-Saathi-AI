"use client";

import React from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  ArrowLeft,
  HelpCircle,
  Home,
  Landmark,
  Languages,
  ListChecks,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface AppShellProps {
  children: React.ReactNode;
  variant?: "language" | "standard";
  maxWidthClass?: string;
}

/**
 * Persistent navigation shell matching Stitch screens:
 * - WF 01 (language): Brand + Help only.
 * - WF 02–13 (standard): Back, Home, Help always in fixed positions on mobile;
 *   clean persistent top bar on desktop (desktop_01, desktop_02) + instant தமிழ்/EN toggle (FR-3).
 */
export function AppShell({
  children,
  variant = "standard",
  maxWidthClass = "max-w-md lg:max-w-app",
}: AppShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, toggleLanguage } = useI18n();

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <header className="sticky top-0 z-30 bg-surface-container-lowest border-b-2 border-outline-variant">
        <div className={`mx-auto w-full ${maxWidthClass} px-3 sm:px-6 py-2.5`}>
          {variant === "language" ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-primary font-extrabold text-[22px]">
                <Landmark className="w-7 h-7 shrink-0" aria-hidden="true" />
                <span>{t.brand}</span>
              </div>
              <Link
                href="/help"
                className="touch-target inline-flex items-center gap-2 rounded-md border-2 border-primary bg-surface-container-lowest px-4 py-2 text-label-md font-bold text-primary hover:bg-surface-container-low"
              >
                <HelpCircle className="w-5 h-5" aria-hidden="true" />
                <span>{t.nav.help}</span>
              </Link>
            </div>
          ) : (
            <>
              {/* Mobile fixed 3-button chrome: Back | Home | Help (matches en_02..en_13) */}
              <nav aria-label="Primary mobile navigation" className="grid grid-cols-3 gap-2 lg:hidden">
                <button
                  type="button"
                  onClick={() => router.back()}
                  className="touch-target inline-flex items-center justify-center gap-1.5 rounded-md border-2 border-outline bg-surface-container-lowest px-2 text-label-md font-bold text-on-surface hover:bg-surface-container-low"
                >
                  <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t.nav.back}</span>
                </button>
                <Link
                  href="/home"
                  className={`touch-target inline-flex items-center justify-center gap-1.5 rounded-md border-2 px-2 text-label-md font-bold ${
                    pathname === "/home"
                      ? "border-primary bg-secondary-container text-primary"
                      : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <Home className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t.nav.home}</span>
                </Link>
                <Link
                  href="/help"
                  className={`touch-target inline-flex items-center justify-center gap-1.5 rounded-md border-2 px-2 text-label-md font-bold ${
                    pathname === "/help"
                      ? "border-primary bg-secondary-container text-primary"
                      : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <HelpCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t.nav.help}</span>
                </Link>
              </nav>

              {/* Desktop persistent top bar (matches desktop_01 & desktop_02) */}
              <nav
                aria-label="Primary desktop navigation"
                className="hidden lg:flex items-center justify-between gap-4"
              >
                <Link
                  href="/home"
                  className="inline-flex items-center gap-2.5 text-primary font-extrabold text-[24px]"
                >
                  <Landmark className="w-7 h-7 shrink-0" aria-hidden="true" />
                  <span>{t.brand}</span>
                </Link>
                <div className="flex items-center gap-2.5">
                  <Link
                    href="/home"
                    className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                      pathname === "/home"
                        ? "border-primary bg-secondary-container text-primary"
                        : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    }`}
                  >
                    <Home className="w-5 h-5" aria-hidden="true" />
                    <span>{t.nav.home}</span>
                  </Link>
                  <Link
                    href="/progress"
                    className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                      pathname === "/progress"
                        ? "border-primary bg-secondary-container text-primary"
                        : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    }`}
                  >
                    <ListChecks className="w-5 h-5" aria-hidden="true" />
                    <span>{t.nav.progress}</span>
                  </Link>
                  <Link
                    href="/chat"
                    className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                      pathname === "/chat"
                        ? "border-primary bg-secondary-container text-primary"
                        : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    }`}
                  >
                    <MessageSquare className="w-5 h-5" aria-hidden="true" />
                    <span>{t.chat.navLabel}</span>
                  </Link>
                  <Link
                    href="/help"
                    className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                      pathname === "/help"
                        ? "border-primary bg-secondary-container text-primary"
                        : "border-outline bg-surface-container-lowest text-on-surface hover:bg-surface-container-low"
                    }`}
                  >
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                    <span>{t.nav.safetyHelp}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={toggleLanguage}
                    className="touch-target inline-flex items-center gap-2 rounded-md border-2 border-primary bg-primary px-4 text-label-md font-bold text-on-primary hover:bg-primary-container"
                  >
                    <Languages className="w-5 h-5" aria-hidden="true" />
                    <span>{t.nav.switchLangLabel}</span>
                  </button>
                </div>
              </nav>

              {/* Compact mobile language switcher strip (preserves progress, FR-3) */}
              <div className="flex justify-end pt-2 lg:hidden">
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-primary bg-surface-container-low px-3.5 py-1 text-[16px] font-bold text-primary"
                >
                  <Languages className="w-4 h-4" aria-hidden="true" />
                  <span>{t.nav.switchLangLabel}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      <main id="main-content" className={`flex-1 mx-auto w-full ${maxWidthClass} px-4 sm:px-6 py-5`}>
        {children}
      </main>

      <footer className="border-t-2 border-outline-variant bg-surface-container-lowest py-3 px-4 text-center">
        <p className="text-[16px] font-bold text-on-surface-variant">
          {t.footerNote}{" "}
          <span aria-hidden="true">·</span>{" "}
          <Link href="/staff-help" className="underline underline-offset-4 hover:text-primary">
            {t.staffHelp.title}
          </Link>{" "}
          <span aria-hidden="true">·</span>{" "}
          <Link href="/admin" className="underline underline-offset-4 hover:text-primary">
            Admin
          </Link>
        </p>
      </footer>
    </div>
  );
}
