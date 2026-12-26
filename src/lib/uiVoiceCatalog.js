/**
 * Full-UI voice catalog for Medistory.
 *
 * When a user asks about a page, tab, button, or control ("where is...", "show me...",
 * "what is...", "find...", "open...", "how do I..."), the voice assistant searches this
 * catalog plus the live controls on the current page, then navigates to and highlights
 * the match with a brief 1-2 sentence answer.
 */

const UI_QUESTION_PREFIX = new RegExp(
  '^(?:please\\s+|can you\\s+|could you\\s+|hey\\s+)?' +
    '(?:where(?:\\s+is|\\s+are|\\s+can\\s+i\\s+(?:find|see|upload|change|view)|\\s+do\\s+i\\s+(?:find|see|upload|change|go))?' +
    '|show(?:\\s+me)?|what(?:\\s+is|\\s+are|\\s+does)|whats|find|locate|open|go\\s+to|take\\s+me\\s+to|navigate\\s+to' +
    '|how\\s+(?:do|can)\\s+i|which\\s+button|tell\\s+me\\s+(?:about|where)|explain|highlight|focus(?:\\s+on)?)\\b',
  'i'
)

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'my', 'me', 'is', 'are', 'to', 'of', 'in', 'on', 'for', 'please', 'where', 'show', 'what',
  'whats', 'find', 'locate', 'open', 'go', 'take', 'how', 'do', 'does', 'can', 'i', 'you', 'button', 'page',
  'tab', 'section', 'option', 'this', 'that', 'it', 'and', 'or', 'app', 'tell', 'about', 'which',
  'there', 'here', 'see', 'view', 'navigate', 'highlight', 'focus', 'could', 'would', 'want', 'need',
])

function doctorChartRoute(ctx, tab) {
  const match = /^\/doctor\/patients\/([^/?#]+)/.exec(ctx?.pathname || '')
  if (ctx?.role !== 'doctor' || !match) return null
  return `/doctor/patients/${match[1]}?tab=${tab}`
}

const historyRoute = (ctx) =>
  doctorChartRoute(ctx, 'timeline') || (ctx.role === 'patient' ? '/patient/history' : null)

export const UI_VOICE_CATALOG = [
  // ---------- Patient ----------
  {
    id: 'patient-dashboard', title: 'Dashboard', roles: ['patient'], route: '/patient', selectors: ['main'],
    synonyms: ['dashboard', 'patient dashboard', 'home page', 'health summary', 'my health story', 'overview'],
    description: 'Your Dashboard shows your health summary, report counts, and latest vitals.',
  },
  {
    id: 'latest-vitals', title: 'Latest Vitals', roles: ['patient'], route: '/patient',
    selectors: ['[data-testid="patient-latest-vitals"]', '[data-testid="interactive-vitals-grid"]'],
    synonyms: ['latest vitals', 'vitals', 'vital signs', 'temperature', 'weight', 'blood pressure card', 'blood sugar card'],
    description: 'Latest Vitals on your Dashboard shows your most recent temperature, weight, blood pressure, and blood sugar from uploaded reports.',
  },
  {
    id: 'dashboard-upload', title: 'Upload report button', roles: ['patient'], route: '/patient',
    selectors: ['[data-testid="dashboard-upload-cta"]'],
    synonyms: ['upload report button', 'dashboard upload'],
    description: 'The Upload report button on your Dashboard opens My Documents with the upload panel ready.',
  },
  {
    id: 'my-history', title: 'My History', roles: ['patient'], route: '/patient/history',
    selectors: ['[data-testid="timeline-anatomy-sync"]', '#anatomy'],
    synonyms: ['my history', 'history', 'health history', 'medical history', 'timeline', 'health timeline'],
    description: "My History shows your 3D body map, a Years dropdown with that year's prescriptions, and your affected body parts, tablets, and doctors.",
  },
  {
    id: 'anatomy-3d', title: '3D Human Anatomy model', roles: ['patient', 'doctor'],
    route: (ctx) => doctorChartRoute(ctx, 'anatomy') || (ctx.role === 'patient' ? '/patient/history' : null),
    selectors: ['[data-testid="anatomy-explorer"]', '[data-testid="anatomy-3d-stage"]'],
    synonyms: ['3d model', '3d body', '3d anatomy', 'anatomy', 'anatomy explorer', 'body map', '3d human anatomy', 'human body', 'body model', '3d human anatomy explorer'],
    description: 'The 3D Human Anatomy model highlights the body parts linked to your records when you click a prescription or body part.',
  },
  {
    id: 'years-dropdown', title: 'Years dropdown', roles: ['patient', 'doctor'], route: historyRoute,
    selectors: ['[data-testid="history-year-select"]', '#history-year-select'],
    synonyms: ['years dropdown', 'year dropdown', 'years', 'year selector', 'select year', 'year filter'],
    description: "The Years dropdown filters My History to one year and lists that year's prescriptions.",
  },
  {
    id: 'prescriptions-reports', title: 'Prescriptions & Reports', roles: ['patient', 'doctor'], route: historyRoute,
    selectors: ['[data-testid="year-prescriptions-list"]', '[data-testid="prescription-card"]', '[data-testid="empty-year-prescriptions"]'],
    synonyms: ['prescriptions and reports', 'prescriptions', 'prescription list', 'reports list', 'year prescriptions'],
    description: "Prescriptions & Reports lists the selected year's documents, and clicking one highlights its body part on the 3D model.",
  },
  {
    id: 'body-parts-affected', title: 'Body Parts Affected', roles: ['patient', 'doctor'], route: historyRoute,
    selectors: ['[data-testid="section-body-parts-affected"]'],
    synonyms: ['body parts affected', 'affected body parts', 'body parts', 'affected parts'],
    description: "Body Parts Affected lists the body parts mentioned in the selected year, and clicking one highlights it on the 3D model.",
  },
  {
    id: 'tablets-used', title: 'Tablets Used', roles: ['patient', 'doctor'], route: historyRoute,
    selectors: ['[data-testid="section-tablets-used"]'],
    synonyms: ['tablets used', 'tablets', 'medicines used', 'medications list', 'medicines list'],
    description: "Tablets Used lists the medicines documented in the selected year, with links to their source documents.",
  },
  {
    id: 'doctors-consulted', title: 'Previous Doctors Consulted', roles: ['patient', 'doctor'], route: historyRoute,
    selectors: ['[data-testid="section-doctors-consulted"]'],
    synonyms: ['previous doctors consulted', 'previous doctors', 'doctors consulted', 'my doctors', 'doctors list'],
    description: "Previous Doctors Consulted lists the doctors and hospitals named in the selected year's documents.",
  },
  {
    id: 'anatomy-views', title: '3D view controls', roles: ['patient', 'doctor'],
    route: (ctx) => doctorChartRoute(ctx, 'anatomy') || (ctx.role === 'patient' ? '/patient/history' : null),
    selectors: ['[aria-label="3D anatomy camera views"]'],
    synonyms: ['anterior', 'posterior', 'lateral', 'rotate', 'reset 3d view', '3d controls', 'highlight affected', 'rotate model'],
    description: 'The controls under the 3D model switch between Anterior, Posterior, and Lateral views, highlight affected parts, or reset the view.',
  },
  {
    id: 'lab-trends', title: 'Lab Trends', roles: ['patient'], route: '/patient/trends',
    selectors: ['main .recharts-wrapper', 'main'],
    synonyms: ['lab trends', 'lab trend', 'trends', 'lab graphs', 'lab graph', 'trend graph', 'blood pressure trend', 'charts', 'graphs'],
    description: 'Lab Trends charts how your lab values and vitals, including blood pressure, change across your uploaded reports.',
  },
  {
    id: 'ask-ai', title: 'Ask Medistory AI', roles: ['patient'], route: '/patient/chat',
    selectors: ['main textarea', 'main form', 'main'],
    synonyms: ['ask medistory ai', 'ask ai', 'ai chat', 'chat', 'ask medistory', 'chatbot'],
    description: 'Ask Medistory AI answers questions using only your uploaded medical reports, with sources.',
  },
  {
    id: 'my-documents', title: 'My Documents', roles: ['patient'], route: '/patient/documents',
    selectors: ['[data-testid="documents-search"]', 'main'],
    synonyms: ['my documents', 'documents', 'document list', 'my reports', 'uploaded documents', 'files'],
    description: 'My Documents lists every report you uploaded, with search and year and hospital filters.',
  },
  {
    id: 'upload-report', title: 'Upload Report', roles: ['patient'], route: '/patient/documents?upload=1',
    selectors: ['[data-testid="documents-upload-open"]', '[data-testid="upload-report-drawer"]', '[data-testid="report-capture-bar"]'],
    synonyms: ['upload', 'upload report', 'upload a report', 'upload prescription', 'upload document', 'add report', 'upload pdf'],
    description: 'Upload Report in My Documents lets you add a prescription or lab report as a PDF or photo.',
  },
  {
    id: 'camera-scan', title: 'Camera scan', roles: ['patient', 'doctor'],
    route: (ctx) => (ctx.role === 'doctor' ? '/doctor/upload' : ctx.role === 'patient' ? '/patient/documents?upload=1' : null),
    selectors: ['[data-testid="report-capture-bar"]', 'button[aria-label*="camera" i]'],
    synonyms: ['camera scan', 'scan prescription', 'camera capture', 'scan report', 'photo upload'],
    description: 'Camera scan lets you photograph a prescription or report so it can be uploaded and read.',
  },
  {
    id: 'documents-search', title: 'Search documents', roles: ['patient'], route: '/patient/documents',
    selectors: ['[data-testid="documents-search"]'],
    synonyms: ['search documents', 'document search', 'find document'],
    description: 'Search documents filters My Documents by file name or details.',
  },
  {
    id: 'medistory-id', title: 'MedistoryID QR', roles: ['patient'], route: '/patient/medistory-id',
    selectors: ['[data-testid="medistory-id-summary"]', 'main'],
    synonyms: ['medistory id', 'medistoryid', 'qr', 'qr code', 'passport', 'passport qr', 'emergency passport', 'my qr', 'share qr'],
    description: "MedistoryID shows your QR code, which a doctor can scan to request access to your records.",
  },
  {
    id: 'copy-id-link', title: 'Copy ID Link', roles: ['patient'], route: '/patient/medistory-id',
    selectors: [], textMatch: ['copy id link'],
    synonyms: ['copy id link', 'copy link', 'download qr'],
    description: 'Copy ID Link copies your MedistoryID link, and Download QR saves the QR image.',
  },
  {
    id: 'doctor-access', title: 'Doctor Access', roles: ['patient'], route: '/patient/access',
    selectors: ['main form', 'main'],
    synonyms: ['doctor access', 'access', 'consent', 'sharing', 'grant access', 'permissions', 'who can see my records', 'revoke access'],
    description: "Doctor Access lets you grant, approve, or revoke a doctor's access to your records.",
  },
  {
    id: 'profile', title: 'Profile', roles: ['patient'], route: '/patient/profile',
    selectors: ['main'],
    synonyms: ['profile', 'my profile', 'account', 'personal details', 'gender', 'edit profile'],
    description: 'Profile shows your personal details, including the gender that sets your 3D body model.',
  },
  {
    id: 'date-picker', title: 'Date of Birth date picker', roles: ['patient'], route: '/patient/profile',
    selectors: ['[aria-label="Date of birth"]', 'button[aria-haspopup="dialog"]'],
    synonyms: ['date picker', 'date of birth', 'dob', 'birthday', 'calendar picker', 'birth date'],
    description: 'The Date of Birth date picker on Profile lets you choose a past date from a calendar.',
  },

  // ---------- Doctor ----------
  {
    id: 'doctor-dashboard', title: 'Doctor Dashboard', roles: ['doctor'], route: '/doctor',
    selectors: ['[data-testid="doctor-qr-hub"]', 'main'],
    synonyms: ['dashboard', 'doctor dashboard', 'home page', 'medistoryid instant access'],
    description: "The Doctor Dashboard lets you scan a patient's MedistoryID QR or enter their ID to open their history.",
  },
  {
    id: 'doctor-qr-scanner', title: "Scan Patient's MedistoryID QR", roles: ['doctor'], route: '/doctor',
    selectors: ['[data-testid="doctor-scan-qr-btn"]'],
    synonyms: ['scan qr', 'qr scanner', 'scan patient', 'scan medistoryid', 'scan patient qr', 'scanner', 'qr code scanner', 'qr'],
    description: "Scan Patient's MedistoryID QR opens the scanner, where you can use the camera, upload a QR image, or type the ID.",
  },
  {
    id: 'doctor-enter-id', title: 'Enter MedistoryID', roles: ['doctor'], route: '/doctor',
    selectors: ['[aria-label="MedistoryID or patient code"]'],
    synonyms: ['enter medistoryid', 'enter patient id', 'patient code', 'type medistoryid', 'enter id'],
    description: "The MedistoryID field lets you type a patient's ID, QR link, or code to open their history.",
  },
  {
    id: 'doctor-history', title: 'History', roles: ['doctor'], route: '/doctor/history',
    selectors: ['[aria-label="Search patient history"]', 'main'],
    synonyms: ['history', 'doctor history', 'patient history', 'patients', 'patient directory'],
    description: "History lists the patients who shared records with you, with search to open a patient's chart.",
  },
  {
    id: 'doctor-upload', title: 'Upload & Review', roles: ['doctor'], route: '/doctor/upload',
    selectors: ['[data-testid="report-capture-bar"]', 'main'],
    synonyms: ['upload', 'upload and review', 'upload review', 'review queue', 'upload report', 'upload document'],
    description: "Upload & Review lets you upload a patient's reports and review the extracted details.",
  },
  {
    id: 'doctor-brief', title: '20-second brief', roles: ['doctor'],
    route: (ctx) => doctorChartRoute(ctx, 'overview'),
    selectors: ['[data-testid="twenty-second-brief"]', '[data-testid="brief-player"]'],
    synonyms: ['20 second brief', 'twenty second brief', 'brief', 'handoff', 'patient brief'],
    description: "The 20-second brief plays a short spoken summary of the open patient's stored records.",
  },

  // ---------- Admin ----------
  {
    id: 'admin-dashboard', title: 'Admin Dashboard', roles: ['admin'], route: '/admin',
    selectors: ['[aria-label="System metrics"]', 'main'],
    synonyms: ['dashboard', 'admin dashboard', 'admin', 'system metrics'],
    description: 'The Admin Dashboard shows system metrics without any clinical record access.',
  },
  {
    id: 'admin-doctors', title: 'Doctors', roles: ['admin'], route: '/admin/doctors', selectors: ['main'],
    synonyms: ['doctors', 'manage doctors', 'invite doctor', 'doctor list'],
    description: 'Doctors lets an admin invite and manage doctor accounts.',
  },
  {
    id: 'admin-patients', title: 'Patients', roles: ['admin'], route: '/admin/patients', selectors: ['main'],
    synonyms: ['patients', 'manage patients', 'create patient', 'patient accounts'],
    description: 'Patients lets an admin manage patient accounts.',
  },
  {
    id: 'admin-access', title: 'Access Control', roles: ['admin'], route: '/admin/access', selectors: ['main'],
    synonyms: ['access control', 'assign clinician', 'access'],
    description: 'Access Control lets an admin assign clinicians to patients.',
  },
  {
    id: 'admin-audit', title: 'Audit Logs', roles: ['admin'], route: '/admin/audit',
    selectors: ['[aria-label="Search audit logs"]', 'main'],
    synonyms: ['audit logs', 'audit', 'logs', 'activity log'],
    description: 'Audit Logs lists recorded account and record actions, with search and date filters.',
  },

  // ---------- Shared shell ----------
  {
    id: 'theme-toggle', title: 'Theme toggle', roles: null, route: (ctx) => ctx.pathname || '/',
    selectors: ['.theme-toggle-btn', 'button[aria-label*="theme" i]'],
    synonyms: ['theme toggle', 'theme button', 'dark mode button', 'light mode button', 'night mode button'],
    description: 'The theme toggle in the header switches between the light parchment and night ultramarine themes.',
  },
  {
    id: 'sign-out', title: 'Sign out', roles: null, route: (ctx) => ctx.pathname || '/',
    selectors: ['button[data-cursor="Sign out"]'],
    synonyms: ['sign out button', 'log out button', 'logout button'],
    description: 'Sign out ends your session and returns you to the sign-in page.',
  },
  {
    id: 'voice-assistant', title: 'Voice assistant', roles: null, route: (ctx) => ctx.pathname || '/',
    selectors: ['[data-testid="voice-trigger-btn"]', '[data-testid="voice-mic-btn"]'],
    synonyms: ['voice assistant', 'voice button', 'microphone', 'mic button', 'voice search'],
    description: 'The voice assistant button lets you speak or type a question to find things in Medistory.',
  },
  {
    id: 'sign-in', title: 'Sign In', roles: null, route: '/signin',
    selectors: ['[data-testid="auth-form-heading"]', 'form'],
    synonyms: ['sign in page', 'login page'],
    description: 'The Sign In page lets patients, doctors, and admins sign in to their workspace.',
  },
]

export function normalizeUiQuery(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[?!.,।]+/g, ' ')
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isUiLookupQuestion(text) {
  return UI_QUESTION_PREFIX.test(normalizeUiQuery(text))
}

function contentTokens(text) {
  return normalizeUiQuery(text)
    .split(' ')
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
}

function phraseIn(haystack, phrase) {
  if (!phrase) return false
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(haystack)
}

function resolveRoute(entry, ctx) {
  return typeof entry.route === 'function' ? entry.route(ctx) : entry.route
}

function roleAllows(entry, role) {
  if (!entry.roles) return true
  return entry.roles.includes(role)
}

/** Scores catalog entries for a query. Returns the best match or null. */
export function findCatalogMatch(query, { role = null, pathname = '/' } = {}) {
  const normalized = normalizeUiQuery(query)
  if (!normalized) return null
  const uiQuestion = isUiLookupQuestion(normalized)
  const stripped = normalized.replace(UI_QUESTION_PREFIX, '').replace(/^(?:the|my|a)\s+/, '').trim()
  const tokens = contentTokens(stripped || normalized)
  const ctx = { role, pathname }
  let best = null

  for (const entry of UI_VOICE_CATALOG) {
    if (!roleAllows(entry, role)) continue
    const route = resolveRoute(entry, ctx)
    let score = 0
    for (const synonym of entry.synonyms) {
      const syn = normalizeUiQuery(synonym)
      if (!syn) continue
      if (stripped === syn || normalized === syn) score = Math.max(score, 100 + syn.length)
      else if (phraseIn(stripped, syn) || phraseIn(normalized, syn)) score = Math.max(score, 60 + syn.length)
    }
    if (!score && tokens.length) {
      const synTokens = new Set(entry.synonyms.flatMap((s) => contentTokens(s)))
      const hits = tokens.filter((t) => synTokens.has(t)).length
      if (hits && hits === tokens.length) score = 40 + hits * 5
      else if (hits && uiQuestion && hits / tokens.length >= 0.5) score = 25 + hits * 4
    }
    if (!score) continue
    if (!route) score -= 5
    if (!best || score > best.score) best = { entry, score, route }
  }

  if (!best) return null
  // Without a UI-style question ("where is", "show me"...), only a bare feature name
  // that exactly equals a synonym ("lab trends") counts, so clinical questions stay clinical.
  if (!uiQuestion && best.score < 100) return null
  if (best.score < 40 && !uiQuestion) return null
  if (best.score < 25) return null
  return best
}

function elementLabel(el) {
  const aria = el.getAttribute?.('aria-label') || ''
  const voice = el.getAttribute?.('data-voice-target') || ''
  const title = el.getAttribute?.('title') || ''
  const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()
  return { aria, voice, title, text }
}

function isVisible(el) {
  if (!el || el.closest?.('[data-voice-panel="true"]')) return false
  const rect = el.getBoundingClientRect?.()
  if (rect && rect.width === 0 && rect.height === 0) return false
  if (typeof window !== 'undefined' && window.getComputedStyle) {
    const style = window.getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden') return false
  }
  return true
}

/** Scans live controls on the current page for a label matching the query. */
export function findLiveDomMatch(query, root) {
  const scope = root || (typeof document !== 'undefined' ? document : null)
  if (!scope?.querySelectorAll) return null
  const normalized = normalizeUiQuery(query)
  const stripped = normalized
    .replace(UI_QUESTION_PREFIX, '')
    .replace(/^(?:the|my|a)\s+/, '')
    .replace(/\s+(?:button|tab|link|option)$/, '')
    .trim()
  const tokens = contentTokens(stripped)
  if (!stripped || stripped.length < 3) return null
  const nodes = Array.from(
    scope.querySelectorAll('button, a, [role="button"], [data-voice-target], [aria-label], select')
  )
  let best = null
  for (const el of nodes) {
    if (!isVisible(el)) continue
    const labels = elementLabel(el)
    const candidates = [labels.voice, labels.aria, labels.text, labels.title]
      .map((v) => normalizeUiQuery(v))
      .filter((v) => v && v.length <= 80)
    let score = 0
    for (const label of candidates) {
      if (label === stripped) score = Math.max(score, 90)
      else if (stripped.length >= 4 && phraseIn(label, stripped)) score = Math.max(score, 55)
      else if (tokens.length) {
        const labelTokens = new Set(contentTokens(label))
        const hits = tokens.filter((t) => labelTokens.has(t)).length
        if (hits && hits === tokens.length) score = Math.max(score, 35 + hits * 4)
      }
    }
    if (score && (!best || score > best.score)) {
      const label = labels.voice || labels.aria || labels.text || labels.title
      best = { element: el, score, label: String(label || '').replace(/\s+/g, ' ').trim().slice(0, 60) }
    }
  }
  return best
}

/** Finds the element for a catalog entry on the current page. */
export function findCatalogElement(entry, root) {
  const scope = root || (typeof document !== 'undefined' ? document : null)
  if (!scope?.querySelectorAll || !entry) return null
  for (const selector of entry.selectors || []) {
    try {
      const found = Array.from(scope.querySelectorAll(selector)).find((el) => isVisible(el))
      if (found) return found
    } catch {
      // Ignore invalid selectors.
    }
  }
  for (const phrase of entry.textMatch || []) {
    const hit = findLiveDomMatch(phrase, scope)
    if (hit) return hit.element
  }
  return null
}

export function briefUiAnswer(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  const parts = clean.split(/(?<=[.?!])\s+/).filter(Boolean)
  return parts.slice(0, 2).join(' ')
}

/**
 * Decides whether a voice query is about the app UI and returns the target.
 * Returns null when the query should stay a clinical record search.
 */
export function resolveUiVoiceRequest(query, { role = null, pathname = '/', root } = {}) {
  const normalized = normalizeUiQuery(query)
  if (!normalized) return null
  const uiQuestion = isUiLookupQuestion(normalized)
  // "what is my blood pressure" asks for a recorded value, not a UI location.
  const asksRecordedValue =
    /^what(?:s| is| are)? (?:my|the patients?) /.test(normalized) &&
    !/(button|page|tab|section|screen|dropdown|picker|toggle|qr|scanner|graph|chart|trends?)/.test(normalized)
  if (asksRecordedValue) return null
  const catalog = findCatalogMatch(query, { role, pathname })
  const live = findLiveDomMatch(query, root)

  if (live && live.score >= 90 && (!catalog || catalog.score < 100)) {
    return {
      kind: 'dom',
      element: live.element,
      title: live.label || 'that control',
      answer: briefUiAnswer(`Here is "${live.label}", a control on this page.`),
      route: null,
    }
  }

  if (catalog) {
    const entry = catalog.entry
    if (!catalog.route) {
      if (role === 'doctor' && entry.roles?.includes('doctor')) {
        return {
          kind: 'catalog',
          entry,
          route: '/doctor/history',
          title: entry.title,
          answer: briefUiAnswer(`${entry.title} is inside a patient's chart. Open a patient from History first.`),
        }
      }
      return null
    }
    return {
      kind: 'catalog',
      entry,
      route: catalog.route,
      title: entry.title,
      answer: briefUiAnswer(`Here is ${entry.title}. ${entry.description}`),
    }
  }

  if (live && uiQuestion && live.score >= 35) {
    return {
      kind: 'dom',
      element: live.element,
      title: live.label || 'that control',
      answer: briefUiAnswer(`Here is "${live.label}", a control on this page.`),
      route: null,
    }
  }
  return null
}

/**
 * Shortens a clinical voice reply for display and speech: drops raw source-id dumps
 * and keeps at most 2 sentences unless the user asked for details.
 */
export function briefVoiceReply(text, query = '') {
  let clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  clean = clean.replace(/\s*Sources:.*$/i, '').trim()
  clean = clean.replace(/\s*This is a stored-record lookup, not a diagnosis\.?/i, '').trim()
  if (/\b(detail|details|detailed|explain|elaborate|tell me more|everything)\b/i.test(String(query || ''))) {
    return clean
  }
  const parts = clean.split(/(?<=[.?!।])\s+/).filter(Boolean)
  let brief = parts.slice(0, 2).join(' ')
  if (brief.length > 260) brief = `${brief.slice(0, 260).replace(/\s+\S*$/, '')}…`
  return brief || clean
}
