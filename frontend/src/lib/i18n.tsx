"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import en from "../../messages/en.json";
import ta from "../../messages/ta.json";
import hi from "../../messages/hi.json";
import { getSavedLanguage, saveLanguage } from "./storage";
import type { LanguageCode } from "./types";

type Messages = typeof en;

const DICTIONARIES: Record<LanguageCode, Messages> = {
  en,
  ta,
  hi,
};

interface I18nContextValue {
  lang: LanguageCode;
  t: Messages;
  setLanguage: (code: LanguageCode) => void;
  toggleLanguage: () => void;
  hydrated: boolean;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "en",
  t: en,
  setLanguage: () => undefined,
  toggleLanguage: () => undefined,
  hydrated: false,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<LanguageCode>("en");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const saved = getSavedLanguage();
    setLang(saved);
    document.documentElement.lang = saved;
    setHydrated(true);

    // Register offline service worker (TC-11)
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  const setLanguage = useCallback((code: LanguageCode) => {
    setLang(code);
    saveLanguage(code);
    if (typeof document !== "undefined") {
      document.documentElement.lang = code;
    }
  }, []);

  const toggleLanguage = useCallback(() => {
    const order: LanguageCode[] = ["en", "ta", "hi"];
    const next = order[(order.indexOf(lang) + 1) % order.length];
    setLanguage(next);
  }, [lang, setLanguage]);

  return (
    <I18nContext.Provider
      value={{
        lang,
        t: DICTIONARIES[lang],
        setLanguage,
        toggleLanguage,
        hydrated,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
