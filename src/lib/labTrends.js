const IMAGING_RE = /\b(mri|ct(?:\s*scan)?|x-?ray|ultrasound|imaging|radiograph|sonograph)\b/i

export function isImagingLabFact(lab) {
  const cat = String(lab?.category || '').toLowerCase()
  if (cat === 'imaging') return true
  const hay = `${lab?.name || ''} ${lab?.normalized_name || ''} ${lab?.category || ''}`
  return IMAGING_RE.test(hay)
}

function canonicalLabKey(lab) {
  const raw = `${lab.normalized_name || ''} ${lab.name || ''}`.toLowerCase()
  if (/(hba1c|a1c|glycated|glycosylated)/.test(raw)) return 'hba1c'
  if (/(serum creatinine|creatinine)/.test(raw)) return 'creatinine'
  if (/(fasting glucose|fasting blood|fbs)/.test(raw)) return 'fasting glucose'
  if (/\bldl\b/.test(raw)) return 'ldl'
  if (/\bhdl\b/.test(raw)) return 'hdl'
  if (/(egfr|gfr)/.test(raw)) return 'egfr'
  if (/\btsh\b/.test(raw)) return 'tsh'
  if (/\bsystolic\b/.test(raw) || raw === 'systolic_bp') return 'systolic_bp'
  if (/\bdiastolic\b/.test(raw) || raw === 'diastolic_bp') return 'diastolic_bp'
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
    systolic_bp: 'Systolic BP',
    diastolic_bp: 'Diastolic BP',
  }
  return labels[key] || fallback || key
}

function expandLabFacts(lab) {
  if (!lab || isImagingLabFact(lab)) return []
  const name = `${lab.normalized_name || ''} ${lab.name || ''}`.toLowerCase()
  const slash = String(lab.value || '').match(/(\d{2,3})\s*\/\s*(\d{2,3})/)
  if (slash && /\b(blood\s*pressure|bp)\b/.test(name)) {
    return [
      {
        ...lab,
        name: 'Systolic BP',
        normalized_name: 'systolic_bp',
        value: slash[1],
        numeric_value: Number(slash[1]),
        unit: lab.unit || 'mmHg',
      },
      {
        ...lab,
        name: 'Diastolic BP',
        normalized_name: 'diastolic_bp',
        value: slash[2],
        numeric_value: Number(slash[2]),
        unit: lab.unit || 'mmHg',
      },
    ]
  }
  return [lab]
}

function numericValue(lab) {
  if (typeof lab.numeric_value === 'number' && !Number.isNaN(lab.numeric_value)) return lab.numeric_value
  const parsed = parseFloat(String(lab.value || '').replace(',', ''))
  return Number.isNaN(parsed) ? null : parsed
}

export function buildLabTrendSeries(labs = []) {
  const groups = new Map()
  for (const rawLab of labs) {
    for (const lab of expandLabFacts(rawLab)) {
      const value = numericValue(lab)
      if (!lab?.event_date || value === null) continue
      const key = canonicalLabKey(lab)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push({
        date: lab.event_date,
        value,
        unit: lab.unit || '',
        label: `${lab.value ?? value} ${lab.unit || ''}`.trim(),
        name: displayLabName(key, lab.name),
      })
    }
  }
  return [...groups.entries()]
    .map(([key, points]) => ({
      key,
      name: displayLabName(key, points[0]?.name),
      unit: points[0]?.unit || '',
      points: points.sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter((series) => series.points.length >= 2)
}
