"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Globe,
  Lock,
  MessageSquare,
  Play,
  Search,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { ServiceIcon } from "@/components/ui/ServiceIcon";
import { VoiceInputButton } from "@/components/ui/VoiceInputButton";
import { LoadingCard, PendingNoticeBanner } from "@/components/states/StateBanner";
import { fetchServices } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { getSelectedBank, getTaskProgress, saveSelectedBank } from "@/lib/storage";
import type { ServiceItem, TaskProgress } from "@/lib/types";

const FALLBACK_SERVICES: Record<"en" | "ta" | "hi", ServiceItem[]> = {
  en: [
    {
      id: "fallback-ao",
      slug: "account-opening",
      icon_key: "landmark",
      display_order: 1,
      is_primary_tile: true,
      is_available_phase1: true,
      name: "Open Account",
      short_description: "Prepare documents and steps to open a savings account.",
      is_sample: true,
    },
    {
      id: "fallback-dw",
      slug: "deposit-withdraw",
      icon_key: "wallet",
      display_order: 2,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "Deposit / Withdraw",
      short_description: "Put money into your account or take money out safely.",
      is_sample: true,
    },
    {
      id: "fallback-kyc",
      slug: "kyc-update",
      icon_key: "id-card",
      display_order: 3,
      is_primary_tile: true,
      is_available_phase1: true,
      name: "Update KYC",
      short_description: "Check documents to update identity and address proof.",
      is_sample: true,
    },
    {
      id: "fallback-pb",
      slug: "passbook",
      icon_key: "book-open",
      display_order: 4,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "Passbook",
      short_description: "Update or get a replacement passbook.",
      is_sample: true,
    },
    {
      id: "fallback-atm",
      slug: "atm-card",
      icon_key: "credit-card",
      display_order: 5,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "ATM Card",
      short_description: "Apply for, replace, or safely handle a debit card.",
      is_sample: true,
    },
    {
      id: "fallback-loans",
      slug: "loans-other",
      icon_key: "plus-circle",
      display_order: 6,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "Loans & Other",
      short_description: "Prepare for loan and other banking enquiries.",
      is_sample: true,
    },
  ],
  ta: [
    {
      id: "fallback-ao",
      slug: "account-opening",
      icon_key: "landmark",
      display_order: 1,
      is_primary_tile: true,
      is_available_phase1: true,
      name: "கணக்கு தொடங்கு",
      short_description: "சேமிப்புக் கணக்கு தொடங்க ஆவணங்களைத் தயார் செய்யுங்கள்.",
      is_sample: true,
    },
    {
      id: "fallback-dw",
      slug: "deposit-withdraw",
      icon_key: "wallet",
      display_order: 2,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "பணம் போட / எடுக்க",
      short_description: "பணம் செலுத்த அல்லது எடுக்க எளிய வழிகாட்டி.",
      is_sample: true,
    },
    {
      id: "fallback-kyc",
      slug: "kyc-update",
      icon_key: "id-card",
      display_order: 3,
      is_primary_tile: true,
      is_available_phase1: true,
      name: "KYC புதுப்பிப்பு",
      short_description: "அடையாளம் மற்றும் முகவரி சான்றுகளைப் புதுப்பிக்கவும்.",
      is_sample: true,
    },
    {
      id: "fallback-pb",
      slug: "passbook",
      icon_key: "book-open",
      display_order: 4,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "பாஸ்புக்",
      short_description: "பாஸ்புக் புதுப்பித்தல் மற்றும் புதிய பாஸ்புக் பெறுதல்.",
      is_sample: true,
    },
    {
      id: "fallback-atm",
      slug: "atm-card",
      icon_key: "credit-card",
      display_order: 5,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "ATM அட்டை",
      short_description: "ATM அட்டை விண்ணப்பம் மற்றும் பாதுகாப்பு வழிகள்.",
      is_sample: true,
    },
    {
      id: "fallback-loans",
      slug: "loans-other",
      icon_key: "plus-circle",
      display_order: 6,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "கடன்கள் & பிற",
      short_description: "கடன் மற்றும் பிற வங்கிச் சேவை விசாரணை வழிகாட்டி.",
      is_sample: true,
    },
  ],
  hi: [
    {
      id: "fallback-ao",
      slug: "account-opening",
      icon_key: "landmark",
      display_order: 1,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "खाता खोलें",
      short_description: "बचत खाता खोलने के लिए दस्तावेज़ और कदम तैयार करें।",
      is_sample: true,
    },
    {
      id: "fallback-dw",
      slug: "deposit-withdraw",
      icon_key: "wallet",
      display_order: 2,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "पैसे जमा / निकासी",
      short_description: "पैसे जमा करने या निकालने के सरल कदम।",
      is_sample: true,
    },
    {
      id: "fallback-kyc",
      slug: "kyc-update",
      icon_key: "id-card",
      display_order: 3,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "KYC अपडेट करें",
      short_description: "पहचान और पते के दस्तावेज़ अपडेट करें।",
      is_sample: true,
    },
    {
      id: "fallback-pb",
      slug: "passbook",
      icon_key: "book-open",
      display_order: 4,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "पासबुक",
      short_description: "पासबुक प्रिंट या नई पासबुक गाइड।",
      is_sample: true,
    },
    {
      id: "fallback-atm",
      slug: "atm-card",
      icon_key: "credit-card",
      display_order: 5,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "ATM कार्ड",
      short_description: "डेबिट कार्ड आवेदन और सुरक्षा कदम।",
      is_sample: true,
    },
    {
      id: "fallback-loans",
      slug: "loans-other",
      icon_key: "plus-circle",
      display_order: 6,
      is_primary_tile: true,
      is_available_phase1: true,
      has_guide: true,
      name: "लोन और अन्य सेवाएँ",
      short_description: "लोन पूछताछ जांच सूची।",
      is_sample: true,
    },
  ],
};

/** WF 02 — Home (matches en_02_home & desktop_01_home_website) */
export default function HomePage() {
  const router = useRouter();
  const { lang, t } = useI18n();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState<TaskProgress | null>(null);
  const [selectedBank, setSelectedBank] = useState<{ id: string | null; name: string | null }>({
    id: null,
    name: null,
  });
  const [confirmService, setConfirmService] = useState<ServiceItem | null>(null);
  const [phaseNotice, setPhaseNotice] = useState<"phase2" | "phase3" | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  useEffect(() => {
    setProgress(getTaskProgress());
    setSelectedBank(getSelectedBank());
    let active = true;
    setLoading(true);
    fetchServices(lang)
      .then((data) => {
        if (!active) return;
        setServices(data.filter((s) => s.is_primary_tile).slice(0, 6));
        setOfflineFallback(false);
      })
      .catch(() => {
        if (!active) return;
        setServices(FALLBACK_SERVICES[lang]);
        setOfflineFallback(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lang]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return services;
    return services.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        s.short_description.toLowerCase().includes(q)
    );
  }, [query, services]);

  const handleTileClick = (svc: ServiceItem) => {
    if (!(svc.has_guide ?? svc.is_available_phase1)) {
      setPhaseNotice("phase2");
      return;
    }
    // FR-8: Confirm understood purpose before opening a guide
    setConfirmService(svc);
  };

  const handleUseGeneral = () => {
    saveSelectedBank(null, null);
    setSelectedBank({ id: null, name: null });
  };

  const stageStepNumber = (stage: TaskProgress["stage"]) => {
    if (stage === "overview") return 1;
    if (stage === "checklist") return 2;
    if (stage === "form") return 3;
    if (stage === "summary") return 4;
    if (stage === "inside") return 5;
    return 6;
  };

  return (
    <AppShell>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Hero heading (desktop & mobile friendly) */}
          <section className="space-y-2 hidden lg:block">
            <h1 className="text-display-lg text-primary">{t.home.heroTitle}</h1>
            <p className="text-body-lg text-on-surface-variant">{t.home.heroSubtitle}</p>
          </section>

          {offlineFallback && (
            <PendingNoticeBanner>{t.common.offlineBanner}</PendingNoticeBanner>
          )}

          {/* Mobile Continue Task Card (shown when local progress exists, FR-9) */}
          {progress && (
            <section className="lg:hidden rounded-lg border-2 border-pending bg-pending-container p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 font-bold text-on-pending-container">
                  <Clock className="w-5 h-5 text-pending shrink-0" aria-hidden="true" />
                  <span>{t.home.continueTitle}</span>
                </div>
                <span className="rounded border border-pending bg-surface-container-lowest px-2.5 py-0.5 text-[16px] font-bold text-pending">
                  {t.home.stepLabel} {stageStepNumber(progress.stage)} {t.home.ofLabel} 4
                </span>
              </div>
              <p className="text-body-md font-medium text-on-pending-container">
                {progress.serviceName} ({t.common.sampleTag})
              </p>
              <Link
                href="/progress"
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 text-label-lg text-on-primary hover:bg-primary-container"
              >
                <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.home.resumeTask}</span>
              </Link>
            </section>
          )}

          {/* Search bar with Voice Search (FR-7, FR-46, TC-7) */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-6 h-6 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.home.searchPlaceholder}
                aria-label={t.home.searchPlaceholder}
                className="touch-target w-full rounded-lg border-2 border-primary bg-surface-container-lowest pl-12 pr-4 py-3 text-body-md text-on-surface placeholder:text-on-surface-variant"
              />
            </div>
            <VoiceInputButton
              onTranscript={(text) => {
                setVoiceError(null);
                setQuery(text);
              }}
              onError={(code) =>
                setVoiceError(
                  code === "denied"
                    ? t.chat.micDenied
                    : code === "unsupported"
                      ? t.chat.micUnsupported
                      : t.chat.micNotUnderstood
                )
              }
            />
          </div>
          {voiceError && (
            <PendingNoticeBanner>
              {voiceError} {t.chat.voiceFallbackHint}
            </PendingNoticeBanner>
          )}

          {/* Section header + Listen */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-headline-md text-on-surface">{t.home.whatDoYouNeed}</h2>
              <p className="hidden lg:block text-[16px] font-medium text-on-surface-variant">
                {t.home.coreServicesCount}
              </p>
            </div>
            <ListenButton
              text={`${t.home.whatDoYouNeed} ${services.map((s) => s.name).join(", ")}`}
            />
          </div>

          {/* Phase notice modal/banner */}
          {phaseNotice === "phase2" && (
            <PendingNoticeBanner>
              <p>{t.common.phase2NoticeTitle}</p>
              <p className="font-normal mt-1">{t.common.phase2NoticeBody}</p>
            </PendingNoticeBanner>
          )}
          {phaseNotice === "phase3" && (
            <PendingNoticeBanner>
              <p>{t.common.phase3NoticeTitle}</p>
              <p className="font-normal mt-1">{t.common.phase3NoticeBody}</p>
            </PendingNoticeBanner>
          )}

          {/* Service tiles (strictly max 6 per screen, NFR-7) */}
          {loading ? (
            <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
          ) : filtered.length === 0 ? (
            <PendingNoticeBanner>{t.home.searchNoMatch}</PendingNoticeBanner>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filtered.map((svc) => {
                const available = svc.has_guide ?? svc.is_available_phase1;
                return (
                <button
                  key={svc.slug}
                  type="button"
                  onClick={() => handleTileClick(svc)}
                  className={`min-h-[128px] flex flex-col items-center justify-center text-center gap-2.5 rounded-lg border-2 p-4 transition-colors ${
                    available
                      ? "border-primary bg-surface-container-lowest text-primary hover:bg-secondary-container"
                      : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-outline"
                  }`}
                >
                  <ServiceIcon iconKey={svc.icon_key} className="w-8 h-8 shrink-0" />
                  <span className="text-label-lg leading-snug">{svc.name}</span>
                  {!available && (
                    <span className="rounded bg-surface-container px-2 py-0.5 text-[14px] font-bold text-on-surface-variant">
                      Coming Soon
                    </span>
                  )}
                </button>
                );
              })}
            </div>
          )}

          {/* Supporting AI Assistant link (WF 12 — never blocks guides) */}
          <Link
            href="/chat"
            className="touch-target w-full inline-flex items-center justify-center gap-2.5 rounded-md border-2 border-primary bg-surface-container-lowest px-5 text-label-lg text-primary hover:bg-surface-container-low"
          >
            <MessageSquare className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t.home.askAssistantCta}</span>
          </Link>
        </div>

        {/* Desktop Sidebar (matches desktop_01_home_website) */}
        <aside className="lg:col-span-4 space-y-4">
          {progress && (
            <section className="hidden lg:block rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-primary font-extrabold text-[20px]">
                <Clock className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{t.home.continueTitle}</span>
              </div>
              <p className="text-body-md text-on-surface-variant">
                {progress.serviceName} ({t.common.sampleTag}) — {t.home.stepLabel}{" "}
                {stageStepNumber(progress.stage)} {t.home.ofLabel} 4
              </p>
              <Link
                href="/progress"
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-4 text-label-lg text-on-primary hover:bg-primary-container"
              >
                <span>{t.home.resumeTask}</span>
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </Link>
            </section>
          )}

          {/* Optional Bank Selection Card (BR-1) */}
          <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-3">
            <h2 className="text-headline-md text-on-surface">{t.home.optionalBankTitle}</h2>
            <p className="text-body-md text-on-surface-variant">{t.home.optionalBankDesc}</p>
            {selectedBank.name ? (
              <div className="rounded border-2 border-done bg-done-container px-3 py-2 text-[16px] font-bold text-on-done-container">
                {selectedBank.name}
              </div>
            ) : null}
            <button
              type="button"
              onClick={handleUseGeneral}
              className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md border-2 border-done bg-done-container px-4 text-label-md font-bold text-on-done-container hover:bg-done hover:text-on-done transition-colors"
            >
              <Globe className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span>{t.home.useGeneral}</span>
            </button>
            <Link
              href="/banks"
              className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-lowest px-4 text-label-md font-bold text-primary hover:bg-surface-container-low"
            >
              <span>{t.home.chooseBank}</span>
              <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
            </Link>
          </section>

          {/* Safety rule card */}
          <div className="flex items-start gap-3 rounded-lg border-2 border-error bg-error-container/70 p-4 text-on-error-container">
            <Lock className="w-6 h-6 shrink-0 mt-0.5 text-error" aria-hidden="true" />
            <p className="text-[16px] font-bold leading-snug">{t.home.safetyRuleCard}</p>
          </div>
        </aside>
      </div>

      {/* FR-8: Purpose confirmation dialog before opening a guide */}
      {confirmService && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-purpose-heading"
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-background/60 p-4"
        >
          <div className="w-full max-w-md rounded-xl border-2 border-primary bg-surface-container-lowest p-6 space-y-4">
            <h2 id="confirm-purpose-heading" className="text-headline-md text-primary">
              {t.home.confirmPurposeTitle}
            </h2>
            <p className="text-body-md text-on-surface-variant">{t.home.confirmPurposeBody}</p>
            <div className="flex items-center gap-3 rounded-lg border-2 border-primary bg-surface-container-low p-4 text-primary">
              <ServiceIcon iconKey={confirmService.icon_key} className="w-8 h-8 shrink-0" />
              <span className="text-headline-md">{confirmService.name}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  const slug = confirmService.slug;
                  setConfirmService(null);
                  router.push(`/services/${slug}`);
                }}
                className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container"
              >
                <span>{t.home.confirmYes}</span>
                <ArrowRight className="w-5 h-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmService(null)}
                className="touch-target w-full rounded-md border-2 border-outline bg-surface-container-lowest px-5 text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                {t.home.confirmNo}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
