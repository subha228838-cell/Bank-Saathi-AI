export type LanguageCode = "en" | "ta" | "hi";

export interface SourceSummary {
  id: string;
  title: string;
  url: string;
  publisher: string;
  source_type: string;
  last_checked_at: string;
  is_sample: boolean;
}

export interface LanguageItem {
  code: string;
  name_native: string;
  name_english: string;
  direction: string;
  audio_label_url: string | null;
  display_order: number;
}

export interface ServiceItem {
  id: string;
  slug: string;
  icon_key: string;
  display_order: number;
  is_primary_tile: boolean;
  is_available_phase1: boolean;
  has_guide?: boolean;
  name: string;
  short_description: string;
  is_sample: boolean;
}

export interface BranchItem {
  id: string;
  bank_id: string;
  name: string;
  city: string | null;
  address: string | null;
  ifsc_code: string | null;
  counter_details: Record<string, string> | null;
  last_checked_at: string;
  is_sample: boolean;
}

export interface BankItem {
  id: string;
  slug: string;
  name: string;
  official_website: string;
  status: string;
  has_verified_procedures: boolean;
  last_checked_at: string;
  is_sample: boolean;
}

export interface StepItem {
  id: string;
  step_order: number;
  stage: string;
  title: string;
  instruction: string;
  recovery_advice: string | null;
  counter_label: string;
}

export interface ChecklistDocumentItem {
  id: string;
  slug: string;
  icon_key: string;
  image_url: string | null;
  name: string;
  explanation: string;
  is_required: boolean;
  copies_needed: number;
  missing_advice: string;
  alternative_name: string | null;
  alternative_explanation: string | null;
}

export interface GlossaryTermItem {
  slug: string;
  term: string;
  plain_explanation: string;
}

export interface ProcedureDetail {
  id: string;
  service_slug: string;
  service_name: string;
  service_purpose: string;
  bank_id: string | null;
  bank_name: string | null;
  customer_type: string;
  version: number;
  status: string;
  is_common: boolean;
  fallback_reason: "bank_not_selected" | "no_verified_bank_details" | null;
  notice_text: string | null;
  is_sample: boolean;
  title: string;
  summary: string;
  questions_to_ask: string[];
  total_steps: number;
  total_documents: number;
  has_form_guide?: boolean;
  last_checked_at: string;
  source: SourceSummary;
  steps: StepItem[];
  documents: ChecklistDocumentItem[];
  glossary: GlossaryTermItem[];
  conditions?: Record<string, unknown> | null;
}

export interface FormFieldItem {
  id: string;
  field_order: number;
  field_key: string;
  label: string;
  explanation: string;
  example_value: string;
  paper_box_label: string;
  confirm_with_staff: boolean;
  box_position_json?: Record<string, unknown> | null;
}

export interface FormDetail {
  id: string;
  slug: string;
  service_slug: string;
  title: string;
  subtitle: string;
  bank_id: string | null;
  is_common: boolean;
  notice_text: string | null;
  version: number;
  status: string;
  is_sample: boolean;
  last_checked_at: string;
  source: SourceSummary;
  fields: FormFieldItem[];
}

export interface StaffPhraseItem {
  id: string;
  slug: string;
  phrase: string;
  simple_meaning: string;
  next_step: string;
  is_sample: boolean;
}

export interface StaffCard {
  service_slug: string;
  bank_name: string | null;
  request_en: string;
  request_ta: string;
  short_label_en: string;
  short_label_ta: string;
  counter_label: string;
  is_sample: boolean;
}

export type DocStatus = "held" | "missing";

export type TaskStage = "overview" | "checklist" | "form" | "summary" | "inside" | "complete";

export interface TaskProgress {
  localId: string;
  serviceSlug: string;
  serviceName: string;
  procedureId: string;
  procedureVersion: number;
  bankId: string | null;
  bankName: string | null;
  language: LanguageCode;
  stage: TaskStage;
  documentStatus: Record<string, DocStatus>;
  completedStepIds?: string[];
  currentStepIndex?: number;
  offlineSnapshot?: {
    savedAt: string;
    procedure: ProcedureDetail;
  };
  updatedAt: string;
}

export interface FeedbackPayload {
  entity_type?: string;
  entity_id?: string;
  language_code: LanguageCode;
  feedback_type: "wrong_info" | "outdated" | "translation" | "other";
  message: string;
}

export interface FeedbackResponse {
  id: string;
  status: string;
  had_redacted_secrets: boolean;
  warning: string | null;
  created_at: string;
}

// Admin RBAC types (Phase 2)
export type AdminRole = "editor" | "reviewer" | "language_reviewer" | "admin";
export type ContentStatus = "draft" | "approved" | "translation_approved" | "verified" | "expired";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  mfa_enabled: boolean;
  is_active: boolean;
  created_at: string;
}

export interface AdminOverview {
  counts_by_status: Record<string, number>;
  due_for_review_count: number;
  open_feedback_count: number;
  total_audit_logs: number;
  role: AdminRole;
}

export interface AdminSource {
  id: string;
  title: string;
  url: string;
  publisher: string;
  source_type: string;
  last_checked_at: string;
  review_due_at: string | null;
  is_sample: boolean;
}

export interface AdminContentItem {
  id: string;
  entity_type: "bank" | "service" | "procedure" | "document" | "form" | "staff_phrase";
  slug_or_key: string;
  title_en: string;
  title_ta: string;
  status: ContentStatus;
  version: number | null;
  source_id: string | null;
  source_title: string | null;
  last_checked_at: string | null;
  review_due_at: string | null;
  is_sample: boolean;
  extra: Record<string, unknown>;
}

export interface AdminFeedbackItem {
  id: string;
  entity_type: string | null;
  entity_id: string | null;
  language_code: string;
  feedback_type: string;
  message: string;
  had_redacted_secrets: boolean;
  status: "open" | "reviewed" | "resolved";
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  user_id: string | null;
  user_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  diff_json: Record<string, unknown> | null;
  created_at: string;
}

export interface ContentVersionItem {
  id: string;
  entity_type: string;
  entity_id: string;
  version: number;
  snapshot_json: Record<string, unknown>;
  created_by: string | null;
  created_at: string;
}

// Phase 3 Grounded AI Chatbot types
export interface ChatCitation {
  source_id: string;
  title: string;
  publisher: string;
  url: string;
  last_checked_at: string;
  is_sample: boolean;
}

export interface ChatActionLink {
  label: string;
  href: string;
}

export interface ChatRequest {
  message: string;
  language_code: LanguageCode;
  bank_id?: string | null;
  service_slug?: string | null;
  from_voice?: boolean;
}

export interface ChatResponse {
  answer: string;
  next_step: string;
  status:
    | "answered"
    | "unavailable"
    | "clarify"
    | "refused_secret"
    | "refused_transaction"
    | "counter_unknown";
  language_code: LanguageCode;
  is_common: boolean;
  is_sample: boolean;
  had_redacted_secrets: boolean;
  warning: string | null;
  clarifying_options: string[];
  citation: ChatCitation | null;
  action_link: ChatActionLink | null;
  external_service_notice: string;
  provider_mode: string;
}
