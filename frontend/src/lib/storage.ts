/**
 * Device-only storage for TaskProgress, language preference, selected bank,
 * and offline saved guides (FR-3, FR-42, FR-45, DR-4, DR-6, PRV-1).
 *
 * Phase 2 audit fixes:
 * - Safe UUID generator fallback for older Android / HTTP environments.
 * - Full Tamil + English secret masking parity with backend security.py.
 * - Support for `form`, `inside`, `completedStepIds`, and `currentStepIndex`.
 */

import type { DocStatus, LanguageCode, ProcedureDetail, TaskProgress, TaskStage } from "./types";

const KEYS = {
  lang: "banksaathi.lang.v1",
  selectedBankId: "banksaathi.bankId.v1",
  selectedBankName: "banksaathi.bankName.v1",
  selectedBranchId: "banksaathi.branchId.v1",
  selectedBranchName: "banksaathi.branchName.v1",
  progress: "banksaathi.progress.v1",
  offlineGuides: "banksaathi.offlineGuides.v1",
} as const;

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function generateLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getSavedLanguage(): LanguageCode {
  if (!hasStorage()) return "en";
  const val = window.localStorage.getItem(KEYS.lang);
  if (val === "ta" || val === "hi") return val;
  return "en";
}

export function saveLanguage(lang: LanguageCode): void {
  if (!hasStorage()) return;
  window.localStorage.setItem(KEYS.lang, lang);
  const prog = getTaskProgress();
  if (prog) {
    saveTaskProgress({ ...prog, language: lang, updatedAt: new Date().toISOString() });
  }
}

export function getSelectedBank(): {
  id: string | null;
  name: string | null;
  branchId: string | null;
  branchName: string | null;
} {
  if (!hasStorage()) return { id: null, name: null, branchId: null, branchName: null };
  return {
    id: window.localStorage.getItem(KEYS.selectedBankId),
    name: window.localStorage.getItem(KEYS.selectedBankName),
    branchId: window.localStorage.getItem(KEYS.selectedBranchId),
    branchName: window.localStorage.getItem(KEYS.selectedBranchName),
  };
}

export function saveSelectedBank(
  id: string | null,
  name: string | null,
  branchId: string | null = null,
  branchName: string | null = null
): void {
  if (!hasStorage()) return;
  if (!id) {
    window.localStorage.removeItem(KEYS.selectedBankId);
    window.localStorage.removeItem(KEYS.selectedBankName);
    window.localStorage.removeItem(KEYS.selectedBranchId);
    window.localStorage.removeItem(KEYS.selectedBranchName);
  } else {
    window.localStorage.setItem(KEYS.selectedBankId, id);
    window.localStorage.setItem(KEYS.selectedBankName, name ?? "");
    if (branchId) {
      window.localStorage.setItem(KEYS.selectedBranchId, branchId);
      window.localStorage.setItem(KEYS.selectedBranchName, branchName ?? "");
    } else {
      window.localStorage.removeItem(KEYS.selectedBranchId);
      window.localStorage.removeItem(KEYS.selectedBranchName);
    }
  }
}

export function getTaskProgress(): TaskProgress | null {
  if (!hasStorage()) return null;
  try {
    const raw = window.localStorage.getItem(KEYS.progress);
    return raw ? (JSON.parse(raw) as TaskProgress) : null;
  } catch {
    return null;
  }
}

export function saveTaskProgress(progress: TaskProgress): void {
  if (!hasStorage()) return;
  window.localStorage.setItem(
    KEYS.progress,
    JSON.stringify({ ...progress, updatedAt: new Date().toISOString() })
  );
}

export function initOrUpdateTask(
  procedure: ProcedureDetail,
  stage: TaskStage,
  lang: LanguageCode
): TaskProgress {
  const existing = getTaskProgress();
  const sameTask =
    existing &&
    existing.serviceSlug === procedure.service_slug &&
    existing.bankId === procedure.bank_id;

  const progress: TaskProgress = {
    localId: sameTask && existing ? existing.localId : generateLocalId(),
    serviceSlug: procedure.service_slug,
    serviceName: procedure.service_name,
    procedureId: procedure.id,
    procedureVersion: sameTask && existing ? existing.procedureVersion : procedure.version,
    bankId: procedure.bank_id,
    bankName: procedure.bank_name,
    language: lang,
    stage,
    documentStatus: sameTask && existing ? existing.documentStatus : {},
    completedStepIds: sameTask && existing ? existing.completedStepIds ?? [] : [],
    currentStepIndex: sameTask && existing ? existing.currentStepIndex ?? 0 : 0,
    offlineSnapshot: {
      savedAt: new Date().toISOString(),
      procedure,
    },
    updatedAt: new Date().toISOString(),
  };
  saveTaskProgress(progress);
  cacheOfflineGuide(procedure.service_slug, procedure.bank_id, lang, procedure);
  return progress;
}

export function updateDocumentStatus(docSlug: string, status: DocStatus): TaskProgress | null {
  const existing = getTaskProgress();
  if (!existing) return null;
  const updated: TaskProgress = {
    ...existing,
    stage: existing.stage === "overview" ? "checklist" : existing.stage,
    documentStatus: {
      ...existing.documentStatus,
      [docSlug]: status,
    },
    updatedAt: new Date().toISOString(),
  };
  saveTaskProgress(updated);
  return updated;
}

export function markInsideStepDone(stepId: string, nextStepIndex: number, isFinal: boolean): TaskProgress | null {
  const existing = getTaskProgress();
  if (!existing) return null;
  const completed = new Set(existing.completedStepIds ?? []);
  completed.add(stepId);
  const updated: TaskProgress = {
    ...existing,
    stage: isFinal ? "complete" : "inside",
    completedStepIds: Array.from(completed),
    currentStepIndex: nextStepIndex,
    updatedAt: new Date().toISOString(),
  };
  saveTaskProgress(updated);
  return updated;
}

export function deleteTaskProgress(): void {
  if (!hasStorage()) return;
  window.localStorage.removeItem(KEYS.progress);
}

export function isProcedureVersionOutdated(
  progress: TaskProgress | null,
  latestProcedure: ProcedureDetail | null
): boolean {
  if (!progress || !latestProcedure) return false;
  return (
    progress.serviceSlug === latestProcedure.service_slug &&
    latestProcedure.version > progress.procedureVersion
  );
}

function guideCacheKey(serviceSlug: string, bankId: string | null, lang: LanguageCode): string {
  return `${serviceSlug}::${bankId ?? "common"}::${lang}`;
}

export function cacheOfflineGuide(
  serviceSlug: string,
  bankId: string | null,
  lang: LanguageCode,
  procedure: ProcedureDetail
): void {
  if (!hasStorage()) return;
  try {
    const raw = window.localStorage.getItem(KEYS.offlineGuides);
    const map = raw
      ? (JSON.parse(raw) as Record<string, { savedAt: string; procedure: ProcedureDetail }>)
      : {};
    map[guideCacheKey(serviceSlug, bankId, lang)] = {
      savedAt: new Date().toISOString(),
      procedure,
    };
    window.localStorage.setItem(KEYS.offlineGuides, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getOfflineGuide(
  serviceSlug: string,
  bankId: string | null,
  lang: LanguageCode
): { savedAt: string; procedure: ProcedureDetail } | null {
  if (!hasStorage()) return null;
  try {
    const raw = window.localStorage.getItem(KEYS.offlineGuides);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<
      string,
      { savedAt: string; procedure: ProcedureDetail }
    >;
    return (
      map[guideCacheKey(serviceSlug, bankId, lang)] ??
      map[guideCacheKey(serviceSlug, null, lang)] ??
      null
    );
  } catch {
    return null;
  }
}

/** Defence-in-depth client-side secret masker (parity with backend security.py, EN + TA). */
export function maskSecretsLocally(input: string): { masked: string; foundSecret: boolean } {
  const keywordRe =
    /(?:^|(?<=[\s,.;:!?()]))(otp|pin|cvv|cvc|mpin|tpin|password|passcode|secret|pwd|atm\s*pin|upi\s*pin|கடவுச்சொல்|பின்|ஓடிபி)(\s*(?:is|=|:|-|number|no\.?)?\s*)([A-Za-z0-9@#\$%&*!_.-]{3,32})/gi;
  const labeledCodeRe = /\b(code|token|number)\b(\s*(?:is|=|:|-)?\s*)(\d{4,6})\b/gi;
  const longDigitRe = /(?<!\d)(?:\d[\s-]?){9,19}(?!\d)/g;

  let found = false;
  let masked = input.replace(keywordRe, (_m, k, s) => {
    found = true;
    return `${k}${s}[REDACTED]`;
  });
  masked = masked.replace(labeledCodeRe, (_m, k, s) => {
    found = true;
    return `${k}${s}[REDACTED]`;
  });
  masked = masked.replace(longDigitRe, () => {
    found = true;
    return "[REDACTED_NUMBER]";
  });
  return { masked, foundSecret: found };
}
