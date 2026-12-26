function canonicalLabKey(lab) {
  const raw = `${lab.normalized_name || ''} ${lab.name || ''}`.toLowerCase()
  if (/(hba1c|a1c|glycated|glycosylated)/.test(raw)) return 'hba1c'
  if (/(serum creatinine|creatinine)/.test(raw)) return 'creatinine'
  if (/(fasting glucose|fasting blood|fbs)/.test(raw)) return 'fasting glucose'
  if (/\bldl\b/.test(raw)) return 'ldl'
  if (/\bhdl\b/.test(raw)) return 'hdl'
  if (/(egfr|gfr)/.test(raw)) return 'egfr'
  if (/\btsh\b/.test(raw)) return 'tsh'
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
  }
  return labels[key] || fallback || key
}

function numericValue(lab) {
  if (typeof lab.numeric_value === 'number' && !Number.isNaN(lab.numeric_value)) return lab.numeric_value
  const parsed = parseFloat(String(lab.value || '').replace(',', ''))
  return Number.isNaN(parsed) ? null : parsed
}

export function buildLabTrendSeries(labs = []) {
  const groups = new Map()
  for (const lab of labs) {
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
  return [...groups.entries()]
    .map(([key, points]) => ({
      key,
      name: displayLabName(key, points[0]?.name),
      unit: points[0]?.unit || '',
      points: points.sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter((series) => series.points.length >= 2)
}
