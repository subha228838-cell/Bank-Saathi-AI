"use client";

import React, { useState } from "react";
import { Flag, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import {
  PendingNoticeBanner,
  VerifiedBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import { submitFeedback } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { maskSecretsLocally } from "@/lib/storage";

/** WF 13 — Safety & Help (matches en_13_safety_help/screen.png) */
export default function SafetyHelpPage() {
  const { lang, t } = useI18n();
  const [feedbackType, setFeedbackType] = useState<
    "wrong_info" | "outdated" | "translation" | "other"
  >("wrong_info");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMsg(null);
    setWarningMsg(null);
    setErrorMsg(null);

    if (message.trim().length < 5) {
      setErrorMsg(t.help.reportPlaceholder);
      return;
    }

    // Defence-in-depth client-side masking BEFORE network call (SEC-6)
    const { masked, foundSecret } = maskSecretsLocally(message.trim());
    setSubmitting(true);
    try {
      const res = await submitFeedback({
        language_code: lang,
        feedback_type: feedbackType,
        message: masked,
      });
      setSuccessMsg(t.help.reportSuccess);
      if (foundSecret || res.had_redacted_secrets) {
        setWarningMsg(res.warning ?? t.help.secretsBody);
      }
      setMessage("");
    } catch {
      setErrorMsg(t.help.reportError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      <div className="space-y-5">
        <h1 className="text-headline-lg text-on-surface">{t.help.title}</h1>

        {/* Never Share Secrets */}
        <section className="rounded-lg border-2 border-error bg-error-container/70 p-5 space-y-2 text-on-error-container">
          <div className="flex items-center gap-2 text-error">
            <ShieldAlert className="w-7 h-7 shrink-0" aria-hidden="true" />
            <h2 className="text-headline-md">{t.help.secretsTitle}</h2>
          </div>
          <p className="text-body-md font-medium">{t.help.secretsBody}</p>
        </section>

        {/* Suspected Fraud */}
        <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-2">
          <h2 className="text-headline-md text-on-surface">{t.help.fraudTitle}</h2>
          <p className="text-body-md text-on-surface">{t.help.fraudBody}</p>
        </section>

        {/* Independent Website Notice */}
        <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-2">
          <h2 className="text-headline-md text-on-surface">{t.help.aboutTitle}</h2>
          <p className="text-body-md text-on-surface">{t.help.aboutBody}</p>
        </section>

        {/* Privacy Notice (PRV-3) */}
        <section className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-5 space-y-2">
          <h2 className="text-headline-md text-on-surface">{t.help.privacyTitle}</h2>
          <p className="text-body-md text-on-surface">{t.help.privacyBody}</p>
        </section>

        <ListenButton
          text={`${t.help.secretsTitle}. ${t.help.secretsBody}. ${t.help.fraudTitle}. ${t.help.fraudBody}. ${t.help.privacyBody}`}
          label={t.help.listenSafety}
          showSlowOption
        />

        {/* Report Wrong or Outdated Info (FR-63) */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4">
          <div className="flex items-center gap-2 text-primary">
            <Flag className="w-6 h-6 shrink-0" aria-hidden="true" />
            <h2 className="text-headline-md">{t.help.reportTitle}</h2>
          </div>

          {successMsg && <VerifiedBanner>{successMsg}</VerifiedBanner>}
          {warningMsg && <WarningBanner>{warningMsg}</WarningBanner>}
          {errorMsg && <PendingNoticeBanner>{errorMsg}</PendingNoticeBanner>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="feedback-type" className="block text-label-md text-on-surface">
                {t.help.reportTypeLabel}
              </label>
              <select
                id="feedback-type"
                value={feedbackType}
                onChange={(e) =>
                  setFeedbackType(
                    e.target.value as "wrong_info" | "outdated" | "translation" | "other"
                  )
                }
                className="touch-target w-full rounded-md border-2 border-outline bg-surface-container-lowest px-3 text-body-md text-on-surface"
              >
                <option value="wrong_info">{t.help.reportTypeWrong}</option>
                <option value="outdated">{t.help.reportTypeOutdated}</option>
                <option value="translation">{t.help.reportTypeTranslation}</option>
                <option value="other">{t.help.reportTypeOther}</option>
              </select>
            </div>

            <textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t.help.reportPlaceholder}
              aria-label={t.help.reportPlaceholder}
              className="w-full rounded-md border-2 border-outline bg-surface-container-lowest p-3 text-body-md text-on-surface placeholder:text-on-surface-variant"
            />

            <button
              type="submit"
              disabled={submitting}
              className="touch-target w-full rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container disabled:opacity-60"
            >
              {t.help.reportSubmit}
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
