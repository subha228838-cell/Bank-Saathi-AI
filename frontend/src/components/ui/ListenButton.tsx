"use client";

import React, { useEffect, useState } from "react";
import { PlayCircle, Square, Volume2 } from "lucide-react";
import { speakText, stopSpeaking } from "@/lib/speech";
import { useI18n } from "@/lib/i18n";
import type { LanguageCode } from "@/lib/types";

interface ListenButtonProps {
  text: string;
  label?: string;
  langOverride?: LanguageCode;
  showSlowOption?: boolean;
  className?: string;
  compact?: boolean;
}

export function ListenButton({
  text,
  label,
  langOverride,
  showSlowOption = false,
  className = "",
  compact = false,
}: ListenButtonProps) {
  const { lang, t } = useI18n();
  const [speaking, setSpeaking] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);

  const activeLang = langOverride ?? lang;

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleSpeak = (rate: number) => {
    setAudioFailed(false);
    if (speaking && rate >= 0.9) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    const ok = speakText(text, activeLang, {
      rate,
      onEnd: () => setSpeaking(false),
      onError: () => {
        setSpeaking(false);
        setAudioFailed(true);
      },
    });
    if (!ok) {
      setSpeaking(false);
      setAudioFailed(true);
    }
  };

  return (
    <div className={`inline-flex flex-col gap-1 ${className}`}>
      <div className="inline-flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => handleSpeak(0.95)}
          aria-label={speaking ? t.common.stop : label ?? t.common.listen}
          className={`touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-low px-4 font-bold text-primary hover:bg-secondary-container transition-colors ${
            compact ? "px-3" : ""
          }`}
        >
          {speaking ? (
            <Square className="w-5 h-5 shrink-0" aria-hidden="true" />
          ) : (
            <Volume2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          )}
          {!compact && <span>{speaking ? t.common.stop : label ?? t.common.listen}</span>}
        </button>

        {showSlowOption && (
          <button
            type="button"
            onClick={() => handleSpeak(0.75)}
            className="touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 border-primary bg-surface-container-lowest px-4 font-bold text-primary hover:bg-secondary-container transition-colors"
          >
            <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t.common.slow}</span>
          </button>
        )}
      </div>

      {audioFailed && (
        <p role="status" className="text-[16px] text-pending font-medium">
          {t.common.audioUnavailable}
        </p>
      )}
    </div>
  );
}
