"use client";

import React, { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { startVoiceRecognition, type VoiceErrorCode } from "@/lib/speech";
import { useI18n } from "@/lib/i18n";

interface VoiceInputButtonProps {
  onTranscript: (text: string) => void;
  onError?: (code: VoiceErrorCode) => void;
  className?: string;
}

/**
 * Accessible Speech-to-Text microphone button (FR-46, FR-50, TC-7).
 * Never stores audio recordings (PRV-2). Requests mic only when tapped.
 */
export function VoiceInputButton({
  onTranscript,
  onError,
  className = "",
}: VoiceInputButtonProps) {
  const { lang, t } = useI18n();
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      stopRef.current?.();
    };
  }, []);

  const handleToggle = () => {
    if (listening) {
      stopRef.current?.();
      setListening(false);
      return;
    }

    setListening(true);
    const stopFn = startVoiceRecognition(lang, {
      onTranscript: (text) => {
        setListening(false);
        onTranscript(text);
      },
      onError: (code) => {
        setListening(false);
        onError?.(code);
      },
      onEnd: () => {
        setListening(false);
      },
    });
    if (!stopFn) {
      setListening(false);
      return;
    }
    stopRef.current = stopFn;
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={listening ? t.chat.stopMic : t.chat.speakLabel}
      aria-pressed={listening}
      className={`touch-target inline-flex items-center justify-center gap-2 rounded-md border-2 px-4 font-bold transition-colors ${
        listening
          ? "border-error bg-error text-on-error"
          : "border-primary bg-primary text-on-primary hover:bg-primary-container"
      } ${className}`}
    >
      {listening ? (
        <MicOff className="w-5 h-5 shrink-0" aria-hidden="true" />
      ) : (
        <Mic className="w-5 h-5 shrink-0" aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{listening ? t.chat.listening : t.chat.speakLabel}</span>
    </button>
  );
}
