"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Info } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { useI18n } from "@/lib/i18n";

/** WF 01 — Language Selection (matches en_01_language_selection/screen.png) */
export default function LanguageSelectionPage() {
  const router = useRouter();
  const { setLanguage, t } = useI18n();

  const handleSelect = (code: "ta" | "en" | "hi") => {
    setLanguage(code);
    router.push("/home");
  };

  return (
    <AppShell variant="language" maxWidthClass="max-w-md">
      <div className="space-y-5 py-2">
        <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-6 text-center space-y-3">
          <h1 className="text-display-lg-mobile font-extrabold text-primary">
            Choose your language
          </h1>
          <p className="text-[24px] font-bold leading-snug text-primary font-tamil">
            மொழியைத் தேர்ந்தெடுக்கவும்
          </p>
          <p className="text-body-md text-on-surface-variant">{t.language.subtitle}</p>
        </section>

        {/* Tamil Card */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-headline-md text-on-surface font-tamil">தமிழ் (Tamil)</h2>
              <p className="text-body-md text-on-surface-variant font-tamil">தமிழில் தொடரவும்</p>
            </div>
            <ListenButton text="தமிழ். தமிழில் தொடரவும்." langOverride="ta" label="கேட்க" />
          </div>
          <button
            type="button"
            onClick={() => handleSelect("ta")}
            className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-label-lg text-on-primary hover:bg-primary-container transition-colors"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="font-tamil">Continue in தமிழ்</span>
          </button>
        </section>

        {/* English Card */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-headline-md text-on-surface">English</h2>
              <p className="text-body-md text-on-surface-variant">Continue in English</p>
            </div>
            <ListenButton text="English. Continue in English." langOverride="en" label="Listen" />
          </div>
          <button
            type="button"
            onClick={() => handleSelect("en")}
            className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-label-lg text-on-primary hover:bg-primary-container transition-colors"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Continue in English</span>
          </button>
        </section>

        {/* Hindi Card (Phase 4 — added without redesign) */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-headline-md text-on-surface">हिन्दी (Hindi)</h2>
              <p className="text-body-md text-on-surface-variant">हिन्दी में जारी रखें</p>
            </div>
            <ListenButton text="हिन्दी. हिन्दी में जारी रखें." langOverride="hi" label="सुनें" />
          </div>
          <button
            type="button"
            onClick={() => handleSelect("hi")}
            className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-label-lg text-on-primary hover:bg-primary-container transition-colors"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>Continue in हिन्दी</span>
          </button>
        </section>

        {/* Independent notice */}
        <div className="flex items-start gap-3 rounded-lg border-2 border-primary/30 bg-surface-container-low p-4 text-primary">
          <Info className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-body-md font-medium">{t.language.independentNotice}</p>
        </div>
      </div>
    </AppShell>
  );
}
