"use client";

import React, { useEffect, useState } from "react";
import { Search, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { LoadingCard, PendingNoticeBanner } from "@/components/states/StateBanner";
import { fetchStaffPhrases } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { maskSecretsLocally } from "@/lib/storage";
import type { StaffPhraseItem } from "@/lib/types";

/** WF 10 — What Did the Staff Say? (matches en_10_what_did_staff_say/screen.png) */
export default function StaffHelpPage() {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState("");
  const [phrases, setPhrases] = useState<StaffPhraseItem[]>([]);
  const [selected, setSelected] = useState<StaffPhraseItem | null>(null);
  const [secretWarn, setSecretWarn] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const { masked, foundSecret } = maskSecretsLocally(query);
    setSecretWarn(foundSecret);
    const timer = setTimeout(() => {
      setLoading(true);
      fetchStaffPhrases(foundSecret ? masked : query, lang)
        .then((rows) => {
          if (!active) return;
          setPhrases(rows);
          setSelected((prev) => {
            if (rows.length === 0) return null;
            const refreshed = prev ? rows.find((r) => r.slug === prev.slug) : undefined;
            return refreshed ?? rows[0];
          });
        })
        .catch(() => {
          if (!active) return;
          setPhrases([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, lang]);

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      <div className="space-y-5">
        <h1 className="text-headline-lg text-on-surface">{t.staffHelp.title}</h1>
        <p className="text-body-md text-on-surface-variant">{t.staffHelp.subtitle}</p>

        {/* Search input */}
        <div className="relative">
          <Search
            className="w-5 h-5 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.staffHelp.searchPlaceholder}
            aria-label={t.staffHelp.searchPlaceholder}
            className="touch-target w-full rounded-md border-2 border-primary bg-surface-container-lowest pl-12 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant"
          />
        </div>

        {secretWarn && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border-2 border-error bg-error-container p-4 text-on-error-container"
          >
            <ShieldAlert className="w-6 h-6 text-error shrink-0" aria-hidden="true" />
            <p className="text-body-md font-bold">{t.help.secretsBody}</p>
          </div>
        )}

        {/* Quick phrase buttons */}
        {loading ? (
          <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
        ) : phrases.length === 0 ? (
          <PendingNoticeBanner>{t.staffHelp.noMatch}</PendingNoticeBanner>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            {phrases.map((item) => {
              const isActive = selected?.slug === item.slug;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item)}
                  aria-pressed={isActive}
                  className={`touch-target rounded-md border-2 px-4 py-2 text-label-md font-bold transition-colors ${
                    isActive
                      ? "border-primary bg-primary text-on-primary"
                      : "border-primary bg-surface-container-low text-primary hover:bg-secondary-container"
                  }`}
                >
                  &ldquo;{item.phrase}&rdquo;
                </button>
              );
            })}
          </div>
        )}

        {/* Selected plain-language meaning */}
        {selected && (
          <section className="rounded-lg border-2 border-done bg-done-container/60 p-5 space-y-3 text-on-done-container">
            <h2 className="text-headline-md">
              {t.staffHelp.meaningHeading} ({t.common.sampleTag})
            </h2>
            <p className="text-body-lg font-medium text-on-surface">
              <strong>&ldquo;{selected.phrase}&rdquo;</strong> — {selected.simple_meaning}
            </p>
            <div className="rounded-md bg-surface-container-lowest border border-done p-3.5 text-on-surface">
              <p className="text-body-md">
                <strong>{t.staffHelp.nextStepLabel}</strong> {selected.next_step}
              </p>
            </div>
            <ListenButton
              text={`${selected.phrase}. ${selected.simple_meaning}. ${t.staffHelp.nextStepLabel} ${selected.next_step}`}
              showSlowOption
            />
          </section>
        )}
      </div>
    </AppShell>
  );
}
