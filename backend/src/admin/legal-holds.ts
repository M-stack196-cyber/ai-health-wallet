import type { PatientDatabase } from "../patients/repository.js";
import { transaction } from "../auth/security-repository.js";
import { ApiError } from "../http/errors.js";
import { writeAdminAudit, type AdminContext } from "./repository.js";
import { invalid, uuid } from "./paging.js";

/** A legal hold only stops erasure. It gives an admin no way to read, change or download medical content. */
export const holdReasons = ["legal_proceeding", "regulatory_request", "dispute_review", "other_documented"] as const;
export type HoldReason = (typeof holdReasons)[number];
export interface LegalHoldInput { reason_code: HoldReason; reference: string; }
export interface LegalHold { id: string; reason_code: string; reference: string | null; placed_at: Date; released_at: Date | null; }

export function holdIdParameter(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value)) throw invalid();
  return value.toLowerCase();
}
/** Exact keys, allowlisted reason, and a short written reference that cannot carry free-form record text. */
export function validateHoldInput(body: unknown): LegalHoldInput {
  const input = body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : undefined;
  if (!input || Object.keys(input).sort().join(",") !== "reason_code,reference" || !(holdReasons as readonly string[]).includes(input.reason_code as string)
    || typeof input.reference !== "string" || !/^[A-Za-z0-9][A-Za-z0-9 ._:/#-]{2,199}$/.test(input.reference)) throw invalid();
  return { reason_code: input.reason_code as HoldReason, reference: input.reference };
}

export function createAdminLegalHolds(db: PatientDatabase) {
  return {
    async list(patientId: string): Promise<LegalHold[] | undefined> {
      if (!(await db.query("SELECT 1 FROM public.patients WHERE id=$1", [patientId])).rows[0]) return undefined;
      return (await db.query<LegalHold>(`SELECT id,reason_code,reference,placed_at,released_at FROM public.patient_legal_holds
        WHERE patient_id=$1 ORDER BY placed_at DESC,id DESC LIMIT 50`, [patientId])).rows;
    },
    /** The hold and its audit row commit together. A failed audit write rolls the hold back. */
    async place(admin: AdminContext, patientId: string, input: LegalHoldInput) {
      const base = { actorAdminId: admin.adminId, actorRole: admin.role, action: "admin.legal_holds.place", targetType: "patient_account", targetId: patientId, requestId: admin.requestId };
      return transaction(db, async c => {
        const id = (await c.query<{ id: string | null }>("SELECT public.place_legal_hold($1,$2,$3,$4) AS id", [patientId, input.reason_code, input.reference, admin.adminId])).rows[0].id;
        if (!id) { await writeAdminAudit(c, { ...base, scope: { reason: "not_found_or_erased" }, outcome: "failure" }); return { outcome: "not_found" as const }; }
        await writeAdminAudit(c, { ...base, scope: { hold_id: id, reason_code: input.reason_code, reference: input.reference }, outcome: "success" });
        return { outcome: "placed" as const, id };
      });
    },
    async release(admin: AdminContext, holdId: string) {
      const base = { actorAdminId: admin.adminId, actorRole: admin.role, action: "admin.legal_holds.release", targetType: "legal_hold", targetId: holdId, requestId: admin.requestId };
      return transaction(db, async c => {
        const ok = (await c.query<{ ok: boolean }>("SELECT public.release_legal_hold($1,$2) AS ok", [holdId, admin.adminId])).rows[0].ok;
        await writeAdminAudit(c, { ...base, scope: ok ? {} : { reason: "not_found_or_released" }, outcome: ok ? "success" : "failure" });
        return { outcome: ok ? "released" as const : "not_found" as const };
      });
    },
    /** A rejected body from a permitted admin is still an audited event. */
    async auditRejected(admin: AdminContext, action: string, targetType: string, targetId: string) {
      await writeAdminAudit(db, { actorAdminId: admin.adminId, actorRole: admin.role, action, targetType, targetId, scope: { reason: "invalid_input" }, outcome: "failure", requestId: admin.requestId });
    },
  };
}
export const holdNotFound = () => new ApiError(404, "NOT_FOUND", "Patient account or legal hold not found.");
