import {
  computeAnatomyHighlights,
  detectLaterality,
  matchFindingToParts,
  matchSubstructureToParts,
} from './anatomyHighlightMatcher.js'
import test from 'node:test'
import {
  buildScrollingTimelineModel,
  computeDateRangeFromSelection,
  describeScrollingSelection,
  matchesScrollingSelection,
} from './scrollingTimeline.js'
import assert from 'node:assert/strict'
import { detectAnatomyGender } from './anatomyGender.js'
import {
  classifyRegionContext,
  evaluateAnatomyReadiness,
} from './anatomyGating.js'
import {
  STORY_STEPS,
  clampProgress,
  getStorySegmentProgress,
  getStoryStepIndex,
} from './storyScroll.js'
import {
  computeOrbitalCardPose,
  getOrbitalApexIndex,
} from './orbitalArc.js'
import {
  ANATOMY_LAYERS,
  computeLayerVisibility,
  getGenderProportions,
  matchFactsToRegionStrict,
  resolveCameraPreset,
} from './anatomyModel3D.js'
import {
  BRIEF_DURATION_SECONDS,
  clampBriefTime,
  formatBriefTime,
  getBriefChapterIndex,
  getBriefProgressPercent,
} from './briefPlayer.js'
import {
  CARDIAC_CYCLE_SECONDS,
  computeHeartScale,
  evaluateLubDubWave,
} from './heartPulse.js'
import {
  STANDALONE_PREVIEW_ORIGIN,
  VOICE_DEMO_CHIPS,
  VOICE_LANGUAGES,
  buildSearchSummary,
  formatCitedPipelineReply,
  getStandaloneMicUrl,
  parseVoiceIntent,
  pickPreferredFemaleVoice,
  resolveMicBlockedMessage,
  resolveVoicePatientId,
  matchThemeCommand,
} from './voiceCommands.js'
import {
  THEME_STORAGE_KEY,
  clampSplitPercent,
  computeInkWipeRadius,
  normalizeTheme,
  stepSplitPercent,
} from './themeWipe.js'
import {
  getDigitTranslatePercent,
  splitOdometerChars,
} from './numberOdometer.js'
import {
  WORKSPACE_LOADER_BPM,
  WORKSPACE_LOADER_CYCLE_MS,
  WORKSPACE_LOADER_FADE_MS,
  WORKSPACE_LOADER_MIN_MS,
  heartbeatPulse,
  isProtectedWorkspacePath,
  isWorkspaceSessionReady,
  remainingHoldMs,
  sampleLeadII,
  shouldHoldWorkspaceLoader,
  workspaceLoaderCaption,
} from './ecgWaveform.js'
import {
  BACKEND_WARM_TTL_MS,
  profileFromOnboard,
  shouldStartBackendWarmup,
} from './backendWarmup.js'
import { buildLabTrendSeries } from './labTrends.js'
import {
  doctorVerificationNotice,
  isDoctorClinicallyBlocked,
  normalizeDoctorVerificationStatus,
} from './doctorVerification.js'
import { csvSafeCell, escapeCsvField } from './csvExport.js'
import { extractLatestVitals } from './extractVitals.js'
import { buildTimelinePeriods, filterByPeriodAndRegion, getAffectedRegionsForFacts } from './timelineAnatomy.js'
import { mergeDoctorHistory } from './doctorHistory.js'
import {
  consentStatusLabel,
  discrepanciesForDocument,
  documentReviewMeta,
  factsForDocument,
} from './uploadReview.js'
import { alreadyProcessed, shouldConfirmIdentity } from './processStatus.js'

test('detectAnatomyGender prioritizes explicit sex from record', () => {
  assert.deepEqual(detectAnatomyGender({ sex: 'Female', full_name: 'Alex' }), {
    gender: 'female',
    source: 'record',
  })
  assert.deepEqual(detectAnatomyGender({ sex: 'm', full_name: 'Lakshmi Devi' }), {
    gender: 'male',
    source: 'record',
  })
})

test('detectAnatomyGender infers from patient names when sex is absent', () => {
  assert.deepEqual(detectAnatomyGender({ full_name: 'Lakshmi Devi' }), {
    gender: 'female',
    source: 'inferred',
  })
  assert.deepEqual(detectAnatomyGender({ full_name: 'Raghavendra Rao' }), {
    gender: 'male',
    source: 'inferred',
  })
  assert.deepEqual(detectAnatomyGender({ full_name: 'Dr. Meera Nair' }), {
    gender: 'female',
    source: 'inferred',
  })
  assert.deepEqual(detectAnatomyGender({ full_name: 'Mrs. Kavya Sharma' }), {
    gender: 'female',
    source: 'inferred',
  })
})

test('detectAnatomyGender returns neutral fallback when unknown', () => {
  assert.deepEqual(detectAnatomyGender({ full_name: 'Jordan Taylor' }), {
    gender: 'neutral',
    source: 'fallback',
  })
  assert.deepEqual(detectAnatomyGender({}), {
    gender: 'neutral',
    source: 'fallback',
  })
})

test('evaluateAnatomyReadiness gates strictly on processed reports', () => {
  assert.deepEqual(evaluateAnatomyReadiness({ documents: [], facts: [{ name: 'HbA1c' }] }), {
    ready: false,
    processedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    hasFacts: true,
  })
  assert.deepEqual(
    evaluateAnatomyReadiness({
      documents: [
        { id: '1', processing_status: 'uploaded' },
        { id: '2', processing_status: 'failed' },
      ],
    }),
    {
      ready: false,
      processedCount: 0,
      pendingCount: 1,
      failedCount: 1,
      hasFacts: false,
    }
  )
  assert.deepEqual(
    evaluateAnatomyReadiness({
      documents: [
        { id: '1', processing_status: 'done' },
        { id: '2', processing_status: 'processing' },
      ],
    }),
    {
      ready: true,
      processedCount: 1,
      pendingCount: 1,
      failedCount: 0,
      hasFacts: false,
    }
  )
  assert.equal(evaluateAnatomyReadiness({ processedCount: 2 }).ready, false)
  assert.equal(evaluateAnatomyReadiness({ processedCount: 0 }).ready, false)
})

test('classifyRegionContext prioritizes documented conditions over medications and labs', () => {
  assert.deepEqual(classifyRegionContext([]), {
    status: 'none',
    conditionCount: 0,
    medicationCount: 0,
    labCount: 0,
    total: 0,
  })
  assert.deepEqual(classifyRegionContext([{ category: 'lab', name: 'HbA1c' }]), {
    status: 'lab',
    conditionCount: 0,
    medicationCount: 0,
    labCount: 1,
    total: 1,
  })
  assert.deepEqual(
    classifyRegionContext([
      { category: 'lab', name: 'HbA1c' },
      { category: 'medication', name: 'Metformin' },
    ]),
    {
      status: 'medication',
      conditionCount: 0,
      medicationCount: 1,
      labCount: 1,
      total: 2,
    }
  )
  assert.deepEqual(
    classifyRegionContext([
      { category: 'medication', name: 'Atorvastatin' },
      { category: 'diagnosis', name: 'Coronary Artery Disease' },
      { category: 'allergy', name: 'Penicillin' },
    ]),
    {
      status: 'documented',
      conditionCount: 2,
      medicationCount: 1,
      labCount: 0,
      total: 3,
    }
  )
})

test('storyScroll clamps progress and maps all 4 linear chapters', () => {
  assert.equal(STORY_STEPS.length, 4)
  assert.equal(clampProgress(-0.5), 0)
  assert.equal(clampProgress(0.42), 0.42)
  assert.equal(clampProgress(1.8), 1)
  assert.equal(clampProgress(Number.NaN), 0)
  assert.equal(getStoryStepIndex(0), 0)
  assert.equal(getStoryStepIndex(0.249), 0)
  assert.equal(getStoryStepIndex(0.25), 1)
  assert.equal(getStoryStepIndex(0.5), 2)
  assert.equal(getStoryStepIndex(0.75), 3)
  assert.equal(getStoryStepIndex(1), 3)
  assert.equal(getStorySegmentProgress(0.375, 0.25, 0.5), 0.5)
  assert.equal(getStorySegmentProgress(0.1, 0.25, 0.5), 0)
  assert.equal(getStorySegmentProgress(0.9, 0.25, 0.5), 1)
})

test('computeOrbitalCardPose orbits cards smoothly from left through apex to right', () => {
  const enterLeft = computeOrbitalCardPose({ index: 2, total: 4, progress: 0 })
  const atApex = computeOrbitalCardPose({ index: 2, total: 4, progress: 2 / 3 })
  const exitRight = computeOrbitalCardPose({ index: 2, total: 4, progress: 1 })

  assert.ok(enterLeft.x < 0, 'card entering should start on the left')
  assert.ok(enterLeft.y > 0, 'card entering should curve downward along arc')
  assert.equal(atApex.x, 0)
  assert.equal(atApex.y, 0)
  assert.equal(atApex.scale, 1)
  assert.equal(atApex.opacity, 1)
  assert.equal(atApex.rotateZ, 0)
  assert.equal(atApex.isApex, true)
  assert.ok(exitRight.x > 0, 'card exiting should sweep off to the right')
  assert.ok(exitRight.y > 0, 'card exiting should curve downward along arc')

  assert.equal(getOrbitalApexIndex(0, 4), 0)
  assert.equal(getOrbitalApexIndex(1 / 3, 4), 1)
  assert.equal(getOrbitalApexIndex(2 / 3, 4), 2)
  assert.equal(getOrbitalApexIndex(1, 4), 3)
})

test('briefPlayer keeps fixed 20s bounds, formatting, and chapter mapping', () => {
  assert.equal(BRIEF_DURATION_SECONDS, 20)
  assert.equal(clampBriefTime(-4), 0)
  assert.equal(clampBriefTime(12.4), 12.4)
  assert.equal(clampBriefTime(29), 20)
  assert.equal(formatBriefTime(0), '0.0s')
  assert.equal(formatBriefTime(19.96), '20.0s')
  assert.equal(formatBriefTime(20), '20.0s')
  assert.equal(getBriefChapterIndex(0), 0)
  assert.equal(getBriefChapterIndex(5), 1)
  assert.equal(getBriefChapterIndex(12.5), 2)
  assert.equal(getBriefChapterIndex(18), 3)
  assert.equal(getBriefChapterIndex(20), 3)
  assert.equal(getBriefProgressPercent(10), 50)
})

test('anatomyModel3D isolates layers, presets, proportions, and strict real facts', () => {
  assert.deepEqual(
    ANATOMY_LAYERS.map((l) => l.id),
    ['all', 'muscles', 'nerves', 'skeleton', 'organs']
  )
  assert.equal(computeLayerVisibility('muscles').muscles > 0.9, true)
  assert.equal(computeLayerVisibility('nerves').nerves, 1)
  assert.equal(computeLayerVisibility('skeleton').skeleton, 1)
  assert.equal(computeLayerVisibility('organs').organs, 1)
  assert.equal(resolveCameraPreset('posterior').yaw, Math.PI)
  assert.equal(resolveCameraPreset('lateral').yaw, Math.PI / 2)
  assert.equal(resolveCameraPreset('reset').yaw, 0)

  const female = getGenderProportions('female')
  const male = getGenderProportions('male')
  assert.ok(female.hipWidth > male.hipWidth, 'female pelvis wider than male')
  assert.ok(male.shoulderWidth > female.shoulderWidth, 'male shoulders wider than female')

  assert.deepEqual(matchFactsToRegionStrict([], ['heart']), [])
  const strict = matchFactsToRegionStrict(
    [
      { id: '1', name: 'Essential Hypertension', category: 'diagnosis', verification_status: 'verified' },
      { id: '2', name: 'Atorvastatin', category: 'medication', verification_status: 'rejected' },
      { id: '3', name: 'HbA1c', category: 'lab', verification_status: 'verified' },
    ],
    ['hypertens', 'atorva']
  )
  assert.equal(strict.length, 1)
  assert.equal(strict[0].id, '1')

  const organLinked = matchFactsToRegionStrict(
    [
      {
        id: '4',
        name: 'Follow-up review',
        category: 'followup',
        verification_status: 'verified',
        affected_body_parts: ['kidneys'],
      },
    ],
    ['kidney', 'renal']
  )
  assert.equal(organLinked.length, 1)
  assert.equal(organLinked[0].id, '4')
})

test('lab trend series unifies canonical names across differently worded reports', () => {
  const series = buildLabTrendSeries([
    { name: 'Glycated Hemoglobin', normalized_name: 'hba1c', value: '8.1', unit: '%', event_date: '2024-03-14' },
    { name: 'A1C', normalized_name: 'hba1c', value: '7.4', unit: '%', event_date: '2024-09-01' },
    { name: 'Serum Creatinine', value: '1.1', unit: 'mg/dL', event_date: '2024-03-14' },
    { name: 'Creatinine', normalized_name: 'creatinine', value: '1.0', unit: 'mg/dL', event_date: '2024-09-01' },
  ])
  const hba1c = series.find((s) => s.key === 'hba1c')
  const creatinine = series.find((s) => s.key === 'creatinine')
  assert.equal(hba1c.points.length, 2)
  assert.equal(creatinine.points.length, 2)
  assert.equal(hba1c.name, 'HbA1c')
})

test('heartPulse stays calm at rest and produces systolic lub-dub peaks on hover', () => {
  const restScale = computeHeartScale(evaluateLubDubWave(0.16 * CARDIAC_CYCLE_SECONDS), 0)
  assert.equal(restScale.sx, 1)
  assert.equal(restScale.sy, 1)
  assert.equal(restScale.sz, 1)

  const s1Lub = evaluateLubDubWave(0.16 * CARDIAC_CYCLE_SECONDS)
  const s2Dub = evaluateLubDubWave(0.34 * CARDIAC_CYCLE_SECONDS)
  const diastole = evaluateLubDubWave(0.75 * CARDIAC_CYCLE_SECONDS)
  assert.ok(s1Lub > 0.9, 'S1 lub peak should be strong')
  assert.ok(s2Dub > 0.45 && s2Dub < s1Lub, 'S2 dub peak should be softer than S1 lub')
  assert.ok(diastole < 0.05, 'Diastole rest interval should return near zero')

  const activeScale = computeHeartScale(s1Lub, 1)
  assert.ok(activeScale.sx > 1.04 && activeScale.sz > 1.04)
})

test('voiceCommands parses local navigation routes, picks female voices, and reports unrecorded facts honestly', () => {
  assert.deepEqual(
    VOICE_LANGUAGES.map((l) => l.id),
    ['en-IN', 'hi-IN', 'te-IN']
  )
  assert.deepEqual(
    VOICE_DEMO_CHIPS.map((c) => c.label),
    ['thyroid', 'diabetes', 'blood pressure']
  )

  assert.equal(parseVoiceIntent('go to sign in').to, '/signin')
  assert.equal(parseVoiceIntent('go home').to, '/')
  assert.equal(parseVoiceIntent('open upload', { role: 'doctor' }).to, '/doctor/upload')
  assert.equal(parseVoiceIntent('open upload', { role: 'patient' }).to, '/patient/documents')
  assert.equal(parseVoiceIntent('open upload', { role: null }).to, '/signin')
  assert.equal(parseVoiceIntent('open camera', { role: 'patient' }).type, 'camera')
  assert.equal(parseVoiceIntent('open timeline', { role: 'doctor' }).to, '/doctor/history')
  assert.equal(parseVoiceIntent('open timeline', { role: 'patient' }).to, '/patient/history')
  assert.equal(parseVoiceIntent('open anatomy', { role: 'doctor', pathname: '/doctor' }).type, 'anatomy')
  // Anatomy voice routing follows the deduplicated 3D placement
  assert.equal(parseVoiceIntent('open anatomy', { role: 'patient', pathname: '/patient' }).to, '/patient/history')
  assert.equal(parseVoiceIntent('body map', { role: 'patient', pathname: '/patient/history' }).to, '/patient/history')
  assert.equal(parseVoiceIntent('open anatomy', { role: 'doctor', pathname: '/doctor' }).to, '/doctor/patients')
  assert.equal(
    parseVoiceIntent('open anatomy', {
      role: 'doctor',
      pathname: '/doctor/patients/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    }).to,
    '/doctor/patients/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa?tab=anatomy'
  )
  assert.equal(parseVoiceIntent('open anatomy', { role: null }).to, '/signin')
  assert.equal(parseVoiceIntent('go back').type, 'back')
  assert.equal(parseVoiceIntent('scroll down').direction, 'down')
  assert.equal(parseVoiceIntent('scroll up').direction, 'up')
  assert.equal(parseVoiceIntent('thyroid').type, 'search')
  assert.equal(
    resolveVoicePatientId({ pathname: '/doctor/patients/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' }),
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  )
  assert.equal(resolveVoicePatientId({ pathname: '/' }), null)
  assert.match(
    formatCitedPipelineReply('Metformin is documented.', [
      { fact_id: '10000000-0000-0000-0000-000000000002', name: 'Metformin', document_date: '2023-05-10' },
    ]),
    /id 10000000-0000-0000-0000-000000000002/
  )

  // Clinical phrases containing navigation keywords must always SEARCH, never navigate/scroll
  for (const phrase of [
    'back pain',
    'lower back pain',
    'down syndrome',
    'follow up',
    'check up',
    'home medication',
    'home blood pressure',
    'cardiac history',
  ]) {
    const parsed = parseVoiceIntent(phrase, { role: 'doctor', pathname: '/doctor' })
    assert.equal(parsed.type, 'search', `Expected "${phrase}" to search, got ${parsed.type}`)
    assert.equal(parsed.query, phrase)
  }

  // Standalone iframe fallback URL & clear embedded-preview messaging
  assert.equal(
    getStandaloneMicUrl('/doctor/history', '?tab=1', '#top'),
    `${STANDALONE_PREVIEW_ORIGIN}/doctor/history?tab=1#top`
  )
  assert.match(resolveMicBlockedMessage({ inIframe: true, lang: 'en-IN' }), /standalone tab/i)
  assert.match(resolveMicBlockedMessage({ inIframe: false, lang: 'en-IN' }), /address bar/i)

  const femaleVoice = pickPreferredFemaleVoice(
    [
      { name: 'Ravi', lang: 'en-IN' },
      { name: 'Microsoft Heera Online', lang: 'en-IN' },
      { name: 'Lekha', lang: 'hi-IN' },
    ],
    'en-IN'
  )
  assert.equal(femaleVoice?.name, 'Microsoft Heera Online')

  const missingSummary = buildSearchSummary('thyroid', [], 'en-IN')
  assert.match(missingSummary, /not recorded/i)
  const hitSummary = buildSearchSummary('diabetes', [{ snippet: 'Diabetes & Heart Care' }], 'en-IN')
  assert.match(hitSummary, /1 match/i)
  assert.match(hitSummary, /Diabetes & Heart Care/i)
})

test('themeWipe normalizes theme, computes full-viewport circle radius, and clamps comparison divider', () => {
  assert.equal(THEME_STORAGE_KEY, 'medistory_theme')
  assert.equal(normalizeTheme('night'), 'night')
  assert.equal(normalizeTheme('light'), 'light')
  assert.equal(normalizeTheme('dark'), 'light')
  assert.equal(normalizeTheme(null), 'light')

  // From top-right corner of 1440x900 viewport, circle must reach bottom-left corner
  const cornerRadius = computeInkWipeRadius(1400, 32, 1440, 900)
  assert.ok(cornerRadius >= Math.hypot(1400, 868))
  // From center, circle reaches any corner
  const centerRadius = computeInkWipeRadius(500, 500, 1000, 1000)
  assert.equal(centerRadius, Math.ceil(Math.hypot(500, 500)))

  assert.equal(clampSplitPercent(-10), 15)
  assert.equal(clampSplitPercent(99), 85)
  assert.equal(clampSplitPercent(54.6), 55)
  assert.equal(clampSplitPercent(Number.NaN), 58)

  assert.equal(stepSplitPercent(50, 'ArrowLeft'), 45)
  assert.equal(stepSplitPercent(50, 'ArrowRight'), 55)
  assert.equal(stepSplitPercent(50, 'ArrowLeft', { shift: true }), 38)
  assert.equal(stepSplitPercent(50, 'Home'), 15)
  assert.equal(stepSplitPercent(50, 'End'), 85)
  assert.equal(stepSplitPercent(16, 'ArrowLeft'), 15)
  assert.equal(stepSplitPercent(84, 'ArrowRight'), 85)
})

test('numberOdometer splits numeric strings cleanly and computes clamped translate percentages', () => {
  const slots = splitOdometerChars(142)
  assert.equal(slots.length, 3)
  assert.deepEqual(
    slots.map((s) => s.digit),
    [1, 4, 2]
  )
  assert.equal(splitOdometerChars(null)[0].digit, 0)
  const neg = splitOdometerChars(-7)
  assert.equal(neg[0].isDigit, false)
  assert.equal(neg[0].char, '-')
  assert.equal(neg[1].digit, 7)

  assert.equal(getDigitTranslatePercent(0), 0)
  assert.equal(getDigitTranslatePercent(5), -50)
  assert.equal(getDigitTranslatePercent(9), -90)
  assert.equal(getDigitTranslatePercent(15), -90)
  assert.equal(getDigitTranslatePercent(-2), 0)
})

test('voiceCommands parses dark, light, and toggle theme commands in English, Hindi, and Telugu', () => {
  const dark = [
    'Switch to dark mode',
    'dark mode',
    'enable dark mode',
    'turn on dark mode',
    'night mode',
    'Dark Mode.',
    'डार्क मोड',
    'डार्क थीम',
    'డార్క్ మోడ్',
    'డార్క్ థీమ్',
  ]
  const light = [
    'Switch to light mode',
    'light mode',
    'enable light mode',
    'turn on light mode',
    'day mode',
    'लाइट मोड',
    'लाइट थीम',
    'లైట్ మోడ్',
    'లైట్ థీమ్',
  ]
  const toggle = ['toggle theme', 'switch theme', 'change theme', 'थीम बदलो', 'థీమ్ మార్చు']

  for (const phrase of dark) {
    const parsed = parseVoiceIntent(phrase)
    assert.equal(parsed.type, 'theme', `Expected "${phrase}" to be a theme command, got ${parsed.type}`)
    assert.equal(parsed.mode, 'dark', `Expected "${phrase}" to request dark mode`)
  }
  for (const phrase of light) {
    const parsed = parseVoiceIntent(phrase)
    assert.equal(parsed.type, 'theme', `Expected "${phrase}" to be a theme command, got ${parsed.type}`)
    assert.equal(parsed.mode, 'light', `Expected "${phrase}" to request light mode`)
  }
  for (const phrase of toggle) {
    const parsed = parseVoiceIntent(phrase)
    assert.equal(parsed.type, 'theme', `Expected "${phrase}" to be a theme command, got ${parsed.type}`)
    assert.equal(parsed.mode, 'toggle', `Expected "${phrase}" to toggle the theme`)
  }

  // Localized confirmations for en-IN, hi-IN, and te-IN
  const english = parseVoiceIntent('Switch to dark mode')
  assert.equal(english.label, 'Switched to dark mode.')
  assert.equal(english.labels['en-IN'], 'Switched to dark mode.')
  assert.equal(english.replyLang, null)
  const hindi = parseVoiceIntent('डार्क मोड')
  assert.equal(hindi.replyLang, 'hi-IN')
  assert.match(hindi.labels['hi-IN'], /डार्क मोड/)
  const telugu = parseVoiceIntent('లైట్ మోడ్')
  assert.equal(telugu.replyLang, 'te-IN')
  assert.match(telugu.labels['te-IN'], /లైట్ మోడ్/)
  for (const mode of ['dark', 'light', 'toggle']) {
    const labels = parseVoiceIntent(mode === 'dark' ? 'dark mode' : mode === 'light' ? 'light mode' : 'toggle theme').labels
    for (const lang of ['en-IN', 'hi-IN', 'te-IN']) {
      assert.ok(labels[lang] && labels[lang].length > 0, `Missing ${lang} label for ${mode}`)
    }
  }

  // Clinical phrases that merely contain "dark" or "light" must stay searches
  for (const phrase of [
    'dark urine',
    'dark stool',
    'dark stools',
    'lightheaded',
    'light headedness',
    'light sensitivity',
    'dark',
    'light',
    'theme',
    'dark mode history',
    'history of dark stools',
  ]) {
    const parsed = parseVoiceIntent(phrase, { role: 'doctor', pathname: '/doctor' })
    assert.equal(parsed.type, 'search', `Expected "${phrase}" to search, got ${parsed.type}`)
    assert.equal(parsed.query, phrase)
    assert.equal(matchThemeCommand(phrase.toLowerCase()), null)
  }

  // Existing navigation commands are unaffected
  assert.equal(parseVoiceIntent('go home').type, 'navigate')
  assert.equal(parseVoiceIntent('scroll down').type, 'scroll')
})

test('sampleLeadII traces a Lead-II P-Q-R-S-T complex at 72 BPM', () => {
  assert.equal(WORKSPACE_LOADER_BPM, 72)
  assert.ok(Math.abs(WORKSPACE_LOADER_CYCLE_MS - 833.333) < 0.01)

  const baseline = sampleLeadII(0.02)
  const pWave = sampleLeadII(0.158)
  const qWave = sampleLeadII(0.272)
  const rWave = sampleLeadII(0.308)
  const sWave = sampleLeadII(0.344)
  const tWave = sampleLeadII(0.518)

  assert.ok(Math.abs(baseline) < 0.05)
  assert.ok(pWave > 0.12)
  assert.ok(qWave < -0.08)
  assert.ok(rWave > 0.9)
  assert.ok(sWave < -0.2)
  assert.ok(tWave > 0.2)
  assert.ok(rWave > pWave && rWave > tWave)
})

test('heartbeatPulse peaks on the R wave and stays quiet in diastole', () => {
  assert.ok(heartbeatPulse(0.308) > 0.9)
  assert.ok(heartbeatPulse(0.02) < 0.05)
  assert.ok(heartbeatPulse(0.7) < 0.05)
})

test('workspace loader holds through post-auth handoff and protected bootstrap', () => {
  assert.equal(isProtectedWorkspacePath('/doctor'), true)
  assert.equal(isProtectedWorkspacePath('/patient/history'), true)
  assert.equal(isProtectedWorkspacePath('/admin/audit'), true)
  assert.equal(isProtectedWorkspacePath('/signin'), false)
  assert.equal(isProtectedWorkspacePath('/'), false)

  assert.equal(
    shouldHoldWorkspaceLoader({
      handoffActive: true,
      loading: false,
      session: { access_token: 't' },
      profile: null,
      pathname: '/signin',
    }),
    true
  )

  assert.equal(
    shouldHoldWorkspaceLoader({
      loading: true,
      pathname: '/doctor',
    }),
    true
  )

  assert.equal(
    shouldHoldWorkspaceLoader({
      loading: false,
      session: { access_token: 't' },
      profile: null,
      pathname: '/patient',
    }),
    true
  )

  assert.equal(
    shouldHoldWorkspaceLoader({
      loading: true,
      pathname: '/',
    }),
    false
  )

  assert.equal(
    isWorkspaceSessionReady({
      loading: false,
      session: { access_token: 't' },
      profile: { role: 'doctor' },
      pathname: '/doctor',
    }),
    true
  )

  assert.equal(
    shouldHoldWorkspaceLoader({
      handoffActive: true,
      loading: false,
      session: { access_token: 't' },
      profile: { role: 'doctor' },
      pathname: '/doctor',
    }),
    false
  )

  assert.equal(
    shouldHoldWorkspaceLoader({
      handoffActive: true,
      loading: false,
      session: { access_token: 't' },
      profile: null,
      profileError: { status: 0 },
      pathname: '/signin',
    }),
    false
  )
})

test('workspace loader minimum hold and captions stay deterministic', () => {
  assert.equal(WORKSPACE_LOADER_MIN_MS, 960)
  assert.equal(WORKSPACE_LOADER_FADE_MS, 160)
  assert.equal(remainingHoldMs(1000, 1400, WORKSPACE_LOADER_MIN_MS), 560)
  assert.equal(remainingHoldMs(1000, 2200, WORKSPACE_LOADER_MIN_MS), 0)
  assert.equal(
    workspaceLoaderCaption({ handoffCaption: 'Checking clinical vitals...' }),
    'Checking clinical vitals...'
  )
  assert.equal(
    workspaceLoaderCaption({ profile: { role: 'patient' } }),
    'Preparing your Medistory workspace...'
  )
})

test('backend warmup starts immediately, coalesces in-flight pings, and rewarms after TTL', () => {
  assert.equal(shouldStartBackendWarmup({ lastWarmAt: 0, now: 10_000 }), true)
  assert.equal(
    shouldStartBackendWarmup({ lastWarmAt: 10_000, now: 10_500, inFlight: true, force: true }),
    false
  )
  assert.equal(
    shouldStartBackendWarmup({
      lastWarmAt: 10_000,
      now: 10_000 + BACKEND_WARM_TTL_MS - 1,
    }),
    false
  )
  assert.equal(
    shouldStartBackendWarmup({
      lastWarmAt: 10_000,
      now: 10_000 + BACKEND_WARM_TTL_MS,
    }),
    true
  )
  assert.equal(
    shouldStartBackendWarmup({ lastWarmAt: 10_000, now: 10_500, force: true }),
    true
  )
})

test('profileFromOnboard reuses the onboard payload as the session profile', () => {
  assert.equal(profileFromOnboard(null), null)
  assert.deepEqual(
    profileFromOnboard({
      id: 'u1',
      email: 'dr.meera@medistory-demo.org',
      role: 'doctor',
      full_name: 'Dr. Meera Nair',
      specialty: 'Internal Medicine',
      is_active: true,
      verification_status: 'pending',
    }),
    {
      id: 'u1',
      email: 'dr.meera@medistory-demo.org',
      role: 'doctor',
      full_name: 'Dr. Meera Nair',
      specialty: 'Internal Medicine',
      is_active: true,
      verification_status: 'pending',
    }
  )
})

test('doctor verification notice blocks pending and rejected clinicians', () => {
  assert.equal(normalizeDoctorVerificationStatus({ role: 'doctor' }), 'verified')
  assert.equal(
    normalizeDoctorVerificationStatus({ role: 'doctor', verification_status: 'pending' }),
    'pending'
  )
  assert.equal(isDoctorClinicallyBlocked({ role: 'admin', verification_status: 'pending' }), false)
  assert.equal(isDoctorClinicallyBlocked({ role: 'doctor', verification_status: 'pending' }), true)
  const pending = doctorVerificationNotice({ role: 'doctor', verification_status: 'pending' })
  assert.match(pending.message, /pending admin verification/i)
  const rejected = doctorVerificationNotice({ role: 'doctor', verification_status: 'rejected' })
  assert.match(rejected.title, /not approved/i)
  assert.equal(doctorVerificationNotice({ role: 'doctor', verification_status: 'verified' }), null)
})

test('csv export escapes quotes and formula injection prefixes', () => {
  assert.equal(csvSafeCell('=CMD()'), "'=CMD()")
  assert.equal(csvSafeCell('+1+1'), "'+1+1")
  assert.equal(csvSafeCell('@SUM(A1)'), "'@SUM(A1)")
  assert.equal(escapeCsvField('Meera, Nair'), '"Meera, Nair"')
  assert.equal(escapeCsvField('He said "hello"'), '"He said ""hello"""')
})

test('extractLatestVitals picks the most recent real readings and never invents values', () => {
  const empty = extractLatestVitals([])
  assert.equal(empty.temperature, null)
  assert.equal(empty.weight, null)
  assert.equal(empty.bloodPressure, null)
  assert.equal(empty.bloodSugar, null)

  const vitals = extractLatestVitals([
    { name: 'Body Temperature', value: '98.4', unit: '°F', event_date: '2025-02-10', category: 'vital' },
    { name: 'Temperature', value: '99.1', unit: '°F', event_date: '2026-12-18', category: 'vital' },
    { name: 'Weight', value: '72.5', unit: 'kg', event_date: '2026-11-02', category: 'vital' },
    { name: 'Blood Pressure', value: '128/82', unit: 'mmHg', event_date: '2026-12-10', category: 'vital' },
    { name: 'Blood Pressure', value: '140/90', unit: 'mmHg', event_date: '2024-05-01', category: 'vital' },
    { name: 'Fasting Glucose', value: '104', unit: 'mg/dL', event_date: '2026-12-15', category: 'lab' },
    { name: 'Temperature', value: '105', unit: '°F', event_date: '2026-12-20', verification_status: 'rejected' },
  ])

  assert.equal(vitals.temperature.value, '99.1 °F')
  assert.equal(vitals.temperature.formattedDate, 'Dec 18, 2026')
  assert.equal(vitals.weight.value, '72.5 kg')
  assert.equal(vitals.bloodPressure.value, '128/82 mmHg')
  assert.equal(vitals.bloodSugar.value, '104 mg/dL')
  assert.equal(vitals.bloodSugar.subtype, 'Fasting Glucose')
})

test('timelineAnatomy groups periods chronologically and syncs period + organ filters', () => {
  const facts = [
    { id: 'f1', name: 'Hypertension', category: 'diagnosis', event_date: '2024-07-12', document_id: 'd1' },
    { id: 'f2', name: 'HbA1c', value: '7.4', unit: '%', category: 'lab', event_date: '2025-03-04', document_id: 'd2' },
    { id: 'f3', name: 'TSH', value: '6.2', unit: 'mIU/L', category: 'lab', event_date: '2025-09-19', document_id: 'd3' },
  ]
  const documents = [
    { id: 'd1', filename: 'cardio_2024.pdf', document_date: '2024-07-12', processing_status: 'done' },
    { id: 'd2', filename: 'labs_mar_2025.pdf', document_date: '2025-03-04', processing_status: 'done' },
    { id: 'd3', filename: 'thyroid_sep_2025.pdf', document_date: '2025-09-19', processing_status: 'done' },
  ]

  const { years } = buildTimelinePeriods({ facts, documents })
  assert.deepEqual(years.map((y) => y.year), ['2025', '2024'])
  assert.equal(years[0].dates.length, 2)

  const only2024 = filterByPeriodAndRegion({ facts, documents, periodKey: 'year:2024' })
  assert.equal(only2024.filteredFacts.length, 1)
  assert.deepEqual(only2024.affectedRegions.map((r) => r.id), ['heart'])
  assert.deepEqual(only2024.filteredDocuments.map((d) => d.id), ['d1'])

  const onlyEndocrine = filterByPeriodAndRegion({ facts, documents, periodKey: 'all', regionId: 'endocrine' })
  assert.equal(onlyEndocrine.filteredFacts.length, 1)
  assert.equal(onlyEndocrine.filteredFacts[0].id, 'f3')
  assert.deepEqual(onlyEndocrine.filteredDocuments.map((d) => d.id), ['d3'])
})

test('mergeDoctorHistory merges backend patients and local views in chronological order', () => {
  const merged = mergeDoctorHistory(
    [
      { id: 'p1', full_name: 'Asha Rao', patient_code: 'SYN-1', created_at: '2026-01-01T10:00:00Z' },
      { id: 'p2', full_name: 'Ravi Kumar', patient_code: 'SYN-2', created_at: '2026-01-02T10:00:00Z' },
    ],
    [
      { id: 'p1', full_name: 'Asha Rao', patient_code: 'SYN-1', last_viewed_at: '2026-12-26T12:00:00Z', view_count: 3 },
    ]
  )
  assert.equal(merged.length, 2)
  assert.equal(merged[0].id, 'p1')
  assert.equal(merged[0].view_count, 3)
})

test('upload review helpers group facts, diseases, and discrepancies by document', () => {
  const facts = [
    {
      id: 'f1',
      document_id: 'd1',
      category: 'diagnosis',
      name: 'Type 2 diabetes',
      affected_body_parts: ['pancreas'],
      verification_status: 'unverified',
    },
    {
      id: 'f2',
      document_id: 'd2',
      category: 'lab',
      name: 'HbA1c',
      affected_body_parts: ['blood'],
      verification_status: 'verified',
    },
  ]
  const discrepancies = [
    { id: 'x1', fact_a: { document_id: 'd1' }, fact_b: { document_id: 'd2' } },
    { id: 'x2', fact_a: { document_id: 'd2' }, fact_b: null },
  ]
  const meta = documentReviewMeta(
    {
      id: 'd1',
      document_summary: 'Diabetes follow-up',
      diseases: ['Type 2 diabetes', 'Hypertension'],
      affected_body_parts: ['heart'],
    },
    facts
  )

  assert.equal(factsForDocument(facts, 'd1').length, 1)
  assert.deepEqual(discrepanciesForDocument(discrepancies, 'd1').map((d) => d.id), ['x1'])
  assert.deepEqual(meta.diseases, ['Type 2 diabetes', 'Hypertension'])
  assert.deepEqual(meta.bodyParts, ['heart', 'pancreas'])
  assert.equal(meta.unverifiedCount, 1)
  assert.equal(consentStatusLabel({ status: 'active' }), 'Consent active')
})

test('plain-English upload problem descriptions map cleanly to 3D body regions and timeline dates', () => {
  const sampleFacts = [
    {
      id: 'u1',
      category: 'condition',
      name: 'Right knee pain after fall',
      event_date: '2026-04-12',
      document_id: 'doc-knee',
      source_text: 'Reported on upload: Right knee pain after fall [Skeleton & Joints]',
      affected_body_parts: ['bones'],
    },
    {
      id: 'u2',
      category: 'condition',
      name: 'Severe migraine headaches',
      event_date: '2026-06-03',
      document_id: 'doc-neuro',
      source_text: 'Reported on upload: Severe migraine headaches',
    },
    {
      id: 'u3',
      category: 'condition',
      name: 'Chest tightness & high BP',
      event_date: '2026-06-03',
      document_id: 'doc-heart',
      source_text: 'Reported on upload: Chest tightness & high BP',
    },
    {
      id: 'u4',
      category: 'condition',
      name: 'Persistent cough and shortness of breath',
      event_date: '2025-11-20',
      document_id: 'doc-lung',
      source_text: 'Reported on upload: Persistent cough and shortness of breath',
    },
    {
      id: 'u5',
      category: 'condition',
      name: 'Thyroid follow-up and fatigue',
      event_date: '2025-11-20',
      document_id: 'doc-thyroid',
      source_text: 'Reported on upload: Thyroid follow-up and fatigue',
    },
    {
      id: 'u6',
      category: 'condition',
      name: 'Kidney stone pain and urine test',
      event_date: '2025-08-10',
      document_id: 'doc-renal',
      source_text: 'Reported on upload: Kidney stone pain and urine test',
    },
    {
      id: 'u7',
      category: 'condition',
      name: 'Fatty liver and high blood sugar',
      event_date: '2025-08-10',
      document_id: 'doc-meta',
      source_text: 'Reported on upload: Fatty liver and high blood sugar',
    },
  ]

  const allRegions = getAffectedRegionsForFacts(sampleFacts).map((r) => r.id)
  for (const expected of ['skeletal', 'neuro', 'heart', 'lungs', 'endocrine', 'renal', 'metabolic']) {
    assert.ok(allRegions.includes(expected), `Expected region ${expected} in ${allRegions.join(', ')}`)
  }

  const kneeOnly = filterByPeriodAndRegion({
    facts: sampleFacts,
    documents: [{ id: 'doc-knee', document_date: '2026-04-12' }],
    periodKey: 'date:2026-04-12',
  })
  assert.deepEqual(
    kneeOnly.affectedRegions.map((r) => r.id),
    ['skeletal']
  )
  assert.equal(kneeOnly.filteredDocuments.length, 1)
  assert.equal(kneeOnly.filteredDocuments[0].id, 'doc-knee')
})

test('evaluateAnatomyReadiness unlocks immediately for uploaded report with problem description', () => {
  const res = evaluateAnatomyReadiness({
    documents: [{ id: 'doc-1', processing_status: 'uploaded', document_summary: 'Chest tightness & high BP' }],
    facts: [
      {
        id: 'f-1',
        document_id: 'doc-1',
        category: 'condition',
        name: 'Chest tightness & high BP',
        source_text: 'Reported on upload: Chest tightness & high BP [Heart & Vessels]',
      },
    ],
  })
  assert.equal(res.ready, true)
  assert.equal(res.pendingCount, 1)
  assert.equal(res.hasFacts, true)
})

test('buildScrollingTimelineModel builds a continuous 10-year window and expands for older records', () => {
  const model = buildScrollingTimelineModel(['2025-06-15', '2024-02-29', { event_date: '2023-11-02' }, '2026-03', null, 'bad'], {
    currentYear: 2026,
  })
  assert.deepEqual(model.years.map((y) => y.value), ['2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'])
  assert.equal(model.years.find((y) => y.value === '2025').count, 1)
  assert.equal(model.years.find((y) => y.value === '2019').count, 0)
  assert.equal(model.totalCount, 4)
  assert.equal(model.months.length, 12)
  assert.equal(model.months.find((m) => m.value === '06').count, 1)
  assert.equal(model.months.find((m) => m.value === '03').count, 1)
  // Month = All lists exact recorded dates with day + month labels.
  assert.deepEqual(model.dates.map((d) => d.label), ['2 Nov 2023', '29 Feb 2024', '15 Jun 2025'])

  const older = buildScrollingTimelineModel(['2011-05-04'], { currentYear: 2026 })
  assert.equal(older.years[0].value, '2011')
  assert.equal(older.years[older.years.length - 1].value, '2026')

  const febLeap = buildScrollingTimelineModel(['2024-02-29', '2025-06-15'], { currentYear: 2026, selectedYear: '2024', selectedMonth: '02' })
  assert.equal(febLeap.dates.length, 29)
  assert.equal(febLeap.dates[28].count, 1)
  assert.equal(febLeap.dates[0].label, 'Thu 1')
  const febNonLeap = buildScrollingTimelineModel(['2024-02-29'], { currentYear: 2026, selectedYear: '2025', selectedMonth: '02' })
  assert.equal(febNonLeap.dates.length, 28)
  const june = buildScrollingTimelineModel(['2025-06-15', '2024-06-15'], { currentYear: 2026, selectedYear: '2025', selectedMonth: '06' })
  assert.equal(june.dates.length, 30)
  assert.equal(june.dates[14].count, 1)
  const months2024 = buildScrollingTimelineModel(['2025-06-15', '2024-06-15'], { currentYear: 2026, selectedYear: '2024' })
  assert.equal(months2024.months.find((m) => m.value === '06').count, 1)
  assert.deepEqual(months2024.dates.map((d) => d.label), ['15 Jun'])
})

test('computeDateRangeFromSelection maps year / month / day selections to inclusive ranges', () => {
  assert.deepEqual(computeDateRangeFromSelection({ year: 'all', month: 'all', day: 'all' }), { fromDate: '', toDate: '', label: 'All History' })
  assert.deepEqual(computeDateRangeFromSelection({ year: '2025' }), { fromDate: '2025-01-01', toDate: '2025-12-31', label: '2025' })
  assert.deepEqual(computeDateRangeFromSelection({ year: '2024', month: '02', day: 'all' }), { fromDate: '2024-02-01', toDate: '2024-02-29', label: 'Feb 2024' })
  assert.deepEqual(computeDateRangeFromSelection({ year: '2025', month: '02' }), { fromDate: '2025-02-01', toDate: '2025-02-28', label: 'Feb 2025' })
  assert.deepEqual(computeDateRangeFromSelection({ year: '2025', month: '06', day: '15' }), { fromDate: '2025-06-15', toDate: '2025-06-15', label: '15 Jun 2025' })
  assert.equal(describeScrollingSelection({ year: '2025', month: '06', day: '15' }), 'June 15, 2025')
})

test('matchesScrollingSelection filters by year, month and exact day', () => {
  const all = { year: 'all', month: 'all', day: 'all' }
  assert.equal(matchesScrollingSelection('2025-06-15', all), true)
  assert.equal(matchesScrollingSelection(null, all), true)
  assert.equal(matchesScrollingSelection('2025-06-15', { year: '2025' }), true)
  assert.equal(matchesScrollingSelection('2024-06-15', { year: '2025' }), false)
  assert.equal(matchesScrollingSelection({ event_date: '2025-06-15' }, { year: '2025', month: '06' }), true)
  assert.equal(matchesScrollingSelection('2025-07-15', { year: '2025', month: '06' }), false)
  assert.equal(matchesScrollingSelection('2025-06-15', { year: '2025', month: '06', day: '15' }), true)
  assert.equal(matchesScrollingSelection('2025-06-16', { year: '2025', month: '06', day: '15' }), false)
  assert.equal(matchesScrollingSelection('2024-02-29', { year: '2024', month: '02', day: '29' }), true)
  assert.equal(matchesScrollingSelection(null, { year: '2025' }), false)
  // Coarser precision records stay visible inside their known span.
  assert.equal(matchesScrollingSelection('2025', { year: '2025', month: '06' }), true)
  assert.equal(matchesScrollingSelection('2025-06', { year: '2025', month: '06', day: '15' }), true)
  assert.equal(matchesScrollingSelection('2025-05', { year: '2025', month: '06' }), false)
})

test('timelineAnatomy selection filter supports month-level scrolling selections', () => {
  const facts = [
    { id: 'a', event_date: '2025-06-15', name: 'Hypertension', category: 'diagnosis' },
    { id: 'b', event_date: '2025-07-02', name: 'Asthma', category: 'diagnosis' },
    { id: 'c', event_date: '2024-06-15', name: 'Knee pain', category: 'diagnosis' },
  ]
  const june2025 = filterByPeriodAndRegion({ facts, documents: [], selection: { year: '2025', month: '06', day: 'all' } })
  assert.deepEqual(june2025.periodFacts.map((f) => f.id), ['a'])
  const day = filterByPeriodAndRegion({ facts, documents: [], selection: { year: '2025', month: '06', day: '15' } })
  assert.deepEqual(day.periodFacts.map((f) => f.id), ['a'])
  const allSel = filterByPeriodAndRegion({ facts, documents: [], selection: { year: 'all', month: 'all', day: 'all' } })
  assert.equal(allSel.periodFacts.length, 3)
})


const SAMPLE_ATLAS_PARTS = [
  { id: 'FJ3275', system: 'skeletal', name: 'Left patella' },
  { id: 'FJ3381', system: 'skeletal', name: 'Right patella' },
  { id: 'FJ3259', system: 'skeletal', name: 'Left femur' },
  { id: 'FJ3365', system: 'skeletal', name: 'Right femur' },
  { id: 'FJ3282', system: 'skeletal', name: 'Left tibia' },
  { id: 'FJ3387', system: 'skeletal', name: 'Right tibia' },
  { id: 'FJ3178', system: 'skeletal', name: 'Body of sternum' },
  { id: 'FJ3228', system: 'skeletal', name: 'Left first rib' },
  { id: 'FJ3330', system: 'skeletal', name: 'Right first rib' },
  { id: 'FJ2422', system: 'cardiac', name: 'Cavity of left ventricle' },
  { id: 'FJ3411', system: 'arterial', name: 'Arch of aorta' },
  { id: 'FJ3145', system: 'urinary', name: 'Left kidney' },
  { id: 'FJ3147', system: 'urinary', name: 'Right kidney' },
  { id: 'FIT:thyroid-male', system: 'endocrine', name: 'Thyroid gland' },
]

test('anatomyHighlightMatcher: left leg knee injury highlights ONLY left knee/femur/tibia and NOT right side', () => {
  assert.equal(detectLaterality('left leg knee injury'), 'left')
  assert.equal(detectLaterality('Right knee pain'), 'right')
  assert.equal(detectLaterality('bilateral knee pain'), null)

  const kneeFact = {
    id: 'f-knee',
    category: 'condition',
    name: 'left leg knee injury',
    source_text: 'Reported on upload: left leg knee injury',
    affected_body_parts: ['skeletal'],
    verification_status: 'verified',
  }

  const match = matchFindingToParts(kneeFact, SAMPLE_ATLAS_PARTS)
  assert.equal(match.localized, true)
  assert.equal(match.targetKey, 'knee')
  assert.deepEqual(match.partIds.sort(), ['FJ3259', 'FJ3275', 'FJ3282'])
  assert.deepEqual(match.beaconPartIds, ['FJ3275'])

  const result = computeAnatomyHighlights({
    parts: SAMPLE_ATLAS_PARTS,
    facts: [kneeFact],
    selectedRegionId: 'skeletal',
    regionChosen: true,
  })
  assert.equal(result.conditionHighlights['FJ3275'], 'high')
  assert.equal(result.conditionHighlights['FJ3259'], 'high')
  assert.equal(result.conditionHighlights['FJ3282'], 'high')
  assert.equal(result.conditionHighlights['FJ3381'], undefined)
  assert.equal(result.conditionHighlights['FJ3365'], undefined)
  assert.equal(result.conditionHighlights['FJ3387'], undefined)
  assert.equal(result.focusBeacons.length, 1)
  assert.deepEqual(result.focusBeacons[0].partIds, ['FJ3275'])
  assert.equal(result.focusBeacons[0].color, '#EF4444')
})

test('anatomyHighlightMatcher: right-panel Body System clicks with 0 records highlight system meshes in selection', () => {
  const result = computeAnatomyHighlights({
    parts: SAMPLE_ATLAS_PARTS,
    facts: [],
    selectedRegionId: 'renal',
    regionChosen: true,
  })
  assert.deepEqual(result.selectedPartIds.sort(), ['FJ3145', 'FJ3147'])
  assert.deepEqual(result.conditionHighlights, {})
})

test('anatomyHighlightMatcher: Substructure chip clicks highlight exact substructure meshes', () => {
  const ribParts = matchSubstructureToParts({ id: 'ribcage', regionId: 'skeletal', layer: 'skeleton' }, SAMPLE_ATLAS_PARTS)
  assert.deepEqual(ribParts.map((p) => p.id).sort(), ['FJ3178', 'FJ3228', 'FJ3330'])

  const result = computeAnatomyHighlights({
    parts: SAMPLE_ATLAS_PARTS,
    facts: [],
    selectedRegionId: 'skeletal',
    regionChosen: true,
    activeSubstructure: { id: 'ribcage', regionId: 'skeletal', layer: 'skeleton' },
  })
  assert.deepEqual(result.selectedPartIds.sort(), ['FJ3178', 'FJ3228', 'FJ3330'])
})

const NERVE_ATLAS_PARTS = [
  { id: 'ZA:nerve-sciatic-l', system: 'nervous', name: 'Left sciatic nerve' },
  { id: 'ZA:nerve-sciatic-r', system: 'nervous', name: 'Right sciatic nerve' },
  { id: 'ZA:nerve-facial-l', system: 'nervous', name: 'Left facial nerve (VII)' },
  { id: 'ZA:nerve-facial-r', system: 'nervous', name: 'Right facial nerve (VII)' },
  { id: 'ZA:nerve-trigeminal-l', system: 'nervous', name: 'Left trigeminal nerve (V)' },
  { id: 'ZA:nerve-trigeminal-r', system: 'nervous', name: 'Right trigeminal nerve (V)' },
  { id: 'ZA:nerve-axillary-l', system: 'nervous', name: 'Left axillary nerve' },
  { id: 'ZA:nerve-axillary-r', system: 'nervous', name: 'Right axillary nerve' },
  { id: 'ZA:nerve-tibial-l', system: 'nervous', name: 'Left tibial nerve' },
  { id: 'ZA:nerve-tibial-r', system: 'nervous', name: 'Right tibial nerve' },
  { id: 'FJ1806', system: 'nervous', name: 'White matter of right cerebral hemisphere' },
  { id: 'FJ1758', system: 'nervous', name: 'White matter of left cerebral hemisphere' },
  { id: 'FIT:thyroid-male', system: 'endocrine', name: 'Thyroid gland' },
  { id: 'FJ2422', system: 'cardiac', name: 'Cavity of left ventricle' },
  { id: 'FJ-stomach', system: 'digestive', name: 'Stomach' },
]

test('anatomyHighlightMatcher: sciatica highlights only the sided sciatic nerve, not the facial nerve', () => {
  const fact = {
    id: 'sciatica',
    category: 'diagnosis',
    name: 'Right Sciatica',
    source_text: 'Diagnosis: Sciatica',
    affected_body_parts: ['brain'],
    verification_status: 'verified',
  }
  const match = matchFindingToParts(fact, NERVE_ATLAS_PARTS)
  assert.equal(match.targetKey, 'sciatic_nerve')
  assert.deepEqual(match.partIds, ['ZA:nerve-sciatic-r'])
  assert.equal(match.partIds.includes('ZA:nerve-facial-r'), false)
  assert.equal(match.partIds.includes('ZA:nerve-facial-l'), false)
})

test('anatomyHighlightMatcher: peripheral neuropathy highlights foot/leg nerves instead of cerebrum', () => {
  const fact = {
    id: 'pn',
    category: 'diagnosis',
    name: 'Peripheral neuropathy',
    source_text: 'Diagnosis: Peripheral neuropathy',
    affected_body_parts: ['brain'],
    verification_status: 'verified',
  }
  const match = matchFindingToParts(fact, NERVE_ATLAS_PARTS)
  assert.equal(match.targetKey, 'peripheral_nerves')
  assert.ok(match.partIds.includes('ZA:nerve-sciatic-l'))
  assert.ok(match.partIds.includes('ZA:nerve-tibial-r'))
  assert.equal(match.partIds.includes('FJ1806'), false)
  assert.equal(match.partIds.includes('FJ1758'), false)
})

test('anatomyHighlightMatcher: Bell palsy and trigeminal neuralgia highlight cranial nerves, not cerebrum', () => {
  const bells = matchFindingToParts(
    {
      category: 'diagnosis',
      name: "Right Bell's palsy",
      source_text: "Diagnosis: Bell's palsy",
      affected_body_parts: ['brain'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(bells.targetKey, 'facial_nerve')
  assert.deepEqual(bells.partIds, ['ZA:nerve-facial-r'])
  assert.equal(bells.partIds.includes('FJ1806'), false)

  const trigeminal = matchFindingToParts(
    {
      category: 'diagnosis',
      name: 'Right Trigeminal neuralgia',
      source_text: 'Diagnosis: Trigeminal neuralgia',
      affected_body_parts: ['brain'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(trigeminal.targetKey, 'trigeminal_nerve')
  assert.deepEqual(trigeminal.partIds, ['ZA:nerve-trigeminal-r'])
})

test('anatomyHighlightMatcher: axillary nerve check highlights the shoulder nerve, not cerebrum', () => {
  const match = matchFindingToParts(
    {
      category: 'observation',
      name: 'Right Axillary nerve check',
      source_text: 'Axillary nerve check: Regimental badge sensation intact',
      affected_body_parts: ['brain'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(match.targetKey, 'axillary_nerve')
  assert.deepEqual(match.partIds, ['ZA:nerve-axillary-r'])
  assert.equal(match.partIds.includes('FJ1806'), false)
})

test('anatomyHighlightMatcher: levothyroxine highlights thyroid and trigeminal MRI does not highlight heart', () => {
  const thyroid = matchFindingToParts(
    {
      category: 'medication',
      name: 'Levothyroxine',
      source_text: 'Levothyroxine 25 mcg, Once daily empty stomach, 30 days',
      affected_body_parts: ['thyroid', 'stomach'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(thyroid.targetKey, 'thyroid')
  assert.deepEqual(thyroid.partIds, ['FIT:thyroid-male'])

  const mri = matchFindingToParts(
    {
      category: 'observation',
      name: 'MRI brain (FIESTA)',
      value: 'Mild vascular loop near CN V root',
      source_text: 'MRI brain (FIESTA): Mild vascular loop near CN V root',
      affected_body_parts: ['brain', 'heart'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(mri.partIds.includes('FJ2422'), false)
})

test('anatomyHighlightMatcher: Vitamin B12 deficiency maps onto the neuro/brain region', () => {
  const match = matchFindingToParts(
    {
      category: 'diagnosis',
      name: 'Vitamin B12 deficiency',
      source_text: 'Diagnosis: Vitamin B12 deficiency',
      affected_body_parts: ['brain'],
    },
    NERVE_ATLAS_PARTS
  )
  assert.equal(match.targetKey, 'brain')
  assert.ok(match.partIds.includes('FJ1806') || match.partIds.includes('FJ1758'))
})

test('timeline regions keep sciatica and B12 on neuro and ignore incidental vascular/stomach phrasing', () => {
  const regions = getAffectedRegionsForFacts([
    { id: 's1', name: 'Right Sciatica', category: 'diagnosis', affected_body_parts: ['brain'], verification_status: 'verified' },
    { id: 'b1', name: 'Vitamin B12 deficiency', category: 'diagnosis', affected_body_parts: ['brain'], verification_status: 'verified' },
    {
      id: 'm1',
      name: 'MRI brain (FIESTA)',
      category: 'observation',
      source_text: 'Mild vascular loop near CN V root',
      affected_body_parts: ['brain'],
      verification_status: 'verified',
    },
    {
      id: 'l1',
      name: 'Levothyroxine',
      category: 'medication',
      source_text: 'Once daily empty stomach',
      affected_body_parts: ['thyroid'],
      verification_status: 'verified',
    },
  ]).map((r) => r.id)
  assert.ok(regions.includes('neuro'))
  assert.ok(regions.includes('endocrine'))
  assert.equal(regions.includes('heart'), false)
  assert.equal(regions.includes('metabolic'), false)
})

test('already processed reports skip re-analysis and identity warnings are recognized', () => {
  assert.equal(alreadyProcessed({ processing_status: 'done' }), true)
  assert.equal(alreadyProcessed({ processing_status: 'failed' }), false)
  assert.equal(
    shouldConfirmIdentity(
      "Patient identity warning: document mentions 'Rohan', which differs from selected patient 'Akhil'. Confirm patient identity to proceed."
    ),
    true
  )
  assert.equal(shouldConfirmIdentity('Processing failed: TimeoutError'), false)
})
