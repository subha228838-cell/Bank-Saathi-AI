/**
 * Replaceable browser Speech-to-Text & Text-to-Speech helpers
 * (FR-2, FR-46..FR-51, BR-10, PRV-2, TC-7, TC-8, NFR-12).
 *
 * - Audio NEVER auto-plays without user action (FR-51).
 * - Voice recordings are NEVER stored (PRV-2).
 * - Microphone permission is requested ONLY when the user taps the mic button.
 * - Any STT/TTS failure falls back cleanly to typing and touch tiles.
 */

import type { LanguageCode } from "./types";

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech errors gracefully
  }
}

export function pauseSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.pause();
  } catch {
    // Ignore
  }
}

export function resumeSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.resume();
  } catch {
    // Ignore
  }
}

export function speakText(
  text: string,
  lang: LanguageCode,
  options?: { rate?: number; onEnd?: () => void; onError?: () => void }
): boolean {
  if (!isSpeechSupported() || !text.trim()) {
    options?.onError?.();
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "ta" ? "ta-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = options?.rate ?? 0.95;
    utterance.onend = () => options?.onEnd?.();
    utterance.onerror = () => options?.onError?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    options?.onError?.();
    return false;
  }
}

export type VoiceErrorCode = "unsupported" | "denied" | "not_understood" | "failed";

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

/**
 * Start one-shot browser speech recognition.
 * Returns a cancel function, or null if unsupported.
 */
export function startVoiceRecognition(
  lang: LanguageCode,
  callbacks: {
    onTranscript: (text: string) => void;
    onError: (code: VoiceErrorCode) => void;
    onEnd?: () => void;
  }
): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError("unsupported");
    return null;
  }

  try {
    const recognition = new Ctor();
    recognition.lang = lang === "ta" ? "ta-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const text = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
      if (!text) {
        callbacks.onError("not_understood");
        return;
      }
      callbacks.onTranscript(text);
    };

    recognition.onerror = (event) => {
      const code = event.error ?? "";
      if (code === "not-allowed" || code === "service-not-allowed") {
        callbacks.onError("denied");
      } else if (code === "no-speech" || code === "nomatch") {
        callbacks.onError("not_understood");
      } else {
        callbacks.onError("failed");
      }
    };

    recognition.onend = () => {
      callbacks.onEnd?.();
    };

    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {
        // Ignore stop errors
      }
    };
  } catch {
    callbacks.onError("failed");
    return null;
  }
}
