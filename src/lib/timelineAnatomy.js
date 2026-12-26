// Pure helpers for two-way Timeline <-> 3D Body Time-Travel sync.
import { matchFactsToRegionStrict } from './anatomyModel3D.js'
import { isScrollingSelectionActive, matchesScrollingSelection } from './scrollingTimeline.js'

export const CLINICAL_BODY_REGIONS = [
  {
    id: 'heart',
    label: 'Heart & Vessels',
    short: 'Heart',
    keywords: [
      'card',
      'heart',
      'coronary',
      'angio',
      'hypertens',
      'bp',
      'blood pressure',
      'lisinopril',
      'atorva',
      'statin',
      'cad',
      'cholesterol',
      'lipid',
      'chest pain',
      'chest tightness',
      'chest',
      'palpitation',
      'arrhythmia',
      'angina',
      'vessel',
    ],
  },
  {
    id: 'neuro',
    label: 'Brain & Nerves',
    short: 'Nerves',
    keywords: [
      'brain',
      'neuro',
      'migraine',
      'headache',
      'nerve',
      'stroke',
      'seizure',
      'epilepsy',
      'eeg',
      'electroencephal',
      'dizziness',
      'vertigo',
      'numbness',
      'tingling',
      'concussion',
      'sciatica',
      'neuropathy',
      'neuralgia',
      'palsy',
      'trigeminal',
      'b12',
      'cobalamin',
      'penicillin',
      'allergy',
      'amoxicillin',
      'sulfa',
      'retinal',
      'ophthalm',
    ],
  },
  {
    id: 'endocrine',
    label: 'Thyroid & Endocrine',
    short: 'Endocrine',
    keywords: [
      'thyroid',
      'tsh',
      'levothyroxine',
      'endocrine',
      'hormon',
      'goiter',
      'pcos',
      'adrenal',
      'pituitary',
    ],
  },
  {
    id: 'metabolic',
    label: 'Liver & Metabolic',
    short: 'Metabolic',
    keywords: [
      'diabet',
      'hba1c',
      'a1c',
      'glucose',
      'metformin',
      'insulin',
      'liver',
      'hepatic',
      'metabolic',
      'pancrea',
      'sugar',
      'stomach',
      'gastric',
      'abdom',
      'acidity',
      'ulcer',
      'gerd',
      'reflux',
      'fatty liver',
      'jaundice',
      'fever',
      'digest',
    ],
  },
  {
    id: 'renal',
    label: 'Kidneys & Renal',
    short: 'Renal',
    keywords: [
      'kidney',
      'renal',
      'nephro',
      'creatinine',
      'egfr',
      'urea',
      'urine',
      'uti',
      'dialysis',
      'proteinuria',
    ],
  },
  {
    id: 'skeletal',
    label: 'Skeleton & Joints',
    short: 'Skeleton',
    keywords: [
      'bone',
      'skeleton',
      'skeletal',
      'vitamin d',
      'dexa',
      'osteo',
      'joint',
      'fracture',
      'calcium',
      'spine',
      'spinal',
      'back pain',
      'lower back',
      'neck pain',
      'knee',
      'shoulder',
      'hip',
      'ankle',
      'wrist',
      'arthritis',
      'sprain',
      'ligament',
      'ortho',
      'disc',
    ],
  },
  {
    id: 'lungs',
    label: 'Lungs & Airways',
    short: 'Lungs',
    keywords: [
      'lung',
      'asthma',
      'pulmonary',
      'copd',
      'bronch',
      'spo2',
      'respirat',
      'airway',
      'breathing',
      'breathless',
      'shortness of breath',
      'cough',
      'wheez',
      'pneumonia',
      'oxygen',
    ],
  },
]

export function normalizeIsoDate(raw) {
  if (!raw) return null
  const m = String(raw).trim().match(/^(\d{4}-\d{2}-\d{2})/)
  return m ? m[1] : null
}

export function extractYear(raw) {
  const iso = normalizeIsoDate(raw)
  if (iso) return iso.slice(0, 4)
  const m = String(raw || '').match(/\b((?:19|20)\d{2})\b/)
  return m ? m[1] : null
}

export function formatShortDate(isoDate) {
  const iso = normalizeIsoDate(isoDate)
  if (!iso) return 'Undated'
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function getRegionMeta(regionId) {
  return CLINICAL_BODY_REGIONS.find((r) => r.id === regionId) || null
}

export function getAffectedRegionsForFacts(facts = []) {
  const pool = Array.isArray(facts) ? facts : []
  const out = []
  for (const region of CLINICAL_BODY_REGIONS) {
    const matched = matchFactsToRegionStrict(pool, region.keywords)
    if (matched.length > 0) {
      out.push({
        ...region,
        count: matched.length,
        facts: matched,
      })
    }
  }
  return out
}

/**
 * Builds chronological Year buckets (and Visit Date sub-buckets) from real facts & documents.
 */
export function buildTimelinePeriods({ facts = [], documents = [] } = {}) {
  const safeFacts = Array.isArray(facts)
    ? facts.filter((f) => f && f.verification_status !== 'rejected')
    : []
  const safeDocs = Array.isArray(documents) ? documents : []
  const docDateById = new Map()
  for (const doc of safeDocs) {
    if (doc?.id) docDateById.set(doc.id, normalizeIsoDate(doc.document_date || doc.created_at))
  }

  const yearsMap = new Map()

  const ensureYear = (year) => {
    if (!yearsMap.has(year)) {
      yearsMap.set(year, {
        key: `year:${year}`,
        year,
        label: year,
        facts: [],
        documentIds: new Set(),
        datesMap: new Map(),
      })
    }
    return yearsMap.get(year)
  }

  const ensureDate = (yearBucket, isoDate) => {
    if (!isoDate) return null
    if (!yearBucket.datesMap.has(isoDate)) {
      yearBucket.datesMap.set(isoDate, {
        key: `date:${isoDate}`,
        date: isoDate,
        label: formatShortDate(isoDate),
        facts: [],
        documentIds: new Set(),
      })
    }
    return yearBucket.datesMap.get(isoDate)
  }

  for (const fact of safeFacts) {
    const iso = normalizeIsoDate(fact.event_date) || docDateById.get(fact.document_id) || null
    const year = extractYear(iso || fact.event_date)
    if (!year) continue
    const yb = ensureYear(year)
    yb.facts.push(fact)
    if (fact.document_id) yb.documentIds.add(fact.document_id)
    if (iso) {
      const db = ensureDate(yb, iso)
      db.facts.push(fact)
      if (fact.document_id) db.documentIds.add(fact.document_id)
    }
  }

  for (const doc of safeDocs) {
    const iso = normalizeIsoDate(doc.document_date || doc.created_at)
    const year = extractYear(iso)
    if (!year) continue
    const yb = ensureYear(year)
    if (doc.id) yb.documentIds.add(doc.id)
    if (iso) {
      const db = ensureDate(yb, iso)
      if (doc.id) db.documentIds.add(doc.id)
    }
  }

  const years = [...yearsMap.values()]
    .sort((a, b) => Number(b.year) - Number(a.year))
    .map((yb) => {
      const dates = [...yb.datesMap.values()]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((db) => ({
          key: db.key,
          date: db.date,
          label: db.label,
          factCount: db.facts.length,
          documentCount: db.documentIds.size,
          affectedRegions: getAffectedRegionsForFacts(db.facts).map((r) => r.id),
        }))
      return {
        key: yb.key,
        year: yb.year,
        label: yb.label,
        factCount: yb.facts.length,
        documentCount: yb.documentIds.size,
        affectedRegions: getAffectedRegionsForFacts(yb.facts).map((r) => r.id),
        dates,
      }
    })

  return { years }
}

/**
 * Filters facts and documents by an optional periodKey ('all' | 'year:YYYY' | 'date:YYYY-MM-DD')
 * or a scrolling timeline selection ({ year, month, day }),
 * and an optional body regionId ('heart' | 'neuro' | ... | null).
 */
export function filterByPeriodAndRegion({
  facts = [],
  documents = [],
  periodKey = 'all',
  regionId = null,
  selection = null,
} = {}) {
  const safeFacts = Array.isArray(facts)
    ? facts.filter((f) => f && f.verification_status !== 'rejected')
    : []
  const safeDocs = Array.isArray(documents) ? documents : []
  const docDateById = new Map()
  for (const doc of safeDocs) {
    if (doc?.id) docDateById.set(doc.id, normalizeIsoDate(doc.document_date || doc.created_at))
  }

  const useSelection = selection && isScrollingSelectionActive(selection)
  const matchesPeriod = (isoDate) => {
    if (selection) {
      if (!useSelection) return true
      return matchesScrollingSelection(isoDate, selection)
    }
    if (!periodKey || periodKey === 'all') return true
    if (periodKey.startsWith('year:')) {
      const targetYear = periodKey.slice(5)
      return extractYear(isoDate) === targetYear
    }
    if (periodKey.startsWith('date:')) {
      const targetDate = periodKey.slice(5)
      return normalizeIsoDate(isoDate) === targetDate
    }
    return true
  }

  let periodFacts = safeFacts.filter((f) => {
    const iso = normalizeIsoDate(f.event_date) || docDateById.get(f.document_id) || null
    return matchesPeriod(iso)
  })

  const regionMeta = regionId ? getRegionMeta(regionId) : null
  const filteredFacts = regionMeta
    ? matchFactsToRegionStrict(periodFacts, regionMeta.keywords)
    : periodFacts

  const factDocIds = new Set(filteredFacts.map((f) => f.document_id).filter(Boolean))

  const filteredDocuments = safeDocs.filter((doc) => {
    const docIso = normalizeIsoDate(doc.document_date || doc.created_at)
    if (regionMeta) {
      return factDocIds.has(doc.id)
    }
    return matchesPeriod(docIso) || factDocIds.has(doc.id)
  })

  return {
    periodFacts,
    filteredFacts,
    filteredDocuments,
    affectedRegions: getAffectedRegionsForFacts(periodFacts),
  }
}
