import { apiRequest } from './api'
import { alreadyProcessed } from './processStatus'

export { alreadyProcessed, shouldConfirmIdentity } from './processStatus'

const POLL_MS = 900
const POLL_TIMEOUT_MS = 120000

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Start analysis and wait until the stored report is done or failed.
 * Uses async processing so hosted request timeouts do not drop a live upload.
 */
export async function processDocumentAndWait({
  processPath,
  statusPath,
  confirmIdentity = false,
  force = false,
  existingDocument = null,
} = {}) {
  if (!force && alreadyProcessed(existingDocument)) {
    return {
      document: existingDocument,
      facts_count: existingDocument.facts_count || 0,
      skipped: true,
      summary_updated: true,
    }
  }

  const params = new URLSearchParams({
    async_mode: 'true',
    confirm_identity: confirmIdentity ? 'true' : 'false',
  })
  if (force) params.set('force', 'true')

  const started = await apiRequest(`${processPath}?${params.toString()}`, { method: 'POST' })
  if (started?.document) {
    return started
  }

  const deadline = Date.now() + POLL_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const status = await apiRequest(statusPath)
    const processingStatus = status?.document?.processing_status || status?.processing_status
    if (processingStatus === 'done' || processingStatus === 'failed') {
      return status
    }
  }
  throw new Error('Analysis is still running. Refresh this page in a few seconds to load the stored report.')
}
