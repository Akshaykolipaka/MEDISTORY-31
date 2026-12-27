// Role-specific starter questions for the Medistory AI assistant.
// Aligned with the "Five Minutes, Ten Years of History" problem statement:
// cited longitudinal history, contradictions / medication conflicts, missing history,
// and lab trends. The assistant assists the doctor and informs the patient from
// their own uploaded records; it never diagnoses or prescribes.

export const DOCTOR_SUGGESTED_QUESTIONS = [
  "Give me a 5-minute clinical brief of this patient's history with source citations",
  'Are there contradictions, duplicate therapies, or medication/allergy conflicts across records?',
  'What missing history, overdue follow-ups, or documentation gaps should I clarify?',
  'How have lab trends and abnormal values changed over time, with dates and sources?',
  'Compare current vs. past medications and prescriptions across all uploaded documents',
]

export const PATIENT_SUGGESTED_QUESTIONS = [
  'Summarize my medical history across all my uploaded reports with dates',
  'What medications and dosages appear in my prescriptions over time?',
  'Are there any conflicting records, allergy alerts, or missing details in my history?',
  'How have my key lab results and vitals changed over time?',
  'What key points should I share with my doctor in a 5-minute visit?',
]

export function getSuggestedQuestions(mode = 'doctor') {
  return mode === 'patient' ? PATIENT_SUGGESTED_QUESTIONS : DOCTOR_SUGGESTED_QUESTIONS
}
