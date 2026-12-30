"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Info, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import {
  LoadingCard,
  PendingNoticeBanner,
} from "@/components/states/StateBanner";
import { fetchFormGuide } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { getSelectedBank, getTaskProgress, saveTaskProgress } from "@/lib/storage";
import type { FormDetail } from "@/lib/types";

/** WF 06 — Field-by-Field Form Guide (matches en_06_form_guide & desktop_02) */
export default function FormGuidePage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [form, setForm] = useState<FormDetail | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const { id: bankId } = getSelectedBank();
    setLoading(true);
    fetchFormGuide(slug, bankId, lang)
      .then((data) => {
        if (!active) return;
        setForm(data);
        setIndex(0);
        const existing = getTaskProgress();
        if (existing && existing.serviceSlug === slug) {
          saveTaskProgress({ ...existing, stage: "form" });
        }
      })
      .catch(() => {
        if (!active) return;
        setError(t.formGuide.notAvailable);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, lang, t.formGuide.notAvailable]);

  if (loading) {
    return (
      <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
        <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
      </AppShell>
    );
  }

  if (error || !form || form.fields.length === 0) {
    return (
      <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
        <div className="space-y-4">
          <PendingNoticeBanner>{error ?? t.formGuide.notAvailable}</PendingNoticeBanner>
          <Link
            href={`/services/${slug}/summary`}
            className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 text-label-lg text-on-primary"
          >
            <span>{t.checklist.nextSummary}</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </Link>
        </div>
      </AppShell>
    );
  }

  const currentField = form.fields[index];
  const isLast = index >= form.fields.length - 1;

  const handleNext = () => {
    if (isLast) {
      const existing = getTaskProgress();
      if (existing && existing.serviceSlug === slug) {
        saveTaskProgress({ ...existing, stage: "summary" });
      }
      router.push(`/services/${slug}/summary`);
    } else {
      setIndex((prev) => prev + 1);
    }
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-headline-lg text-on-surface">{form.title}</h1>
          <span className="rounded-md border border-primary bg-secondary-container px-3 py-1 text-[16px] font-bold text-primary shrink-0">
            {t.formGuide.fieldLabel} {index + 1} {t.home.ofLabel} {form.fields.length}
          </span>
        </div>

        {form.notice_text && <PendingNoticeBanner>{form.notice_text}</PendingNoticeBanner>}

        {/* Paper form illustration with active field highlighted (FR-28) */}
        <section
          aria-label={t.formGuide.paperPreviewLabel}
          className="rounded-lg border-2 border-outline bg-surface-container-lowest p-4 space-y-2.5"
        >
          <p className="text-[14px] font-bold uppercase tracking-wide text-on-surface-variant">
            {t.formGuide.paperPreviewLabel} ({t.common.sampleTag})
          </p>
          {form.fields.map((fld, idx) => {
            const active = idx === index;
            return (
              <button
                key={fld.id}
                type="button"
                onClick={() => setIndex(idx)}
                className={`w-full text-left rounded-md border-2 px-3.5 py-2.5 transition-colors ${
                  active
                    ? "border-pending bg-pending-container text-on-pending-container"
                    : "border-outline-variant bg-surface-container-low/60 text-on-surface-variant"
                }`}
              >
                <p className="text-[15px] font-extrabold">{fld.paper_box_label}</p>
                {active && (
                  <p className="text-body-md font-bold tracking-wider mt-0.5 text-primary">
                    {fld.example_value}
                  </p>
                )}
              </button>
            );
          })}
        </section>

        {/* Active field plain-language explanation (FR-27, FR-29, FR-30, FR-31) */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4">
          <h2 className="text-headline-md text-primary">{currentField.label}</h2>
          <p className="text-body-lg text-on-surface">{currentField.explanation}</p>

          <div className="rounded-md border-2 border-primary/40 bg-surface-container-low p-4">
            <p className="text-[16px] font-bold text-primary">
              {t.formGuide.fictionalExampleLabel} ({t.common.sampleTag}):
            </p>
            <p className="text-headline-md text-primary mt-1 break-words">
              {currentField.example_value}
            </p>
          </div>

          {currentField.confirm_with_staff && (
            <div className="flex items-start gap-2.5 rounded-md border-2 border-pending bg-pending-container p-3.5 text-on-pending-container">
              <Info className="w-5 h-5 shrink-0 mt-0.5 text-pending" aria-hidden="true" />
              <p className="text-body-md font-bold">{t.formGuide.confirmWithStaff}</p>
            </div>
          )}

          {/* Explicit anti-collection notice (FR-30) */}
          <div className="flex items-start gap-2.5 rounded-md border-2 border-error bg-error-container/70 p-3.5 text-on-error-container">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-error" aria-hidden="true" />
            <p className="text-body-md font-bold">{t.formGuide.doNotTypeReal}</p>
          </div>
        </section>

        {/* Controls */}
        <ListenButton
          text={`${currentField.label}. ${currentField.explanation}. ${t.formGuide.fictionalExampleLabel}: ${currentField.example_value}. ${t.formGuide.doNotTypeReal}`}
          showSlowOption
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((prev) => Math.max(0, prev - 1))}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-lg text-on-surface disabled:opacity-45"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            <span>{t.formGuide.prevField}</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 text-label-lg text-on-primary hover:bg-primary-container"
          >
            <span>{isLast ? t.formGuide.finishToSummary : t.formGuide.nextField}</span>
            <ArrowRight className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-center text-[16px] text-on-surface-variant">
          {t.common.sourceLabel}: {form.source.title} · {t.common.lastChecked}:{" "}
          {form.last_checked_at}
        </p>
      </div>
    </AppShell>
  );
}
