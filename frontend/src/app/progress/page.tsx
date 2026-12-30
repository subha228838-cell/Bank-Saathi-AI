"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { PendingNoticeBanner } from "@/components/states/StateBanner";
import { fetchProcedureWithOfflineFallback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  deleteTaskProgress,
  getTaskProgress,
  isProcedureVersionOutdated,
  saveTaskProgress,
} from "@/lib/storage";
import type { TaskProgress } from "@/lib/types";

/** WF 11 — Progress Tracker (matches en_11_progress_tracker/screen.png) */
export default function ProgressTrackerPage() {
  const router = useRouter();
  const { lang, t } = useI18n();
  const [progress, setProgress] = useState<TaskProgress | null>(null);
  const [versionChanged, setVersionChanged] = useState(false);
  const [deletedMsg, setDeletedMsg] = useState(false);

  useEffect(() => {
    const saved = getTaskProgress();
    setProgress(saved);
    if (!saved) return;

    // FR-45: Check if procedure version changed since saved
    fetchProcedureWithOfflineFallback(saved.serviceSlug, saved.bankId, lang)
      .then((res) => {
        if (isProcedureVersionOutdated(saved, res.procedure)) {
          setVersionChanged(true);
        }
      })
      .catch(() => undefined);
  }, [lang]);

  const handleResume = () => {
    if (!progress) return;
    if (progress.stage === "checklist") {
      router.push(`/services/${progress.serviceSlug}/checklist`);
    } else if (progress.stage === "form") {
      router.push(`/services/${progress.serviceSlug}/form`);
    } else if (progress.stage === "summary") {
      router.push(`/services/${progress.serviceSlug}/summary`);
    } else if (progress.stage === "inside" || progress.stage === "complete") {
      router.push(`/services/${progress.serviceSlug}/inside`);
    } else {
      router.push(`/services/${progress.serviceSlug}`);
    }
  };

  const handleRestart = () => {
    if (!progress) return;
    saveTaskProgress({
      ...progress,
      stage: "checklist",
      documentStatus: {},
      completedStepIds: [],
      currentStepIndex: 0,
      updatedAt: new Date().toISOString(),
    });
    router.push(`/services/${progress.serviceSlug}/checklist`);
  };

  const handleDelete = () => {
    deleteTaskProgress();
    setProgress(null);
    setVersionChanged(false);
    setDeletedMsg(true);
  };

  const stages: Array<{ key: "checklist" | "form" | "summary" | "inside"; label: string }> = [
    { key: "checklist", label: t.progress.stepChecklist },
    { key: "form", label: t.insideBank.openFormGuide },
    { key: "summary", label: t.progress.stepSummary },
    { key: "inside", label: t.progress.stepVisit },
  ];

  const stateOf = (stageKey: "checklist" | "form" | "summary" | "inside") => {
    if (!progress) return "pending";
    const order = ["overview", "checklist", "form", "summary", "inside", "complete"];
    const cur = order.indexOf(progress.stage);
    const target = order.indexOf(stageKey);
    if (progress.stage === "complete") return "completed";
    if (cur > target) return "completed";
    if (cur === target) return "current";
    return "pending";
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      <div className="space-y-5">
        <h1 className="text-headline-lg text-on-surface">
          {t.progress.title} ({t.common.sampleTag})
        </h1>

        {deletedMsg && <PendingNoticeBanner>{t.progress.deletedMsg}</PendingNoticeBanner>}

        {!progress ? (
          <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-6 text-center space-y-4">
            <h2 className="text-headline-md text-on-surface">{t.progress.emptyTitle}</h2>
            <p className="text-body-md text-on-surface-variant">{t.progress.emptyBody}</p>
            <Link
              href="/home"
              className="touch-target w-full inline-flex items-center justify-center rounded-md bg-primary px-5 text-label-lg text-on-primary"
            >
              {t.progress.startHome}
            </Link>
          </section>
        ) : (
          <>
            {versionChanged && (
              <PendingNoticeBanner>
                <p>{t.progress.versionChangedTitle}</p>
                <p className="font-normal mt-1">{t.progress.versionChangedBody}</p>
              </PendingNoticeBanner>
            )}

            <p className="text-body-lg font-bold text-primary">
              {progress.serviceName}
              {progress.bankName ? ` · ${progress.bankName}` : ""}
            </p>

            {/* Step rows (Completed / Current / Pending — matches en_11) */}
            <div className="space-y-3">
              {stages.map((st, idx) => {
                const status = stateOf(st.key);
                const statusLabel =
                  status === "completed"
                    ? t.progress.completed
                    : status === "current"
                      ? t.progress.current
                      : t.progress.pending;

                return (
                  <div
                    key={st.key}
                    className={`flex items-center justify-between gap-3 rounded-lg border-2 p-4 ${
                      status === "completed"
                        ? "border-done bg-done-container/60"
                        : status === "current"
                          ? "border-primary bg-secondary-container"
                          : "border-pending bg-pending-container/60"
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="text-label-lg text-on-surface">
                        {idx + 1}. {st.label}
                      </p>
                      <p
                        className={`inline-flex items-center gap-1.5 text-[16px] font-bold ${
                          status === "completed"
                            ? "text-done"
                            : status === "current"
                              ? "text-primary"
                              : "text-pending"
                        }`}
                      >
                        {status === "completed" ? (
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        ) : status === "current" ? (
                          <Play className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Clock className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>{statusLabel}</span>
                      </p>
                    </div>
                    <ListenButton compact text={`${st.label}. ${statusLabel}.`} />
                  </div>
                );
              })}
            </div>

            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleResume}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container"
              >
                <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.progress.resumeCta}</span>
              </button>

              <button
                type="button"
                onClick={handleRestart}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md border-2 border-outline bg-surface-container-lowest px-5 text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.progress.restartCta}</span>
              </button>

              <button
                type="button"
                onClick={handleDelete}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md border-2 border-error bg-surface-container-lowest px-5 text-label-lg text-error hover:bg-error-container/50"
              >
                <Trash2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.progress.deleteCta}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
