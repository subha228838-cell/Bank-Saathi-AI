"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { LoadingCard, WarningBanner } from "@/components/states/StateBanner";
import { fetchStaffCard } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { getSelectedBank } from "@/lib/storage";
import type { StaffCard } from "@/lib/types";

/** WF 09 — Show to Staff Card (matches en_09_show_to_staff_card/screen.png) */
export default function ShowToStaffCardPage() {
  const params = useParams<{ slug: string }>();
  const { lang, t } = useI18n();
  const slug = params.slug;

  const [card, setCard] = useState<StaffCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const { id: bankId } = getSelectedBank();
    fetchStaffCard(slug, bankId, lang)
      .then((data) => {
        if (!active) return;
        setCard(data);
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

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      {loading ? (
        <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
      ) : error || !card ? (
        <WarningBanner>{error ?? t.common.errorGeneric}</WarningBanner>
      ) : (
        <div className="space-y-5">
          <p className="text-center text-label-md text-on-surface-variant">
            {t.staffCard.instruction}
          </p>

          {/* High-contrast bilingual card meant to be shown directly to bank staff */}
          <section className="rounded-xl border-4 border-primary bg-surface-container-lowest p-6 sm:p-8 space-y-6">
            <span className="inline-block rounded-md bg-primary px-3 py-1 text-[15px] font-bold text-on-primary">
              {t.staffCard.badge} ({t.common.sampleTag})
            </span>

            <p className="text-[26px] sm:text-[30px] font-extrabold leading-snug text-primary">
              &ldquo;{card.request_en}&rdquo;
            </p>

            <hr className="border-t-2 border-outline-variant" />

            <p className="text-[24px] sm:text-[28px] font-bold leading-relaxed text-primary font-tamil">
              &ldquo;{card.request_ta}&rdquo;
            </p>

            {card.bank_name && (
              <p className="text-[16px] font-bold text-on-surface-variant">
                {card.bank_name}
              </p>
            )}
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ListenButton
              text={lang === "ta" ? card.request_ta : card.request_en}
              showSlowOption
            />
            <Link
              href="/staff-help"
              className="touch-target inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container"
            >
              <span>{t.staffCard.staffReplied}</span>
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
