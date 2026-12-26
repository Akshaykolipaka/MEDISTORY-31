/**
 * Clinical views should only use facts, summaries, and counts from processed reports.
 * Documents without a processing_status are treated as eligible so older fixtures still work.
 */

export function isProcessedDocument(doc) {
  if (!doc) return false
  if (!doc.processing_status) return true
  return String(doc.processing_status).toLowerCase() === 'done'
}

export function processedDocuments(documents = []) {
  return (Array.isArray(documents) ? documents : []).filter((doc) => isProcessedDocument(doc))
}

export function processedDocumentIdSet(documents = []) {
  return new Set(
    processedDocuments(documents)
      .map((doc) => doc?.id)
      .filter(Boolean)
  )
}

export function documentAllowsClinicalFacts(doc) {
  if (!doc) return true
  if (!doc.processing_status) return true
  return String(doc.processing_status).toLowerCase() === 'done'
}

export function filterFactsFromProcessedDocuments(facts = [], documents = []) {
  const docs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const byId = new Map(docs.filter((doc) => doc.id).map((doc) => [doc.id, doc]))
  return (Array.isArray(facts) ? facts : []).filter((fact) => {
    if (!fact) return false
    if (!fact.document_id) return true
    const doc = byId.get(fact.document_id)
    if (!doc) return docs.length === 0
    return documentAllowsClinicalFacts(doc)
  })
}

export function countProcessedReports(documents = []) {
  const docs = Array.isArray(documents) ? documents.filter(Boolean) : []
  const processedCount = docs.filter((doc) => String(doc.processing_status || '').toLowerCase() === 'done').length
  const totalCount = docs.length
  const failedCount = docs.filter((doc) => String(doc.processing_status || '').toLowerCase() === 'failed').length
  return { processedCount, totalCount, failedCount }
}

export function formatProcessedReportLabel(processedCount, totalCount) {
  const processed = Number(processedCount) || 0
  const total = Number(totalCount) || 0
  const processedLabel = `${processed} processed report${processed === 1 ? '' : 's'}`
  if (total > processed) {
    return `${processedLabel} of ${total}`
  }
  return processedLabel
}
