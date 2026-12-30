"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  ClipboardList,
  Flag,
  LogOut,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import {
  PendingNoticeBanner,
  VerifiedBanner,
  WarningBanner,
} from "@/components/states/StateBanner";
import {
  adminLogin,
  createAdminDraft,
  createAdminUserAccount,
  fetchAdminAuditLogs,
  fetchAdminContent,
  fetchAdminDueForReview,
  fetchAdminFeedback,
  fetchAdminMe,
  fetchAdminOverview,
  fetchAdminSources,
  fetchAdminUsers,
  fetchAdminVersions,
  restoreAdminVersion,
  transitionAdminContent,
  updateAdminContent,
  updateAdminFeedbackStatus,
} from "@/lib/api";
import type {
  AdminContentItem,
  AdminFeedbackItem,
  AdminOverview,
  AdminSource,
  AdminUser,
  AuditLogItem,
  ContentStatus,
  ContentVersionItem,
} from "@/lib/types";

const SESSION_KEY = "banksaathi.admin.token";

type AdminTab = "queue" | "create" | "due" | "feedback" | "audit" | "users";

function statusBadgeClass(status: string): string {
  if (status === "verified") return "border-done bg-done-container text-on-done-container";
  if (status === "expired") return "border-error bg-error-container text-on-error-container";
  if (status === "approved" || status === "translation_approved") {
    return "border-primary bg-secondary-container text-primary";
  }
  return "border-pending bg-pending-container text-on-pending-container";
}

/** RBAC-Protected Admin Panel (FR-64..FR-70, SEC-2, SEC-3, TC-13) */
export default function AdminPanelPage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<AdminTab>("queue");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [sources, setSources] = useState<AdminSource[]>([]);
  const [content, setContent] = useState<AdminContentItem[]>([]);
  const [dueItems, setDueItems] = useState<AdminContentItem[]>([]);
  const [feedback, setFeedback] = useState<AdminFeedbackItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [filterType, setFilterType] = useState<string>("");
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Create draft form state
  const [newType, setNewType] = useState<AdminContentItem["entity_type"]>("bank");
  const [newSlug, setNewSlug] = useState("");
  const [newTitleEn, setNewTitleEn] = useState("");
  const [newTitleTa, setNewTitleTa] = useState("");
  const [newDescEn, setNewDescEn] = useState("");
  const [newDescTa, setNewDescTa] = useState("");
  const [newSourceId, setNewSourceId] = useState("");
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Edit & Version History state (FR-65, FR-70)
  const [editingItem, setEditingItem] = useState<AdminContentItem | null>(null);
  const [editTitleEn, setEditTitleEn] = useState("");
  const [editTitleTa, setEditTitleTa] = useState("");
  const [editDescEn, setEditDescEn] = useState("");
  const [editDescTa, setEditDescTa] = useState("");
  const [editDate, setEditDate] = useState("");
  const [versionsFor, setVersionsFor] = useState<AdminContentItem | null>(null);
  const [versionsList, setVersionsList] = useState<ContentVersionItem[]>([]);

  // Create Admin User state (admin role only)
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserRole, setNewUserRole] = useState<AdminUser["role"]>("editor");
  const [newUserPassword, setNewUserPassword] = useState("");

  const loadDashboard = useCallback(async (activeToken: string, role?: string) => {
    try {
      const [ov, src, items, due] = await Promise.all([
        fetchAdminOverview(activeToken),
        fetchAdminSources(activeToken),
        fetchAdminContent(activeToken, filterType || undefined),
        fetchAdminDueForReview(activeToken),
      ]);
      setOverview(ov);
      setSources(src);
      if (src.length > 0) setNewSourceId((cur) => cur || src[0].id);
      setContent(items);
      setDueItems(due);

      const effectiveRole = role ?? ov.role;
      if (effectiveRole === "reviewer" || effectiveRole === "admin") {
        const [fb, logs] = await Promise.all([
          fetchAdminFeedback(activeToken),
          fetchAdminAuditLogs(activeToken),
        ]);
        setFeedback(fb);
        setAuditLogs(logs);
      }
      if (effectiveRole === "admin") {
        setUsers(await fetchAdminUsers(activeToken));
      }
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to load dashboard.");
    }
  }, [filterType]);

  useEffect(() => {
    const saved = typeof window !== "undefined" ? window.sessionStorage.getItem(SESSION_KEY) : null;
    if (!saved) return;
    fetchAdminMe(saved)
      .then((u) => {
        setToken(saved);
        setUser(u);
        return loadDashboard(saved, u.role);
      })
      .catch(() => {
        window.sessionStorage.removeItem(SESSION_KEY);
      });
  }, [loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const res = await adminLogin(email, password);
      window.sessionStorage.setItem(SESSION_KEY, res.access_token);
      setToken(res.access_token);
      setUser(res.user);
      setPassword("");
      await loadDashboard(res.access_token, res.user.role);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem(SESSION_KEY);
    setToken(null);
    setUser(null);
    setOverview(null);
    setContent([]);
    setFeedback([]);
    setAuditLogs([]);
    setUsers([]);
  };

  const handleTransition = async (
    item: AdminContentItem,
    target: ContentStatus
  ) => {
    if (!token || !user) return;
    setActionMsg(null);
    setActionErr(null);
    try {
      const updated = await transitionAdminContent(token, item.entity_type, item.id, target);
      setActionMsg(`${updated.title_en} → ${updated.status}`);
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Transition blocked.");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    setActionMsg(null);
    setActionErr(null);
    try {
      const created = await createAdminDraft(token, {
        entity_type: newType,
        slug: newSlug.trim().toLowerCase(),
        title_en: newTitleEn.trim(),
        title_ta: newTitleTa.trim(),
        description_en: newDescEn.trim(),
        description_ta: newDescTa.trim(),
        source_id: newSourceId,
        last_checked_at: newDate,
        is_sample: true,
      });
      setActionMsg(`Created draft: ${created.title_en} (awaiting review).`);
      setNewSlug("");
      setNewTitleEn("");
      setNewTitleTa("");
      setNewDescEn("");
      setNewDescTa("");
      setTab("queue");
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not create draft.");
    }
  };

  const handleFeedbackStatus = async (id: string, status: "open" | "reviewed" | "resolved") => {
    if (!token || !user) return;
    try {
      await updateAdminFeedbackStatus(token, id, status);
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to update feedback.");
    }
  };

  const openEditModal = (item: AdminContentItem) => {
    setEditingItem(item);
    setEditTitleEn(item.title_en);
    setEditTitleTa(item.title_ta);
    setEditDescEn(String(item.extra?.description_en ?? ""));
    setEditDescTa(String(item.extra?.description_ta ?? ""));
    setEditDate(item.last_checked_at ?? new Date().toISOString().slice(0, 10));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user || !editingItem) return;
    setActionMsg(null);
    setActionErr(null);
    try {
      const updated = await updateAdminContent(token, editingItem.entity_type, editingItem.id, {
        title_en: editTitleEn.trim(),
        title_ta: editTitleTa.trim(),
        description_en: editDescEn.trim(),
        description_ta: editDescTa.trim(),
        last_checked_at: editDate,
      });
      setEditingItem(null);
      setActionMsg(`Updated "${updated.title_en}" (moved to draft for re-verification).`);
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not update record.");
    }
  };

  const openVersions = async (item: AdminContentItem) => {
    if (!token) return;
    setActionErr(null);
    try {
      const rows = await fetchAdminVersions(token, item.entity_type, item.id);
      setVersionsFor(item);
      setVersionsList(rows);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not load version history.");
    }
  };

  const handleRestore = async (versionId: string) => {
    if (!token || !user) return;
    setActionMsg(null);
    setActionErr(null);
    try {
      const restored = await restoreAdminVersion(token, versionId);
      setVersionsFor(null);
      setActionMsg(`Restored "${restored.title_en}" as draft for review.`);
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not restore version.");
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) return;
    setActionMsg(null);
    setActionErr(null);
    try {
      const created = await createAdminUserAccount(token, {
        email: newUserEmail.trim(),
        name: newUserName.trim(),
        role: newUserRole,
        password: newUserPassword,
      });
      setNewUserEmail("");
      setNewUserName("");
      setNewUserPassword("");
      setActionMsg(`Created ${created.role} account: ${created.email}`);
      await loadDashboard(token, user.role);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Could not create user.");
    }
  };

  const allowedActionsFor = (item: AdminContentItem): Array<{ label: string; target: ContentStatus; cls: string }> => {
    if (!user || user.role === "editor") return [];
    const out: Array<{ label: string; target: ContentStatus; cls: string }> = [];
    if (item.status === "draft" && (user.role === "reviewer" || user.role === "admin")) {
      out.push({ label: "Approve Source", target: "approved", cls: "border-primary bg-secondary-container text-primary" });
    }
    if (item.status === "approved" && (user.role === "language_reviewer" || user.role === "admin")) {
      out.push({ label: "Approve Tamil", target: "translation_approved", cls: "border-primary bg-secondary-container text-primary" });
      out.push({ label: "Return to Draft", target: "draft", cls: "border-pending bg-pending-container text-on-pending-container" });
    }
    if (item.status === "translation_approved" && (user.role === "reviewer" || user.role === "admin")) {
      out.push({ label: "Publish (Verify)", target: "verified", cls: "border-done bg-done text-on-done" });
      out.push({ label: "Return to Draft", target: "draft", cls: "border-pending bg-pending-container text-on-pending-container" });
    }
    if (item.status === "verified" && (user.role === "reviewer" || user.role === "admin")) {
      out.push({ label: "Expire", target: "expired", cls: "border-error bg-error-container text-on-error-container" });
    }
    return out;
  };

  if (!token || !user) {
    return (
      <AppShell maxWidthClass="max-w-md">
        <div className="space-y-5 py-4">
          <div className="flex items-center gap-2.5 text-primary">
            <ShieldCheck className="w-8 h-8 shrink-0" aria-hidden="true" />
            <h1 className="text-headline-lg">Admin Sign In</h1>
          </div>
          <p className="text-body-md text-on-surface-variant">
            Protected content verification panel for Editors, Reviewers, Language Reviewers, and Admins.
          </p>
          {authError && <WarningBanner>{authError}</WarningBanner>}
          <form
            onSubmit={handleLogin}
            className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4"
          >
            <div>
              <label htmlFor="admin-email" className="block text-label-md mb-1">
                Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
              />
            </div>
            <div>
              <label htmlFor="admin-password" className="block text-label-md mb-1">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
              />
            </div>
            <button
              type="submit"
              disabled={loggingIn}
              className="touch-target w-full rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container disabled:opacity-60"
            >
              {loggingIn ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell maxWidthClass="max-w-app">
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-primary bg-surface-container-lowest p-4">
          <div>
            <h1 className="text-headline-lg text-primary">Content Admin & Verification Panel</h1>
            <p className="text-[16px] font-medium text-on-surface-variant">
              Signed in as <strong>{user.name}</strong> ({user.role})
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="touch-target inline-flex items-center gap-2 rounded-md border-2 border-error px-4 text-label-md font-bold text-error hover:bg-error-container"
          >
            <LogOut className="w-5 h-5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Metrics */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(["draft", "approved", "translation_approved", "verified", "expired"] as const).map((k) => (
              <div key={k} className={`rounded-lg border-2 p-3 text-center ${statusBadgeClass(k)}`}>
                <p className="text-headline-md">{overview.counts_by_status[k] ?? 0}</p>
                <p className="text-[14px] font-bold uppercase">{k.replace("_", " ")}</p>
              </div>
            ))}
            <div className="rounded-lg border-2 border-outline bg-surface-container-lowest p-3 text-center">
              <p className="text-headline-md text-primary">{overview.open_feedback_count}</p>
              <p className="text-[14px] font-bold uppercase text-on-surface-variant">Open Reports</p>
            </div>
          </div>
        )}

        {actionMsg && <VerifiedBanner>{actionMsg}</VerifiedBanner>}
        {actionErr && <WarningBanner>{actionErr}</WarningBanner>}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("queue")}
            className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
              tab === "queue" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
            }`}
          >
            <ClipboardList className="w-5 h-5" aria-hidden="true" />
            <span>Content Queue</span>
          </button>
          {(user.role === "editor" || user.role === "admin") && (
            <button
              type="button"
              onClick={() => setTab("create")}
              className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                tab === "create" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
              }`}
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
              <span>Create Draft</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("due")}
            className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
              tab === "due" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
            }`}
          >
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            <span>Due Review ({dueItems.length})</span>
          </button>
          {(user.role === "reviewer" || user.role === "admin") && (
            <>
              <button
                type="button"
                onClick={() => setTab("feedback")}
                className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                  tab === "feedback" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
                }`}
              >
                <Flag className="w-5 h-5" aria-hidden="true" />
                <span>Reports ({feedback.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab("audit")}
                className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                  tab === "audit" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
                }`}
              >
                <BadgeCheck className="w-5 h-5" aria-hidden="true" />
                <span>Audit Logs</span>
              </button>
            </>
          )}
          {user.role === "admin" && (
            <button
              type="button"
              onClick={() => setTab("users")}
              className={`touch-target inline-flex items-center gap-2 rounded-md border-2 px-4 text-label-md font-bold ${
                tab === "users" ? "border-primary bg-primary text-on-primary" : "border-outline bg-surface-container-lowest"
              }`}
            >
              <Users className="w-5 h-5" aria-hidden="true" />
              <span>Users</span>
            </button>
          )}
        </div>

        {/* Queue Tab */}
        {tab === "queue" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="type-filter" className="text-label-md">
                Filter:
              </label>
              <select
                id="type-filter"
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="touch-target rounded-md border-2 border-outline bg-surface-container-lowest px-3 text-body-md"
              >
                <option value="">All types</option>
                <option value="bank">Banks</option>
                <option value="procedure">Procedures</option>
                <option value="document">Documents</option>
                <option value="form">Forms</option>
                <option value="staff_phrase">Staff Phrases</option>
                <option value="service">Services</option>
              </select>
            </div>
            <div className="space-y-3">
              {content.map((item) => {
                const actions = allowedActionsFor(item);
                return (
                  <div
                    key={`${item.entity_type}-${item.id}`}
                    className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-surface-container px-2 py-0.5 text-[14px] font-bold uppercase text-primary">
                          {item.entity_type}
                        </span>
                        <span className={`rounded border px-2 py-0.5 text-[14px] font-bold uppercase ${statusBadgeClass(item.status)}`}>
                          {item.status}
                        </span>
                        {item.is_sample && (
                          <span className="rounded bg-pending-container px-2 py-0.5 text-[14px] font-bold text-on-pending-container">
                            SAMPLE
                          </span>
                        )}
                      </div>
                      <p className="text-label-lg text-on-surface">{item.title_en}</p>
                      <p className="text-[16px] text-on-surface-variant font-tamil">{item.title_ta || "—"}</p>
                      <p className="text-[14px] text-on-surface-variant">
                        Source: {item.source_title ?? "—"} · Checked: {item.last_checked_at ?? "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(user.role === "editor" || user.role === "admin") && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="touch-target rounded-md border-2 border-outline bg-surface-container-lowest px-3.5 text-[16px] font-bold text-on-surface"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openVersions(item)}
                            className="touch-target rounded-md border-2 border-outline bg-surface-container-lowest px-3.5 text-[16px] font-bold text-on-surface"
                          >
                            History
                          </button>
                        </>
                      )}
                      {actions.map((act) => (
                        <button
                          key={act.target}
                          type="button"
                          onClick={() => handleTransition(item, act.target)}
                          className={`touch-target rounded-md border-2 px-3.5 text-[16px] font-bold ${act.cls}`}
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Create Draft Tab */}
        {tab === "create" && (
          <form
            onSubmit={handleCreate}
            className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4 max-w-2xl"
          >
            <PendingNoticeBanner>
              All new records are saved as <strong>DRAFT</strong> and require Reviewer + Language Reviewer approval before publishing.
            </PendingNoticeBanner>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-label-md mb-1">Content Type</label>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as AdminContentItem["entity_type"])}
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
                >
                  <option value="bank">Bank</option>
                  <option value="document">Document</option>
                  <option value="staff_phrase">Staff Phrase</option>
                  <option value="procedure">Procedure</option>
                  <option value="form">Form</option>
                  <option value="service">Service</option>
                </select>
              </div>
              <div>
                <label className="block text-label-md mb-1">Slug (a-z, 0-9, -)</label>
                <input
                  required
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder="sample-bank-d"
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-label-md mb-1">Title (English)</label>
                <input
                  required
                  value={newTitleEn}
                  onChange={(e) => setNewTitleEn(e.target.value)}
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
                />
              </div>
              <div>
                <label className="block text-label-md mb-1">Title (Tamil)</label>
                <input
                  required
                  value={newTitleTa}
                  onChange={(e) => setNewTitleTa(e.target.value)}
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md font-tamil"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-label-md mb-1">Official Source (Required)</label>
                <select
                  required
                  value={newSourceId}
                  onChange={(e) => setNewSourceId(e.target.value)}
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
                >
                  {sources.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-label-md mb-1">Last Checked Date</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={newDescEn}
              onChange={(e) => setNewDescEn(e.target.value)}
              placeholder="Short English description (optional)"
              className="w-full rounded-md border-2 border-outline p-3 text-body-md"
            />
            <textarea
              rows={2}
              value={newDescTa}
              onChange={(e) => setNewDescTa(e.target.value)}
              placeholder="Short Tamil description (optional)"
              className="w-full rounded-md border-2 border-outline p-3 text-body-md font-tamil"
            />
            <button
              type="submit"
              className="touch-target rounded-md bg-primary px-6 text-label-lg text-on-primary"
            >
              Save Draft
            </button>
          </form>
        )}

        {/* Due for Review */}
        {tab === "due" && (
          <div className="space-y-3">
            {dueItems.length === 0 ? (
              <VerifiedBanner>No records are due for re-verification within 30 days.</VerifiedBanner>
            ) : (
              dueItems.map((d) => (
                <div key={d.id} className="rounded-lg border-2 border-pending bg-pending-container p-4">
                  <p className="font-bold">{d.title_en}</p>
                  <p className="text-[16px]">Due: {d.review_due_at} · Type: {d.entity_type}</p>
                </div>
              ))
            )}
          </div>
        )}

        {/* Feedback Tab */}
        {tab === "feedback" && (
          <div className="space-y-3">
            {feedback.length === 0 ? (
              <PendingNoticeBanner>No user reports yet.</PendingNoticeBanner>
            ) : (
              feedback.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-lg border-2 border-outline-variant bg-surface-container-lowest p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold uppercase text-primary text-[15px]">
                      {fb.feedback_type} · {fb.language_code} · {fb.status}
                    </span>
                    <div className="flex gap-2">
                      {(["reviewed", "resolved"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleFeedbackStatus(fb.id, st)}
                          className="rounded border-2 border-primary px-3 py-1 text-[15px] font-bold text-primary"
                        >
                          Mark {st}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-body-md">{fb.message}</p>
                  {fb.had_redacted_secrets && (
                    <p className="text-[15px] font-bold text-error">Secrets were auto-redacted before storage.</p>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Audit Logs Tab */}
        {tab === "audit" && (
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-md border border-outline-variant bg-surface-container-lowest p-3 text-[16px]"
              >
                <strong className="text-primary">{log.action}</strong> on {log.entity_type} ·{" "}
                <span>{log.user_name ?? "system"}</span> ·{" "}
                <span className="text-on-surface-variant">{new Date(log.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}

        {/* Users Tab */}
        {tab === "users" && (
          <div className="space-y-5">
            <form
              onSubmit={handleCreateUser}
              className="rounded-lg border-2 border-primary bg-surface-container-lowest p-5 space-y-4 max-w-2xl"
            >
              <h2 className="text-headline-md text-primary">Create Admin User</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Full name"
                  className="touch-target rounded-md border-2 border-outline px-3 text-body-md"
                />
                <input
                  required
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Email address"
                  className="touch-target rounded-md border-2 border-outline px-3 text-body-md"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as AdminUser["role"])}
                  className="touch-target rounded-md border-2 border-outline px-3 text-body-md"
                >
                  <option value="editor">Editor</option>
                  <option value="reviewer">Reviewer</option>
                  <option value="language_reviewer">Language Reviewer</option>
                  <option value="admin">Admin</option>
                </select>
                <input
                  required
                  type="password"
                  minLength={10}
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Password (min 10 chars)"
                  className="touch-target rounded-md border-2 border-outline px-3 text-body-md"
                />
              </div>
              <button
                type="submit"
                className="touch-target rounded-md bg-primary px-5 text-label-md font-bold text-on-primary"
              >
                Add User
              </button>
            </form>

            <div className="space-y-2">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="rounded-md border-2 border-outline-variant bg-surface-container-lowest p-4 flex flex-wrap justify-between gap-2"
                >
                  <div>
                    <p className="font-bold">{u.name}</p>
                    <p className="text-[16px] text-on-surface-variant">{u.email}</p>
                  </div>
                  <span className="rounded border border-primary bg-secondary-container px-3 py-1 text-[15px] font-bold text-primary uppercase">
                    {u.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Edit Modal (FR-65) */}
        {editingItem && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-on-background/60 p-4"
          >
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-xl rounded-xl border-2 border-primary bg-surface-container-lowest p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <h2 className="text-headline-md text-primary">Edit {editingItem.entity_type}</h2>
              <PendingNoticeBanner>
                Saving edits moves this record back to <strong>DRAFT</strong> for re-verification.
              </PendingNoticeBanner>
              <input
                required
                value={editTitleEn}
                onChange={(e) => setEditTitleEn(e.target.value)}
                placeholder="Title (English)"
                className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
              />
              <input
                required
                value={editTitleTa}
                onChange={(e) => setEditTitleTa(e.target.value)}
                placeholder="Title (Tamil)"
                className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md font-tamil"
              />
              <textarea
                rows={2}
                value={editDescEn}
                onChange={(e) => setEditDescEn(e.target.value)}
                placeholder="Description (English)"
                className="w-full rounded-md border-2 border-outline p-3 text-body-md"
              />
              <textarea
                rows={2}
                value={editDescTa}
                onChange={(e) => setEditDescTa(e.target.value)}
                placeholder="Description (Tamil)"
                className="w-full rounded-md border-2 border-outline p-3 text-body-md font-tamil"
              />
              <input
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="touch-target w-full rounded-md border-2 border-outline px-3 text-body-md"
              />
              <div className="flex flex-wrap gap-3 justify-end">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="touch-target rounded-md border-2 border-outline px-5 text-label-md font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="touch-target rounded-md bg-primary px-5 text-label-md font-bold text-on-primary"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Version History Modal (FR-70) */}
        {versionsFor && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-on-background/60 p-4"
          >
            <div className="w-full max-w-xl rounded-xl border-2 border-primary bg-surface-container-lowest p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <h2 className="text-headline-md text-primary">
                Version History: {versionsFor.title_en}
              </h2>
              {versionsList.length === 0 ? (
                <PendingNoticeBanner>No saved version snapshots yet.</PendingNoticeBanner>
              ) : (
                <div className="space-y-2.5">
                  {versionsList.map((v) => (
                    <div
                      key={v.id}
                      className="rounded-md border-2 border-outline-variant p-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold">v{v.version} — {String(v.snapshot_json?.title_en ?? "")}</p>
                        <p className="text-[14px] text-on-surface-variant">
                          {new Date(v.created_at).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestore(v.id)}
                        className="touch-target rounded-md border-2 border-primary px-3 text-[15px] font-bold text-primary"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => setVersionsFor(null)}
                className="touch-target w-full rounded-md border-2 border-outline text-label-md font-bold"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
