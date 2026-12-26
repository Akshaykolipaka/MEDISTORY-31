// Reliable client-side tracker for patients viewed/scanned by a doctor,
// merged with backend patient assignments so Doctor History is always accurate and chronological.

const STORAGE_PREFIX = 'medistory_doctor_views_v1_'

function storageKey(doctorId) {
  return `${STORAGE_PREFIX}${doctorId || 'default'}`
}

export function getDoctorPatientViews(doctorId) {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(storageKey(doctorId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function recordDoctorPatientView(doctorId, patient, source = 'chart') {
  if (!patient?.id || typeof window === 'undefined' || !window.localStorage) return []
  const nowIso = new Date().toISOString()
  const existing = getDoctorPatientViews(doctorId)
  const prev = existing.find((item) => item.id === patient.id)
  const nextEntry = {
    id: patient.id,
    full_name: patient.full_name || prev?.full_name || 'Patient',
    patient_code: patient.patient_code || prev?.patient_code || '',
    sex: patient.sex ?? prev?.sex ?? null,
    date_of_birth: patient.date_of_birth ?? prev?.date_of_birth ?? null,
    blood_group: patient.blood_group ?? prev?.blood_group ?? null,
    last_viewed_at: nowIso,
    view_count: (prev?.view_count || 0) + 1,
    source: source || prev?.source || 'chart',
  }
  const next = [nextEntry, ...existing.filter((item) => item.id !== patient.id)].slice(0, 100)
  try {
    window.localStorage.setItem(storageKey(doctorId), JSON.stringify(next))
  } catch {
    // Ignore storage quota errors
  }
  return next
}

export function mergeDoctorHistory(backendPatients = [], localViews = []) {
  const byId = new Map()

  for (const p of Array.isArray(backendPatients) ? backendPatients : []) {
    if (!p?.id) continue
    byId.set(p.id, {
      ...p,
      last_viewed_at: p.last_viewed_at || p.updated_at || p.created_at || null,
      view_count: p.view_count || 0,
      viewed_locally: false,
    })
  }

  for (const v of Array.isArray(localViews) ? localViews : []) {
    if (!v?.id) continue
    const existing = byId.get(v.id)
    if (existing) {
      byId.set(v.id, {
        ...existing,
        full_name: existing.full_name || v.full_name,
        patient_code: existing.patient_code || v.patient_code,
        sex: existing.sex ?? v.sex,
        date_of_birth: existing.date_of_birth ?? v.date_of_birth,
        blood_group: existing.blood_group ?? v.blood_group,
        last_viewed_at: v.last_viewed_at || existing.last_viewed_at,
        view_count: Math.max(existing.view_count || 0, v.view_count || 1),
        source: v.source || existing.source || 'chart',
        viewed_locally: true,
      })
    } else {
      byId.set(v.id, {
        ...v,
        viewed_locally: true,
      })
    }
  }

  return [...byId.values()].sort((a, b) => {
    const aTs = a.last_viewed_at ? Date.parse(a.last_viewed_at) : 0
    const bTs = b.last_viewed_at ? Date.parse(b.last_viewed_at) : 0
    return (Number.isFinite(bTs) ? bTs : 0) - (Number.isFinite(aTs) ? aTs : 0)
  })
}
