// Fictional synthetic records for Deliverable 1 screenshots. No real person, hospital or result. Emails use @example.invalid.
import type { MedicalDocument, Summary, ReportedFact } from "../../../packages/api/src/contracts.ts";

const doc = (n: number, d: Partial<MedicalDocument>): MedicalDocument => ({
  id: `${String(n).padStart(8, "0")}-1111-4111-8111-${String(n).padStart(12, "0")}`,
  original_filename: "record.pdf", category: "lab_report", category_label: "Lab Report", hospital_name: "Synthetic General Hospital",
  document_date: "2026-11-02", uploaded_at: "2026-11-03T09:15:00Z", content_type: "application/pdf", size_bytes: 184_320,
  sha256: "a".repeat(64), access_state: "active", processing_status: "completed", sort_date: "2026-11-02", sort_date_source: "document_date", ...d,
});
export const documents: MedicalDocument[] = [
  doc(1, { original_filename: "CBC-and-metabolic-panel-Nov-2026.pdf", document_date: "2026-11-28", uploaded_at: "2026-11-29T10:02:00Z", sort_date: "2026-11-28" }),
  doc(2, { original_filename: "Prescription-follow-up.pdf", category: "prescription", category_label: "Prescription", hospital_name: "Synthetic Riverside Clinic", document_date: "2026-11-12", uploaded_at: "2026-11-13T08:40:00Z", sort_date: "2026-11-12" }),
  doc(3, { original_filename: "Lipid-profile-Oct-2026.pdf", document_date: "2026-10-18", uploaded_at: "2026-10-19T17:20:00Z", sort_date: "2026-10-18" }),
  doc(4, { original_filename: "Chest-X-ray-report.jpg", category: "other_medical_document", category_label: "Other", content_type: "image/jpeg", hospital_name: "Synthetic Imaging Centre", document_date: "2026-09-04", uploaded_at: "2026-09-05T12:00:00Z", sort_date: "2026-09-04", size_bytes: 412_004 }),
  doc(5, { original_filename: "Thyroid-function-test.pdf", document_date: "2026-08-21", uploaded_at: "2026-08-22T09:00:00Z", sort_date: "2026-08-21" }),
  doc(6, { original_filename: "Vitamin-D-and-B12.png", content_type: "image/png", document_date: null, uploaded_at: "2026-07-30T14:30:00Z", sort_date: "2026-07-30", sort_date_source: "uploaded_at", processing_status: "processing" }),
];
const q = (text: string, decimal?: string) => ({ text, ...(decimal ? { decimal } : {}), evidence: { quote: text, start_byte: 0, end_byte: text.length } });
const m = (id: string, label: string, value: string, unit: string, range: string): ReportedFact => ({
  id, kind: "measurement", evidence: { quote: `${label} ${value} ${unit} (${range})` }, certainty: "explicit", conflict_group: null,
  measurement: { label: q(label), value: q(value, value), operator: { symbol: "=" }, unit: q(unit), reported_range: q(range) },
});
export const summary: Summary = {
  text: "This synthetic laboratory report lists a complete blood count and a basic metabolic panel. Haemoglobin, white cell count, fasting glucose and creatinine are printed with the reference ranges stated on the report. The report itself does not state a diagnosis.",
  generated_at: "2026-11-29T10:05:00Z", document_id: documents[0].id, mode: "synthetic-offline", provider: "synthetic", model: "bounded-extractive-v1",
  limitations: ["Informational only. Not a diagnosis or treatment advice.", "Built only from text extracted from this one record."],
  reported_information: [
    m("f1", "Haemoglobin", "13.8", "g/dL", "12.0 – 15.5"), m("f2", "White cell count", "6.4", "×10⁹/L", "4.0 – 11.0"),
    m("f3", "Fasting glucose", "92", "mg/dL", "70 – 99"), m("f4", "Creatinine", "0.86", "mg/dL", "0.59 – 1.04"),
  ],
};
export const citations = [
  { id: "C1", document_id: documents[0].id, document_name: documents[0].original_filename, document_date: documents[0].document_date, upload_date: documents[0].uploaded_at, page: 1, quote: "Fasting glucose 92 mg/dL (70 – 99)" },
  { id: "C2", document_id: documents[2].id, document_name: documents[2].original_filename, document_date: documents[2].document_date, upload_date: documents[2].uploaded_at, page: 1, quote: "Fasting glucose 95 mg/dL (70 – 99)" },
];
export const ragAnswer = "Two shared reports state a fasting glucose value: 92 mg/dL on 2026-11-28 [C1] and 95 mg/dL on 2026-10-18 [C2]. Both reports print a reference range of 70 – 99 mg/dL.";
export const timeline = documents.map((d) => ({ source_document_id: d.id, event_date: d.document_date ?? d.uploaded_at.slice(0, 10), date_source: d.document_date ? "document_date" : "uploaded_at", document: d }));
export const history = {
  id: "hist-0001", status: "completed", scope: "selected_records_only" as const,
  entries: documents.slice(0, 4).map((d, i) => {
    const text = [summary.text, "This synthetic prescription lists one medicine with a stated dose and a 30-day duration.", "This synthetic lipid profile prints total cholesterol, HDL, LDL and triglycerides with their reference ranges.", "This synthetic imaging report describes the image as reviewed by the reporting clinician; no conclusion is added."][i];
    const facts = i === 0 ? summary.reported_information : i === 2 ? [m("l1", "Total cholesterol", "182", "mg/dL", "< 200"), m("l2", "HDL cholesterol", "54", "mg/dL", "> 40"), m("l3", "LDL cholesterol", "108", "mg/dL", "< 130"), m("l4", "Triglycerides", "101", "mg/dL", "< 150")] : [];
    return { source_document_id: d.id, date: d.document_date ?? d.uploaded_at.slice(0, 10), date_source: "document_date", text, generated_at: summary.generated_at, reported_information: facts,
      summary: { ...summary, document_id: d.id, text, reported_information: facts } };
  }),
  limitations: ["Built only from the selected records.", "Informational only. Not a diagnosis."],
};
