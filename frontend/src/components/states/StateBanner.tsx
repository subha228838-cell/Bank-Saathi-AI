"use client";

import React from "react";
import { AlertTriangle, BadgeCheck, CheckCircle2, Info, WifiOff } from "lucide-react";

export function PendingNoticeBanner({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border-2 border-pending bg-pending-container p-4 text-on-pending-container"
    >
      <Info className="w-6 h-6 shrink-0 mt-0.5 text-pending" aria-hidden="true" />
      <div className="text-body-md font-bold">{children}</div>
    </div>
  );
}

export function VerifiedBanner({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border-2 border-done bg-done-container p-4 text-on-done-container"
    >
      <BadgeCheck className="w-6 h-6 shrink-0 mt-0.5 text-done" aria-hidden="true" />
      <div className="text-body-md font-bold">{children}</div>
    </div>
  );
}

export function WarningBanner({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border-2 border-error bg-error-container p-4 text-on-error-container"
    >
      <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5 text-error" aria-hidden="true" />
      <div className="text-body-md font-bold">{children}</div>
    </div>
  );
}

export function OfflineBanner({ text, lastChecked }: { text: string; lastChecked?: string }) {
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-lg border-2 border-pending bg-pending-container p-4 text-on-pending-container"
    >
      <WifiOff className="w-6 h-6 shrink-0 mt-0.5 text-pending" aria-hidden="true" />
      <div>
        <p className="text-body-md font-bold">{text}</p>
        {lastChecked && <p className="text-[16px] font-medium mt-1">{lastChecked}</p>}
      </div>
    </div>
  );
}

export function CompleteCard({ title, body, action }: { title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="rounded-lg border-2 border-done bg-done-container/40 p-6 text-center space-y-4">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-done text-on-done">
        <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
      </div>
      <h2 className="text-headline-md text-on-done-container">{title}</h2>
      <p className="text-body-md text-on-surface">{body}</p>
      <div className="pt-2">{action}</div>
    </div>
  );
}

export function LoadingCard({ title, hint }: { title: string; hint: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg border-2 border-primary bg-surface-container-lowest p-6 space-y-3"
    >
      <p className="text-headline-md text-primary">{title}</p>
      <p className="text-body-md text-on-surface-variant">{hint}</p>
      <div className="h-4 w-3/4 rounded bg-surface-container-high animate-pulse" />
      <div className="h-4 w-1/2 rounded bg-surface-container animate-pulse" />
    </div>
  );
}
