import { firebaseAuth } from './firebase'
import { supabase } from './supabase'
import { shouldStartBackendWarmup } from './backendWarmup'

const HOSTNAME = typeof window !== 'undefined' ? window.location.hostname : ''

const IS_LOCAL_HOST = HOSTNAME === 'localhost' || HOSTNAME === '127.0.0.1'

const IS_PRIVATE_LAN =
  /^192\.168\.\d+\.\d+$/.test(HOSTNAME) ||
  /^10\.\d+\.\d+\.\d+$/.test(HOSTNAME) ||
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(HOSTNAME)

const LOCAL_CANDIDATES = IS_PRIVATE_LAN
  ? [`http://${HOSTNAME}:8000`, 'http://127.0.0.1:8000', 'http://localhost:8000']
  : ['http://127.0.0.1:8000', 'http://localhost:8000']

const ENV_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

const IS_HOSTED = Boolean(HOSTNAME) && !IS_LOCAL_HOST && !IS_PRIVATE_LAN

let lastWarmAt = 0
let warmInFlight = false

export function warmBackend({ force = false } = {}) {
  if (IS_LOCAL_HOST || IS_PRIVATE_LAN || !ENV_BASE) return
  if (
    !shouldStartBackendWarmup({
      lastWarmAt,
      now: Date.now(),
      force,
      inFlight: warmInFlight,
    })
  ) {
    return
  }

  lastWarmAt = Date.now()
  warmInFlight = true
  const headers = ENV_BASE.includes('ngrok') ? { 'ngrok-skip-browser-warning': 'true' } : {}
  fetch(`${ENV_BASE}/health`, { method: 'GET', headers, mode: 'cors' })
    .catch(() => {})
    .finally(() => {
      warmInFlight = false
    })
}

let activeApiBase = IS_HOSTED ? ENV_BASE : LOCAL_CANDIDATES[0]

export class ApiError extends Error {
  constructor(status, code, message, details = null) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

function apiCandidates() {
  if (IS_HOSTED) {
    return ENV_BASE ? [ENV_BASE] : []
  }
  const candidates = [activeApiBase || LOCAL_CANDIDATES[0]]
  for (const fallback of LOCAL_CANDIDATES) {
    if (!candidates.includes(fallback)) candidates.push(fallback)
  }
  return candidates
}

async function resolveAccessToken(skipAuth, accessToken) {
  if (skipAuth) return null
  if (accessToken) return accessToken
  if (firebaseAuth.currentUser) {
    return firebaseAuth.currentUser.getIdToken()
  }
  const { data } = await supabase.auth.getSession()
  return data?.session?.access_token || null
}

export async function apiRequest(
  path,
  { method = 'GET', body, isFormData = false, skipAuth = false, accessToken = null, signal } = {}
) {
  const headers = {}
  const token = await resolveAccessToken(skipAuth, accessToken)
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  if (body && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  const candidates = apiCandidates()
  if (!candidates.length) {
    throw new ApiError(
      0,
      'API_BASE_MISSING',
      'VITE_API_BASE_URL is not set for this hosted build. Point it at the Render API and rebuild.'
    )
  }

  let response = null
  for (const base of candidates) {
    const attemptHeaders = { ...headers }
    if (base.includes('ngrok')) {
      attemptHeaders['ngrok-skip-browser-warning'] = 'true'
    }
    const maxAttempts = base.includes('onrender.com') ? 3 : 1
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await fetch(`${base}${path}`, {
          method,
          headers: attemptHeaders,
          body: body ? (isFormData ? body : JSON.stringify(body)) : undefined,
          signal,
        })
        const ct = res.headers.get('content-type') || ''
        const isProxyDown =
          IS_HOSTED &&
          !ct.includes('application/json') &&
          [502, 503, 504, 530].includes(res.status)
        if (isProxyDown) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, attempt * 3000))
            continue
          }
          break
        }
        response = res
        activeApiBase = base
        break
      } catch (err) {
        if (err?.name === 'AbortError') throw err
        response = null
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, attempt * 3000))
          continue
        }
      }
    }
    if (response) break
  }

  if (!response) {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      IS_LOCAL_HOST || IS_PRIVATE_LAN
        ? 'Unable to reach Medistory backend on port 8000. Start the FastAPI server locally.'
        : 'Unable to reach Medistory backend. If running on Render free tier, wait ~30 seconds for wake-up and try again.'
    )
  }

  const contentType = response.headers.get('content-type') || ''
  const payload = contentType.includes('application/json') ? await response.json() : null

  if (!response.ok) {
    const err = payload?.error || {}
    throw new ApiError(
      response.status,
      err.code || 'API_ERROR',
      err.message || `Request failed (${response.status})`,
      err.details || null
    )
  }

  return payload
}

export async function apiDownload(path, filename) {
  const headers = {}
  const token = await resolveAccessToken(false, null)
  if (token) headers.Authorization = `Bearer ${token}`

  const candidates = apiCandidates()
  if (!candidates.length) {
    throw new ApiError(
      0,
      'API_BASE_MISSING',
      'VITE_API_BASE_URL is not set for this hosted build. Point it at the Render API and rebuild.'
    )
  }

  let response = null
  for (const base of candidates) {
    const attemptHeaders = { ...headers }
    if (base.includes('ngrok')) {
      attemptHeaders['ngrok-skip-browser-warning'] = 'true'
    }
    try {
      const res = await fetch(`${base}${path}`, { method: 'GET', headers: attemptHeaders })
      response = res
      activeApiBase = base
      break
    } catch {
      response = null
    }
  }

  if (!response) {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach Medistory backend.')
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    let code = 'API_ERROR'
    try {
      const payload = await response.json()
      message = payload?.error?.message || message
      code = payload?.error?.code || code
    } catch {
      // Keep the fallback message when the error body is not JSON.
    }
    throw new ApiError(response.status, code, message)
  }

  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

async function authHeaders(json = true) {
  const headers = json ? { 'Content-Type': 'application/json' } : {}
  const token = await resolveAccessToken(false, null)
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

export async function apiAudioRequest(path, body, { signal } = {}) {
  const headers = await authHeaders(true)
  const candidates = apiCandidates()
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      })
      const contentType = res.headers.get('content-type') || ''
      if (!res.ok) continue
      activeApiBase = base
      if (contentType.includes('audio')) {
        return { kind: 'audio', blob: await res.blob(), provider: res.headers.get('X-TTS-Provider') }
      }
      return { kind: 'json', payload: await res.json() }
    } catch (err) {
      if (err?.name === 'AbortError') throw err
    }
  }
  return { kind: 'unavailable' }
}

export async function apiStreamRequest(path, body, { signal, onEvent } = {}) {
  const headers = await authHeaders(true)
  const candidates = apiCandidates()
  let response = null
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      })
      if (!res.ok || !res.body) continue
      activeApiBase = base
      response = res
      break
    } catch (err) {
      if (err?.name === 'AbortError') throw err
    }
  }
  if (!response) throw new Error('Streaming request unavailable')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() || ''
    for (const chunk of chunks) {
      let event = 'message'
      let data = ''
      chunk.split('\n').forEach((line) => {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) data += line.slice(5).trim()
      })
      if (data) onEvent?.(event, JSON.parse(data))
    }
  }
}
