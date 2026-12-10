import type { PatientDatabase } from "../patients/repository.js";
import { transaction } from "../auth/security-repository.js";
import { writeAdminAudit, type AdminContext } from "../admin/repository.js";
import { invalid } from "../admin/paging.js";

/**
 * C7 support access (CFG-17), OWNER-DECIDED DEMO values, not approval. The patient allows it each time; it lasts 1 hour;
 * it shows account and processing STATUS as counts only. No title, file name, text, value, summary or answer is ever selected here.
 */
export const supportAccessMinutes = 60;
export const supportReasons = ["account_help", "processing_failure", "sharing_help", "deletion_help", "other_documented"] as const;
export type SupportReason = (typeof supportReasons)[number];
export interface SupportInput { reason_code: SupportReason; reference: string; }

/** Exact keys, allowlisted reason, short written reference that cannot carry free-form record text. */
export function validateSupportInput(body: unknown): SupportInput {
  const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  if (!input || Object.keys(input).sort().join(",") !== "reason_code,reference" || !(supportReasons as readonly string[]).includes(input.reason_code as string)
    || typeof input.reference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9 ._:/#-]{2,199}$/.test(input.reference)) throw invalid();
  return { reason_code: input.reason_code as SupportReason, reference: input.reference };
}

const jobStates = ["pending", "running", "retry_wait", "completed", "failed", "cancelled"];
const shareStates = ["active", "expired", "revoked"];
const guardianStates = ["PENDING", "ACTIVE", "REVOKED", "EXPIRED"];
function tally(names: string[], rows: { name: string; n: number }[]) {
  const result: Record<string, number> = Object.fromEntries(names.map(name => [name, 0]));
  for (const row of rows) if (row.name in result) result[row.name] += row.n;
  return result;
}

export function createSupportAccess(db: PatientDatabase) {
  return {
    /** Patient side. Allowing again while one is open returns the open one, so there is never more than one. */
    async allow(patientId: string) {
      return transaction(db, async c => {
        const locked = (await c.query("SELECT 1 FROM public.patients WHERE id=$1 AND account_status='active' FOR UPDATE", [patientId])).rows[0];
        if (!locked) return undefined;
        const open = (await c.query<{ id: string; expires_at: Date }>(
          "SELECT id,expires_at FROM public.support_access_grants WHERE patient_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()", [patientId])).rows[0];
        if (open) return { id: open.id, expires_at: open.expires_at, created: false };
        // One clock reading for both columns. Letting created_at take its own default meant a second reading, and the support_access_window
        // CHECK (expires_at <= created_at + 1 hour) failed whenever the clock ticked between the two (SQLSTATE 23514, HTTP 500).
        const grant = (await c.query<{ id: string; expires_at: Date }>(
          `WITH moment AS (SELECT clock_timestamp() AS t)
           INSERT INTO public.support_access_grants(patient_id,created_at,expires_at) SELECT $1,t,t+make_interval(mins=>$2) FROM moment RETURNING id,expires_at`, [patientId, supportAccessMinutes])).rows[0];
        await c.query("INSERT INTO public.support_access_events(grant_id,patient_id,event) VALUES($1,$2,'granted')", [grant.id, patientId]);
        return { ...grant, created: true };
      });
    },
    async revoke(patientId: string): Promise<boolean> {
      return transaction(db, async c => {
        await c.query("SELECT 1 FROM public.patients WHERE id=$1 FOR UPDATE", [patientId]);
        const grant = (await c.query<{ id: string }>(
          "UPDATE public.support_access_grants SET revoked_at=clock_timestamp() WHERE patient_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp() RETURNING id", [patientId])).rows[0];
        if (!grant) return false;
        await c.query("INSERT INTO public.support_access_events(grant_id,patient_id,event) VALUES($1,$2,'revoked')", [grant.id, patientId]);
        return true;
      });
    },
    /** What the patient sees: whether access is open, until when, and every time support looked. */
    async view(patientId: string) {
      const active = (await db.query<{ id: string; created_at: Date; expires_at: Date }>(
        "SELECT id,created_at,expires_at FROM public.support_access_grants WHERE patient_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()", [patientId])).rows[0];
      const events = (await db.query<{ event: string; reason_code: string | null; occurred_at: Date }>(
        "SELECT event,reason_code,occurred_at FROM public.support_access_events WHERE patient_id=$1 ORDER BY occurred_at DESC,id DESC LIMIT 20", [patientId])).rows;
      return { active: active ? { created_at: active.created_at, expires_at: active.expires_at } : null, events, duration_minutes: supportAccessMinutes };
    },
    /** Admin side. The check, the read, the patient-visible event and the admin audit row commit together. */
    async snapshot(admin: AdminContext, patientId: string, input: SupportInput) {
      const base = { actorAdminId: admin.adminId, actorRole: admin.role, action: "admin.support_access.view", targetType: "patient_account", targetId: patientId, requestId: admin.requestId };
      return transaction(db, async c => {
        const patient = (await c.query<{ account_status: string; email_verified: boolean; created_at: Date }>(
          "SELECT account_status,email_verified_at IS NOT NULL AS email_verified,created_at FROM public.patients WHERE id=$1", [patientId])).rows[0];
        const grant = patient ? (await c.query<{ id: string; expires_at: Date }>(
          "SELECT id,expires_at FROM public.support_access_grants WHERE patient_id=$1 AND revoked_at IS NULL AND expires_at>clock_timestamp()", [patientId])).rows[0] : undefined;
        if (!patient || !grant || patient.account_status !== "active") {
          // The same answer for a missing patient and a missing grant, so this cannot be used to probe for accounts.
          await writeAdminAudit(c, { ...base, scope: { reason_code: input.reason_code, reference: input.reference, reason: "no_active_grant" }, outcome: "denied" });
          return { outcome: "not_granted" as const };
        }
        const jobs = (await c.query<{ state: string; code: string | null; n: number }>(
          "SELECT state,last_error_code AS code,count(*)::int AS n FROM public.document_processing_jobs WHERE patient_id=$1 GROUP BY 1,2", [patientId])).rows;
        const shares = (await c.query<{ name: string; n: number }>(
          `SELECT CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE 'active' END AS name,count(*)::int AS n
           FROM public.doctor_sharing_grants WHERE patient_id=$1 GROUP BY 1`, [patientId])).rows;
        const guardians = (await c.query<{ name: string; n: number }>(
          "SELECT status AS name,count(*)::int AS n FROM public.guardian_relationships WHERE patient_id=$1 GROUP BY 1", [patientId])).rows;
        const deletion = (await c.query<{ state: string; requested_at: Date }>("SELECT state,requested_at FROM public.patient_deletion_requests WHERE patient_id=$1", [patientId])).rows[0] ?? null;
        await c.query("INSERT INTO public.support_access_events(grant_id,patient_id,event,reason_code) VALUES($1,$2,'viewed',$3)", [grant.id, patientId, input.reason_code]);
        await writeAdminAudit(c, { ...base, scope: { grant_id: grant.id, reason_code: input.reason_code, reference: input.reference, view: "status_snapshot" }, outcome: "success" });
        const failures = tally(["PROCESSOR_FAILED", "PROCESSOR_TIMEOUT", "INTERRUPTED", "INVALID_INPUT", "LEASE_EXPIRED"],
          jobs.filter(j => j.code && (j.state === "failed" || j.state === "retry_wait")).map(j => ({ name: j.code as string, n: j.n })));
        return { outcome: "granted" as const, snapshot: {
          access_expires_at: grant.expires_at,
          account: { status: patient.account_status, email_verified: patient.email_verified, created_at: patient.created_at },
          deletion_request: deletion,
          documents: { processing_by_state: tally(jobStates, jobs.map(j => ({ name: j.state, n: j.n }))), failures_by_error_code: failures },
          sharing: { by_status: tally(shareStates, shares) }, guardians: { by_status: tally(guardianStates, guardians) },
        } };
      });
    },
  };
}
