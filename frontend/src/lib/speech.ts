/**
 * Replaceable Speech-to-Text & Text-to-Speech layer for English, Tamil, and Hindi
 * (FR-2, FR-46..FR-51, BR-10, PRV-2, TC-7, TC-8, NFR-12).
 *
 * - Audio NEVER auto-plays without user action (FR-51).
 * - Voice recordings are NEVER stored (PRV-2).
 * - Microphone permission is requested ONLY when the user taps the mic button.
 * - TTS uses native browser voice when available for that language, and
 *   automatically falls back to `/api/v1/speech/tts` (gTTS MP3) when the OS
 *   lacks Tamil or Hindi voices (common on Windows/desktop/basic Android).
 * - Any STT/TTS failure falls back cleanly to typing and touch tiles.
 */

import type { LanguageCode } from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

const LANG_BCP47: Record<LanguageCode, string> = {
  en: "en-IN",
  ta: "ta-IN",
  hi: "hi-IN",
};

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbort: AbortController | null = null;

function cleanupAudio(): void {
  if (activeAbort) {
    activeAbort.abort();
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.src = "";
    } catch {
      // Ignore cleanup errors
    }
    activeAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    ("speechSynthesis" in window || typeof Audio !== "undefined")
  );
}

export function stopSpeaking(): void {
  cleanupAudio();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech errors gracefully
    }
  }
}

export function pauseSpeaking(): void {
  if (activeAudio && !activeAudio.paused) {
    try {
      activeAudio.pause();
      return;
    } catch {
      // Ignore
    }
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.pause();
    } catch {
      // Ignore
    }
  }
}

export function resumeSpeaking(): void {
  if (activeAudio && activeAudio.paused) {
    try {
      void activeAudio.play();
      return;
    } catch {
      // Ignore
    }
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // Ignore
    }
  }
}

function findNativeVoice(lang: LanguageCode): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;
    const prefix = lang.toLowerCase();
    return (
      voices.find((v) => v.lang.toLowerCase() === LANG_BCP47[lang].toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ??
      null
    );
  } catch {
    return null;
  }
}

async function playBackendTTS(
  text: string,
  lang: LanguageCode,
  rate: number,
  options?: { onEnd?: () => void; onError?: () => void }
): Promise<void> {
  const controller = new AbortController();
  activeAbort = controller;

  try {
    const res = await fetch(`${API_BASE}/speech/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 1000), language_code: lang }),
      signal: controller.signal,
    });
    if (!res.ok) {
      options?.onError?.();
      return;
    }
    const blob = await res.blob();
    if (controller.signal.aborted) return;

    const url = URL.createObjectURL(blob);
    activeObjectUrl = url;
    const audio = new Audio(url);
    audio.playbackRate = Math.min(Math.max(rate, 0.5), 1.5);
    activeAudio = audio;

    audio.onended = () => {
      cleanupAudio();
      options?.onEnd?.();
    };
    audio.onerror = () => {
      cleanupAudio();
      options?.onError?.();
    };

    await audio.play();
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return;
    cleanupAudio();
    options?.onError?.();
  }
}

export function speakText(
  text: string,
  lang: LanguageCode,
  options?: { rate?: number; onEnd?: () => void; onError?: () => void }
): boolean {
  const clean = text.trim();
  if (!isSpeechSupported() || !clean) {
    options?.onError?.();
    return false;
  }

  stopSpeaking();
  const rate = options?.rate ?? 0.95;

  // Use native browser TTS only when a matching voice for this language is installed
  const nativeVoice = findNativeVoice(lang);
  if (nativeVoice && "speechSynthesis" in window) {
    try {
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.voice = nativeVoice;
      utterance.lang = nativeVoice.lang || LANG_BCP47[lang];
      utterance.rate = rate;
      utterance.onend = () => options?.onEnd?.();
      utterance.onerror = () => {
        // Fallback to backend MP3 TTS if browser voice fails
        void playBackendTTS(clean, lang, rate, options);
      };
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      // Fall through to backend TTS
    }
  }

  void playBackendTTS(clean, lang, rate, options);
  return true;
}

export type VoiceErrorCode = "unsupported" | "denied" | "not_understood" | "failed";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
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
 * Start one-shot browser speech recognition for EN, TA, or HI.
 * Retries once with short language code ('ta' / 'hi') if 'ta-IN' / 'hi-IN'
 * returns `language-not-supported`. Returns a cancel function, or null.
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

  let activeRec: SpeechRecognitionLike | null = null;
  let cancelled = false;

  const launch = (bcp47: string, allowRetryShort: boolean) => {
    try {
      const recognition = new Ctor();
      activeRec = recognition;
      recognition.lang = bcp47;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let latestTranscript = "";
      let delivered = false;

      recognition.onresult = (event) => {
        let combined = "";
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const part = res?.[0]?.transcript ?? "";
          if (part) combined += (combined ? " " : "") + part;
          if (res?.isFinal) hasFinal = true;
        }
        latestTranscript = combined.trim();
        if (hasFinal && latestTranscript && !delivered) {
          delivered = true;
          callbacks.onTranscript(latestTranscript);
        }
      };

      recognition.onerror = (event) => {
        if (cancelled) return;
        const code = event.error ?? "";
        if (code === "language-not-supported" && allowRetryShort && bcp47.includes("-")) {
          launch(bcp47.split("-")[0], false);
          return;
        }
        if (code === "not-allowed" || code === "service-not-allowed") {
          callbacks.onError("denied");
        } else if (code === "no-speech" || code === "nomatch") {
          callbacks.onError("not_understood");
        } else {
          callbacks.onError("failed");
        }
      };

      recognition.onend = () => {
        if (cancelled) return;
        if (!delivered && latestTranscript) {
          delivered = true;
          callbacks.onTranscript(latestTranscript);
        }
        callbacks.onEnd?.();
      };

      recognition.start();
    } catch {
      if (!cancelled) callbacks.onError("failed");
    }
  };

  launch(LANG_BCP47[lang], true);

  return () => {
    cancelled = true;
    try {
      activeRec?.stop();
    } catch {
      // Ignore stop errors
    }
  };
}
