/**
 * Deduplicate Ask AI / chat citation pills so each source document appears once.
 * Backend verification still returns one row per verified fact; this is the
 * defensive UI collapse used in both patient and doctor portals.
 */

export function citationDocumentKey(citation) {
  if (!citation || typeof citation !== 'object') return ''
  const documentId = String(citation.document_id || '').trim().toLowerCase()
  if (documentId) return `doc:${documentId}`
  const label = String(citation.citation_label || '').trim().toLowerCase()
  if (label) return `label:${label}`
  const filename = String(citation.document_filename || '').trim().toLowerCase()
  if (filename) return `file:${filename}|p:${citation.source_page ?? ''}`
  const factId = String(citation.fact_id || '').trim()
  return factId ? `fact:${factId}` : ''
}

export function uniqueDocumentCitations(citations = []) {
  const unique = []
  const seen = new Set()
  for (const citation of Array.isArray(citations) ? citations : []) {
    const key = citationDocumentKey(citation)
    if (!key || seen.has(key)) continue
    seen.add(key)
    unique.push(citation)
  }
  return unique
}
