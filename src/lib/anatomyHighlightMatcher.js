import { classifyFactContext } from './anatomyGating.js'
import { CLINICAL_BODY_REGIONS } from './timelineAnatomy.js'

export const CLINICAL_HIGHLIGHT_COLORS = {
  documented: '#EF4444',
  medication: '#F59E0B',
  lab: '#3B82F6',
  selection: '#3B82F6',
}

const STATUS_TO_SEVERITY = {
  documented: 'high',
  medication: 'moderate',
  lab: 'low',
}

const SEVERITY_RANK = {
  low: 1,
  moderate: 2,
  high: 3,
}

const SEVERITY_COLOR = {
  high: CLINICAL_HIGHLIGHT_COLORS.documented,
  moderate: CLINICAL_HIGHLIGHT_COLORS.medication,
  low: CLINICAL_HIGHLIGHT_COLORS.lab,
}

export function recommendedLayerForRegion(regionId) {
  switch (regionId) {
    case 'skeletal':
      return 'skeleton'
    case 'neuro':
      return 'nerves'
    case 'heart':
    case 'lungs':
    case 'renal':
    case 'metabolic':
    case 'endocrine':
      return 'organs'
    default:
      return 'all'
  }
}

export function detectLaterality(text) {
  const s = String(text || '').toLowerCase()
  if (/\b(bilateral|both\s+(feet|hands|sides|legs|arms|knees))\b/.test(s)) return null
  const hasLeft = /\bleft(?:-sided)?\b|\blt\b/.test(s)
  const hasRight = /\bright(?:-sided)?\b|\brt\b/.test(s)
  if (hasLeft && !hasRight) return 'left'
  if (hasRight && !hasLeft) return 'right'
  return null
}

const STEM_KEYWORDS = new Set([
  'card',
  'hypertens',
  'atorva',
  'hormon',
  'diabet',
  'pancrea',
  'abdom',
  'digest',
  'respirat',
  'wheez',
  'osteo',
  'bronch',
  'neuro',
])

export function keywordMatches(hay, kw) {
  const keyword = String(kw || '')
    .toLowerCase()
    .trim()
  const blob = String(hay || '').toLowerCase()
  if (!keyword || !blob) return false
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (keyword.includes(' ')) {
    return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`).test(blob)
  }
  if (STEM_KEYWORDS.has(keyword)) {
    return new RegExp(`(?<![a-z0-9])${escaped}`).test(blob)
  }
  return new RegExp(`(?<![a-z0-9])${escaped}s?(?![a-z0-9])`).test(blob)
}

function stripIncidentalPhrasing(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\bon an empty stomach\b/g, ' ')
    .replace(/\bempty stomach\b/g, ' ')
    .replace(/\bvascular loop\b/g, ' ')
    .replace(/\bcheck sodium\/?liver tests\b/g, ' ')
    .replace(/\bliver tests\b/g, ' ')
}

export function getPartLaterality(part) {
  const name = String(part?.name || '').toLowerCase()
  const hasLeftName = /\bleft\b/.test(name)
  const hasRightName = /\bright\b/.test(name)
  if (hasLeftName && !hasRightName) return 'left'
  if (hasRightName && !hasLeftName) return 'right'
  const id = String(part?.id || '').toLowerCase()
  if (/(?:_|-)(?:l|left)$/.test(id)) return 'left'
  if (/(?:_|-)(?:r|right)$/.test(id)) return 'right'
  return null
}

export function filterByLaterality(matchedParts, laterality) {
  if (!laterality || !Array.isArray(matchedParts) || matchedParts.length === 0) {
    return matchedParts || []
  }
  const sided = matchedParts.filter((p) => getPartLaterality(p) === laterality)
  return sided.length > 0 ? sided : matchedParts
}

function isRealCardiacPart(p) {
  if (!p) return false
  const name = String(p.name || '')
  if (p.system === 'cardiac') {
    if (/^(third|fourth|left lateral|right lateral)\s+ventricle$/i.test(name)) return false
    if (/interventricular foramen/i.test(name)) return false
    return true
  }
  return /\bheart\b|cardiac|myocard|coronary/i.test(name)
}

function isTrueSkeletalBone(p) {
  if (!p) return false
  if (p.system !== 'skeletal') return false
  // Male atlas tags a few tendons/muscles under skeletal (e.g. tibialis anterior, fibularis, subscapularis)
  return !/\b(tibialis|fibularis|iliotibial|subscapularis|levator scapulae|muscle|tendon)\b/i.test(
    String(p.name || '')
  )
}

const REGION_PART_MATCHERS = {
  heart: (p) => isRealCardiacPart(p) || (p.system === 'arterial' && /\baorta\b/i.test(p.name)),
  neuro: (p) => p.system === 'brain' || p.system === 'nervous',
  endocrine: (p) => p.system === 'endocrine' || /thyroid gland|parathyroid/i.test(p.name),
  metabolic: (p) =>
    p.system === 'digestive' &&
    /\b(liver|hepatic|pancrea|stomach|gallbladder|biliary)\b/i.test(p.name) &&
    !/\b(vein|artery|arterial)\b/i.test(p.name),
  renal: (p) => p.system === 'urinary' && /\b(kidney|renal|ureter)\b/i.test(p.name),
  skeletal: (p) => isTrueSkeletalBone(p),
  lungs: (p) =>
    p.system === 'respiratory' &&
    !/thyroid cartilage/i.test(p.name) &&
    /\b(lung|bronch|trachea|hilum|lingula|lobe|pleura)\b/i.test(p.name),
}

export function matchRegionToParts(regionId, parts = []) {
  const matcher = REGION_PART_MATCHERS[regionId]
  if (!matcher || !Array.isArray(parts)) return []
  const matched = parts.filter(matcher)
  if (matched.length > 0) return matched
  // Safe fallback for lungs if respiratory parts have alternate labels
  if (regionId === 'lungs') {
    return parts.filter((p) => p.system === 'respiratory')
  }
  return []
}

export function regionForAtlasPart(part) {
  if (!part) return null
  for (const id of ['endocrine', 'renal', 'metabolic', 'heart', 'lungs', 'neuro', 'skeletal']) {
    if (REGION_PART_MATCHERS[id](part)) return id
  }
  return null
}

const SUBSTRUCTURE_MATCHERS = {
  'heart-ventricles': (parts) =>
    parts.filter((p) => isRealCardiacPart(p) || (p.system === 'arterial' && /\baorta\b/i.test(p.name))),
  'lungs-bilateral': (parts) => matchRegionToParts('lungs', parts),
  cerebrum: (parts) => {
    const brain = parts.filter(
      (p) =>
        p.system === 'brain' ||
        (p.system === 'nervous' && /brain|cerebr|cortex|gyrus|cerebell|pons|medulla|fornix|hippocamp/i.test(p.name))
    )
    return brain.length ? brain : parts.filter((p) => p.system === 'nervous')
  },
  thyroid: (parts) =>
    parts.filter((p) => /thyroid gland|parathyroid/i.test(p.name) || (p.system === 'endocrine' && /thyroid/i.test(p.name))),
  'liver-stomach': (parts) =>
    parts.filter(
      (p) =>
        p.system === 'digestive' &&
        /\b(liver|hepatic|pancrea|stomach|gallbladder)\b/i.test(p.name) &&
        !/\b(vein|artery|arterial)\b/i.test(p.name)
    ),
  kidneys: (parts) => parts.filter((p) => p.system === 'urinary' && /\b(kidney|renal|ureter)\b/i.test(p.name)),
  'spinal-cord': (parts) =>
    parts.filter((p) => p.system === 'nervous' && /spinal\s*cord|cervical|thoracic|lumbar|sacral/i.test(p.name)),
  'brachial-nerve': (parts) =>
    parts.filter((p) => p.system === 'nervous' && /brachial|median|radial|ulnar|axillary|musculocutaneous/i.test(p.name)),
  'sciatic-nerve': (parts) =>
    parts.filter((p) => p.system === 'nervous' && /sciatic|femoral|tibial|fibular|peroneal|obturator/i.test(p.name)),
  cranium: (parts) =>
    parts.filter(
      (p) =>
        isTrueSkeletalBone(p) &&
        /\b(cranium|skull|mandible|maxilla|frontal bone|parietal bone|temporal bone|occipital bone|zygomatic|nasal|sphenoid)\b/i.test(
          p.name
        )
    ),
  ribcage: (parts) =>
    parts.filter((p) => isTrueSkeletalBone(p) && /\b(rib|ribs|sternum|manubrium|xiphoid|costal)\b/i.test(p.name)),
  pelvis: (parts) =>
    parts.filter((p) => isTrueSkeletalBone(p) && /\b(hip bone|ilium|ischium|pubis|sacrum|coccyx|pelvis)\b/i.test(p.name)),
  femur: (parts) =>
    parts.filter(
      (p) =>
        (isTrueSkeletalBone(p) || p.system === 'connective') &&
        /\b(patella|patellar|knee|femur|tibia)\b/i.test(p.name)
    ),
  pectorals: (parts) =>
    parts.filter((p) => (p.system === 'muscular' || p.system === 'donor-muscle') && /pectoralis/i.test(p.name)),
  deltoid: (parts) =>
    parts.filter((p) => (p.system === 'muscular' || p.system === 'donor-muscle') && /deltoid/i.test(p.name)),
  'rectus-abdominis': (parts) =>
    parts.filter(
      (p) =>
        (p.system === 'muscular' || p.system === 'donor-muscle') &&
        /rectus abdominis|oblique|transversus abdominis/i.test(p.name) &&
        !/extraocular/i.test(p.name)
    ),
  quadriceps: (parts) =>
    parts.filter(
      (p) =>
        (p.system === 'muscular' || p.system === 'donor-muscle') &&
        /quadriceps|vastus|rectus femoris/i.test(p.name)
    ),
}

export function matchSubstructureToParts(substructure, parts = []) {
  if (!substructure || !Array.isArray(parts) || parts.length === 0) return []
  // Direct atlas part ID (when user clicked directly on a 3D mesh)
  const direct = parts.find((p) => p.id === substructure.id)
  if (direct) return [direct]

  const matcher = SUBSTRUCTURE_MATCHERS[substructure.id]
  if (matcher) {
    const matched = matcher(parts)
    if (matched.length > 0) return matched
  }
  if (substructure.regionId) {
    return matchRegionToParts(substructure.regionId, parts)
  }
  return []
}

const FINDING_TARGET_RULES = [
  {
    key: 'sciatic_nerve',
    layer: 'nerves',
    pattern: /\b(sciatica|sciatic)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /sciatic nerve/i.test(p.name)),
    fallbackParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /lumbar|sacral|spinal\s*cord/i.test(p.name)),
  },
  {
    key: 'facial_nerve',
    layer: 'nerves',
    pattern: /\b(bell'?s?\s*palsy|facial palsy|facial nerve)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /facial nerve/i.test(p.name)),
    fallbackParts: (parts) =>
      parts.filter((p) => (p.system === 'nervous' || p.system === 'brain') && /facial|pons|cranial/i.test(p.name)),
  },
  {
    key: 'trigeminal_nerve',
    layer: 'nerves',
    pattern: /\b(trigeminal|cn\s*v)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /trigeminal nerve/i.test(p.name)),
    fallbackParts: (parts) =>
      parts.filter((p) => (p.system === 'nervous' || p.system === 'brain') && /trigeminal|pons/i.test(p.name)),
  },
  {
    key: 'axillary_nerve',
    layer: 'nerves',
    pattern: /\baxillary nerve\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /axillary nerve/i.test(p.name)),
    fallbackParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /brachial plexus|c\s*5|c5/i.test(p.name)),
  },
  {
    key: 'peripheral_nerves',
    layer: 'nerves',
    pattern: /\b(peripheral neuropathy|polyneuropathy|neuropathy|sural)\b/i,
    matchParts: (parts) =>
      parts.filter(
        (p) =>
          p.system === 'nervous' &&
          /sciatic|tibial nerve|fibular nerve|peroneal|sural/i.test(p.name)
      ),
    fallbackParts: (parts) =>
      parts.filter((p) => p.system === 'nervous' && /lumbar|sacral|spinal\s*cord/i.test(p.name)),
  },
  {
    key: 'knee',
    layer: 'skeleton',
    pattern: /\b(knee|knees|patella|patellar|acl|mcl|pcl|lcl|meniscus|meniscal|cruciate)\b/i,
    matchParts: (parts) =>
      parts.filter(
        (p) =>
          (isTrueSkeletalBone(p) || p.system === 'connective') &&
          /\b(patella|patellar|knee|femur|tibia)\b/i.test(p.name)
      ),
    matchBeaconParts: (matched) => {
      const focal = matched.filter((p) => /\b(patella|patellar|knee)\b/i.test(p.name))
      return focal.length ? focal : matched
    },
  },
  {
    key: 'ankle_foot',
    layer: 'skeleton',
    pattern: /\b(ankle|foot|feet|heel|toe|toes|talus|calcaneus|plantar|metatarsal|achilles)\b/i,
    matchParts: (parts) => {
      const foot = parts.filter(
        (p) =>
          isTrueSkeletalBone(p) &&
          /\b(talus|calcaneus|tarsal|metatars|cuboid|navicular|cuneiform)\b|toe\b/i.test(p.name)
      )
      return foot.length
        ? foot
        : parts.filter((p) => isTrueSkeletalBone(p) && /\b(tibia|fibula)\b/i.test(p.name))
    },
    matchBeaconParts: (matched) => {
      const focal = matched.filter((p) => /\b(talus|calcaneus)\b/i.test(p.name))
      return focal.length ? focal : matched
    },
  },
  {
    key: 'leg_shin',
    layer: 'skeleton',
    pattern: /\b(shin|tibia|fibula|calf|thigh|femur|leg\s*(fracture|injury|pain|break|sprain))\b/i,
    matchParts: (parts) =>
      parts.filter((p) => isTrueSkeletalBone(p) && /\b(femur|tibia|fibula|patella)\b/i.test(p.name)),
  },
  {
    key: 'hip_pelvis',
    layer: 'skeleton',
    pattern: /\b(hip|pelvis|pelvic|groin|ilium|iliac|acetabulum|ischium|pubis|sacroiliac)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => isTrueSkeletalBone(p) && /\b(hip bone|ilium|ischium|pubis|sacrum)\b/i.test(p.name)),
  },
  {
    key: 'shoulder',
    layer: 'skeleton',
    pattern: /\b(shoulder|rotator\s*cuff|clavicle|collarbone|scapula|acromion)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => isTrueSkeletalBone(p) && /\b(clavicle|scapula|humerus)\b/i.test(p.name)),
    matchBeaconParts: (matched) => {
      const focal = matched.filter((p) => /\b(clavicle|scapula)\b/i.test(p.name))
      return focal.length ? focal : matched
    },
  },
  {
    key: 'arm_hand',
    layer: 'skeleton',
    pattern: /\b(arm|elbow|forearm|wrist|hand|finger|thumb|humerus|radius|ulna|carpal|metacarpal)\b/i,
    matchParts: (parts) =>
      parts.filter(
        (p) =>
          isTrueSkeletalBone(p) &&
          /\b(humerus|radius|ulna|carpal|metacarp)\b|finger\b|thumb\b/i.test(p.name)
      ),
  },
  {
    key: 'spine',
    layer: 'skeleton',
    pattern: /\b(spine|spinal|back\s*pain|lower\s*back|upper\s*back|lumbar|cervical|thoracic|vertebra|vertebrae|disc|herniated|scoliosis)\b/i,
    matchParts: (parts) =>
      parts.filter(
        (p) =>
          (isTrueSkeletalBone(p) && /\b(vertebra|sacrum|atlas|axis)\b/i.test(p.name)) ||
          (p.system === 'nervous' && /spinal\s*cord/i.test(p.name))
      ),
  },
  {
    key: 'skull_jaw',
    layer: 'skeleton',
    pattern: /\b(skull|cranium|cranial|jaw|mandible|tmj|maxilla)\b/i,
    matchParts: (parts) => SUBSTRUCTURE_MATCHERS.cranium(parts),
  },
  {
    key: 'rib_sternum',
    layer: 'skeleton',
    pattern: /\b(rib|ribs|ribcage|rib\s*cage|sternum|costal)\b/i,
    matchParts: (parts) => SUBSTRUCTURE_MATCHERS.ribcage(parts),
  },
  {
    key: 'heart',
    layer: 'organs',
    pattern: /\b(heart|cardiac|myocard|coronary|angina|chest\s*pain|chest\s*tightness|arrhythmia|atrial|hypertension|high\s*bp|blood\s*pressure|cholesterol|lipid|ldl|ecg|ekg)\b/i,
    matchParts: (parts) => matchRegionToParts('heart', parts),
  },
  {
    key: 'lungs',
    layer: 'organs',
    pattern: /\b(lung|lungs|pulmonary|respiratory|asthma|bronch|pneumonia|copd|cough|shortness\s*of\s*breath|dyspnea|wheez|trachea|pleura|spo2)\b/i,
    matchParts: (parts) => matchRegionToParts('lungs', parts),
  },
  {
    key: 'brain',
    layer: 'nerves',
    pattern: /\b(brain|migraine|headache|stroke|seizure|epilep|concussion|cerebr|dizziness|vertigo|eeg|b12|cobalamin)\b/i,
    matchParts: (parts) => SUBSTRUCTURE_MATCHERS.cerebrum(parts),
  },
  {
    key: 'nerve',
    layer: 'nerves',
    pattern: /\b(nerve|tingling|numbness|neuralgia|brachial\s*plexus)\b/i,
    matchParts: (parts) => {
      const named = parts.filter((p) => p.system === 'nervous' && /\bnerve\b/i.test(p.name))
      return named.length ? named : parts.filter((p) => p.system === 'nervous' && /spinal\s*cord/i.test(p.name))
    },
  },
  {
    key: 'liver',
    layer: 'organs',
    pattern: /\b(liver|fatty\s*liver|hepatic|cirrhosis|hepatitis|alt|ast|bilirubin|gallbladder|jaundice)\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'digestive' && /\b(liver|hepatic|gallbladder|biliary)\b/i.test(p.name)),
  },
  {
    key: 'pancreas_stomach',
    layer: 'organs',
    pattern: /\b(pancreas|pancreatic|diabetes|hba1c|glucose|blood\s*sugar|insulin|glycemic|gastric|gastritis|ulcer|gerd|acid\s*reflux)\b|(?<!empty )\bstomach\b/i,
    matchParts: (parts) =>
      parts.filter((p) => p.system === 'digestive' && /\b(pancrea|stomach|gastric)\b/i.test(p.name)),
  },
  {
    key: 'kidney',
    layer: 'organs',
    pattern: /\b(kidney|kidneys|renal|creatinine|egfr|nephro|ureter|uti|urinary)\b/i,
    matchParts: (parts) => matchRegionToParts('renal', parts),
  },
  {
    key: 'thyroid',
    layer: 'organs',
    pattern: /\b(thyroid|tsh|t3|t4|hypothyroid|hyperthyroid|goiter|endocrine|levothyroxine|thyroxine)\b/i,
    matchParts: (parts) => matchRegionToParts('endocrine', parts),
  },
]

function buildFactText(fact, { includeStoredParts = false } = {}) {
  if (!fact) return ''
  const bodyParts = includeStoredParts
    ? Array.isArray(fact.affected_body_parts)
      ? fact.affected_body_parts.join(' ')
      : fact.affected_body_parts || ''
    : ''
  return stripIncidentalPhrasing(
    [fact.name, fact.normalized_name, fact.value, fact.source_text, fact.laterality, bodyParts]
      .filter(Boolean)
      .join(' ')
  )
}

export function matchFindingToParts(fact, parts = []) {
  if (!fact || !Array.isArray(parts) || parts.length === 0) {
    return { partIds: [], beaconPartIds: [], localized: false, targetKey: null, layer: null }
  }
  if (String(fact.category || '').toLowerCase() === 'followup') {
    const followupText = buildFactText(fact)
    if (!/\b(sciatica|neuropathy|palsy|neuralgia|epilepsy|migraine|fracture|diabetes|hypertension)\b/i.test(followupText)) {
      return { partIds: [], beaconPartIds: [], localized: false, targetKey: null, layer: null }
    }
  }

  const clinicalText = buildFactText(fact)
  const laterality = detectLaterality(
    [fact.laterality, fact.name, fact.source_text, fact.value].filter(Boolean).join(' ')
  )

  const tryRules = (text) => {
    for (const rule of FINDING_TARGET_RULES) {
      if (!rule.pattern.test(text)) continue
      const rawMatched = rule.matchParts(parts)
      let matched = filterByLaterality(rawMatched, laterality)
      if (matched.length === 0 && rule.fallbackParts) {
        matched = filterByLaterality(rule.fallbackParts(parts), laterality)
      }
      if (matched.length > 0) {
        const beaconCandidates = rule.matchBeaconParts ? rule.matchBeaconParts(matched) : matched
        const beaconParts = filterByLaterality(beaconCandidates, laterality)
        return {
          partIds: matched.map((p) => p.id),
          beaconPartIds: (beaconParts.length ? beaconParts : matched).map((p) => p.id),
          localized: true,
          targetKey: rule.key,
          layer: rule.layer,
        }
      }
    }
    return null
  }

  const specific = tryRules(clinicalText)
  if (specific) return specific

  // Stored body-part chips are a fallback only after disease/nerve rules miss.
  const storedText = buildFactText(fact, { includeStoredParts: true })
  const stored = tryRules(storedText)
  if (stored) return stored

  // Fallback: map via CLINICAL_BODY_REGIONS keywords with boundary-aware checks
  const lower = storedText.toLowerCase()
  for (const region of CLINICAL_BODY_REGIONS) {
    if (region.keywords.some((kw) => keywordMatches(lower, kw))) {
      const matched = filterByLaterality(matchRegionToParts(region.id, parts), laterality)
      if (matched.length > 0) {
        return {
          partIds: matched.map((p) => p.id),
          beaconPartIds: matched.map((p) => p.id),
          localized: false,
          targetKey: region.id,
          layer: recommendedLayerForRegion(region.id),
        }
      }
    }
  }

  return { partIds: [], beaconPartIds: [], localized: false, targetKey: null, layer: null }
}

/**
 * Compute exact 3D mesh highlights, active right-panel selection IDs, and
 * localized 3D pulse beacons for AnatomyScene.
 */
export function computeAnatomyHighlights({
  parts = [],
  facts = [],
  regionContexts = {},
  selectedRegionId = null,
  regionChosen = false,
  activeSubstructure = null,
  pickedIds = null,
} = {}) {
  const conditionHighlights = {}
  const beaconMap = new Map()

  const applySeverity = (id, severity) => {
    const prev = conditionHighlights[id]
    if (!prev || SEVERITY_RANK[severity] > SEVERITY_RANK[prev]) {
      conditionHighlights[id] = severity
    }
  }

  const validFacts = Array.isArray(facts)
    ? facts.filter((f) => f && f.verification_status !== 'rejected')
    : []

  let hasSpecificFactHighlights = false

  for (const fact of validFacts) {
    const kind = classifyFactContext(fact)
    const severity = STATUS_TO_SEVERITY[kind]
    if (!severity) continue

    const match = matchFindingToParts(fact, parts)
    if (match.partIds.length === 0) continue

    hasSpecificFactHighlights = true
    for (const id of match.partIds) {
      applySeverity(id, severity)
    }

    if (match.localized && match.beaconPartIds.length > 0) {
      const beaconKey = `${match.targetKey || 'finding'}:${detectLaterality([fact.laterality, fact.name, fact.source_text].filter(Boolean).join(' ')) || 'both'}`
      const existing = beaconMap.get(beaconKey)
      if (!existing || SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity]) {
        beaconMap.set(beaconKey, {
          id: beaconKey,
          label: fact.name || fact.normalized_name || 'Clinical finding',
          severity,
          color: SEVERITY_COLOR[severity],
          partIds: match.beaconPartIds,
          pulse: severity === 'high',
        })
      }
    }
  }

  // Fallback when caller only supplied regionContexts without facts
  if (!hasSpecificFactHighlights && regionContexts) {
    for (const [regionId, ctx] of Object.entries(regionContexts)) {
      const severity = ctx && ctx.total ? STATUS_TO_SEVERITY[ctx.status] : null
      if (!severity) continue
      const matched = matchRegionToParts(regionId, parts)
      for (const p of matched) applySeverity(p.id, severity)
    }
  }

  // Determine active selected meshes for right-panel / direct 3D clicks
  let selectedPartIds = []
  if (Array.isArray(pickedIds) && pickedIds.length > 0) {
    selectedPartIds = pickedIds
  } else if (activeSubstructure) {
    selectedPartIds = matchSubstructureToParts(activeSubstructure, parts).map((p) => p.id)
  } else if (regionChosen && selectedRegionId) {
    const regionPartIds = matchRegionToParts(selectedRegionId, parts).map((p) => p.id)
    const affectedInRegion = regionPartIds.filter((id) => Boolean(conditionHighlights[id]))
    // If this system already has specific localized clinical findings (e.g. left knee injury),
    // focus the highlight on those affected parts instead of washing all healthy bones in blue.
    selectedPartIds = affectedInRegion.length > 0 ? affectedInRegion : regionPartIds
  }

  return {
    conditionHighlights,
    selectedPartIds,
    focusBeacons: Array.from(beaconMap.values()),
  }
}
