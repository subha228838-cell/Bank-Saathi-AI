"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, BadgeCheck, BookOpenText, Landmark } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import {
  LoadingCard,
  OfflineBanner,
  PendingNoticeBanner,
  VerifiedBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import { fetchProcedureWithOfflineFallback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { getSelectedBank, initOrUpdateTask } from "@/lib/storage";
import type { ProcedureDetail } from "@/lib/types";

/** WF 04 — Service Overview (matches en_04_service_overview/screen.png) */
export default function ServiceOverviewPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [procedure, setProcedure] = useState<ProcedureDetail | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const { id: bankId, branchId } = getSelectedBank();
    setLoading(true);
    setError(null);
    fetchProcedureWithOfflineFallback(slug, bankId, lang, branchId)
      .then((res) => {
        if (!active) return;
        setProcedure(res.procedure);
        setIsOffline(res.isOffline);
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

  const handleStart = () => {
    if (!procedure) return;
    initOrUpdateTask(procedure, "checklist", lang);
    router.push(`/services/${slug}/checklist`);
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

          {/* Common vs Verified Bank Banner (BR-2, BR-3, FR-12) */}
          {procedure.is_common ? (
            <PendingNoticeBanner>
              {procedure.notice_text ?? t.common.generalGuidanceBadge}
            </PendingNoticeBanner>
          ) : (
            <VerifiedBanner>
              {t.common.verifiedBankBadge}
              {procedure.bank_name ? ` — ${procedure.bank_name}` : ""}
            </VerifiedBanner>
          )}

          {/* Main Overview Card */}
          <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-4">
            <div className="flex items-start gap-3">
              <Landmark className="w-8 h-8 text-primary shrink-0 mt-1" aria-hidden="true" />
              <h1 className="text-headline-lg text-primary">{procedure.title}</h1>
            </div>
            <p className="text-body-lg text-on-surface">{procedure.summary}</p>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-lg border border-outline-variant bg-surface-container-low p-4 text-center">
                <p className="text-headline-md text-primary">
                  {procedure.total_steps} {t.overview.stepsCountLabel}
                </p>
                <p className="text-[16px] font-medium text-on-surface-variant">
                  {t.overview.stepsSub}
                </p>
              </div>
              <div className="rounded-lg border border-outline-variant bg-surface-container-low p-4 text-center">
                <p className="text-headline-md text-primary">
                  {procedure.total_documents} {t.overview.docsCountLabel}
                </p>
                <p className="text-[16px] font-medium text-on-surface-variant">
                  {t.overview.docsSub}
                </p>
              </div>
            </div>
          </section>

          {/* Source & Last-checked date (BR-6, FR-20) */}
          <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-4 space-y-1">
            <div className="flex items-start gap-2.5 text-primary font-bold">
              <BadgeCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-body-md font-bold">
                {t.common.sourceLabel}: {procedure.source.title}
              </p>
            </div>
            <p className="text-[16px] font-medium text-on-surface-variant pl-7">
              {t.common.lastChecked}: {procedure.last_checked_at}
            </p>
          </section>

          {/* Actions */}
          <div className="space-y-3">
            <ListenButton
              text={`${procedure.title}. ${procedure.summary}. ${procedure.total_steps} ${t.overview.stepsCountLabel}. ${procedure.total_documents} ${t.overview.docsCountLabel}.`}
              label={t.overview.listenOverview}
              showSlowOption
              className="w-full"
            />
            <button
              type="button"
              onClick={handleStart}
              className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3.5 text-label-lg text-on-primary hover:bg-primary-container transition-colors"
            >
              <span>{t.overview.startPreparation}</span>
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </button>
            <div className="text-center pt-1">
              <Link
                href="/banks"
                className="text-[16px] font-bold text-primary underline underline-offset-4"
              >
                {t.overview.changeBank}
              </Link>
            </div>
          </div>

          {/* Plain-language glossary (FR-19) */}
          {procedure.glossary.length > 0 && (
            <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-3">
              <div className="flex items-center gap-2 text-primary">
                <BookOpenText className="w-6 h-6 shrink-0" aria-hidden="true" />
                <h2 className="text-headline-md">{t.overview.glossaryTitle}</h2>
              </div>
              <dl className="space-y-3">
                {procedure.glossary.map((g) => (
                  <div
                    key={g.slug}
                    className="rounded-md bg-surface-container-low border border-outline-variant p-3.5"
                  >
                    <dt className="text-label-lg text-primary">{g.term}</dt>
                    <dd className="text-body-md text-on-surface mt-1">{g.plain_explanation}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
