"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HelpCircle,
  ListChecks,
  Share2,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import {
  CompleteCard,
  LoadingCard,
  OfflineBanner,
  VerifiedBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import { fetchProcedureWithOfflineFallback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  cacheOfflineGuide,
  getSelectedBank,
  getTaskProgress,
  initOrUpdateTask,
} from "@/lib/storage";
import type { DocStatus, ProcedureDetail } from "@/lib/types";

/** WF 07 — Before-Bank Summary (matches en_07_before_bank_summary/screen.png) */
export default function BeforeBankSummaryPage() {
  const params = useParams<{ slug: string }>();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [procedure, setProcedure] = useState<ProcedureDetail | null>(null);
  const [docStatus, setDocStatus] = useState<Record<string, DocStatus>>({});
  const [isOffline, setIsOffline] = useState(false);
  const [savedOffline, setSavedOffline] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const { id: bankId } = getSelectedBank();
    setLoading(true);
    fetchProcedureWithOfflineFallback(slug, bankId, lang)
      .then((res) => {
        if (!active) return;
        setProcedure(res.procedure);
        setIsOffline(res.isOffline);
        const existing = getTaskProgress();
        if (existing && existing.serviceSlug === slug) {
          setDocStatus(existing.documentStatus);
          setCompleted(existing.stage === "complete");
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
      <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
        <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
      </AppShell>
    );
  }

  if (error || !procedure) {
    return (
      <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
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

  const missingDocs = procedure.documents.filter((d) => docStatus[d.slug] === "missing");
  const readyDocs = procedure.documents.filter((d) => docStatus[d.slug] === "held");

  const handleSaveOffline = () => {
    cacheOfflineGuide(slug, procedure.bank_id, lang, procedure);
    initOrUpdateTask(procedure, completed ? "complete" : "summary", lang);
    setSavedOffline(true);
  };

  const handleShare = async () => {
    const summaryText = [
      `Bank Saathi AI — ${procedure.title}`,
      `${t.common.lastChecked}: ${procedure.last_checked_at}`,
      readyDocs.length > 0
        ? `\n${t.summary.readyTitle}:\n- ${readyDocs.map((d) => d.name).join("\n- ")}`
        : "",
      missingDocs.length > 0
        ? `\n${t.summary.missingTitle}:\n- ${missingDocs.map((d) => d.name).join("\n- ")}`
        : "",
      procedure.questions_to_ask.length > 0
        ? `\n${t.summary.questionsTitle}:\n- ${procedure.questions_to_ask.join("\n- ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      if (navigator.share) {
        await navigator.share({ title: procedure.title, text: summaryText });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(summaryText);
        setShareMsg(t.summary.sharedCopied);
      }
    } catch {
      // User cancelled share dialog
    }
  };

  const handleComplete = () => {
    initOrUpdateTask(procedure, "complete", lang);
    setCompleted(true);
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
      <div className="space-y-5">
        {isOffline && (
          <OfflineBanner
            text={t.common.offlineBanner}
            lastChecked={`${t.common.lastChecked}: ${procedure.last_checked_at}`}
          />
        )}

        <div className="flex items-start justify-between gap-3">
          <h1 className="text-headline-lg text-on-surface">
            {t.summary.title} ({t.common.sampleTag})
          </h1>
          <ListenButton
            compact
            text={`${t.summary.title}. ${missingDocs.length} ${t.checklist.missingBadge}. ${readyDocs.length} ${t.summary.readyTitle}.`}
          />
        </div>

        {/* Pinned missing item warnings (FR-33, TC-4) */}
        {missingDocs.length > 0 ? (
          <section className="rounded-lg border-2 border-error bg-error-container/70 p-4 space-y-2 text-on-error-container">
            <div className="flex items-center gap-2 font-extrabold text-headline-md">
              <AlertTriangle className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
              <h2>
                {missingDocs.length} {t.summary.missingTitle}
              </h2>
            </div>
            <ul className="space-y-2 pl-2">
              {missingDocs.map((d) => (
                <li key={d.slug} className="text-body-md">
                  <strong>{d.name}</strong> — {d.missing_advice}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <VerifiedBanner>{t.summary.allReadyTitle}</VerifiedBanner>
        )}

        {/* Ready to Carry */}
        <section className="rounded-lg border-2 border-done bg-surface-container-lowest p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-done">
            <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h2 className="text-headline-md">{t.summary.readyTitle}</h2>
          </div>
          {readyDocs.length === 0 ? (
            <p className="text-body-md text-on-surface-variant">{t.summary.noneReady}</p>
          ) : (
            <ul className="list-disc pl-6 space-y-1.5 text-body-md text-on-surface">
              {readyDocs.map((d) => (
                <li key={d.slug}>{d.name}</li>
              ))}
            </ul>
          )}
        </section>

        {/* Questions to Ask Staff */}
        {procedure.questions_to_ask.length > 0 && (
          <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-primary">
              <HelpCircle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h2 className="text-headline-md">{t.summary.questionsTitle}</h2>
            </div>
            <ul className="list-disc pl-6 space-y-1.5 text-body-md text-on-surface">
              {procedure.questions_to_ask.map((q) => (
                <li key={q}>&ldquo;{q}&rdquo;</li>
              ))}
            </ul>
          </section>
        )}

        {/* Source & Date */}
        <p className="text-[16px] font-medium text-on-surface-variant">
          {t.common.sourceLabel}: {procedure.source.title} · {t.common.lastChecked}:{" "}
          {procedure.last_checked_at}
        </p>

        {/* Save Offline & Share (FR-26, FR-34) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={handleSaveOffline}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-lowest px-4 text-label-lg text-primary hover:bg-surface-container-low"
          >
            <Download className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{savedOffline ? t.summary.savedOffline : t.summary.saveOffline}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-lowest px-4 text-label-lg text-primary hover:bg-surface-container-low"
          >
            <Share2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t.summary.share}</span>
          </button>
        </div>
        {shareMsg && (
          <p role="status" className="text-[16px] font-bold text-done text-center">
            {shareMsg}
          </p>
        )}

        {/* Completion state (WF 14 #8) */}
        {completed ? (
          <CompleteCard
            title={t.summary.completeTitle}
            body={t.summary.completeBody}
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
          <div className="space-y-3 pt-1">
            <Link
              href={`/services/${slug}/inside`}
              className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3.5 text-label-lg text-on-primary hover:bg-primary-container"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t.insideBank.title}</span>
            </Link>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                href={`/services/${slug}/staff-card`}
                className="touch-target inline-flex items-center justify-center rounded-md border-2 border-primary bg-surface-container-low px-4 text-label-md font-bold text-primary hover:bg-secondary-container"
              >
                {t.insideBank.showStaffCard}
              </Link>
              <button
                type="button"
                onClick={handleComplete}
                className="touch-target inline-flex items-center justify-center rounded-md border-2 border-done bg-surface-container-lowest px-4 text-label-md font-bold text-done hover:bg-done-container/40"
              >
                {t.summary.markPrepDone}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Link
                href={`/services/${slug}/checklist`}
                className="touch-target inline-flex items-center justify-center rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-md font-bold text-on-surface hover:bg-surface-container-low"
              >
                {t.summary.editChecklist}
              </Link>
              <Link
                href="/progress"
                className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-md font-bold text-on-surface hover:bg-surface-container-low"
              >
                <ListChecks className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.summary.viewProgress}</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
