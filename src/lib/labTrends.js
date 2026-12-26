const IMAGING_RE =
  /\b(x-?rays?|mri|ct(?:\s*scan)?|ultrasound|sonograph(?:y|ic)?|radiograph|imaging|ecg|ekg|doppler)\b/i

const QUANT_VALUE_RE = /^-?\d+(?:\.\d+)?(?:\s*\/\s*-?\d+(?:\.\d+)?)?$/
const BP_PAIR_RE = /(\d{2,3})\s*\/\s*(\d{2,3})/

function canonicalLabKey(lab) {
  const raw = `${lab.normalized_name || ''} ${lab.name || ''}`.toLowerCase()
  if (/(hba1c|a1c|glycated|glycosylated)/.test(raw)) return 'hba1c'
  if (/(serum creatinine|creatinine)/.test(raw)) return 'creatinine'
  if (/(fasting glucose|fasting blood|fbs)/.test(raw)) return 'fasting glucose'
  if (/\bldl\b/.test(raw)) return 'ldl'
  if (/\bhdl\b/.test(raw)) return 'hdl'
  if (/(egfr|gfr)/.test(raw)) return 'egfr'
  if (/\btsh\b/.test(raw)) return 'tsh'
  if (/(blood\s*pressure|\bbp\b|systolic|diastolic)/.test(raw)) return 'blood pressure'
  return (lab.normalized_name || lab.name || 'lab').toLowerCase()
}

function displayLabName(key, fallback) {
  const labels = {
    hba1c: 'HbA1c',
    creatinine: 'Creatinine',
    'fasting glucose': 'Fasting Glucose',
    ldl: 'LDL',
    hdl: 'HDL',
    egfr: 'eGFR',
    tsh: 'TSH',
    'blood pressure': 'Blood Pressure',
  }
  return labels[key] || fallback || key
}

export function isImagingLabFact(lab) {
  return isImagingOrNonLabFinding(lab)
}

function isImagingOrNonLabFinding(lab) {
  const category = String(lab?.category || '').toLowerCase()
  if (['imaging', 'procedure', 'diagnosis', 'condition', 'medication', 'allergy', 'followup'].includes(category)) {
    return true
  }
  const hay = `${lab?.name || ''} ${lab?.normalized_name || ''} ${lab?.value || ''} ${lab?.source_text || ''}`
  return IMAGING_RE.test(hay)
}

function cleanedNumericText(lab) {
  return String(lab?.value ?? '')
    .replace(/,/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseBloodPressure(lab) {
  const raw = cleanedNumericText(lab)
  const pair = raw.match(BP_PAIR_RE)
  if (pair) {
    return { systolic: Number(pair[1]), diastolic: Number(pair[2]), label: `${pair[1]}/${pair[2]}` }
  }
  const name = `${lab?.normalized_name || ''} ${lab?.name || ''}`.toLowerCase()
  const numeric = Number.parseFloat(raw)
  if (!Number.isFinite(numeric)) return null
  if (/\bsystolic\b/.test(name)) return { systolic: numeric, diastolic: null, label: String(numeric) }
  if (/\bdiastolic\b/.test(name)) return { systolic: null, diastolic: numeric, label: String(numeric) }
  return null
}

function numericValue(lab) {
  const raw = cleanedNumericText(lab)
  if (QUANT_VALUE_RE.test(raw) && !raw.includes('/')) {
    const parsed = Number.parseFloat(raw)
    return Number.isFinite(parsed) ? parsed : null
  }
  if (typeof lab.numeric_value === 'number' && !Number.isNaN(lab.numeric_value) && QUANT_VALUE_RE.test(raw.split(/\s+/)[0] || '')) {
    return lab.numeric_value
  }
  const withUnit = raw.match(/^(-?\d+(?:\.\d+)?)\s*[A-Za-zµμ%°/]+$/)
  if (withUnit) return Number.parseFloat(withUnit[1])
  return null
}

function isQuantitativeLab(lab) {
  if (!lab || isImagingOrNonLabFinding(lab)) return false
  if (canonicalLabKey(lab) === 'blood pressure') return Boolean(parseBloodPressure(lab) || numericValue(lab) !== null)
  return numericValue(lab) !== null
}

export function buildLabTrendSeries(labs = []) {
  const groups = new Map()
  const bpByDate = new Map()

  for (const lab of labs) {
    if (!lab?.event_date || !isQuantitativeLab(lab)) continue
    const key = canonicalLabKey(lab)

    if (key === 'blood pressure') {
      const parsed = parseBloodPressure(lab)
      if (!parsed) continue
      const existing = bpByDate.get(lab.event_date) || {
        date: lab.event_date,
        systolic: null,
        diastolic: null,
        unit: lab.unit || 'mmHg',
        name: 'Blood Pressure',
      }
      if (parsed.systolic != null) existing.systolic = parsed.systolic
      if (parsed.diastolic != null) existing.diastolic = parsed.diastolic
      existing.unit = lab.unit || existing.unit || 'mmHg'
      bpByDate.set(lab.event_date, existing)
      continue
    }

    const value = numericValue(lab)
    if (value === null) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({
      date: lab.event_date,
      value,
      unit: lab.unit || '',
      label: `${lab.value ?? value} ${lab.unit || ''}`.trim(),
      name: displayLabName(key, lab.name),
    })
  }

  const bpPoints = [...bpByDate.values()]
    .filter((point) => point.systolic != null || point.diastolic != null)
    .map((point) => {
      const pair =
        point.systolic != null && point.diastolic != null
          ? `${point.systolic}/${point.diastolic}`
          : point.systolic != null
            ? `${point.systolic}`
            : `${point.diastolic}`
      return {
        ...point,
        value: point.systolic ?? point.diastolic,
        label: `${pair} ${point.unit || 'mmHg'}`.trim(),
      }
    })
    .sort((a, b) => a.date.localeCompare(b.date))

  const series = [...groups.entries()].map(([key, points]) => ({
    key,
    name: displayLabName(key, points[0]?.name),
    unit: points[0]?.unit || '',
    kind: 'numeric',
    points: points.sort((a, b) => a.date.localeCompare(b.date)),
  }))

  if (bpPoints.length >= 2) {
    series.unshift({
      key: 'blood pressure',
      name: 'Blood Pressure',
      unit: bpPoints[0]?.unit || 'mmHg',
      kind: 'blood_pressure',
      points: bpPoints,
    })
  }

  return series.filter((item) => item.points.length >= 2)
}
