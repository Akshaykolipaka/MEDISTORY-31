// Pure helper for extracting the latest real vital signs from verified medical facts.
// Never invents or defaults to fake clinical readings.

function parseDateValue(fact) {
  const raw = fact?.event_date || fact?.document_date || fact?.created_at || ''
  if (!raw) return 0
  const ts = Date.parse(String(raw))
  return Number.isFinite(ts) ? ts : 0
}

export function formatRecordedDate(rawDate) {
  if (!rawDate) return null
  const str = String(rawDate).trim()
  if (!str) return null
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})/)
  let dateObj
  if (m) {
    dateObj = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  } else {
    const parsed = Date.parse(str)
    if (!Number.isFinite(parsed)) return str
    dateObj = new Date(parsed)
  }
  if (Number.isNaN(dateObj.getTime())) return str
  return dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getFactSearchText(fact) {
  return `${fact?.name || ''} ${fact?.category || ''} ${fact?.raw_text || ''}`.toLowerCase()
}

function getNumericReading(fact) {
  const val = String(fact?.value ?? '').trim()
  if (val) {
    const m = val.match(/-?\d+(?:\.\d+)?/)
    if (m) return { raw: val, num: Number(m[0]) }
  }
  return null
}

function pickLatest(candidates) {
  if (!candidates.length) return null
  const sorted = [...candidates].sort((a, b) => {
    const dateDiff = b.sortTs - a.sortTs
    if (dateDiff !== 0) return dateDiff
    return (b.priority || 0) - (a.priority || 0)
  })
  return sorted[0]
}

function extractTemperature(facts) {
  const candidates = []
  for (const fact of facts) {
    const name = String(fact?.name || '').toLowerCase()
    const hay = getFactSearchText(fact)
    const isTemp =
      /\b(temp|temperature|body temp|oral temp|axillary temp|fever)\b/.test(name) ||
      (/\b(temperature|body temp)\b/.test(hay) && fact?.category === 'vital')
    if (!isTemp) continue

    const val = String(fact?.value ?? '').trim()
    const unit = String(fact?.unit ?? '').trim()
    let display = ''
    if (val) {
      const m = val.match(/(\d{2,3}(?:\.\d+)?)\s*(°?\s*[fc])?/i)
      if (m) {
        const num = Number(m[1])
        const explicitUnit = (m[2] || unit || '').replace(/\s+/g, '')
        const inferredUnit = explicitUnit
          ? explicitUnit.startsWith('°')
            ? explicitUnit.toUpperCase()
            : `°${explicitUnit.toUpperCase().replace(/[^FC]/g, '') || (num > 45 ? 'F' : 'C')}`
          : num > 45
            ? '°F'
            : '°C'
        display = `${m[1]} ${inferredUnit}`
      }
    }
    if (!display) continue
    candidates.push({
      value: display,
      date: fact?.event_date || fact?.document_date || null,
      formattedDate: formatRecordedDate(fact?.event_date || fact?.document_date),
      sourceName: fact?.name || 'Temperature',
      documentId: fact?.document_id || null,
      sortTs: parseDateValue(fact),
      priority: fact?.category === 'vital' ? 2 : 1,
    })
  }
  return pickLatest(candidates)
}

function extractWeight(facts) {
  const candidates = []
  for (const fact of facts) {
    const name = String(fact?.name || '').toLowerCase()
    if (/birth\s*weight|weight\s*(loss|gain)|molecular\s*weight/.test(name)) continue
    const isWeight = /\b(weight|body\s*weight|wt)\b/.test(name)
    if (!isWeight) continue

    const reading = getNumericReading(fact)
    if (!reading || reading.num <= 0 || reading.num > 500) continue
    const unit = String(fact?.unit ?? '').trim()
    const unitFromVal = reading.raw.match(/\b(kg|kgs|lb|lbs|pounds)\b/i)?.[1]
    const finalUnit = unit || unitFromVal || 'kg'
    candidates.push({
      value: `${reading.num} ${finalUnit}`,
      date: fact?.event_date || fact?.document_date || null,
      formattedDate: formatRecordedDate(fact?.event_date || fact?.document_date),
      sourceName: fact?.name || 'Weight',
      documentId: fact?.document_id || null,
      sortTs: parseDateValue(fact),
      priority: fact?.category === 'vital' ? 2 : 1,
    })
  }
  return pickLatest(candidates)
}

function extractBloodPressure(facts) {
  const candidates = []
  const systolicByDate = new Map()
  const diastolicByDate = new Map()

  for (const fact of facts) {
    const name = String(fact?.name || '').toLowerCase()
    const val = String(fact?.value ?? '').trim()
    const unit = String(fact?.unit ?? '').trim()
    const dateKey = fact?.event_date || fact?.document_date || 'unknown'

    if (/\b(blood\s*pressure|bp)\b/.test(name)) {
      const slash = val.match(/(\d{2,3})\s*\/\s*(\d{2,3})/)
      if (slash) {
        candidates.push({
          value: `${slash[1]}/${slash[2]} ${unit || 'mmHg'}`.trim(),
          date: fact?.event_date || fact?.document_date || null,
          formattedDate: formatRecordedDate(fact?.event_date || fact?.document_date),
          sourceName: fact?.name || 'Blood Pressure',
          documentId: fact?.document_id || null,
          sortTs: parseDateValue(fact),
          priority: 3,
        })
        continue
      }
    }

    if (/\bsystolic\b/.test(name)) {
      const r = getNumericReading(fact)
      if (r && r.num >= 50 && r.num <= 300) systolicByDate.set(dateKey, { fact, num: r.num })
    } else if (/\bdiastolic\b/.test(name)) {
      const r = getNumericReading(fact)
      if (r && r.num >= 30 && r.num <= 200) diastolicByDate.set(dateKey, { fact, num: r.num })
    }
  }

  for (const [dateKey, sys] of systolicByDate.entries()) {
    const dia = diastolicByDate.get(dateKey)
    if (dia) {
      candidates.push({
        value: `${sys.num}/${dia.num} mmHg`,
        date: sys.fact?.event_date || sys.fact?.document_date || null,
        formattedDate: formatRecordedDate(sys.fact?.event_date || sys.fact?.document_date),
        sourceName: 'Blood Pressure',
        documentId: sys.fact?.document_id || null,
        sortTs: parseDateValue(sys.fact),
        priority: 2,
      })
    }
  }

  return pickLatest(candidates)
}

function extractBloodSugar(facts) {
  const candidates = []
  for (const fact of facts) {
    const name = String(fact?.name || '').toLowerCase()
    const isGlucose = /\b(blood\s*sugar|blood\s*glucose|fasting\s*(blood\s*)?glucose|random\s*(blood\s*)?glucose|postprandial|fbs|rbs|ppbs|glucose|sugar)\b/.test(name)
    const isHba1c = /\b(hba1c|hb\s*a1c|a1c|glycated\s*hemoglobin)\b/.test(name)
    if (!isGlucose && !isHba1c) continue

    const reading = getNumericReading(fact)
    if (!reading || reading.num <= 0) continue

    const unit = String(fact?.unit ?? '').trim()
    const finalUnit = unit || (isHba1c ? '%' : 'mg/dL')
    const subtype = isHba1c
      ? 'HbA1c'
      : /fasting|\bfbs\b/.test(name)
        ? 'Fasting Glucose'
        : /postprandial|\bppbs\b/.test(name)
          ? 'Post-meal Glucose'
          : /random|\brbs\b/.test(name)
            ? 'Random Glucose'
            : 'Blood Sugar'

    candidates.push({
      value: `${reading.num} ${finalUnit}`.replace(/\s+%/, '%'),
      subtype,
      date: fact?.event_date || fact?.document_date || null,
      formattedDate: formatRecordedDate(fact?.event_date || fact?.document_date),
      sourceName: fact?.name || subtype,
      documentId: fact?.document_id || null,
      sortTs: parseDateValue(fact),
      priority: isGlucose ? 2 : 1,
    })
  }
  return pickLatest(candidates)
}

/**
 * Extracts the latest recorded Temperature, Weight, Blood Pressure, and Blood Sugar
 * strictly from real patient facts.
 */
export function extractLatestVitals(facts = []) {
  const pool = Array.isArray(facts)
    ? facts.filter((f) => f && f.verification_status !== 'rejected')
    : []

  return {
    temperature: extractTemperature(pool),
    weight: extractWeight(pool),
    bloodPressure: extractBloodPressure(pool),
    bloodSugar: extractBloodSugar(pool),
  }
}
