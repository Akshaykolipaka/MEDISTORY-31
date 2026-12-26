import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bone,
  Brain,
  Camera,
  Dumbbell,
  ExternalLink,
  FileUp,
  HeartPulse,
  ChevronDown,
  Layers,
  Upload,
  User,
} from 'lucide-react'
import { detectAnatomyGender } from '../../lib/anatomyGender'
import {
  classifyFactContext,
  classifyRegionContext,
  evaluateAnatomyReadiness,
} from '../../lib/anatomyGating'
import {
  ANATOMY_LAYERS,
  ANATOMY_SUBSTRUCTURES,
  matchFactsToRegionStrict,
} from '../../lib/anatomyModel3D'
import { CLINICAL_BODY_REGIONS } from '../../lib/timelineAnatomy'
import { recommendedLayerForRegion } from '../../lib/anatomyHighlightMatcher'
import { SlidingToggle } from '../ui/SlidingToggle'
import { Anatomy3DCanvas } from './Anatomy3DCanvas'
import { formatProcessedReportLabel } from '../../lib/clinicalScope'

const GENDER_LABELS = {
  female: 'Female',
  male: 'Male',
  neutral: 'Neutral',
}

// Calibrated clinical organ systems mapped strictly to real report records
const REGION_SUMMARIES = {
  heart: 'Cardiovascular conditions, hypertension & lipid records documented in uploaded reports.',
  neuro: 'Central & peripheral nervous pathways, allergies & neuro-sensory findings.',
  endocrine: 'Thyroid regulation and endocrine hormone panels.',
  metabolic: 'Glycemic control, liver & metabolic findings documented in uploaded reports.',
  renal: 'Renal clearance monitoring and medication safety correlation.',
  skeletal: 'Axial & appendicular skeleton, joints & bone density markers.',
  lungs: 'Airway, asthma, and pulmonary findings documented in uploaded reports.',
}

const REGIONS = CLINICAL_BODY_REGIONS.map((r) => ({
  ...r,
  summary: REGION_SUMMARIES[r.id] || '',
}))

const LAYER_ICONS = {
  all: Layers,
  muscles: Dumbbell,
  nerves: Brain,
  skeleton: Bone,
  organs: HeartPulse,
}

const CONTEXT_RING_STYLE = {
  documented: {
    label: 'Documented condition',
    shortBadge: 'Documented',
    badgeClass: 'text-[#B91C1C]',
    dotClass: 'bg-[#B91C1C]',
  },
  medication: {
    label: 'Medication-indicated',
    shortBadge: 'Med-indicated',
    badgeClass: 'text-[#B45309]',
    dotClass: 'bg-[#D97706]',
  },
  lab: {
    label: 'Lab finding',
    shortBadge: 'Lab',
    badgeClass: 'text-[#1525A8]',
    dotClass: 'bg-[#1525A8]',
  },
  none: {
    label: 'No mapped findings',
    shortBadge: 'Unmapped',
    badgeClass: 'text-[#535775]',
    dotClass: 'bg-[#DCD5B9]',
  },
}

export function AnatomyExplorer({
  patient = null,
  facts = [],
  discrepancies = [],
  documents = null,
  processedCount = null,
  onOpenDocument = null,
  onRequestUpload = null,
  onRequestCamera = null,
  headerExtra = null,
  lockGenderToProfile = false,
  selectedRegionId: controlledRegionId = null,
  onSelectRegionChange = null,
  periodLabel = null,
}) {
  const readiness = useMemo(
    () => evaluateAnatomyReadiness({ documents, processedCount, facts }),
    [documents, processedCount, facts]
  )

  const autoGender = useMemo(() => detectAnatomyGender(patient), [patient])
  const [overrideGender, setOverrideGender] = useState('auto')
  const [layer, setLayer] = useState('all')
  const [internalRegionId, setInternalRegionId] = useState('heart')
  const selectedRegionId = controlledRegionId || internalRegionId
  const handleRegionSelect = (nextRegionId) => {
    setInternalRegionId(nextRegionId)
    onSelectRegionChange?.(nextRegionId)
  }
  const [activeSubstructure, setActiveSubstructure] = useState(null)
  const [hoveredSubstructure, setHoveredSubstructure] = useState(null)
  const [activeFinding, setActiveFinding] = useState(null)

  // Clean by default: 3D highlights activate ONLY when the user clicks a body system,
  // substructure, finding card, or the optional "Highlight affected" toggle.
  const [regionHighlightActive, setRegionHighlightActive] = useState(false)
  const [regionSelectionTick, setRegionSelectionTick] = useState(0)

  // Voice assistant body-part requests highlight that part on the 3D model.
  useEffect(() => {
    const onVoiceBodyPart = (event) => {
      const name = event?.detail?.name
      if (!name) return
      setActiveFinding({ name, laterality: event.detail.side || undefined, category: 'voice_body_part' })
      setRegionHighlightActive(false)
      setRegionSelectionTick((t) => t + 1)
    }
    window.addEventListener('medistory:voice-body-part', onVoiceBodyPart)
    return () => window.removeEventListener('medistory:voice-body-part', onVoiceBodyPart)
  }, [])
  // Substructure chips stay collapsed on the default "All" layer and open automatically
  // once a specific layer (Muscles / Nerves / Skeleton / Organs) is selected.
  const [substructuresOpen, setSubstructuresOpen] = useState(false)

  // STRICT REAL-PATIENT DATA ONLY: ignore any facts if no processed reports exist
  const verifiedFactsPool = useMemo(
    () => (readiness.ready && Array.isArray(facts) ? facts : []),
    [readiness.ready, facts]
  )

  const regionContexts = useMemo(() => {
    const map = {}
    for (const r of REGIONS) {
      map[r.id] = classifyRegionContext(matchFactsToRegionStrict(verifiedFactsPool, r.keywords))
    }
    return map
  }, [verifiedFactsPool])

  useEffect(() => {
    if (!readiness.ready) return
    if ((regionContexts[selectedRegionId]?.total || 0) === 0) {
      const firstPopulated = REGIONS.find((r) => (regionContexts[r.id]?.total || 0) > 0)
      if (!controlledRegionId && firstPopulated && firstPopulated.id !== selectedRegionId) {
        setInternalRegionId(firstPopulated.id)
      }
    }
  }, [readiness.ready, regionContexts, patient?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const profileSexSet = autoGender.source === 'record'
  const activeGender = lockGenderToProfile
    ? autoGender.gender
    : overrideGender === 'auto'
      ? autoGender.gender
      : overrideGender
  const genderLabel = GENDER_LABELS[activeGender] || 'Neutral'
  const activeRegion = REGIONS.find((r) => r.id === selectedRegionId) || REGIONS[0]
  const activeContext = regionContexts[activeRegion.id] || classifyRegionContext([])
  const activeLayerMeta = ANATOMY_LAYERS.find((l) => l.id === layer) || ANATOMY_LAYERS[0]

  const matchedFacts = useMemo(
    () => matchFactsToRegionStrict(verifiedFactsPool, activeRegion.keywords),
    [verifiedFactsPool, activeRegion]
  )

  const matchedDiscrepancies = useMemo(() => {
    if (!readiness.ready || !Array.isArray(discrepancies)) return []
    return discrepancies.filter((d) => {
      const hay = `${d.explanation || ''} ${d.type || ''}`.toLowerCase()
      return activeRegion.keywords.some((kw) => hay.includes(kw))
    })
  }, [readiness.ready, discrepancies, activeRegion])

  const visibleSubstructures = useMemo(() => {
    if (layer === 'all') return ANATOMY_SUBSTRUCTURES.slice(0, 6)
    return ANATOMY_SUBSTRUCTURES.filter((s) => s.layer === layer)
  }, [layer])

  const sourceLabel = lockGenderToProfile
    ? profileSexSet
      ? `Profile gender: ${genderLabel}`
      : 'Gender not set in Profile'
    : overrideGender !== 'auto'
      ? `Manual: ${genderLabel}`
      : autoGender.source === 'record'
        ? `From profile/report: ${genderLabel}`
        : autoGender.source === 'inferred'
          ? `Inferred from name: ${genderLabel}`
          : 'Default model'

  const statusSubtitle = readiness.ready
    ? `Interactive 3D Clinical Atlas · ${formatProcessedReportLabel(readiness.processedCount, readiness.totalCount)}`
    : readiness.pendingCount > 0
      ? `Interactive 3D Clinical Atlas · ${readiness.pendingCount} report${readiness.pendingCount === 1 ? '' : 's'} processing`
      : 'Interactive 3D Clinical Atlas · No uploaded reports yet'

  const layerOptions = useMemo(
    () =>
      ANATOMY_LAYERS.map((l) => ({
        id: l.id,
        label: l.short,
        icon: LAYER_ICONS[l.id],
        cursorLabel: 'Layer',
      })),
    []
  )

  return (
    <section
      aria-label="Personalized 3D Human Anatomy Explorer"
      data-testid="anatomy-explorer"
      data-anatomy-ready={readiness.ready ? 'true' : 'false'}
      data-anatomy-gender={activeGender}
      data-anatomy-layer={layer}
      className="daylight-card overflow-hidden min-w-0 max-w-full"
    >
      {/* Editorial Header */}
      <div className="border-b border-[#DCD5B9] bg-[#EFEAD5]/75 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#535775]">
            {statusSubtitle}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#1525A8] leading-snug">
            Human Anatomy Explorer
          </h2>
          <p className="text-xs text-[#535775] mt-0.5 truncate">
            {patient?.full_name ? `${patient.full_name} · ` : ''}
            <span data-testid="anatomy-gender-source" className="font-semibold text-[#11163A]">
              {sourceLabel}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {periodLabel && (
            <span className="inline-flex items-center rounded-full border border-[#1525A8]/25 bg-[#1525A8]/10 px-3 py-1 text-[11px] font-bold text-[#1525A8]">
              Viewing: {periodLabel}
            </span>
          )}
          {headerExtra}
          {lockGenderToProfile ? (
            !profileSexSet && (
              <Link
                to="/patient/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#1525A8]/25 bg-[#FFFDF5] px-3 py-1.5 text-[11px] font-semibold text-[#1525A8] hover:bg-[#EFEAD5] transition-colors"
              >
                <User className="h-3.5 w-3.5" />
                Set your gender in Profile to personalize your 3D model →
              </Link>
            )
          ) : (
            <SlidingToggle
              variant="paper"
              size="sm"
              role="group"
              ariaLabel="Anatomy figure selection"
              value={overrideGender}
              onChange={setOverrideGender}
              options={[
                { id: 'auto', label: 'Auto', cursorLabel: 'Auto' },
                { id: 'female', label: 'Female', cursorLabel: 'Female' },
                { id: 'male', label: 'Male', cursorLabel: 'Male' },
              ]}
            />
          )}
        </div>
      </div>

      {/* Dedicated Layer Isolation Toolbar: All | Muscles | Nerves | Skeleton & Bones | Organs */}
      <div className="border-b border-[#E8E3CC] bg-[#FAF6E6]/90 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 min-w-0">
        <SlidingToggle
          variant="cream"
          size="xs"
          role="tablist"
          ariaLabel="Anatomy layer filters"
          value={layer}
          onChange={(next) => {
            setLayer(next)
            setActiveSubstructure(null)
            setSubstructuresOpen(next !== 'all')
          }}
          options={layerOptions}
        />
        <p className="text-[11px] text-[#535775] hidden md:block">
          {activeLayerMeta.description}
        </p>
      </div>

      {/* Main Split Stage */}
      <div className="grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#DCD5B9] min-w-0">
        {/* Left: Full 360° Interactive Three.js 3D Anatomy Viewport */}
        <div className="lg:col-span-6 p-4 sm:p-6 bg-[#F6F2DF]/75 flex flex-col justify-between gap-4 min-w-0">
          <Anatomy3DCanvas
            gender={activeGender}
            activeLayer={layer}
            facts={verifiedFactsPool}
            regionContexts={regionContexts}
            selectedRegionId={selectedRegionId}
            highlightActive={regionHighlightActive}
            activeSubstructure={hoveredSubstructure || activeSubstructure}
            activeFinding={activeFinding}
            regionSelectionTick={regionSelectionTick}
            onSelectRegion={(regionId, sub) => {
              handleRegionSelect(regionId)
              setActiveFinding(null)
              setRegionHighlightActive(true)
              if (sub) setActiveSubstructure(sub)
            }}
            onHoverSubstructure={(sub) => {
              if (sub) setActiveSubstructure(sub)
            }}
            onClearHighlight={() => {
              setRegionHighlightActive(false)
              setActiveFinding(null)
              setActiveSubstructure(null)
              setHoveredSubstructure(null)
            }}
          />

          {/* Compact Color-Coded Real-Data Legend */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-[#535775]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-[#B91C1C]" aria-hidden="true" />
              Documented condition
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-[#D97706]" aria-hidden="true" />
              Medication-indicated
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-[#1525A8]" aria-hidden="true" />
              Lab finding
            </span>
          </div>
        </div>

        {/* Right: Substructures + Body Systems + STRICT real report findings */}
        <div className="lg:col-span-6 p-4 sm:p-6 space-y-5 bg-[#FFFDF5] min-w-0">
          {!readiness.ready && (
            <div
              data-testid="anatomy-upload-prompt"
              className="rounded-2xl border border-[#DCD5B9] bg-[#EFEAD5]/70 p-4 flex flex-col gap-3.5"
            >
              <div className="flex items-start gap-3 min-w-0 w-full">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4CCB0] bg-[#FFFDF5] text-[#1525A8]">
                  <FileUp className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold text-[#1525A8]">
                    {readiness.pendingCount > 0
                      ? `${readiness.pendingCount} report${readiness.pendingCount === 1 ? '' : 's'} processing`
                      : 'No uploaded reports yet'}
                  </p>
                  <p className="text-[11px] text-[#535775] leading-snug">
                    {readiness.pendingCount > 0
                      ? 'Findings will highlight onto the organs strictly from this patient’s reports once processed.'
                      : 'Upload a medical PDF or capture a prescription to map real findings onto the organs. Zero placeholder alerts are shown.'}
                  </p>
                </div>
              </div>

              {(onRequestUpload || onRequestCamera) && (
                <div className="flex flex-wrap items-center gap-2.5 sm:pl-12">
                  {onRequestUpload && (
                    <button
                      type="button"
                      onClick={onRequestUpload}
                      data-cursor="Upload"
                      className="btn-ios-primary px-3.5 py-2 min-h-[38px] text-xs"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      Upload Report
                    </button>
                  )}
                  {onRequestCamera && (
                    <button
                      type="button"
                      onClick={onRequestCamera}
                      data-cursor="Camera"
                      className="btn-ios-soft px-3.5 py-2 min-h-[38px] text-xs"
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0" />
                      Camera Capture
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Fine-grained Interactive Substructure Chips for Active Layer */}
          <div>
            <div className={`flex items-center justify-between gap-2 ${substructuresOpen ? 'mb-2' : ''}`}>
              <button
                type="button"
                data-cursor="Inspect"
                aria-expanded={substructuresOpen}
                aria-controls="anatomy-substructure-chips"
                onClick={() => setSubstructuresOpen((open) => !open)}
                className="inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-[#535775] hover:text-[#1525A8] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1525A8]/30"
              >
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${substructuresOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
                {activeLayerMeta.label} Substructures
                <span className="font-mono normal-case tracking-normal text-[10px]">
                  ({visibleSubstructures.length})
                </span>
              </button>
              {substructuresOpen && (
                <span className="text-[10px] font-mono text-[#535775]">
                  Hover or tap to inspect
                </span>
              )}
            </div>
            {substructuresOpen && (
            <div id="anatomy-substructure-chips" className="flex flex-wrap gap-1.5">
              {visibleSubstructures.map((sub) => {
                const active = activeSubstructure?.id === sub.id
                return (
                  <button
                    key={sub.id}
                    type="button"
                    data-cursor="Inspect"
                    onMouseEnter={() => setHoveredSubstructure(sub)}
                    onMouseLeave={() => setHoveredSubstructure((cur) => (cur?.id === sub.id ? null : cur))}
                    onClick={() => {
                      const next = activeSubstructure?.id === sub.id ? null : sub
                      setActiveSubstructure(next)
                      setActiveFinding(null)
                      if (next) {
                        handleRegionSelect(sub.regionId)
                        setRegionHighlightActive(true)
                        setRegionSelectionTick((t) => t + 1)
                        if (sub.layer && sub.layer !== layer) {
                          setLayer(sub.layer)
                        }
                      } else {
                        setRegionHighlightActive(false)
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-[background-color,border-color,color] duration-150 ${
                      active
                        ? 'border-[#1525A8] bg-[#1525A8] text-[#F6F2DF]'
                        : 'border-[#DCD5B9] bg-[#F6F2DF]/65 text-[#11163A] hover:border-[#1525A8]/60 hover:bg-[#EFEAD5]'
                    }`}
                  >
                    {sub.label}
                  </button>
                )
              })}
            </div>
            )}
            {activeSubstructure && (
              <div className="mt-2.5 rounded-xl border border-[#DCD5B9] bg-[#FAF6E6]/80 px-3.5 py-2.5">
                <p className="text-xs font-bold text-[#1525A8]">{activeSubstructure.label}</p>
                <p className="text-[11px] text-[#535775] leading-snug mt-0.5">
                  {activeSubstructure.detail}
                </p>
              </div>
            )}
          </div>

          {/* 6 Clinical Body Systems */}
          <div className="border-t border-[#E8E3CC] pt-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#535775] mb-2.5">
              Select Body System (Real Report Mapping)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {REGIONS.map((region) => {
                const isSelected = region.id === selectedRegionId
                const isHighlighted = isSelected && regionHighlightActive && !activeFinding
                const ctx = regionContexts[region.id] || { status: 'none', total: 0 }
                const style = CONTEXT_RING_STYLE[ctx.status]
                return (
                  <button
                    key={region.id}
                    type="button"
                    data-cursor="View"
                    aria-pressed={isHighlighted}
                    onClick={() => {
                      setActiveSubstructure(null)
                      setHoveredSubstructure(null)
                      setActiveFinding(null)
                      if (isHighlighted) {
                        setRegionHighlightActive(false)
                        return
                      }
                      handleRegionSelect(region.id)
                      setRegionHighlightActive(true)
                      setRegionSelectionTick((t) => t + 1)
                      const targetLayer = recommendedLayerForRegion(region.id)
                      if (targetLayer && targetLayer !== 'all') {
                        setLayer(targetLayer)
                        setSubstructuresOpen(true)
                      }
                    }}
                    className={`rounded-xl border px-3 py-2.5 min-h-[48px] text-left transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                      isSelected
                        ? 'border-[#1525A8] bg-[#1525A8] text-[#F6F2DF] shadow-[0_8px_20px_rgba(21,37,168,0.2)]'
                        : 'border-[#DCD5B9] bg-[#F6F2DF]/60 text-[#11163A] hover:border-[#1525A8]/70 hover:bg-[#EFEAD5]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{region.short}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums font-bold ${
                          isSelected ? 'text-[#F3E5A8]' : style.badgeClass
                        }`}
                      >
                        {ctx.total}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] font-medium mt-0.5 truncate ${
                        isSelected ? 'text-[#F6F2DF]/80' : 'text-[#535775]'
                      }`}
                    >
                      {ctx.status === 'none' ? 'No records' : style.shortBadge}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="border-t border-[#E8E3CC] pt-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-[#1525A8]">
                  {activeRegion.label}
                </h3>
                <p className="text-xs text-[#535775] mt-0.5">{activeRegion.summary}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#535775] shrink-0">
                <User className="h-3.5 w-3.5" />
                {genderLabel}
              </span>
            </div>

            {activeContext.total > 0 && (
              <p className="text-[11px] font-semibold text-[#535775] tabular-nums">
                {activeContext.conditionCount} documented condition{activeContext.conditionCount === 1 ? '' : 's'} ·{' '}
                {activeContext.medicationCount} medication-indicated ·{' '}
                {activeContext.labCount} lab finding{activeContext.labCount === 1 ? '' : 's'}
              </p>
            )}

            {matchedDiscrepancies.length > 0 && (
              <div className="rounded-xl border border-[#B91C1C]/35 bg-[#B91C1C]/5 p-3.5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#B91C1C]">
                  Linked Record Conflicts ({matchedDiscrepancies.length})
                </p>
                {matchedDiscrepancies.map((d) => (
                  <p key={d.id} className="text-xs text-[#11163A] leading-relaxed">
                    {d.explanation}
                  </p>
                ))}
              </div>
            )}

            {matchedFacts.length === 0 ? (
              <div className="rounded-xl border border-[#DCD5B9] bg-[#F6F2DF]/60 p-4 text-xs text-[#535775]">
                {readiness.ready ? (
                  <>
                    No extracted records mapped specifically to <strong>{activeRegion.label}</strong> from this patient’s uploaded reports.
                  </>
                ) : (
                  <>
                    No uploaded reports yet for <strong>{patient?.full_name || 'this patient'}</strong>. Findings will appear here only after a real report is uploaded and processed.
                  </>
                )}
              </div>
            ) : (
              <ul className="space-y-2 max-h-[300px] overflow-y-auto overscroll-contain pr-1">
                {matchedFacts.map((fact) => {
                  const kind = classifyFactContext(fact)
                  const kindMeta = CONTEXT_RING_STYLE[kind]
                  const isFindingActive = activeFinding?.id === fact.id
                  const activeRingClass =
                    kind === 'documented'
                      ? 'border-[#DC2626]/70 bg-[#FEF2F2]/75 ring-1 ring-[#DC2626]/20'
                      : kind === 'medication'
                        ? 'border-[#D97706]/70 bg-[#FFFBEB]/80 ring-1 ring-[#D97706]/20'
                        : 'border-[#1D4ED8]/70 bg-[#EFF6FF]/75 ring-1 ring-[#1D4ED8]/20'
                  const handleToggleFinding = () => {
                    if (isFindingActive) {
                      setActiveFinding(null)
                      setRegionHighlightActive(false)
                      return
                    }
                    setActiveSubstructure(null)
                    setHoveredSubstructure(null)
                    setActiveFinding(fact)
                    setRegionHighlightActive(true)
                    setRegionSelectionTick((t) => t + 1)
                    const recommended = recommendedLayerForRegion(activeRegion.id)
                    if (recommended && recommended !== 'all') {
                      setLayer(recommended)
                    }
                  }
                  return (
                    <li
                      key={fact.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isFindingActive}
                      data-testid={`anatomy-finding-${fact.id}`}
                      onClick={handleToggleFinding}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleToggleFinding()
                        }
                      }}
                      className={`group cursor-pointer rounded-xl border p-3.5 flex items-start justify-between gap-3 transition-[background-color,border-color,box-shadow] duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1525A8]/40 ${
                        isFindingActive
                          ? activeRingClass
                          : 'border-[#DCD5B9] bg-[#F6F2DF]/55 hover:border-[#1525A8]/60 hover:bg-[#EFEAD5]/70'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#11163A]">
                            {fact.name}
                            {fact.value ? `: ${fact.value} ${fact.unit || ''}` : ''}
                            {fact.dosage ? ` · ${fact.dosage}` : ''}
                          </span>
                          <span className={`text-[10px] font-bold uppercase tracking-wider ${kindMeta.badgeClass}`}>
                            {kindMeta.shortBadge}
                          </span>
                          {isFindingActive ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#1525A8] px-2 py-0.5 text-[9.5px] font-bold text-white">
                              Highlighted on 3D
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium text-[#1525A8]/75 opacity-0 group-hover:opacity-100 transition-opacity">
                              Click to highlight
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#535775]">
                          {fact.event_date || 'Date unknown'}
                          {fact.frequency ? ` · ${fact.frequency}` : ''}
                          {fact.verification_status ? ` · ${fact.verification_status}` : ''}
                        </p>
                        {fact.source_text && (
                          <p className="text-[11px] text-[#535775]/90 italic leading-snug pt-0.5">
                            “{fact.source_text}”
                          </p>
                        )}
                      </div>
                      {onOpenDocument && fact.document_id && (
                        <button
                          type="button"
                          data-cursor="View"
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenDocument(fact.document_id, fact.source_page || 1)
                          }}
                          className="btn-ios-soft shrink-0 px-3 min-h-[34px] text-[11px]"
                        >
                          p.{fact.source_page || 1}
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
