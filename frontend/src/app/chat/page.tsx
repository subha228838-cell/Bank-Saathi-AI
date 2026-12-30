"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CheckCircle2,
  Lock,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  Send,
  ShieldAlert,
  Volume2,
  WifiOff,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { VoiceInputButton } from "@/components/ui/VoiceInputButton";
import { PendingNoticeBanner } from "@/components/states/StateBanner";
import { askChatbot } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  pauseSpeaking,
  resumeSpeaking,
  speakText,
  stopSpeaking,
  type VoiceErrorCode,
} from "@/lib/speech";
import { getSelectedBank, maskSecretsLocally } from "@/lib/storage";
import type { ChatResponse } from "@/lib/types";

interface ChatEntry {
  id: string;
  userText: string;
  response: ChatResponse;
}

/** WF 12 — Voice & Grounded AI Chatbot (matches en_12_ai_chatbot & desktop_03) */
export default function ChatbotPage() {
  const { lang, t } = useI18n();
  const [input, setInput] = useState("");
  const [pendingVoiceText, setPendingVoiceText] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<VoiceErrorCode | null>(null);
  const [loading, setLoading] = useState(false);
  const [networkError, setNetworkError] = useState(false);
  const [entries, setEntries] = useState<ChatEntry[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [ttsFailed, setTtsFailed] = useState(false);

  const quickQuestions =
    lang === "ta"
      ? [
          "KYC என்றால் என்ன?",
          "கணக்கு தொடங்க என்ன ஆவணங்கள் தேவை?",
          "டோக்கன் எடுங்கள் என்றால் என்ன?",
          "எந்த கவுண்டருக்கு செல்ல வேண்டும்?",
        ]
      : [
          "What is KYC?",
          "What documents do I need to open an account?",
          "What does take a token mean?",
          "Which counter should I go to?",
        ];

  const handleSend = async (rawText: string, fromVoice = false) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;

    setNetworkError(false);
    setVoiceError(null);
    setPendingVoiceText(null);
    setLoading(true);

    // Client-side defence-in-depth masking BEFORE network request (SEC-6, TC-9)
    const { masked, foundSecret } = maskSecretsLocally(trimmed);
    const { id: bankId } = getSelectedBank();
    const displayUserText = foundSecret ? masked : trimmed;

    try {
      const response = await askChatbot({
        message: displayUserText,
        language_code: lang,
        bank_id: bankId,
        from_voice: fromVoice,
      });

      const id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setEntries((prev) => [...prev, { id, userText: displayUserText, response }]);
      setInput("");
    } catch {
      setNetworkError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceTranscript = (text: string) => {
    setVoiceError(null);
    // BR-10 / FR-47: ALWAYS confirm recognised speech before acting on it!
    setPendingVoiceText(text);
  };

  const handleSpeakAnswer = (entry: ChatEntry, rate: number) => {
    setTtsFailed(false);
    setPaused(false);
    setActiveAudioId(entry.id);
    const speechBody = `${entry.response.answer}. ${entry.response.next_step}`;
    const ok = speakText(speechBody, lang, {
      rate,
      onEnd: () => {
        setActiveAudioId(null);
        setPaused(false);
      },
      onError: () => {
        setActiveAudioId(null);
        setTtsFailed(true);
      },
    });
    if (!ok) {
      setActiveAudioId(null);
      setTtsFailed(true);
    }
  };

  const handlePauseResume = () => {
    if (paused) {
      resumeSpeaking();
      setPaused(false);
    } else {
      pauseSpeaking();
      setPaused(true);
    }
  };

  const voiceErrorMessage = () => {
    if (voiceError === "denied") return t.chat.micDenied;
    if (voiceError === "unsupported") return t.chat.micUnsupported;
    return t.chat.micNotUnderstood;
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-3xl">
      <div className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-headline-lg text-on-surface">{t.chat.title}</h1>
          <p className="text-[16px] text-on-surface-variant">{t.chat.privacyNotice}</p>
        </div>

        {/* Persistent red safety warning (FR-61, BR-7) */}
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border-2 border-error bg-error-container/75 p-3.5 text-on-error-container"
        >
          <Lock className="w-5 h-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-body-md font-bold">{t.chat.neverShareSecrets}</p>
        </div>

        {/* Quick-question chips (zero typing needed) */}
        <section className="space-y-2">
          <p className="text-label-md text-on-surface-variant">{t.chat.quickQuestions}</p>
          <div className="flex flex-wrap gap-2">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => handleSend(q, false)}
                className="touch-target rounded-md border-2 border-primary bg-surface-container-low px-3.5 py-2 text-[16px] font-bold text-primary hover:bg-secondary-container text-left"
              >
                {q}
              </button>
            ))}
          </div>
        </section>

        {/* Voice error recovery notice (TC-7, WF 14 #3 & #4) */}
        {voiceError && (
          <PendingNoticeBanner>
            <p>{voiceErrorMessage()}</p>
            <p className="font-normal mt-1">{t.chat.voiceFallbackHint}</p>
          </PendingNoticeBanner>
        )}

        {/* BR-10: Confirm recognised speech before sending */}
        {pendingVoiceText && (
          <section className="rounded-lg border-2 border-primary bg-secondary-container p-4 space-y-3">
            <p className="text-label-md text-primary">{t.chat.confirmVoiceTitle}</p>
            <input
              value={pendingVoiceText}
              onChange={(e) => setPendingVoiceText(e.target.value)}
              aria-label={t.chat.confirmVoiceTitle}
              className="touch-target w-full rounded-md border-2 border-primary bg-surface-container-lowest px-3 text-body-md"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSend(pendingVoiceText, true)}
                className="touch-target inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-label-md font-bold text-on-primary"
              >
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>{t.chat.confirmSend}</span>
              </button>
              <button
                type="button"
                onClick={() => setPendingVoiceText(null)}
                className="touch-target rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-md font-bold text-on-surface"
              >
                {t.chat.cancelVoice}
              </button>
            </div>
          </section>
        )}

        {/* Offline / AI unavailable fallback (NFR-12) */}
        {networkError && (
          <section
            role="alert"
            className="rounded-lg border-2 border-pending bg-pending-container p-4 space-y-3 text-on-pending-container"
          >
            <div className="flex items-start gap-2.5">
              <WifiOff className="w-6 h-6 text-pending shrink-0" aria-hidden="true" />
              <div>
                <p className="text-body-md font-bold">{t.chat.aiUnavailableTitle}</p>
                <p className="text-[16px] mt-1">{t.chat.aiUnavailableBody}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/home"
                className="touch-target inline-flex items-center rounded-md bg-primary px-4 text-label-md font-bold text-on-primary"
              >
                {t.chat.openGuidesFallback}
              </Link>
              <Link
                href="/progress"
                className="touch-target inline-flex items-center rounded-md border-2 border-primary bg-surface-container-lowest px-4 text-label-md font-bold text-primary"
              >
                {t.chat.openSavedFallback}
              </Link>
            </div>
          </section>
        )}

        {ttsFailed && (
          <PendingNoticeBanner>{t.common.audioUnavailable}</PendingNoticeBanner>
        )}

        {/* Conversation feed */}
        <div className="space-y-4">
          {entries.map((entry) => {
            const isRefusal =
              entry.response.status === "refused_secret" ||
              entry.response.status === "refused_transaction";
            const isSpeakingThis = activeAudioId === entry.id;

            return (
              <div key={entry.id} className="space-y-2.5">
                {/* User bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl rounded-br-sm bg-primary px-4 py-3 text-body-md font-bold text-on-primary">
                    {entry.userText}
                  </div>
                </div>

                {/* Assistant bubble */}
                <article
                  className={`rounded-xl border-2 p-4 space-y-3 ${
                    isRefusal
                      ? "border-error bg-error-container/60"
                      : "border-outline-variant bg-surface-container-lowest"
                  }`}
                >
                  {entry.response.warning && (
                    <div className="flex items-start gap-2 rounded-md border border-error bg-surface-container-lowest p-3 text-error">
                      <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-[16px] font-bold">{entry.response.warning}</p>
                    </div>
                  )}

                  <p className="text-body-lg text-on-surface">{entry.response.answer}</p>
                  <p className="text-body-md font-bold text-primary">{entry.response.next_step}</p>

                  {/* Clarifying chips (FR-56) */}
                  {entry.response.clarifying_options.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {entry.response.clarifying_options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleSend(opt, false)}
                          className="touch-target rounded-md border-2 border-primary bg-surface-container-low px-3.5 text-[16px] font-bold text-primary"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Source citation (FR-55, BR-6) */}
                  {entry.response.citation && (
                    <div className="border-t border-outline-variant pt-2.5 flex items-start gap-2 text-[16px] text-on-surface-variant">
                      <BadgeCheck className="w-5 h-5 text-done shrink-0 mt-0.5" aria-hidden="true" />
                      <p>
                        <strong>{t.common.sourceLabel}:</strong> {entry.response.citation.title} ·{" "}
                        {t.common.lastChecked}: {entry.response.citation.last_checked_at}
                      </p>
                    </div>
                  )}

                  {/* Audio playback: Listen / Pause / Replay / Slow 0.75x (FR-48, FR-49, TC-8) */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSpeakAnswer(entry, 0.95)}
                      className="touch-target inline-flex items-center gap-1.5 rounded-md border-2 border-primary bg-surface-container-low px-3.5 text-[16px] font-bold text-primary"
                    >
                      {isSpeakingThis ? (
                        <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{isSpeakingThis ? t.chat.replay : t.common.listen}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSpeakAnswer(entry, 0.75)}
                      className="touch-target inline-flex items-center gap-1.5 rounded-md border-2 border-primary bg-surface-container-lowest px-3.5 text-[16px] font-bold text-primary"
                    >
                      <PlayCircle className="w-4 h-4" aria-hidden="true" />
                      <span>{t.common.slow}</span>
                    </button>

                    {isSpeakingThis && (
                      <button
                        type="button"
                        onClick={handlePauseResume}
                        className="touch-target inline-flex items-center gap-1.5 rounded-md border-2 border-outline bg-surface-container-lowest px-3.5 text-[16px] font-bold text-on-surface"
                      >
                        {paused ? (
                          <Play className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Pause className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>{paused ? t.chat.resume : t.chat.pause}</span>
                      </button>
                    )}

                    {isSpeakingThis && (
                      <button
                        type="button"
                        onClick={() => {
                          stopSpeaking();
                          setActiveAudioId(null);
                          setPaused(false);
                        }}
                        className="touch-target rounded-md border-2 border-outline px-3 text-[16px] font-bold"
                      >
                        {t.common.stop}
                      </button>
                    )}
                  </div>

                  {/* Direct action link to matching guide/checklist (FR-59) */}
                  {entry.response.action_link && (
                    <Link
                      href={entry.response.action_link.href}
                      className="touch-target w-full inline-flex items-center justify-center rounded-md border-2 border-done bg-done-container px-4 text-label-md font-bold text-on-done-container hover:bg-done hover:text-on-done transition-colors"
                    >
                      {entry.response.action_link.label}
                    </Link>
                  )}
                </article>
              </div>
            );
          })}

          {loading && (
            <div role="status" className="rounded-lg border-2 border-primary bg-surface-container-low p-4 text-primary font-bold">
              {t.chat.thinking}
            </div>
          )}
        </div>

        {/* Input bar with Voice STT + Send */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input, false);
          }}
          className="sticky bottom-2 flex items-center gap-2 rounded-xl border-2 border-primary bg-surface-container-lowest p-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={t.chat.inputPlaceholder}
            aria-label={t.chat.inputPlaceholder}
            className="touch-target flex-1 min-w-0 bg-transparent px-3 text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none"
          />
          <VoiceInputButton
            onTranscript={handleVoiceTranscript}
            onError={(code) => setVoiceError(code)}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label={t.chat.sendLabel}
            className="touch-target inline-flex items-center justify-center rounded-md bg-primary px-4 text-on-primary disabled:opacity-45"
          >
            <Send className="w-5 h-5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </AppShell>
  );
}
