/**
 * Pure gating and clinical-context classification helpers for the
 * personalized Human Anatomy Explorer.
 */

const CONDITION_CATEGORIES = new Set(['diagnosis', 'condition', 'allergy', 'procedure'])
const MEDICATION_CATEGORIES = new Set(['medication', 'med', 'prescription', 'drug'])
const LAB_CATEGORIES = new Set(['lab', 'vital', 'test', 'imaging', 'observation'])

/**
 * Determine whether the personalized anatomy body figure is allowed to render.
 * Requires at least one processed report (processing_status === 'done') OR
 * an uploaded report with a user-entered problem description / upload-reported fact.
 */
export function evaluateAnatomyReadiness({
  documents = null,
  processedCount = null,
  facts = [],
} = {}) {
  const docs = Array.isArray(documents) ? documents : null
  // Living Anatomy unlocks from documents whose processing_status is done,
  // or uploaded reports that already carry a user-entered problem description.
  // A processedCount fallback is ignored so overview totals cannot open the body early.
  const doneCount = docs
    ? docs.filter((d) => d && d.processing_status === 'done').length
    : 0

  const docIds = new Set((docs || []).map((d) => d?.id).filter(Boolean))
  const hasDescribedDoc = Boolean(
    docs &&
      docs.some(
        (d) =>
          d &&
          d.processing_status !== 'failed' &&
          ((typeof d.document_summary === 'string' && d.document_summary.trim().length > 0) ||
            (Array.isArray(d.affected_body_parts) && d.affected_body_parts.length > 0))
      )
  )
  const hasUploadReportedFact = Boolean(
    docIds.size > 0 &&
      Array.isArray(facts) &&
      facts.some(
        (f) =>
          f &&
          f.verification_status !== 'rejected' &&
          (!f.document_id || docIds.has(f.document_id)) &&
          String(f.source_text || '').startsWith('Reported on upload:')
      )
  )

  const pendingCount = docs
    ? docs.filter(
        (d) =>
          d &&
          d.processing_status &&
          d.processing_status !== 'done' &&
          d.processing_status !== 'failed'
      ).length
    : 0

  const failedCount = docs
    ? docs.filter((d) => d && d.processing_status === 'failed').length
    : 0

  return {
    ready: doneCount > 0 || hasDescribedDoc || hasUploadReportedFact,
    processedCount: doneCount,
    pendingCount,
    failedCount,
    totalCount: docs ? docs.length : 0,
    hasFacts: Array.isArray(facts) && facts.length > 0,
  }
}

/**
 * Classify a single extracted clinical fact into:
 * - 'documented' (direct diagnosis, allergy, procedure, or condition)
 * - 'medication' (medication-indicated context)
 * - 'lab' (lab result, vital, or observation)
 */
export function classifyFactContext(fact) {
  const cat = String(fact?.category || '').trim().toLowerCase()
  if (CONDITION_CATEGORIES.has(cat)) return 'documented'
  if (MEDICATION_CATEGORIES.has(cat)) return 'medication'
  if (LAB_CATEGORIES.has(cat)) return 'lab'
  return 'lab'
}

/**
 * Summarize the clinical context ring state for a body region based strictly on
 * facts mapped to that region from processed reports.
 *
 * Priority:
 * 1. 'documented' — direct diagnosis, allergy, or procedure documented in records (solid crimson ring)
 * 2. 'medication' — inferred/indicated solely via active medication history (dashed amber ring)
 * 3. 'lab' — lab or observation findings only (subtle ultramarine ring)
 * 4. 'none' — no mapped findings in processed records
 */
export function classifyRegionContext(matchedFacts = []) {
  let conditionCount = 0
  let medicationCount = 0
  let labCount = 0

  for (const fact of matchedFacts) {
    const kind = classifyFactContext(fact)
    if (kind === 'documented') conditionCount += 1
    else if (kind === 'medication') medicationCount += 1
    else labCount += 1
  }

  let status = 'none'
  if (conditionCount > 0) status = 'documented'
  else if (medicationCount > 0) status = 'medication'
  else if (labCount > 0) status = 'lab'

  return {
    status,
    conditionCount,
    medicationCount,
    labCount,
    total: conditionCount + medicationCount + labCount,
  }
}
