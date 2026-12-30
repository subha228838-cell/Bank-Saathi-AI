"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { ServiceIcon } from "@/components/ui/ServiceIcon";
import {
  LoadingCard,
  OfflineBanner,
  PendingNoticeBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import { fetchProcedureWithOfflineFallback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  getSelectedBank,
  getTaskProgress,
  initOrUpdateTask,
  updateDocumentStatus,
} from "@/lib/storage";
import type { DocStatus, ProcedureDetail } from "@/lib/types";

/** WF 05 — Document Checklist (matches en_05_document_checklist/screen.png) */
export default function DocumentChecklistPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [procedure, setProcedure] = useState<ProcedureDetail | null>(null);
  const [docStatus, setDocStatus] = useState<Record<string, DocStatus>>({});
  const [isOffline, setIsOffline] = useState(false);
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
        } else {
          initOrUpdateTask(res.procedure, "checklist", lang);
          setDocStatus({});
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

  const handleSetStatus = (docSlug: string, status: DocStatus) => {
    if (!procedure) return;
    // Ensure task exists in localStorage before updating
    if (!getTaskProgress()) {
      initOrUpdateTask(procedure, "checklist", lang);
    }
    const next = { ...docStatus, [docSlug]: status };
    setDocStatus(next);
    updateDocumentStatus(docSlug, status);
  };

  const handleContinue = () => {
    if (procedure?.has_form_guide) {
      initOrUpdateTask(procedure, "form", lang);
      router.push(`/services/${slug}/form`);
    } else {
      if (procedure) {
        initOrUpdateTask(procedure, "summary", lang);
      }
      router.push(`/services/${slug}/summary`);
    }
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
      {loading ? (
        <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
      ) : error || !procedure ? (
        <div className="space-y-4">
          <WarningBanner>{error ?? t.common.errorGeneric}</WarningBanner>
          <Link
            href="/home"
            className="touch-target w-full inline-flex items-center justify-center rounded-md bg-primary px-5 text-label-lg text-on-primary"
          >
            {t.common.returnHome}
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {isOffline && (
            <OfflineBanner
              text={t.common.offlineBanner}
              lastChecked={`${t.common.lastChecked}: ${procedure.last_checked_at}`}
            />
          )}

          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-headline-lg text-on-surface">
                {t.checklist.title} ({t.common.sampleTag})
              </h1>
              <p className="text-[16px] font-medium text-on-surface-variant mt-1">
                {t.checklist.progressHint}
              </p>
            </div>
            <ListenButton
              compact
              text={`${t.checklist.title}. ${procedure.documents.map((d) => `${d.name}: ${d.explanation}`).join(". ")}`}
            />
          </div>

          {procedure.is_common && (
            <PendingNoticeBanner>
              {procedure.notice_text ?? t.common.generalGuidanceBadge}
            </PendingNoticeBanner>
          )}

          <div className="space-y-4">
            {procedure.documents.map((doc) => {
              const status = docStatus[doc.slug];
              const isHeld = status === "held";
              const isMissing = status === "missing";

              return (
                <article
                  key={doc.slug}
                  className={`rounded-lg border-2 p-4 sm:p-5 space-y-3 transition-colors ${
                    isHeld
                      ? "border-done bg-done-container/45"
                      : isMissing
                        ? "border-error bg-error-container/45"
                        : "border-outline-variant bg-surface-container-lowest"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <ServiceIcon
                        iconKey={doc.icon_key}
                        className={`w-7 h-7 shrink-0 mt-0.5 ${
                          isHeld
                            ? "text-done"
                            : isMissing
                              ? "text-error"
                              : "text-primary"
                        }`}
                      />
                      <div>
                        <h2 className="text-headline-md text-on-surface leading-snug">
                          {doc.name}
                        </h2>
                        <p className="text-[16px] font-bold text-on-surface-variant mt-0.5">
                          {doc.is_required ? t.checklist.requiredTag : t.checklist.optionalTag} ·{" "}
                          {t.checklist.copiesLabel}: {doc.copies_needed}
                        </p>
                      </div>
                    </div>

                    {isHeld && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-done px-2.5 py-1 text-[15px] font-bold text-on-done shrink-0">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        <span>{t.checklist.doneBadge}</span>
                      </span>
                    )}
                    {isMissing && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-error px-2.5 py-1 text-[15px] font-bold text-on-error shrink-0">
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        <span>{t.checklist.missingBadge}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-body-md text-on-surface">{doc.explanation}</p>

                  {/* Big tactile choice buttons (≥56px, NFR-6) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSetStatus(doc.slug, "held")}
                      aria-pressed={isHeld}
                      className={`touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 px-4 text-label-lg transition-colors ${
                        isHeld
                          ? "border-done bg-done text-on-done"
                          : "border-done bg-surface-container-lowest text-done hover:bg-done-container/40"
                      }`}
                    >
                      <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t.checklist.haveIt}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSetStatus(doc.slug, "missing")}
                      aria-pressed={isMissing}
                      className={`touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 px-4 text-label-lg transition-colors ${
                        isMissing
                          ? "border-error bg-error text-on-error"
                          : "border-error bg-surface-container-lowest text-error hover:bg-error-container/40"
                      }`}
                    >
                      <XCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>{t.checklist.dontHaveIt}</span>
                    </button>
                  </div>

                  {/* Inline missing-document recovery advice (TC-4, FR-25) */}
                  {isMissing && (
                    <div className="rounded-md border-2 border-error bg-surface-container-lowest p-4 space-y-2">
                      <p className="text-body-md text-on-error-container">
                        <strong className="font-extrabold">{t.checklist.ifMissingLabel}</strong>{" "}
                        {doc.missing_advice}
                      </p>
                      {doc.alternative_name && (
                        <div className="rounded bg-pending-container p-3 text-on-pending-container">
                          <p className="text-[16px] font-bold">
                            {t.checklist.alternativeLabel} {doc.alternative_name}
                          </p>
                          {doc.alternative_explanation && (
                            <p className="text-[16px] mt-0.5">{doc.alternative_explanation}</p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={handleContinue}
              className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3.5 text-label-lg text-on-primary hover:bg-primary-container"
            >
              <span>{t.checklist.nextSummary}</span>
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </button>
            <p className="text-center text-[16px] text-on-surface-variant">
              {t.common.sourceLabel}: {procedure.source.title} · {t.common.lastChecked}:{" "}
              {procedure.last_checked_at}
            </p>
          </div>
        </div>
      )}
    </AppShell>
  );
}
