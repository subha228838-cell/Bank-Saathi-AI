import { cacheOfflineGuide, getOfflineGuide } from "./storage";
import type {
  AdminContentItem,
  AdminFeedbackItem,
  AdminOverview,
  AdminSource,
  AdminUser,
  AuditLogItem,
  BankItem,
  BranchItem,
  ChatRequest,
  ChatResponse,
  ContentStatus,
  ContentVersionItem,
  FeedbackPayload,
  FeedbackResponse,
  FormDetail,
  LanguageCode,
  ProcedureDetail,
  ServiceItem,
  StaffCard,
  StaffPhraseItem,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body.detail) detail = body.detail;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

// ---------- Public Customer Endpoints ----------

export async function fetchServices(lang: LanguageCode): Promise<ServiceItem[]> {
  return fetchJson<ServiceItem[]>(`/services?lang=${encodeURIComponent(lang)}`);
}

export async function fetchBanks(query?: string): Promise<BankItem[]> {
  const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
  return fetchJson<BankItem[]>(`/banks${qs}`);
}

export async function fetchBankBranches(bankId: string): Promise<BranchItem[]> {
  return fetchJson<BranchItem[]>(`/banks/${encodeURIComponent(bankId)}/branches`);
}

export async function fetchProcedureWithOfflineFallback(
  serviceSlug: string,
  bankId: string | null,
  lang: LanguageCode,
  branchId?: string | null
): Promise<{ procedure: ProcedureDetail; isOffline: boolean; savedAt?: string }> {
  const params = new URLSearchParams({ lang });
  if (bankId) params.set("bank_id", bankId);
  if (branchId) params.set("branch_id", branchId);

  try {
    const procedure = await fetchJson<ProcedureDetail>(
      `/procedures/${encodeURIComponent(serviceSlug)}?${params.toString()}`
    );
    cacheOfflineGuide(serviceSlug, bankId, lang, procedure);
    return { procedure, isOffline: false };
  } catch (err) {
    const cached = getOfflineGuide(serviceSlug, bankId, lang);
    if (cached) {
      return {
        procedure: cached.procedure,
        isOffline: true,
        savedAt: cached.savedAt,
      };
    }
    throw err;
  }
}

export async function fetchFormGuide(
  serviceSlug: string,
  bankId: string | null,
  lang: LanguageCode
): Promise<FormDetail> {
  const params = new URLSearchParams({ lang });
  if (bankId) params.set("bank_id", bankId);
  return fetchJson<FormDetail>(`/forms/${encodeURIComponent(serviceSlug)}?${params.toString()}`);
}

export async function fetchStaffCard(
  serviceSlug: string,
  bankId: string | null,
  lang: LanguageCode
): Promise<StaffCard> {
  const params = new URLSearchParams({ lang });
  if (bankId) params.set("bank_id", bankId);
  return fetchJson<StaffCard>(
    `/procedures/${encodeURIComponent(serviceSlug)}/staff-card?${params.toString()}`
  );
}

export async function fetchStaffPhrases(
  query: string,
  lang: LanguageCode
): Promise<StaffPhraseItem[]> {
  const params = new URLSearchParams({ lang });
  if (query.trim()) params.set("q", query.trim());
  return fetchJson<StaffPhraseItem[]>(`/staff-phrases?${params.toString()}`);
}

export async function submitFeedback(payload: FeedbackPayload): Promise<FeedbackResponse> {
  return fetchJson<FeedbackResponse>("/feedback", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function askChatbot(payload: ChatRequest): Promise<ChatResponse> {
  return fetchJson<ChatResponse>("/chat", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------- Admin RBAC Endpoints (Phase 2) ----------

function authHeaders(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export async function adminLogin(
  email: string,
  password: string
): Promise<{ access_token: string; expires_in: number; user: AdminUser }> {
  return fetchJson("/admin/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function fetchAdminMe(token: string): Promise<AdminUser> {
  return fetchJson("/admin/auth/me", { headers: authHeaders(token) });
}

export async function fetchAdminOverview(token: string): Promise<AdminOverview> {
  return fetchJson("/admin/overview", { headers: authHeaders(token) });
}

export async function fetchAdminSources(token: string): Promise<AdminSource[]> {
  return fetchJson("/admin/sources", { headers: authHeaders(token) });
}

export async function fetchAdminContent(
  token: string,
  entityType?: string,
  status?: string
): Promise<AdminContentItem[]> {
  const params = new URLSearchParams();
  if (entityType) params.set("entity_type", entityType);
  if (status) params.set("status", status);
  const qs = params.toString();
  return fetchJson(`/admin/content${qs ? `?${qs}` : ""}`, { headers: authHeaders(token) });
}

export async function createAdminDraft(
  token: string,
  payload: {
    entity_type: AdminContentItem["entity_type"];
    slug: string;
    title_en: string;
    title_ta: string;
    description_en?: string;
    description_ta?: string;
    source_id: string;
    official_website?: string;
    service_slug?: string;
    last_checked_at: string;
    review_due_at?: string;
    is_sample?: boolean;
  }
): Promise<AdminContentItem> {
  return fetchJson("/admin/content", {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export async function transitionAdminContent(
  token: string,
  entityType: string,
  entityId: string,
  targetStatus: ContentStatus,
  note?: string
): Promise<AdminContentItem> {
  return fetchJson(
    `/admin/content/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/transition`,
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ target_status: targetStatus, note }),
    }
  );
}

export async function fetchAdminDueForReview(token: string): Promise<AdminContentItem[]> {
  return fetchJson("/admin/due-for-review", { headers: authHeaders(token) });
}

export async function fetchAdminFeedback(token: string): Promise<AdminFeedbackItem[]> {
  return fetchJson("/admin/feedback", { headers: authHeaders(token) });
}

export async function updateAdminFeedbackStatus(
  token: string,
  id: string,
  status: "open" | "reviewed" | "resolved"
): Promise<AdminFeedbackItem> {
  return fetchJson(`/admin/feedback/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify({ status }),
  });
}

export async function fetchAdminAuditLogs(token: string): Promise<AuditLogItem[]> {
  return fetchJson("/admin/audit-logs", { headers: authHeaders(token) });
}

export async function fetchAdminUsers(token: string): Promise<AdminUser[]> {
  return fetchJson("/admin/users", { headers: authHeaders(token) });
}

export async function updateAdminContent(
  token: string,
  entityType: string,
  entityId: string,
  payload: {
    title_en?: string;
    title_ta?: string;
    description_en?: string;
    description_ta?: string;
    source_id?: string;
    last_checked_at?: string;
  }
): Promise<AdminContentItem> {
  return fetchJson(
    `/admin/content/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    {
      method: "PUT",
      headers: authHeaders(token),
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchAdminVersions(
  token: string,
  entityType: string,
  entityId: string
): Promise<ContentVersionItem[]> {
  return fetchJson(
    `/admin/versions/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
    { headers: authHeaders(token) }
  );
}

export async function restoreAdminVersion(
  token: string,
  versionId: string
): Promise<AdminContentItem> {
  return fetchJson(`/admin/versions/${encodeURIComponent(versionId)}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function createAdminUserAccount(
  token: string,
  payload: { email: string; name: string; role: AdminUser["role"]; password: string }
): Promise<AdminUser> {
  return fetchJson("/admin/users", {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}
