// Synthetic patient API fixture for Deliverable 1 screenshots (Playwright route mock of /api/v1). Fictional data only.
// Shared by patient.ts (original 20 screens) and patient-extra.ts (proposal-coverage screens).
import { readFileSync } from "node:fs";
import type { Route } from "@playwright/test";
import { json } from "./common.ts";
import { citations, documents, history, ragAnswer, summary, timeline } from "./data.ts";

const now = Date.now(), iso = (offsetMin: number) => new Date(now + offsetMin * 60_000).toISOString();
export const patient = { id: "p-0001", full_name: "Aisha Rahman", email: "aisha.rahman@example.invalid", date_of_birth: "1994-03-17", phone_number: "+1 555 010 0199", sex_gender: "Female", email_verified: true };
const allergies = [
  { id: "a1", allergen: "Penicillin", category: "medication", reaction: "Hives and itching", severity: "moderate", status: "active", onset_date: "2015-06-01", notes: null, source: "patient_reported", created_at: iso(-90000), updated_at: iso(-90000) },
  { id: "a2", allergen: "Peanuts", category: "food", reaction: "Swelling of lips", severity: "severe", status: "active", onset_date: null, notes: "Carries an auto-injector", source: "patient_reported", created_at: iso(-80000), updated_at: iso(-80000) },
  { id: "a3", allergen: "Dust mites", category: "environmental", reaction: "Sneezing", severity: "mild", status: "active", onset_date: null, notes: null, source: "patient_reported", created_at: iso(-70000), updated_at: iso(-70000) },
];
const family = [
  { id: "f1", relative: "mother", condition: "Type 2 diabetes", age_at_onset: 52, notes: null, source: "patient_reported", created_at: iso(-60000), updated_at: iso(-60000) },
  { id: "f2", relative: "father", condition: "Hypertension", age_at_onset: 48, notes: "Diagnosed after routine check-up", source: "patient_reported", created_at: iso(-50000), updated_at: iso(-50000) },
  { id: "f3", relative: "maternal_grandmother", condition: "Breast cancer", age_at_onset: 61, notes: null, source: "patient_reported", created_at: iso(-40000), updated_at: iso(-40000) },
];
const grants = [
  { id: "g1", sharing_method: "unique_link", created_at: iso(-120), expires_at: iso(60 * 24), revoked_at: null, label: "Dr. Synthetic Reviewer, cardiology follow-up", document_count: 3, view_count: 2, last_viewed_at: iso(-30), mode: "restricted", include_allergies: true, include_family_history: false },
  { id: "g2", sharing_method: "qr_code", created_at: iso(-60 * 24 * 5), expires_at: iso(-60 * 24 * 4), revoked_at: null, label: "Walk-in clinic visit", document_count: 1, view_count: 1, last_viewed_at: iso(-60 * 24 * 4.5), mode: "restricted" },
  { id: "g3", sharing_method: "unique_link", created_at: iso(-60 * 24 * 12), expires_at: iso(60 * 24 * 2), revoked_at: iso(-60 * 24 * 10), label: "Second opinion", document_count: 6, view_count: 0, last_viewed_at: null, mode: "full" },
];
const digestId = "d-0001";
const digest = {
  id: digestId, window_start: iso(-60 * 24 * 7), window_end: iso(-60), created_at: iso(-55), reports_processed: 2, reports_unavailable: 0, outside_reference_range: 0,
  documents: [{ document_id: documents[0].id, category: "lab_report", filename: documents[0].original_filename, document_date: documents[0].document_date, outcome: "included",
    summary: [{ section: "finding", quote: "Complete blood count within printed reference ranges", evidence: { item_id: "e1", document_id: documents[0].id, document_category: "lab_report", filename: documents[0].original_filename, page: 1, quote: "Complete blood count within printed reference ranges", start_byte: 0, end_byte: 52, source_sha256: null, processed_at: iso(-60), catalogue_version: "v1" } }],
    lab_findings: [{ label: "Fasting glucose", value: "92", unit: "mg/dL", reference_range: "70 – 99", comparison: "within", reason: null, explanation: "The printed value is inside the printed range.", evidence: { item_id: "e2", document_id: documents[0].id, document_category: "lab_report", filename: documents[0].original_filename, page: 1, quote: "Fasting glucose 92 mg/dL (70 – 99)", start_byte: 0, end_byte: 34, source_sha256: null, processed_at: iso(-60), catalogue_version: "v1" } }] }],
  serious_findings: [], serious_findings_note: "No serious-finding rules are approved for this demo.", sources_available: true,
  summary: "Two reports were processed this week. One laboratory report printed four values, all inside the printed ranges.",
  disclaimer: "Informational only. Not a diagnosis or treatment advice.",
  deliveries: [{ recipient: "patient", channel: "in_app", state: "delivered", detail_level: "full", delivered_at: iso(-55), read_at: null }],
};

export function api(path: string, method: string, body: any, query?: URLSearchParams): [number, unknown] {
  const p = path.replace(/^\/api\/v1/, "");
  const challenge = { challenge_id: "c-0001", expires_in: 600, resend_after: 60, message: "If eligible, a code was sent." };
  if (p === "/auth/login" || p === "/auth/refresh") return [200, { access_token: "pa.synthetic-only", refresh_token: "pr.synthetic-only", expires_in: 900, refresh_expires_in: 86400 }];
  if (p === "/auth/logout") return [200, { success: true }];
  if (p === "/auth/register" || p === "/auth/forgot-password" || p === "/auth/verification/resend") return [202, challenge];
  if (p === "/auth/verify-email") return [200, { success: true }];
  if (p === "/auth/reset-password/verify") return [200, { reset_token: "rt.synthetic", expires_in: 600 }];
  if (p === "/patients/me") return [200, { patient }];
  if (p === "/patients/me/guardian") return [200, { guardian: { id: "gd1", email: "guardian.rahman@example.invalid", status: "ACTIVE", accepted_at: iso(-60 * 24 * 30) } }];
  if (p === "/patients/me/deletion-policy") return [200, { erasure: { scheduled: false, grace_days: null, approved: false } }];
  if (p === "/patients/me/digest-settings") return [200, { settings: { enabled: true, interval: { value: 7, unit: "days", seconds: 604800 }, timezone: "UTC", email_enabled: false, share_with_guardian: false, next_run_at: iso(60 * 24 * 6), last_digest_at: iso(-55), guardian: { status: "ACTIVE", detail: "notice_only", detail_approved: false }, policy: { min_seconds: 60, max_seconds: 2592000, short_intervals_for_testing: false, units: ["minutes", "hours", "days"], approved: false } } }];
  if (p === "/patients/me/digests") return [200, { digests: [{ id: digestId, window_start: digest.window_start, window_end: digest.window_end, created_at: digest.created_at, documents_included: 2, documents_unavailable: 0, outside_reference_range: 0, unread: true }], unread: 1, next_cursor: null }];
  if (p === "/patients/me/digests/" + digestId) return [200, { digest }];
  if (p.endsWith("/read")) return [200, { read: true }];
  if (p === "/patients/me/support-access") return [200, { support_access: { active: null, events: [], duration_minutes: 60 } }];
  if (p === "/patients/me/allergies") return method === "GET" ? [200, { allergies }] : [201, { allergy: { ...allergies[0], ...body, id: "a9" } }];
  if (p === "/patients/me/family-history") return method === "GET" ? [200, { family_history: family }] : [201, { family_history_entry: { ...family[0], ...body, id: "f9" } }];
  if (p === "/documents" && method === "GET") {
    const f = query ?? new URLSearchParams(), hosp = f.get("hospital")?.toLowerCase();
    const rows = documents.filter((d) => (!f.get("category") || d.category === f.get("category")) && (!hosp || d.hospital_name.toLowerCase().includes(hosp))
      && (!f.get("uploaded_from") || d.uploaded_at.slice(0, 10) >= f.get("uploaded_from")!) && (!f.get("uploaded_to") || d.uploaded_at.slice(0, 10) <= f.get("uploaded_to")!));
    return [200, { success: true, documents: rows, pagination: { limit: 50, offset: 0, has_more: false } }];
  }
  if (p === "/documents" && method === "POST") return [201, { document: uploaded }];
  if (p === "/timeline") return [200, { entries: timeline, pagination: { has_more: false } }];
  if (p === "/rag/queries") return [200, { result: { id: "r1", status: "answered", answer: ragAnswer.replace("shared reports", "of your reports"), mode: "synthetic-offline", citations } }];
  if (p === "/sharing/grants" && method === "GET") return [200, { grants }];
  if (p === "/sharing/grants" && method === "POST") {
    const full = body?.mode === "full";
    return [201, { grant: { ...grants[0], id: "g9", sharing_method: body?.share_type ?? "unique_link", label: body?.label ?? null, created_at: iso(0), expires_at: iso((body?.expires_in_seconds ?? 86400) / 60),
        document_count: full ? documents.length : (body?.document_ids ?? []).length, view_count: 0, last_viewed_at: null, mode: full ? "full" : "restricted", include_allergies: !!body?.include_allergies, include_family_history: !!body?.include_family_history },
      ...(full ? {} : { selected_document_ids: body?.document_ids ?? [] }), share_url: SHARE_URL, ...(body?.share_type === "qr_code" ? { qr_svg: QR_SVG } : {}) }];
  }
  if (p === "/history-summary-jobs" && method === "POST") return [202, { history: { id: "hist-0001", source_count: 4 } }];
  if (p.startsWith("/history-summary-jobs/")) return [200, { history }];
  if (p.startsWith("/summary-jobs/")) return [200, { job: { id: "sj1", status: "completed" } }];
  const m = /^\/documents\/([^/]+)(?:\/(.+))?$/.exec(p);
  if (m) {
    const d = m[1] === uploaded.id ? uploaded : documents.find((x) => x.id === m[1]) ?? documents[0], sub = m[2];
    if (!sub) return [200, { document: d }];
    if (sub === "processing") return [200, { processing: { document_id: d.id, stage: d.processing_status === "completed" ? "completed" : "extracting", status: d.processing_status, failure_code: null, retry_allowed: false } }];
    if (sub === "indexing-status") return [200, { indexing: d.processing_status === "completed" ? { state: "indexed", indexed_at: iso(-600) } : { state: "processing", indexed_at: null } }];
    if (sub === "category-suggestion") return d.id === uploaded.id
      ? [200, { suggestion: { id: "cs-0001", suggested_category: "lab_report", category_when_suggested: "other_medical_document", uncertainty: "strong", state: "pending", decided_category: null,
          evidence: { quote: "COMPLETE BLOOD COUNT  Haemoglobin 13.6 g/dL (12.0 - 15.5)", start: 0, end: 58 }, method: "rules-v1", created_at: iso(0), decided_at: null, note: "Suggestion only; the category is unchanged until the patient decides." } }]
      : [200, { suggestion: null, reason: "matches_current_category" }];
    if (sub === "summary") return [200, { summary: { ...summary, document_id: d.id } }];
    if (sub === "summary-jobs") return [202, { job: { id: "sj1", status: "completed" } }];
    if (sub === "rag-index") return [200, { result: { document_id: d.id, indexed_chunks: 6, chunker: "v1", embedding_model: "synthetic", mode: "synthetic-offline" } }];
  }
  return [404, { error: { code: "NOT_FOUND" } }];
}
export async function handle(route: Route) {
  const req = route.request(), url = new URL(req.url());
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
  if (url.pathname.endsWith("/download"))
    return route.fulfill({ status: 200, contentType: "application/pdf", body: "%PDF-1.4\nSynthetic original\n%%EOF", headers: { "access-control-allow-origin": "*" } });
  let body: unknown; try { body = req.postDataJSON(); } catch { body = undefined; }
  const [status, value] = api(url.pathname, req.method(), body, url.searchParams);
  return json(route, status, value);
}
export const SHARE_URL = "http://127.0.0.1:5173/#/share/sh1." + "c".repeat(64);
const QR_SVG = readFileSync(new URL("./synthetic-share-qr.svg", import.meta.url), "utf8");
export const uploaded = { ...documents[0], id: "99999999-1111-4111-8111-999999999999", original_filename: "Synthetic-CBC-scan.pdf", category: "other_medical_document" as const, category_label: "Other",
  hospital_name: "Synthetic General Hospital", document_date: null, uploaded_at: new Date().toISOString(), sort_date: new Date().toISOString().slice(0, 10), sort_date_source: "uploaded_at",
  processing_status: "completed", date_confirmation_required: true, suggested_document_date: "2026-12-18", suggested_date_confidence: "high" };
