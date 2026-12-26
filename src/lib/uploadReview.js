export function uniqueLabels(values) {
  const seen = new Set()
  const out = []
  for (const raw of Array.isArray(values) ? values : []) {
    const label = String(raw || '').trim()
    if (!label) continue
    const key = label.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(label)
  }
  return out
}

export function factsForDocument(facts, documentId) {
  if (!documentId) return []
  return (Array.isArray(facts) ? facts : []).filter((fact) => fact?.document_id === documentId)
}

export function discrepanciesForDocument(discrepancies, documentId) {
  if (!documentId) return []
  return (Array.isArray(discrepancies) ? discrepancies : []).filter((item) => {
    const a = item?.fact_a?.document_id
    const b = item?.fact_b?.document_id
    return a === documentId || b === documentId
  })
}

export function documentReviewMeta(doc, facts = []) {
  const docFacts = factsForDocument(facts, doc?.id)
  const diseases = uniqueLabels([
    ...(Array.isArray(doc?.diseases) ? doc.diseases : []),
    ...docFacts.filter((fact) => fact?.category === 'diagnosis').map((fact) => fact.name),
  ])
  const bodyParts = uniqueLabels([
    ...(Array.isArray(doc?.affected_body_parts) ? doc.affected_body_parts : []),
    ...docFacts.flatMap((fact) => (Array.isArray(fact?.affected_body_parts) ? fact.affected_body_parts : [])),
  ])
  const unverifiedCount = docFacts.filter((fact) =>
    ['unverified', 'uncertain'].includes(String(fact?.verification_status || '').toLowerCase())
  ).length
  return {
    diseases,
    bodyParts,
    factCount: docFacts.length,
    unverifiedCount,
    summary: String(doc?.document_summary || '').trim(),
  }
}

export function consentStatusLabel(access) {
  if (!access) return 'Access granted'
  const status = String(access.status || '').toLowerCase()
  if (status === 'active') return 'Consent active'
  if (status === 'expired') return 'Consent expired'
  if (status === 'revoked') return 'Consent revoked'
  if (status === 'pending') return 'Consent pending'
  return status ? `Consent ${status}` : 'Access granted'
}
