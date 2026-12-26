// Pure helpers for the year-based 3D Prescription & Clinical History Explorer.
// Strictly extracts real patient records from documents and facts — zero fabricated data.
import { classifyFactContext } from './anatomyGating.js'
import { matchFactsToRegionStrict } from './anatomyModel3D.js'
import { recommendedLayerForRegion } from './anatomyHighlightMatcher.js'
import { CLINICAL_BODY_REGIONS, formatShortDate, normalizeIsoDate } from './timelineAnatomy.js'
import { documentAllowsClinicalFacts, filterFactsFromProcessedDocuments } from './clinicalScope.js'
import { formatRecordSourceLabel } from './patientUi.js'

const BODY_PART_ALIASES_TO_REGION = {
  heart: 'heart',
  cardiac: 'heart',
  cardiovascular: 'heart',
  vessels: 'heart',
  chest: 'heart',
  brain: 'neuro',
  neuro: 'neuro',
  nerves: 'neuro',
  nervous: 'neuro',
  head: 'neuro',
  thyroid: 'endocrine',
  endocrine: 'endocrine',
  liver: 'metabolic',
  pancreas: 'metabolic',
  stomach: 'metabolic',
  metabolic: 'metabolic',
  abdomen: 'metabolic',
  digestive: 'metabolic',
  kidney: 'renal',
  kidneys: 'renal',
  renal: 'renal',
  urinary: 'renal',
  bone: 'skeletal',
  bones: 'skeletal',
  skeleton: 'skeletal',
  skeletal: 'skeletal',
  joint: 'skeletal',
  joints: 'skeletal',
  knee: 'skeletal',
  spine: 'skeletal',
  shoulder: 'skeletal',
  hip: 'skeletal',
  ankle: 'skeletal',
  wrist: 'skeletal',
  leg: 'skeletal',
  arm: 'skeletal',
  lung: 'lungs',
  lungs: 'lungs',
  airways: 'lungs',
  respiratory: 'lungs',
  pulmonary: 'lungs',
}

const REGION_BY_ID = new Map(CLINICAL_BODY_REGIONS.map((r) => [r.id, r]))

const STATUS_PRIORITY = {
  documented: 3,
  medication: 2,
  lab: 1,
  none: 0,
}

export function extractValidYear(value) {
  const iso = normalizeIsoDate(value)
  if (!iso) return null
  const yr = Number(iso.slice(0, 4))
  if (!Number.isInteger(yr) || yr < 1900 || yr > 2100) return null
  return yr
}

export function resolveDocumentIsoDate(doc) {
  if (!doc) return null
  return (
    normalizeIsoDate(doc.document_date) ||
    normalizeIsoDate(doc.uploaded_at) ||
    normalizeIsoDate(doc.created_at) ||
    null
  )
}

export function resolveFactIsoDate(fact, docDateById = null) {
  if (!fact) return null
  return (
    normalizeIsoDate(fact.event_date) ||
    (docDateById && fact.document_id ? docDateById.get(fact.document_id) : null) ||
    normalizeIsoDate(fact.created_at) ||
    null
  )
}

export function cleanDocumentTitle(doc) {
  if (!doc) return 'Medical Report'
  const raw = String(doc.title || doc.filename || '').trim()
  if (!raw) return 'Medical Report'
  const noExt = raw.replace(/\.(pdf|png|jpe?g|webp|tiff?|heic)$/i, '')
  const spaced = noExt.replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
  return spaced || raw
}

export function humanDocumentTitle(doc) {
  if (!doc) return 'Medical report'
  return formatRecordSourceLabel({
    hospitalName:
      doc.hospital_name ||
      doc.clinic_name ||
      doc.facility_name ||
      extractFacilityFromFilename(doc.filename) ||
      '',
    date: resolveDocumentIsoDate(doc) || '',
    filename: doc.filename || '',
    title: doc.title || '',
  })
}

const PROCEDURE_NAME_RE =
  /\b(mri|ct(?:\s*scan)?|x-?ray|ultrasound|eeg|ecg|ekg|splint|immobilization|immobilisation|biopsy|surgery|procedure|scan)\b/i
const INSTRUCTION_NAME_RE = /\b(advised|instruction|follow[- ]?up|rest the|keep elevated)\b/i

export function classifyFindingKind(fact = {}) {
  const cat = String(fact.category || fact.fact_type || '').toLowerCase()
  const name = String(fact.name || fact.normalized_name || '')
  if (['procedure', 'imaging', 'investigation', 'test'].includes(cat) || PROCEDURE_NAME_RE.test(name)) {
    return 'procedure'
  }
  if (['instruction', 'advice', 'recommendation'].includes(cat) || INSTRUCTION_NAME_RE.test(name)) {
    return 'instruction'
  }
  if (['medication', 'medicine', 'drug', 'prescription'].includes(cat)) return 'medication'
  if (['lab', 'vital', 'observation'].includes(cat)) return 'lab'
  return 'condition'
}

export function groupFindingsByKind(findings = []) {
  const groups = {
    conditions: [],
    procedures: [],
    related: [],
  }
  for (const finding of Array.isArray(findings) ? findings : []) {
    const kind = finding.kind || classifyFindingKind(finding.fact || finding)
    if (kind === 'procedure' || kind === 'instruction') groups.procedures.push(finding)
    else if (kind === 'medication' || kind === 'lab') groups.related.push(finding)
    else groups.conditions.push(finding)
  }
  return groups
}

export function formatBodyPartPill(raw) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const regionId = BODY_PART_ALIASES_TO_REGION[s.toLowerCase()]
  if (regionId && REGION_BY_ID.has(regionId)) {
    return REGION_BY_ID.get(regionId).short
  }
  return s
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function mapRawBodyPartToRegionId(raw) {
  const s = String(raw || '').trim().toLowerCase()
  if (!s) return null
  if (BODY_PART_ALIASES_TO_REGION[s]) return BODY_PART_ALIASES_TO_REGION[s]
  for (const region of CLINICAL_BODY_REGIONS) {
    if (region.id === s || region.label.toLowerCase() === s || region.short.toLowerCase() === s) {
      return region.id
    }
    if (region.keywords.some((kw) => s.includes(kw))) {
      return region.id
    }
  }
  return null
}

function getValidFacts(facts, documents) {
  const scoped = documents
    ? filterFactsFromProcessedDocuments(facts, documents)
    : Array.isArray(facts)
      ? facts
      : []
  return scoped.filter((f) => f && f.verification_status !== 'rejected')
}

function buildDocDateMap(documents) {
  const map = new Map()
  for (const doc of Array.isArray(documents) ? documents : []) {
    if (doc?.id) {
      map.set(doc.id, resolveDocumentIsoDate(doc))
    }
  }
  return map
}

function compareIsoDesc(a, b) {
  if (!a && !b) return 0
  if (!a) return 1
  if (!b) return -1
  return b.localeCompare(a)
}

/**
 * Compute year dropdown options from the patient's earliest disease/report year up to currentYear.
 * Includes "All Years" first, followed by every year from currentYear down to earliestYear.
 */
export function buildYearOptions({
  documents = [],
  facts = [],
  currentYear = new Date().getFullYear(),
} = {}) {
  const safeDocs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const validFacts = getValidFacts(facts, documents)
  const docDateById = buildDocDateMap(safeDocs)

  const docCountByYear = new Map()
  const factCountByYear = new Map()
  const docIdsByYear = new Map()

  let earliestYear = null
  const registerYear = (yr) => {
    if (!yr) return
    if (earliestYear === null || yr < earliestYear) {
      earliestYear = yr
    }
  }

  for (const doc of safeDocs) {
    const yr = extractValidYear(resolveDocumentIsoDate(doc))
    if (yr) {
      registerYear(yr)
      if (!docIdsByYear.has(yr)) docIdsByYear.set(yr, new Set())
      docIdsByYear.get(yr).add(doc.id || doc.filename)
    }
  }

  for (const fact of validFacts) {
    const yr = extractValidYear(resolveFactIsoDate(fact, docDateById))
    if (yr) {
      registerYear(yr)
      factCountByYear.set(yr, (factCountByYear.get(yr) || 0) + 1)
      if (fact.document_id) {
        if (!docIdsByYear.has(yr)) docIdsByYear.set(yr, new Set())
        docIdsByYear.get(yr).add(fact.document_id)
      }
    }
  }

  for (const [yr, idSet] of docIdsByYear.entries()) {
    docCountByYear.set(yr, idSet.size)
  }

  const allLabel =
    safeDocs.length > 0
      ? `All Years (${safeDocs.length} prescription${safeDocs.length === 1 ? '' : 's'})`
      : 'All Years'

  const options = [
    {
      value: 'all',
      year: null,
      documentCount: safeDocs.length,
      factCount: validFacts.length,
      label: allLabel,
    },
  ]

  if (earliestYear === null) {
    return options
  }

  const yearsWithRecords = new Set([...docCountByYear.keys(), ...factCountByYear.keys()])
  const orderedYears = [...yearsWithRecords].sort((a, b) => b - a)
  for (const yr of orderedYears) {
    const dCount = docCountByYear.get(yr) || 0
    const fCount = factCountByYear.get(yr) || 0
    const countSuffix =
      dCount > 0
        ? ` (${dCount} prescription${dCount === 1 ? '' : 's'})`
        : fCount > 0
          ? ` (${fCount} record${fCount === 1 ? '' : 's'})`
          : ''
    options.push({
      value: String(yr),
      year: yr,
      documentCount: dCount,
      factCount: fCount,
      label: `${yr}${countSuffix}`,
    })
  }

  return options
}

/**
 * Filter documents and verified facts to a selected year ('all' or 'YYYY').
 */
export function filterHistoryByYear({
  documents = [],
  facts = [],
  selectedYear = 'all',
} = {}) {
  const safeDocs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const validFacts = getValidFacts(facts, documents)
  const docDateById = buildDocDateMap(safeDocs)

  if (!selectedYear || selectedYear === 'all') {
    const sortedDocs = [...safeDocs].sort((a, b) =>
      compareIsoDesc(resolveDocumentIsoDate(a), resolveDocumentIsoDate(b))
    )
    const sortedFacts = [...validFacts].sort((a, b) =>
      compareIsoDesc(resolveFactIsoDate(a, docDateById), resolveFactIsoDate(b, docDateById))
    )
    return { yearDocuments: sortedDocs, yearFacts: sortedFacts }
  }

  const targetYr = Number(selectedYear)
  const yearFacts = validFacts
    .filter((f) => extractValidYear(resolveFactIsoDate(f, docDateById)) === targetYr)
    .sort((a, b) =>
      compareIsoDesc(resolveFactIsoDate(a, docDateById), resolveFactIsoDate(b, docDateById))
    )

  const docIdsFromFacts = new Set(yearFacts.map((f) => f.document_id).filter(Boolean))

  const yearDocuments = safeDocs
    .filter((doc) => {
      const docYr = extractValidYear(resolveDocumentIsoDate(doc))
      return docYr === targetYr || (doc.id && docIdsFromFacts.has(doc.id))
    })
    .sort((a, b) => compareIsoDesc(resolveDocumentIsoDate(a), resolveDocumentIsoDate(b)))

  return { yearDocuments, yearFacts }
}

/**
 * Build the 3D highlight payload for a clicked prescription/report card.
 * Uses strictly the facts belonging to that document plus real document metadata
 * (affected_body_parts, diseases, document_summary).
 */
export function buildPrescriptionHighlightTarget({ doc, facts = [] } = {}) {
  if (!doc) return null
  if (!documentAllowsClinicalFacts(doc)) return null
  const validFacts = getValidFacts(facts, [doc])
  const docFacts = validFacts.filter((f) => f.document_id && f.document_id === doc.id)

  const highlightFacts = [...docFacts]
  const rawBodyParts = Array.isArray(doc.affected_body_parts)
    ? doc.affected_body_parts.filter((x) => typeof x === 'string' && x.trim())
    : []
  const rawDiseases = Array.isArray(doc.diseases)
    ? doc.diseases.filter((x) => typeof x === 'string' && x.trim())
    : []
  const summaryText = typeof doc.document_summary === 'string' ? doc.document_summary.trim() : ''

  // Add lightweight metadata-backed finding entries if the document carries real
  // affected_body_parts / diseases / summary so 3D matching respects them too.
  if (rawDiseases.length > 0 || summaryText || rawBodyParts.length > 0) {
    const existingNames = new Set(
      docFacts.map((f) => String(f.name || f.normalized_name || '').toLowerCase())
    )
    for (const disease of rawDiseases) {
      if (!existingNames.has(disease.toLowerCase())) {
        highlightFacts.push({
          id: `doc-disease-${doc.id}-${disease}`,
          document_id: doc.id,
          category: 'diagnosis',
          name: disease,
          source_text: summaryText,
          affected_body_parts: rawBodyParts,
          event_date: resolveDocumentIsoDate(doc),
        })
      }
    }
    if (highlightFacts.length === 0 && (summaryText || rawBodyParts.length > 0)) {
      highlightFacts.push({
        id: `doc-meta-${doc.id}`,
        document_id: doc.id,
        category: 'condition',
        name: summaryText || rawBodyParts.join(', '),
        source_text: summaryText,
        affected_body_parts: rawBodyParts,
        event_date: resolveDocumentIsoDate(doc),
      })
    }
  }

  const regionIdSet = new Set()
  for (const region of CLINICAL_BODY_REGIONS) {
    if (matchFactsToRegionStrict(highlightFacts, region.keywords).length > 0) {
      regionIdSet.add(region.id)
    }
  }
  for (const bp of rawBodyParts) {
    const rid = mapRawBodyPartToRegionId(bp)
    if (rid) regionIdSet.add(rid)
  }

  const regionIds = [...regionIdSet]

  // Determine the best 3D layer so the highlighted structure is immediately visible
  let recommendedLayer = 'all'
  if (regionIds.length === 1) {
    recommendedLayer = recommendedLayerForRegion(regionIds[0])
  } else if (regionIds.length > 1) {
    const layers = new Set(regionIds.map((id) => recommendedLayerForRegion(id)))
    recommendedLayer = layers.size === 1 ? [...layers][0] : recommendedLayerForRegion(regionIds[0])
  }

  const pillSet = new Set()
  for (const rid of regionIds) {
    const meta = REGION_BY_ID.get(rid)
    if (meta) pillSet.add(meta.short)
  }
  if (pillSet.size === 0) {
    for (const bp of rawBodyParts) {
      const formatted = formatBodyPartPill(bp)
      if (formatted) pillSet.add(formatted)
    }
  }

  const hasMappedBodyPart = regionIds.length > 0 || rawBodyParts.length > 0

  return {
    documentId: doc.id,
    label: humanDocumentTitle(doc),
    facts: highlightFacts,
    regionIds,
    bodyPartLabels: [...pillSet],
    recommendedLayer,
    hasMappedBodyPart,
  }
}

/**
 * Extract affected body systems and their real clinical findings for the selected year.
 */
export function extractAffectedBodyParts({ facts = [], documents = [] } = {}) {
  const validFacts = getValidFacts(facts, documents)
  const safeDocs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const docDateById = buildDocDateMap(safeDocs)

  const groups = []

  for (const region of CLINICAL_BODY_REGIONS) {
    const matched = matchFactsToRegionStrict(validFacts, region.keywords)
    const docMatches = safeDocs.filter((doc) => {
      const bps = Array.isArray(doc.affected_body_parts) ? doc.affected_body_parts : []
      return bps.some((bp) => mapRawBodyPartToRegionId(bp) === region.id)
    })

    if (matched.length === 0 && docMatches.length === 0) continue

    const seenFindingKeys = new Set()
    const findings = []
    let topStatus = 'none'

    const sortedMatched = [...matched].sort((a, b) => {
      const sa = STATUS_PRIORITY[classifyFactContext(a)] || 0
      const sb = STATUS_PRIORITY[classifyFactContext(b)] || 0
      if (sb !== sa) return sb - sa
      return compareIsoDesc(resolveFactIsoDate(a, docDateById), resolveFactIsoDate(b, docDateById))
    })

    for (const fact of sortedMatched) {
      const name = String(fact.name || fact.normalized_name || '').trim()
      if (!name) continue
      const status = classifyFactContext(fact)
      if (STATUS_PRIORITY[status] > STATUS_PRIORITY[topStatus]) {
        topStatus = status
      }
      const key = `${name.toLowerCase()}::${status}`
      if (seenFindingKeys.has(key)) continue
      seenFindingKeys.add(key)

      findings.push({
        id: fact.id || `${region.id}-${findings.length}`,
        name,
        status,
        kind: classifyFindingKind(fact),
        value: fact.value || fact.dosage || '',
        unit: fact.unit || '',
        date: resolveFactIsoDate(fact, docDateById),
        documentId: fact.document_id || null,
        pageNumber: fact.source_page || fact.page_number || 1,
        bbox: fact.bbox || null,
        sourceText: fact.source_text || fact.raw_text || '',
        fact,
      })
    }

    // If only document metadata mapped this region (no extracted facts yet), add a clean summary entry
    if (findings.length === 0 && docMatches.length > 0) {
      topStatus = 'documented'
      for (const doc of docMatches) {
        const label =
          (Array.isArray(doc.diseases) && doc.diseases[0]) ||
          (doc.document_summary ? doc.document_summary.slice(0, 80) : humanDocumentTitle(doc))
        const key = label.toLowerCase()
        if (seenFindingKeys.has(key)) continue
        seenFindingKeys.add(key)
        findings.push({
          id: `doc-${doc.id}-${region.id}`,
          name: label,
          status: 'documented',
          kind: classifyFindingKind({ name: label, category: 'condition' }),
          value: '',
          unit: '',
          date: resolveDocumentIsoDate(doc),
          documentId: doc.id,
          pageNumber: 1,
          bbox: null,
          sourceText: doc.document_summary || '',
          fact: {
            id: `doc-${doc.id}-${region.id}`,
            document_id: doc.id,
            category: 'condition',
            name: label,
            source_text: doc.document_summary || '',
            affected_body_parts: doc.affected_body_parts || [region.id],
          },
        })
      }
    }

    groups.push({
      regionId: region.id,
      label: region.label,
      short: region.short,
      status: topStatus,
      recommendedLayer: recommendedLayerForRegion(region.id),
      findings,
      count: findings.length,
    })
  }

  groups.sort((a, b) => {
    const sp = (STATUS_PRIORITY[b.status] || 0) - (STATUS_PRIORITY[a.status] || 0)
    if (sp !== 0) return sp
    return b.count - a.count
  })

  return groups
}

/**
 * Extract real medications / tablets used during the selected year.
 */
export function extractTabletsUsed({ facts = [], documents = [] } = {}) {
  const validFacts = getValidFacts(facts, documents)
  const safeDocs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const docDateById = buildDocDateMap(safeDocs)
  const docById = new Map(safeDocs.filter((d) => d?.id).map((d) => [d.id, d]))

  const meds = validFacts.filter((f) => {
    const cat = String(f.category || f.fact_type || '').toLowerCase()
    return cat === 'medication' || cat === 'medicine' || cat === 'drug' || cat === 'prescription'
  })

  const sorted = [...meds].sort((a, b) =>
    compareIsoDesc(resolveFactIsoDate(a, docDateById), resolveFactIsoDate(b, docDateById))
  )

  const seen = new Set()
  const out = []

  for (const fact of sorted) {
    const name = String(fact.name || fact.normalized_name || '').trim()
    if (!name) continue
    const dosage = String(fact.dosage || fact.value || '').trim()
    const unit = String(fact.unit || '').trim()
    const date = resolveFactIsoDate(fact, docDateById)
    const dedupeKey = `${(fact.normalized_name || name).toLowerCase()}::${dosage.toLowerCase()}::${date || ''}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    const doc = fact.document_id ? docById.get(fact.document_id) : null
    out.push({
      id: fact.id || `med-${out.length}`,
      name,
      dosage,
      unit,
      frequency: String(fact.frequency || '').trim(),
      date,
      documentId: fact.document_id || null,
      documentTitle: doc ? humanDocumentTitle(doc) : null,
      sourceLabel: doc
        ? formatRecordSourceLabel({
            hospitalName: doc.hospital_name || doc.clinic_name || '',
            date: date || resolveDocumentIsoDate(doc) || '',
            filename: doc.filename || '',
          })
        : date
          ? formatShortDate(date)
          : 'Source report',
      pageNumber: fact.source_page || fact.page_number || 1,
      bbox: fact.bbox || null,
      sourceText: fact.source_text || fact.raw_text || '',
      fact,
    })
  }

  return out
}

const DOCTOR_STOP_WORDS = new Set([
  'report',
  'prescription',
  'notes',
  'note',
  'visit',
  'clinic',
  'hospital',
  'medical',
  'center',
  'centre',
  'diagnostics',
  'department',
  'dept',
  'consultation',
  'consult',
  'summary',
  'patient',
  'date',
  'signed',
  'signature',
  'on',
  'at',
  'for',
  'with',
  'and',
  'the',
  'md',
  'mbbs',
  'ms',
  'dm',
  'dnb',
  'frcs',
  'phd',
  'diagnosis',
  'diagnoses',
  'history',
  'complaint',
  'complaints',
  'examination',
  'findings',
  'finding',
  'advice',
  'advised',
  'impression',
  'assessment',
  'plan',
  'hand',
  'follow',
  'followup',
  'review',
])

const FACILITY_HINT_RE =
  /\b(hospital|clinic|medical\s+cent(?:er|re)|health\s*care|diagnostics?|institute|nursing\s+home|polyclinic|infirmary|care\s+center|heart\s+center|ortho(?:paedic|pedic)?\s+center)\b/i

function cleanDoctorName(raw) {
  if (!raw) return null
  let s = String(raw)
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!s) return null
  // Ensure Dr. prefix if already present or strip duplicate prefix
  const withoutPrefix = s.replace(/^dr\.?\s+/i, '').trim()
  // Stop at sentence punctuation so "Karthik Murthy. Diagnosis" stays "Karthik Murthy".
  const sentenceHead = withoutPrefix.split(/(?<=[A-Za-z]{2,})[.!?](?:\s+|$)/)[0].trim()
  const tokens = sentenceHead.split(/\s+/)
  const kept = []
  for (const tok of tokens) {
    const endsSentence = /[A-Za-z]{2,}[.!?]$/.test(tok)
    const cleanTok = tok.replace(/[.,:;()!?]+$/g, '')
    if (!cleanTok) break
    if (/^[0-9]/.test(cleanTok)) break
    if (DOCTOR_STOP_WORDS.has(cleanTok.toLowerCase())) break
    if (!/^[A-Za-z][A-Za-z.'-]*$/.test(cleanTok)) break
    kept.push(cleanTok.replace(/\.$/, ''))
    if (endsSentence) break
    if (kept.length >= 4) break
  }
  if (kept.length === 0) return null
  const nameBody = kept.join(' ').replace(/\.$/, '')
  if (nameBody.length < 2) return null
  return `Dr. ${nameBody}`
}

function extractDoctorMatchesFromText(text) {
  if (!text || typeof text !== 'string') return []
  const matches = []
  // Allow initials such as "S." / "K." but do not let a sentence-ending period
  // carry the next capitalized word into the doctor name.
  const re =
    /\bDr\.?\s+((?:[A-Z]\.\s*)*[A-Z][A-Za-z'-]+(?:\s+(?:[A-Z]\.|[A-Z][A-Za-z'-]+)){0,3})(?=\s|[.,;:!?)]|$)/g
  let m
  while ((m = re.exec(text)) !== null) {
    const cleaned = cleanDoctorName(m[1])
    if (cleaned) matches.push(cleaned)
  }
  return matches
}

function extractFacilityFromFilename(filename) {
  if (!filename || typeof filename !== 'string') return null
  const base = filename
    .replace(/\.(pdf|png|jpe?g|webp|tiff?|heic)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!FACILITY_HINT_RE.test(base)) return null
  // Extract phrase up to and including the facility keyword (e.g. "Deccan Care Hospital")
  const m = base.match(
    /([A-Za-z][A-Za-z&'\s]{1,42}?\b(?:Hospital|Clinic|Medical\s+Cent(?:er|re)|Health\s*Care|Diagnostics?|Institute|Nursing\s+Home|Polyclinic|Infirmary))/i
  )
  if (!m) return null
  const cleaned = m[1]
    .replace(/^\s*(?:prescription|report|visit|scan|lab|rx|discharge|summary)\s+/i, '')
    .trim()
  return cleaned.length >= 4 ? cleaned : null
}

/**
 * Extract real consulted doctors and hospitals/clinics from documents and facts.
 * Strictly NEVER fabricates doctor names.
 */
export function extractConsultedDoctors({ facts = [], documents = [] } = {}) {
  const validFacts = getValidFacts(facts, documents)
  const safeDocs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const docDateById = buildDocDateMap(safeDocs)
  const docById = new Map(safeDocs.filter((d) => d?.id).map((d) => [d.id, d]))

  const entries = new Map()

  const upsert = ({ doctorName, facilityName, specialty, date, documentId, documentTitle, pageNumber }) => {
    const cleanDoc = doctorName ? cleanDoctorName(doctorName) : null
    const cleanFac = facilityName ? String(facilityName).trim() : null
    if (!cleanDoc && !cleanFac) return

    const key = cleanDoc
      ? `doc:${cleanDoc.toLowerCase()}`
      : `fac:${cleanFac.toLowerCase()}`

    const existing = entries.get(key)
    if (!existing) {
      entries.set(key, {
        key,
        doctorName: cleanDoc,
        facilityName: cleanFac,
        specialty: specialty ? String(specialty).trim() : null,
        date: date || null,
        documentId: documentId || null,
        documentTitle: documentTitle || null,
        pageNumber: pageNumber || 1,
      })
    } else {
      if (!existing.facilityName && cleanFac) existing.facilityName = cleanFac
      if (!existing.specialty && specialty) existing.specialty = String(specialty).trim()
      if (date && (!existing.date || date > existing.date)) {
        existing.date = date
        if (documentId) existing.documentId = documentId
        if (documentTitle) existing.documentTitle = documentTitle
      }
    }
  }

  // 1. Inspect documents
  for (const doc of safeDocs) {
    if (!documentAllowsClinicalFacts(doc)) continue
    const docDate = resolveDocumentIsoDate(doc)
    const docTitle = humanDocumentTitle(doc)
    const directDoctor =
      doc.doctor_name || doc.clinician_name || doc.physician_name || doc.provider_name || null
    const directFacility =
      doc.hospital_name ||
      doc.clinic_name ||
      doc.facility_name ||
      extractFacilityFromFilename(doc.filename) ||
      null

    const textDoctors = [
      ...extractDoctorMatchesFromText(doc.document_summary),
      ...extractDoctorMatchesFromText(doc.filename ? doc.filename.replace(/[_-]+/g, ' ') : ''),
    ]

    const doctorsFound = directDoctor ? [directDoctor, ...textDoctors] : textDoctors

    if (doctorsFound.length > 0) {
      for (const dName of doctorsFound) {
        upsert({
          doctorName: dName,
          facilityName: directFacility,
          specialty: doc.specialty || null,
          date: docDate,
          documentId: doc.id,
          documentTitle: docTitle,
          pageNumber: 1,
        })
      }
    } else if (directFacility) {
      upsert({
        doctorName: null,
        facilityName: directFacility,
        specialty: doc.specialty || null,
        date: docDate,
        documentId: doc.id,
        documentTitle: docTitle,
        pageNumber: 1,
      })
    }
  }

  // 2. Inspect facts (source_text, raw_text, consultation/hospital_visit facts)
  for (const fact of validFacts) {
    const factDate = resolveFactIsoDate(fact, docDateById)
    const doc = fact.document_id ? docById.get(fact.document_id) : null
    const docTitle = doc ? humanDocumentTitle(doc) : null
    const directDoctor = fact.doctor_name || fact.clinician_name || fact.physician_name || null
    const factFacility =
      fact.hospital_name || fact.clinic_name || (doc && (doc.hospital_name || doc.clinic_name)) || null

    const textDoctors = [
      ...extractDoctorMatchesFromText(fact.source_text),
      ...extractDoctorMatchesFromText(fact.raw_text),
      ...extractDoctorMatchesFromText(fact.name),
    ]

    const doctorsFound = directDoctor ? [directDoctor, ...textDoctors] : textDoctors
    if (doctorsFound.length > 0) {
      for (const dName of doctorsFound) {
        upsert({
          doctorName: dName,
          facilityName: factFacility,
          specialty: fact.specialty || null,
          date: factDate,
          documentId: fact.document_id || null,
          documentTitle: docTitle,
          pageNumber: fact.source_page || fact.page_number || 1,
        })
      }
    } else if (
      factFacility &&
      ['hospital_visit', 'visit', 'consultation', 'procedure'].includes(
        String(fact.category || fact.fact_type || '').toLowerCase()
      )
    ) {
      upsert({
        doctorName: null,
        facilityName: factFacility,
        specialty: fact.specialty || null,
        date: factDate,
        documentId: fact.document_id || null,
        documentTitle: docTitle,
        pageNumber: fact.source_page || fact.page_number || 1,
      })
    }
  }

  const collected = [...entries.values()]
  const namedFacilities = new Set(
    collected
      .filter((entry) => entry.doctorName && entry.facilityName)
      .map((entry) => entry.facilityName.toLowerCase())
  )
  const deduped = collected.filter((entry) => {
    if (entry.doctorName || !entry.facilityName) return true
    return !namedFacilities.has(entry.facilityName.toLowerCase())
  })

  // Sort: named doctors first, then newest date first
  return deduped.sort((a, b) => {
    const aHasDoc = a.doctorName ? 1 : 0
    const bHasDoc = b.doctorName ? 1 : 0
    if (bHasDoc !== aHasDoc) return bHasDoc - aHasDoc
    return compareIsoDesc(a.date, b.date)
  })
}

/**
 * Convenience aggregator returning all year-scoped data for the redesigned view.
 */
export function buildYearHistorySummary({
  documents = [],
  facts = [],
  selectedYear = 'all',
  currentYear = new Date().getFullYear(),
} = {}) {
  const yearOptions = buildYearOptions({ documents, facts, currentYear })
  const { yearDocuments, yearFacts } = filterHistoryByYear({
    documents,
    facts,
    selectedYear,
  })

  const prescriptions = yearDocuments.map((doc) => {
    const highlightTarget = buildPrescriptionHighlightTarget({ doc, facts: yearFacts.length ? yearFacts : facts })
    const docDate = resolveDocumentIsoDate(doc)
    const docDoctors = extractConsultedDoctors({ documents: [doc], facts: highlightTarget?.facts || [] })
    const primaryDoctor = docDoctors.find((d) => d.doctorName)?.doctorName || null
    const primaryFacility = doc.hospital_name || docDoctors.find((d) => d.facilityName)?.facilityName || null

    return {
      doc,
      id: doc.id,
      title: humanDocumentTitle(doc),
      filename: doc.filename || '',
      date: docDate,
      doctorName: primaryDoctor,
      facilityName: primaryFacility,
      summary: typeof doc.document_summary === 'string' ? doc.document_summary.trim() : '',
      bodyPartLabels: highlightTarget?.bodyPartLabels || [],
      regionIds: highlightTarget?.regionIds || [],
      hasMappedBodyPart: Boolean(highlightTarget?.hasMappedBodyPart),
      highlightTarget,
    }
  })

  return {
    yearOptions,
    yearDocuments,
    yearFacts,
    prescriptions,
    affectedBodyParts: extractAffectedBodyParts({ facts: yearFacts, documents: yearDocuments }),
    tabletsUsed: extractTabletsUsed({ facts: yearFacts, documents: yearDocuments }),
    consultedDoctors: extractConsultedDoctors({ facts: yearFacts, documents: yearDocuments }),
  }
}
