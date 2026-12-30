"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  MessageSquareText,
  RotateCcw,
  UserSquare2,
  FileEdit,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  CompleteCard,
  LoadingCard,
  OfflineBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import { fetchProcedureWithOfflineFallback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { speakText } from "@/lib/speech";
import {
  getSelectedBank,
  getTaskProgress,
  initOrUpdateTask,
  markInsideStepDone,
} from "@/lib/storage";
import type { ProcedureDetail } from "@/lib/types";

/** WF 08 — Inside-Bank Mode (matches en_08_inside_bank_mode & desktop_03) */
export default function InsideBankModePage() {
  const params = useParams<{ slug: string }>();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [procedure, setProcedure] = useState<ProcedureDetail | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [isOffline, setIsOffline] = useState(false);
  const [showStuck, setShowStuck] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [audioMsg, setAudioMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const { id: bankId, branchId } = getSelectedBank();
    setLoading(true);
    fetchProcedureWithOfflineFallback(slug, bankId, lang, branchId)
      .then((res) => {
        if (!active) return;
        setProcedure(res.procedure);
        setIsOffline(res.isOffline);
        const existing = getTaskProgress();
        if (existing && existing.serviceSlug === slug) {
          const savedIdx = existing.currentStepIndex ?? 0;
          setStepIdx(Math.min(savedIdx, Math.max(res.procedure.steps.length - 1, 0)));
          setCompleted(existing.stage === "complete");
        } else {
          initOrUpdateTask(res.procedure, "inside", lang);
          setStepIdx(0);
        }
      })
      .catch(() => {
        if (!active) return;
        setError(t.common.errorGeneric);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, lang, t.common.errorGeneric]);

  if (loading) {
    return (
      <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
        <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
      </AppShell>
    );
  }

  if (error || !procedure || procedure.steps.length === 0) {
    return (
      <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
        <div className="space-y-4">
          <WarningBanner>{error ?? t.common.errorGeneric}</WarningBanner>
          <Link
            href="/home"
            className="touch-target w-full inline-flex items-center justify-center rounded-md bg-primary px-5 text-label-lg text-on-primary"
          >
            {t.common.returnHome}
          </Link>
        </div>
      </AppShell>
    );
  }

  const step = procedure.steps[stepIdx];
  const isFinal = stepIdx >= procedure.steps.length - 1;

  const handleDone = () => {
    setShowStuck(false);
    setAudioMsg(null);
    if (!getTaskProgress()) {
      initOrUpdateTask(procedure, "inside", lang);
    }
    const nextIdx = isFinal ? stepIdx : stepIdx + 1;
    markInsideStepDone(step.id, nextIdx, isFinal);
    if (isFinal) {
      setCompleted(true);
    } else {
      setStepIdx(nextIdx);
    }
  };

  const handleRepeat = (rate = 0.85) => {
    setAudioMsg(null);
    const ok = speakText(`${step.title}. ${step.instruction}`, lang, {
      rate,
      onError: () => setAudioMsg(t.common.audioUnavailable),
    });
    if (!ok) setAudioMsg(t.common.audioUnavailable);
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      <div className="space-y-5">
        {isOffline && (
          <OfflineBanner
            text={t.common.offlineBanner}
            lastChecked={`${t.common.lastChecked}: ${procedure.last_checked_at}`}
          />
        )}

        <div className="flex items-start justify-between gap-3">
          <h1 className="text-headline-lg text-on-surface">
            {t.insideBank.title} ({t.common.sampleTag})
          </h1>
          <span className="rounded-md border border-primary bg-secondary-container px-3 py-1 text-[16px] font-bold text-primary shrink-0">
            {t.home.stepLabel} {stepIdx + 1} {t.home.ofLabel} {procedure.steps.length}
          </span>
        </div>

        {completed ? (
          <CompleteCard
            title={t.insideBank.completeTitle}
            body={t.insideBank.completeBody}
            action={
              <Link
                href="/home"
                className="touch-target inline-flex items-center justify-center rounded-md bg-primary px-6 text-label-lg text-on-primary"
              >
                {t.common.returnHome}
              </Link>
            }
          />
        ) : (
          <>
            {/* Counter Badge — verified branch OR Enquiry Desk (BR-5, TC-5) */}
            <div className="flex items-center gap-2.5 rounded-lg border-2 border-pending bg-pending-container p-4 text-on-pending-container">
              <MapPin className="w-6 h-6 text-pending shrink-0" aria-hidden="true" />
              <p className="text-body-md font-bold">
                {t.insideBank.counterLabel}: {step.counter_label}
              </p>
            </div>

            {/* One step per screen (FR-35) */}
            <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-6 space-y-4">
              <h2 className="text-headline-lg text-primary">{step.title}</h2>
              <p className="text-body-lg text-on-surface leading-relaxed">{step.instruction}</p>
            </section>

            {audioMsg && (
              <p role="status" className="text-[16px] font-bold text-pending">
                {audioMsg}
              </p>
            )}

            {/* Primary Actions: Done | Repeat | I'm stuck (FR-36) */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleDone}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-done px-5 py-3.5 text-label-lg text-on-done hover:opacity-95"
              >
                <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
                <span>{isFinal ? t.insideBank.doneFinish : t.insideBank.doneNext}</span>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleRepeat(0.8)}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-low px-4 text-label-lg text-primary hover:bg-secondary-container"
                >
                  <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>{t.insideBank.repeat}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowStuck((s) => !s)}
                  aria-expanded={showStuck}
                  className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-error bg-error-container/70 px-4 text-label-lg text-on-error-container hover:bg-error-container"
                >
                  <AlertTriangle className="w-5 h-5 shrink-0 text-error" aria-hidden="true" />
                  <span>{t.insideBank.stuck}</span>
                </button>
              </div>
            </div>

            {/* Recovery loop when user taps "I'm stuck" (UC-2, FR-38..FR-40) */}
            {showStuck && (
              <section className="rounded-lg border-2 border-error bg-surface-container-lowest p-5 space-y-4">
                <h3 className="text-headline-md text-error">{t.insideBank.stuckTitle}</h3>
                {step.recovery_advice && (
                  <p className="text-body-md text-on-surface">{step.recovery_advice}</p>
                )}
                <div className="grid grid-cols-1 gap-3">
                  <Link
                    href={`/services/${slug}/staff-card`}
                    className="touch-target inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 text-label-lg text-on-primary"
                  >
                    <UserSquare2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{t.insideBank.showStaffCard}</span>
                  </Link>
                  <Link
                    href="/staff-help"
                    className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-low px-4 text-label-lg text-primary"
                  >
                    <MessageSquareText className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{t.insideBank.whatDidStaffSay}</span>
                  </Link>
                  {procedure.has_form_guide && (
                    <Link
                      href={`/services/${slug}/form`}
                      className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-lg text-on-surface"
                    >
                      <FileEdit className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t.insideBank.openFormGuide}</span>
                    </Link>
                  )}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
