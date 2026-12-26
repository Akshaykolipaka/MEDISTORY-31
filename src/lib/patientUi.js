// Patient-facing copy and list helpers. Keep labels human-readable and
// independent of raw filenames, internal tags, or debug metrics.

import { formatShortDate, normalizeIsoDate } from './timelineAnatomy.js'

const SCREENSHOT_FILENAME_RE = /^(screenshot|img[_-]?|image[_-]?|scan[_-]?|photo[_-]?|dsc[_-]?|pxl[_-]?)/i

export function cleanFilenameLabel(filename) {
  const raw = String(filename || '').trim()
  if (!raw) return ''
  return raw
    .replace(/\.(pdf|png|jpe?g|webp|tiff?|heic)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function isOpaqueFilename(filename) {
  const cleaned = cleanFilenameLabel(filename)
  if (!cleaned) return true
  return SCREENSHOT_FILENAME_RE.test(cleaned) || /^[\d\s.-]+$/.test(cleaned)
}

export function formatRecordSourceLabel({
  hospitalName = '',
  date = '',
  filename = '',
  title = '',
} = {}) {
  const hospital = String(hospitalName || '').trim()
  const iso = normalizeIsoDate(date)
  const dateLabel = iso ? formatShortDate(iso) : ''
  if (hospital && dateLabel) return `${hospital} · ${dateLabel}`
  if (hospital) return hospital
  if (dateLabel && isOpaqueFilename(filename || title)) return `Medical report · ${dateLabel}`
  if (dateLabel) {
    const readable = cleanFilenameLabel(title || filename)
    return readable ? `${readable} · ${dateLabel}` : `Medical report · ${dateLabel}`
  }
  const readable = cleanFilenameLabel(title || filename)
  if (readable && !isOpaqueFilename(filename || title)) return readable
  return 'Medical report'
}

export function formatDocumentTitle(doc = {}) {
  return formatRecordSourceLabel({
    hospitalName: doc.hospital_name || doc.clinic_name || doc.facility_name || '',
    date: doc.document_date || '',
    filename: doc.filename || '',
    title: doc.title || '',
  })
}

export function formatPageCount(count) {
  const n = Number(count)
  if (!Number.isFinite(n) || n < 0) return 'Pages unknown'
  return `${n} page${n === 1 ? '' : 's'}`
}

export function formatProcessingStatus(status) {
  const raw = String(status || '').trim().toLowerCase()
  if (!raw) return 'Pending'
  if (raw === 'done' || raw === 'processed') return 'Processed'
  if (raw === 'failed') return 'Failed'
  if (raw === 'processing' || raw === 'extracting') return 'Processing'
  if (raw === 'queued') return 'Queued'
  if (raw === 'uploading') return 'Uploading'
  if (raw === 'uploaded') return 'Uploaded'
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export function processedReportCount(docs = []) {
  return (Array.isArray(docs) ? docs : []).filter((d) => d?.processing_status === 'done').length
}

export function processedReportsLabel(docs = []) {
  const n = processedReportCount(docs)
  return `${n} processed report${n === 1 ? '' : 's'}`
}

const ATTENTION_TITLES = {
  partial_or_unknown_date: 'A record is missing a clear date',
  incomplete_medication_details: 'A medicine is missing dose or timing details',
  referenced_document_not_found: 'A mentioned report is not in your files',
  discharge_summary_not_found: 'A hospital stay is missing a discharge summary',
  allergy_confirmation_not_found: 'Allergy notes need a closer look',
  followup_record_not_found: 'A recommended follow-up has no later report',
  exact_duplicate_record: 'The same record appears more than once',
  dose_mismatch: 'Medicine doses differ across reports',
  allergy_conflict: 'Allergy notes disagree across reports',
}

export function friendlyAttentionTitle(item = {}) {
  const type = String(item.type || '').trim().toLowerCase()
  if (ATTENTION_TITLES[type]) return ATTENTION_TITLES[type]
  if (item.kind === 'Missing Follow-up') return 'Something may be missing from your records'
  if (item.kind === 'Interaction / Conflict') return 'Two records may not agree'
  const raw = String(item.type || item.kind || 'Needs a look')
    .replace(/_/g, ' ')
    .trim()
  if (!raw) return 'Needs a look'
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export function friendlyAttentionSeverity(severity) {
  const raw = String(severity || '').trim().toLowerCase()
  if (raw === 'high' || raw === 'critical') return 'Needs attention'
  if (raw === 'low') return 'For awareness'
  return 'Worth reviewing'
}

export function consentStripLabel({ activeCount = 0, pendingCount = 0 } = {}) {
  const active = Number(activeCount) || 0
  const pending = Number(pendingCount) || 0
  const doctorWord = active === 1 ? 'doctor' : 'doctors'
  if (pending > 0) {
    return `${active} active ${doctorWord} · ${pending} pending · Manage access`
  }
  return `${active} active ${doctorWord} · Manage access`
}

export function capSummaryList(items = [], limit = 4) {
  const list = Array.isArray(items) ? items.filter(Boolean) : []
  return {
    visible: list.slice(0, limit),
    hiddenCount: Math.max(0, list.length - limit),
    total: list.length,
  }
}

export function filterDocuments(docs = [], { query = '', year = 'all', hospital = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase()
  return (Array.isArray(docs) ? docs : []).filter((doc) => {
    if (!doc) return false
    const iso = normalizeIsoDate(doc.document_date)
    const docYear = iso ? iso.slice(0, 4) : ''
    if (year && year !== 'all' && docYear !== String(year)) return false
    const facility = String(doc.hospital_name || doc.clinic_name || doc.facility_name || '').trim()
    if (hospital && hospital !== 'all') {
      if (hospital === '__personal__') {
        if (facility) return false
      } else if (facility.toLowerCase() !== String(hospital).toLowerCase()) {
        return false
      }
    }
    if (!q) return true
    const hay = [
      formatDocumentTitle(doc),
      doc.filename,
      doc.hospital_name,
      doc.document_summary,
      doc.document_date,
      doc.processing_status,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return hay.includes(q)
  })
}

export function documentFilterOptions(docs = []) {
  const years = new Set()
  const hospitals = new Set()
  let hasPersonal = false
  for (const doc of Array.isArray(docs) ? docs : []) {
    const iso = normalizeIsoDate(doc?.document_date)
    if (iso) years.add(iso.slice(0, 4))
    const facility = String(doc?.hospital_name || doc?.clinic_name || doc?.facility_name || '').trim()
    if (facility) hospitals.add(facility)
    else hasPersonal = true
  }
  return {
    years: [...years].sort((a, b) => Number(b) - Number(a)),
    hospitals: [...hospitals].sort((a, b) => a.localeCompare(b)),
    hasPersonal,
  }
}

export function recordedVitalCards(cards = [], vitals = {}) {
  return (Array.isArray(cards) ? cards : []).filter((card) => Boolean(vitals?.[card.key]?.value))
}

export function missingVitalCards(cards = [], vitals = {}) {
  return (Array.isArray(cards) ? cards : []).filter((card) => !vitals?.[card.key]?.value)
}
