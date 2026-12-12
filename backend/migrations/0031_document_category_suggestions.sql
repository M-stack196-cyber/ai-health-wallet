-- Phase 7 (PROPOSED: D7 / FR-064 / M04-015 in docs/PROPOSAL_TRACEABILITY_AND_RECONCILIATION.md). Evidence-based category SUGGESTIONS. Additive.
-- A suggestion never writes to medical_documents.category by itself. The patient accepts, corrects or rejects it, and only then does the route
-- change the category, in the same transaction. The taxonomy stays the three existing categories (a wider taxonomy needs supervisor approval).
-- Rollback: docs/PHASE_7_MIGRATIONS_AND_ROLLBACK.md.
CREATE TABLE public.document_category_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL,
  patient_id UUID NOT NULL,
  suggested_category TEXT NOT NULL CHECK (suggested_category IN ('lab_report','prescription','other_medical_document')),
  category_at_suggestion TEXT NOT NULL CHECK (category_at_suggestion IN ('lab_report','prescription','other_medical_document')),
  evidence_quote TEXT NOT NULL CHECK (char_length(evidence_quote) BETWEEN 1 AND 200),
  evidence_start INTEGER NOT NULL CHECK (evidence_start >= 0),
  evidence_end INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method = 'rules-v1'),
  uncertainty TEXT NOT NULL CHECK (uncertainty IN ('strong','moderate')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','corrected','rejected','superseded')),
  decided_category TEXT CHECK (decided_category IS NULL OR decided_category IN ('lab_report','prescription','other_medical_document')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  decided_at TIMESTAMPTZ,
  CHECK (evidence_end > evidence_start),
  CHECK ((state IN ('accepted','corrected')) = (decided_category IS NOT NULL)),
  CHECK ((state = 'pending') = (decided_at IS NULL)),
  FOREIGN KEY (document_id, patient_id) REFERENCES public.medical_documents(id, patient_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX document_category_suggestions_one_pending_idx ON public.document_category_suggestions (document_id) WHERE state = 'pending';
CREATE INDEX document_category_suggestions_owner_idx ON public.document_category_suggestions (patient_id, document_id, created_at DESC);
REVOKE ALL ON TABLE public.document_category_suggestions FROM PUBLIC, health_wallet_app;
GRANT SELECT, INSERT, UPDATE ON public.document_category_suggestions TO health_wallet_app;
