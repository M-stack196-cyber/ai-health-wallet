-- PROPOSAL ONLY. NOT EXECUTED. Written 2026-12-11 during Phase 4 (read-only inspection).
-- Purpose: remove ONE synthetic patient left in the DEVELOPMENT database by an accidental bare `npm run documents:test`.
-- The owner must approve before this is run, and must run it as the database owner/migration role
-- (health_wallet_app has only SELECT/INSERT on patient_security_events, so it cannot delete them).
--
-- Exact target (no wildcard):  683d123c-2df6-485e-a613-031faf2d254e   (documents-a-...@example.invalid, created 2026-12-10T13:35:47Z)
-- Found in read-only inspection: patient_auth_challenges=1, patient_security_email_deliveries=1, patient_security_events=2, no documents.
--
-- NOT covered: patient 218ad245-9c7f-46ae-9175-8bc6a7f0b5f0 (same email pattern, created 2026-12-02, NOT from this session).
-- It has the same dependency counts. It needs its own owner decision; do not add it here without that decision.
--
-- The script ends with ROLLBACK. Run it once as-is to see the counts. Change ROLLBACK to COMMIT only after approval.
BEGIN;
DO $$
DECLARE
  target CONSTANT UUID := '683d123c-2df6-485e-a613-031faf2d254e';
  n INTEGER;
BEGIN
  SELECT count(*) INTO n FROM public.patients WHERE id = target AND email LIKE 'documents-a-%@example.invalid' AND account_status = 'unverified';
  IF n <> 1 THEN RAISE EXCEPTION 'target patient not found exactly once (found %)', n; END IF;
  -- Refuse if any medical document or other owned data exists.
  SELECT count(*) INTO n FROM public.medical_documents WHERE patient_id = target;
  IF n <> 0 THEN RAISE EXCEPTION 'target owns % documents; stop', n; END IF;
END $$;

-- Dependency order: payloads -> deliveries -> challenges/events -> patient.
DELETE FROM public.patient_security_email_payloads
 WHERE delivery_id IN (SELECT id FROM public.patient_security_email_deliveries WHERE patient_id = '683d123c-2df6-485e-a613-031faf2d254e');
DELETE FROM public.patient_security_email_deliveries WHERE patient_id = '683d123c-2df6-485e-a613-031faf2d254e';  -- expect 1
DELETE FROM public.patient_security_events           WHERE patient_id = '683d123c-2df6-485e-a613-031faf2d254e';  -- expect 2
DELETE FROM public.patient_auth_challenges           WHERE patient_id = '683d123c-2df6-485e-a613-031faf2d254e';  -- expect 1
DELETE FROM public.patients                          WHERE id         = '683d123c-2df6-485e-a613-031faf2d254e';  -- expect 1; a foreign-key error here means a dependency was missed: stop, do not force.

-- Check: nothing for the target remains, and the other patient is untouched.
SELECT (SELECT count(*) FROM public.patients WHERE id='683d123c-2df6-485e-a613-031faf2d254e') AS target_left,
       (SELECT count(*) FROM public.patients WHERE id='218ad245-9c7f-46ae-9175-8bc6a7f0b5f0') AS other_patient_still_present;
ROLLBACK;   -- change to COMMIT only after the owner approves
