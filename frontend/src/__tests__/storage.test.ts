import { beforeEach, describe, expect, it } from "vitest";
import {
  cacheOfflineGuide,
  deleteTaskProgress,
  getOfflineGuide,
  getSavedLanguage,
  getTaskProgress,
  initOrUpdateTask,
  isProcedureVersionOutdated,
  markInsideStepDone,
  maskSecretsLocally,
  saveLanguage,
  updateDocumentStatus,
} from "../lib/storage";
import type { ProcedureDetail } from "../lib/types";

const sampleProcedure: ProcedureDetail = {
  id: "proc-1",
  service_slug: "account-opening",
  service_name: "Open Account",
  service_purpose: "Keep money safe.",
  bank_id: null,
  bank_name: null,
  customer_type: "general",
  version: 1,
  status: "verified",
  is_common: true,
  fallback_reason: "bank_not_selected",
  notice_text: "General Guidance · Rules may differ at your branch.",
  is_sample: true,
  title: "Open a Savings Account (SAMPLE)",
  summary: "Simple steps.",
  questions_to_ask: ["Where is the account opening desk?"],
  total_steps: 1,
  total_documents: 1,
  last_checked_at: "2026-12-24",
  source: {
    id: "src-1",
    title: "RBI Basic Banking Guide (SAMPLE)",
    url: "https://www.rbi.org.in/",
    publisher: "RBI (SAMPLE)",
    source_type: "rbi",
    last_checked_at: "2026-12-24",
    is_sample: true,
  },
  steps: [],
  documents: [],
  glossary: [],
};

describe("Device storage & progress tracker (TC-6, TC-11, FR-3, FR-45)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saves and resumes progress without login (TC-6)", () => {
    initOrUpdateTask(sampleProcedure, "checklist", "en");
    updateDocumentStatus("photo-id-proof", "held");
    updateDocumentStatus("passport-photos", "missing");

    const saved = getTaskProgress();
    expect(saved).not.toBeNull();
    expect(saved?.serviceSlug).toBe("account-opening");
    expect(saved?.documentStatus["photo-id-proof"]).toBe("held");
    expect(saved?.documentStatus["passport-photos"]).toBe("missing");
  });

  it("switches language without losing progress (FR-3)", () => {
    initOrUpdateTask(sampleProcedure, "checklist", "en");
    updateDocumentStatus("photo-id-proof", "held");
    saveLanguage("ta");

    expect(getSavedLanguage()).toBe("ta");
    const saved = getTaskProgress();
    expect(saved?.language).toBe("ta");
    expect(saved?.documentStatus["photo-id-proof"]).toBe("held");
  });

  it("caches and retrieves offline guide snapshot with last-checked date (TC-11)", () => {
    cacheOfflineGuide("account-opening", null, "en", sampleProcedure);
    const cached = getOfflineGuide("account-opening", null, "en");
    expect(cached).not.toBeNull();
    expect(cached?.procedure.last_checked_at).toBe("2026-12-24");
  });

  it("detects when saved procedure version is outdated (FR-45)", () => {
    const saved = initOrUpdateTask(sampleProcedure, "checklist", "en");
    expect(isProcedureVersionOutdated(saved, sampleProcedure)).toBe(false);
    expect(isProcedureVersionOutdated(saved, { ...sampleProcedure, version: 2 })).toBe(true);
  });

  it("deletes progress cleanly (DR-6)", () => {
    initOrUpdateTask(sampleProcedure, "checklist", "en");
    deleteTaskProgress();
    expect(getTaskProgress()).toBeNull();
  });

  it("masks OTP, PIN, CVV, password and long numbers locally (TC-9)", () => {
    const r1 = maskSecretsLocally("My OTP is 654321 and PIN 1234");
    expect(r1.foundSecret).toBe(true);
    expect(r1.masked).not.toContain("654321");
    expect(r1.masked).not.toContain("1234");

    const r2 = maskSecretsLocally("Account 123456789012345");
    expect(r2.foundSecret).toBe(true);
    expect(r2.masked).not.toContain("123456789012345");
  });

  it("masks Tamil secret keywords locally (Phase 2 fix)", () => {
    const r = maskSecretsLocally("என் ஓடிபி 482910");
    expect(r.foundSecret).toBe(true);
    expect(r.masked).not.toContain("482910");
  });

  it("tracks inside-bank steps and completion state (WF 08)", () => {
    initOrUpdateTask(sampleProcedure, "inside", "en");
    markInsideStepDone("step-1", 1, false);
    let saved = getTaskProgress();
    expect(saved?.stage).toBe("inside");
    expect(saved?.completedStepIds).toContain("step-1");
    expect(saved?.currentStepIndex).toBe(1);

    markInsideStepDone("step-2", 1, true);
    saved = getTaskProgress();
    expect(saved?.stage).toBe("complete");
    expect(saved?.completedStepIds).toContain("step-2");
  });
});
