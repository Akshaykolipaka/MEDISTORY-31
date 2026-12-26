import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Bone,
  Brain,
  Building2,
  Calendar,
  Camera,
  ChevronDown,
  Dumbbell,
  ExternalLink,
  FileText,
  FileUp,
  HeartPulse,
  Layers,
  Pill,
  Sparkles,
  Stethoscope,
  Upload,
  User,
} from 'lucide-react'
import { Anatomy3DCanvas } from './Anatomy3DCanvas'
import { SlidingToggle } from '../ui/SlidingToggle'
import { detectAnatomyGender } from '../../lib/anatomyGender'
import { classifyRegionContext, evaluateAnatomyReadiness } from '../../lib/anatomyGating'
import { ANATOMY_LAYERS, matchFactsToRegionStrict } from '../../lib/anatomyModel3D'
import { CLINICAL_BODY_REGIONS, formatShortDate } from '../../lib/timelineAnatomy'
import { buildYearHistorySummary, groupFindingsByKind } from '../../lib/yearHistorySummary'
import { formatMedicationDose } from '../../lib/medicationDose'
import { formatProcessedReportLabel } from '../../lib/clinicalScope'

const GENDER_LABELS = {
  female: 'Female',
  male: 'Male',
  neutral: 'Neutral',
}

const LAYER_ICONS = {
  all: Layers,
  muscles: Dumbbell,
  nerves: Brain,
  skeleton: Bone,
  organs: HeartPulse,
}

const STATUS_BADGE = {
  documented: {
    label: 'Documented',
    badgeClass: 'border-[#DC2626]/25 bg-[#FEF2F2] text-[#B91C1C]',
    dotClass: 'bg-[#DC2626]',
  },
  medication: {
    label: 'Med-indicated',
    badgeClass: 'border-[#D97706]/25 bg-[#FFFBEB] text-[#B45309]',
    dotClass: 'bg-[#D97706]',
  },
  lab: {
    label: 'Lab',
    badgeClass: 'border-[#1525A8]/25 bg-[#EEF2FF] text-[#1525A8]',
    dotClass: 'bg-[#1525A8]',
  },
  none: {
    label: 'Mapped',
    badgeClass: 'border-[#DCD5B9] bg-[#FAF6E6] text-[#535775]',
    dotClass: 'bg-[#94A3B8]',
  },
}

/**
 * Year-Based 3D Anatomy & Prescription History Explorer.
 *
 * Top half (side-by-side):
 *   - Left: 3D Anatomy Model on warm ivory studio backdrop (clean by default).
 *   - Top-right: Years dropdown (earliest disease/report year -> today).
 *   - Right box: Clickable prescriptions/reports for the selected year; clicking
 *     any prescription highlights its related body part(s) on the 3D model.
 *
 * Bottom half (below divider, synced to selected year):
 *   - Body Parts Affected (clickable to highlight on 3D model)
 *   - Tablets Used (real medications with Source links)
 *   - Previous Doctors Consulted (real doctors & hospitals/clinics only)
 */
export function TimelineAnatomySync({
  patient = null,
  facts = [],
  discrepancies = [], // eslint-disable-line no-unused-vars
  documents = [],
  processedCount = null,
  onOpenDocument = null,
  onRequestUpload = null,
  onRequestCamera = null,
  lockGenderToProfile = false,
  layout = 'default',
  historyTab = 'summary',
  onHistoryTabChange = null,
}) {
  const stageRef = useRef(null)
  const isPatientLayout = layout === 'patient'

  const [selectedYear, setSelectedYear] = useState('all')
  const [overrideGender, setOverrideGender] = useState('auto')
  const [layer, setLayer] = useState('all')

  // On-demand 3D highlight states (strictly clean on initial load)
  const [selectedDocumentId, setSelectedDocumentId] = useState(null)
  const [selectedRegionId, setSelectedRegionId] = useState('heart')
  const [regionHighlightActive, setRegionHighlightActive] = useState(false)
  const [activeFinding, setActiveFinding] = useState(null)
  const [regionSelectionTick, setRegionSelectionTick] = useState(0)

  const overallReadiness = useMemo(
    () => evaluateAnatomyReadiness({ documents, processedCount, facts }),
    [documents, processedCount, facts]
  )

  const autoGender = useMemo(() => detectAnatomyGender(patient), [patient])
  const profileSexSet = autoGender.source === 'record'
  const activeGender = lockGenderToProfile
    ? autoGender.gender
    : overrideGender === 'auto'
      ? autoGender.gender
      : overrideGender
  const genderLabel = GENDER_LABELS[activeGender] || 'Neutral'

  const sourceLabel = lockGenderToProfile
    ? profileSexSet
      ? `Profile: ${genderLabel}`
      : autoGender.source === 'inferred'
        ? `Inferred: ${genderLabel}`
        : 'Default model'
    : overrideGender !== 'auto'
      ? `Manual: ${genderLabel}`
      : autoGender.source === 'record'
        ? `From profile/report: ${genderLabel}`
        : autoGender.source === 'inferred'
          ? `Inferred from name: ${genderLabel}`
          : 'Default model'

  const verifiedFactsPool = useMemo(
    () => (overallReadiness.ready && Array.isArray(facts) ? facts : []),
    [overallReadiness.ready, facts]
  )

  const summary = useMemo(
    () =>
      buildYearHistorySummary({
        documents: Array.isArray(documents) ? documents : [],
        facts: verifiedFactsPool,
        selectedYear,
      }),
    [documents, verifiedFactsPool, selectedYear]
  )

  const regionContexts = useMemo(() => {
    const map = {}
    for (const r of CLINICAL_BODY_REGIONS) {
      map[r.id] = classifyRegionContext(matchFactsToRegionStrict(summary.yearFacts, r.keywords))
    }
    return map
  }, [summary.yearFacts])

  const selectedPrescription = useMemo(
    () => summary.prescriptions.find((p) => p.id === selectedDocumentId) || null,
    [summary.prescriptions, selectedDocumentId]
  )

  const activeDocumentHighlight =
    selectedPrescription && selectedPrescription.hasMappedBodyPart
      ? selectedPrescription.highlightTarget
      : null

  const activeLayerMeta = ANATOMY_LAYERS.find((l) => l.id === layer) || ANATOMY_LAYERS[0]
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

  const yearDisplayLabel = selectedYear === 'all' ? 'All Years' : selectedYear

  const clearAllHighlights = () => {
    setSelectedDocumentId(null)
    setActiveFinding(null)
    setRegionHighlightActive(false)
  }

  const handleYearChange = (nextYear) => {
    setSelectedYear(nextYear)
    clearAllHighlights()
    setLayer('all')
  }

  const handlePrescriptionClick = (item) => {
    if (selectedDocumentId === item.id) {
      setSelectedDocumentId(null)
      return
    }
    setSelectedDocumentId(item.id)
    setActiveFinding(null)
    setRegionHighlightActive(false)
    setRegionSelectionTick((t) => t + 1)

    if (item.hasMappedBodyPart && item.highlightTarget?.recommendedLayer) {
      setLayer(item.highlightTarget.recommendedLayer)
    }
  }

  const revealAnatomyStage = () => {
    if (isPatientLayout && onHistoryTabChange) onHistoryTabChange('explorer')
    stageRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
  }

  const handleHighlightRegionFromBottom = (group) => {
    setSelectedDocumentId(null)
    setActiveFinding(null)
    setSelectedRegionId(group.regionId)
    setRegionHighlightActive(true)
    setRegionSelectionTick((t) => t + 1)
    if (group.recommendedLayer) {
      setLayer(group.recommendedLayer)
    }
    revealAnatomyStage()
  }

  const handleHighlightFindingFromBottom = (finding, group) => {
    setSelectedDocumentId(null)
    setSelectedRegionId(group.regionId)
    setRegionHighlightActive(false)
    setActiveFinding(finding.fact || finding)
    setRegionSelectionTick((t) => t + 1)
    if (group.recommendedLayer) {
      setLayer(group.recommendedLayer)
    }
    revealAnatomyStage()
  }

  const statusSubtitle = overallReadiness.ready
    ? `Interactive 3D Clinical Atlas · ${formatProcessedReportLabel(overallReadiness.processedCount, overallReadiness.totalCount)}`
    : overallReadiness.pendingCount > 0
      ? `Interactive 3D Clinical Atlas · ${overallReadiness.pendingCount} report${overallReadiness.pendingCount === 1 ? '' : 's'} processing`
      : 'Interactive 3D Clinical Atlas · No uploaded reports yet'

  const yearPills = (
    <div
      className="flex flex-wrap items-center gap-1.5"
      data-testid="history-year-pills"
      role="tablist"
      aria-label="Filter history by year"
    >
      {summary.yearOptions.map((opt) => {
        const active = selectedYear === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => handleYearChange(opt.value)}
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold border transition-colors ${
              active
                ? 'border-[#1525A8] bg-[#1525A8] text-[#F6F2DF]'
                : 'border-[#DCD5B9] bg-[#FFFDF5] text-[#11163A] hover:border-[#1525A8]/45'
            }`}
          >
            {opt.value === 'all' ? 'All years' : opt.year}
          </button>
        )
      })}
    </div>
  )

  const showExplorer = !isPatientLayout || historyTab === 'explorer'
  const showTimeline = !isPatientLayout || historyTab === 'timeline'
  const showSummary = !isPatientLayout || historyTab === 'summary'

  return (
    <div className="space-y-6 min-w-0" data-testid="timeline-anatomy-sync">
      {isPatientLayout && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SlidingToggle
            variant="cream"
            size="sm"
            role="tablist"
            ariaLabel="History sections"
            value={historyTab}
            onChange={(next) => onHistoryTabChange?.(next)}
            options={[
              { id: 'summary', label: 'Summary', cursorLabel: 'Summary' },
              { id: 'explorer', label: '3D Explorer', cursorLabel: '3D Explorer' },
              { id: 'timeline', label: 'Timeline', cursorLabel: 'Timeline' },
            ]}
          />
          {(historyTab === 'summary' || historyTab === 'timeline' || historyTab === 'explorer') && yearPills}
        </div>
      )}

      {/* ==================== TOP HALF: 3D MODEL (LEFT) + YEARS & PRESCRIPTIONS (RIGHT) ==================== */}
      {showExplorer && (
      <section
        ref={stageRef}
        aria-label="3D Human Anatomy and Year-Based Prescriptions"
        data-testid="anatomy-explorer"
        data-anatomy-ready={overallReadiness.ready ? 'true' : 'false'}
        data-anatomy-gender={activeGender}
        data-anatomy-layer={layer}
        className="daylight-card overflow-hidden min-w-0 max-w-full"
      >
        {/* Editorial Header */}
        <div className="border-b border-[#DCD5B9] bg-[#EFEAD5]/75 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4 min-w-0">
          <div className="min-w-0">
            {!isPatientLayout && (
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#535775]">
                {statusSubtitle}
              </p>
            )}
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
            onChange={(next) => setLayer(next)}
            options={layerOptions}
          />
          {!isPatientLayout && (
            <p className="text-[11px] text-[#535775] hidden md:block">
              {activeLayerMeta.description}
            </p>
          )}
        </div>

        {/* Side-by-Side 2-Column Main Stage */}
        <div className="grid lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#DCD5B9] min-w-0">
          {/* LEFT COLUMN: 3D Anatomy Model */}
          <div className={`${isPatientLayout ? 'lg:col-span-12' : 'lg:col-span-7'} p-4 sm:p-6 bg-[#F6F2DF]/75 flex flex-col justify-between gap-3.5 min-w-0`}>
            <Anatomy3DCanvas
              gender={activeGender}
              activeLayer={layer}
              facts={summary.yearFacts}
              regionContexts={regionContexts}
              selectedRegionId={selectedRegionId}
              highlightActive={regionHighlightActive}
              activeFinding={activeFinding}
              activeDocumentHighlight={activeDocumentHighlight}
              regionSelectionTick={regionSelectionTick}
              onSelectRegion={(regionId) => {
                setSelectedDocumentId(null)
                setActiveFinding(null)
                setSelectedRegionId(regionId)
                setRegionHighlightActive(true)
              }}
              onClearHighlight={clearAllHighlights}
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

          {/* RIGHT COLUMN: Years Dropdown + Prescriptions for Selected Year */}
          {!isPatientLayout && (
          <div className="lg:col-span-5 p-4 sm:p-6 bg-[#FFFDF5] flex flex-col gap-4 min-w-0">
            {/* Top-Right: Years Dropdown */}
            <div className="space-y-1.5">
              <label
                htmlFor="history-year-select"
                className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#535775]"
              >
                <Calendar className="h-3.5 w-3.5 text-[#1525A8]" />
                Years
              </label>
              <div className="relative">
                <select
                  id="history-year-select"
                  data-testid="history-year-select"
                  value={selectedYear}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="w-full appearance-none rounded-xl border border-[#D4CCB0] bg-[#FAF6E6] pl-3.5 pr-9 py-2.5 text-sm font-semibold text-[#11163A] shadow-[0_2px_8px_rgba(17,22,58,0.04)] focus:border-[#1525A8] focus:bg-[#FFFDF5] focus:outline-none focus:ring-2 focus:ring-[#1525A8]/20 transition-colors cursor-pointer"
                >
                  {summary.yearOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1525A8]"
                  aria-hidden="true"
                />
              </div>
            </div>

            {/* Right Box: Prescriptions & Reports Related to the Selected Year */}
            <div className="flex-1 flex flex-col min-h-0 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-bold uppercase tracking-[0.1em] text-[#1525A8]">
                    Prescriptions &amp; Reports
                  </h3>
                  <p className="text-[11px] text-[#535775] mt-0.5">
                    Click any prescription to highlight its related body part on the 3D model.
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-2.5 py-0.5 text-[11px] font-mono font-semibold text-[#11163A]">
                  {summary.prescriptions.length}
                </span>
              </div>

              {!overallReadiness.ready && summary.prescriptions.length === 0 ? (
                <div
                  data-testid="anatomy-upload-prompt"
                  className="rounded-2xl border border-[#DCD5B9] bg-[#EFEAD5]/70 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4CCB0] bg-[#FFFDF5] text-[#1525A8]">
                      <FileUp className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold text-[#1525A8]">
                        {overallReadiness.pendingCount > 0
                          ? `${overallReadiness.pendingCount} report${overallReadiness.pendingCount === 1 ? '' : 's'} processing`
                          : 'No uploaded reports yet'}
                      </p>
                      <p className="text-[11px] text-[#535775] leading-snug">
                        Upload a medical PDF or capture a prescription to view year-by-year records and highlight affected body parts.
                      </p>
                    </div>
                  </div>
                  {(onRequestUpload || onRequestCamera) && (
                    <div className="flex flex-wrap gap-2">
                      {onRequestUpload && (
                        <button
                          type="button"
                          onClick={onRequestUpload}
                          className="btn-ios-primary px-3 py-1.5 text-[11px] min-h-[34px]"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Upload PDF
                        </button>
                      )}
                      {onRequestCamera && (
                        <button
                          type="button"
                          onClick={onRequestCamera}
                          className="btn-ios-soft px-3 py-1.5 text-[11px] min-h-[34px]"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          Capture Prescription
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : summary.prescriptions.length === 0 ? (
                <div
                  data-testid="empty-year-prescriptions"
                  className="rounded-2xl border border-dashed border-[#D4CCB0] bg-[#FAF6E6]/70 px-4 py-8 text-center"
                >
                  <FileText className="mx-auto h-5 w-5 text-[#8A8EA6]" />
                  <p className="mt-2 text-xs font-semibold text-[#11163A]">
                    No prescriptions or reports in {yearDisplayLabel}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#535775]">
                    Choose another year from the dropdown above to inspect earlier records.
                  </p>
                </div>
              ) : (
                <div
                  data-testid="year-prescriptions-list"
                  className="space-y-2.5 max-h-[455px] overflow-y-auto pr-1"
                >
                  {summary.prescriptions.map((item) => {
                    const isSelected = selectedDocumentId === item.id
                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        data-testid="prescription-card"
                        data-doc-id={item.id}
                        aria-pressed={isSelected}
                        onClick={() => handlePrescriptionClick(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            handlePrescriptionClick(item)
                          }
                        }}
                        className={`group rounded-2xl border p-3.5 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1525A8]/30 ${
                          isSelected
                            ? 'border-[#1525A8] bg-[#EEF2FF]/80 shadow-[0_6px_18px_rgba(21,37,168,0.12)] ring-1 ring-[#1525A8]/20'
                            : 'border-[#DCD5B9] bg-[#FAF6E6]/75 hover:border-[#1525A8]/55 hover:bg-[#FFFDF5]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div
                              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                                isSelected
                                  ? 'border-[#1525A8] bg-[#1525A8] text-white'
                                  : 'border-[#D8D1BD] bg-[#FFFDF5] text-[#1525A8] group-hover:border-[#1525A8]/40'
                              }`}
                            >
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#11163A] leading-snug line-clamp-2">
                                {item.title}
                              </p>
                              <p className="text-[11px] text-[#535775] mt-0.5 truncate">
                                {item.date ? formatShortDate(item.date) : 'Date unknown'}
                                {item.doctorName ? ` · ${item.doctorName}` : ''}
                                {!item.doctorName && item.facilityName ? ` · ${item.facilityName}` : ''}
                              </p>
                            </div>
                          </div>

                          {onOpenDocument && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onOpenDocument(item.id, 1)
                              }}
                              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1525A8] px-2.5 py-1.5 text-[11px] font-semibold text-[#F6F2DF] hover:bg-[#101D88] transition-colors"
                            >
                              View PDF
                            </button>
                          )}
                        </div>

                        {item.summary && (
                          <p className="mt-2 text-[11px] text-[#535775] line-clamp-2 leading-relaxed">
                            {item.summary}
                          </p>
                        )}

                        {/* Body Part Pills & Active 3D Highlight Badge */}
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {isSelected && item.hasMappedBodyPart && (
                            <span
                              data-testid="highlighted-on-3d-badge"
                              className="inline-flex items-center gap-1 rounded-full bg-[#1525A8] px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              Highlighted on 3D
                            </span>
                          )}
                          {item.bodyPartLabels.map((lbl) => (
                            <span
                              key={lbl}
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                isSelected
                                  ? 'border-[#1525A8]/30 bg-white text-[#1525A8]'
                                  : 'border-[#D8D1BD] bg-[#FFFDF5] text-[#11163A]'
                              }`}
                            >
                              {lbl}
                            </span>
                          ))}
                          {isSelected && !item.hasMappedBodyPart && (
                            <span className="text-[10.5px] font-medium text-[#535775] italic">
                              No specific body part mapped in this report
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      </section>
      )}

      {isPatientLayout && showTimeline && (
        <section
          data-testid="history-timeline-panel"
          className="daylight-card p-4 sm:p-6 space-y-4 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-primary-navy">Timeline</h2>
              <p className="text-xs text-muted-slate">
                Reports in date order. Choose a year to narrow the list.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-2.5 py-0.5 text-[11px] font-mono font-semibold text-[#11163A]">
              {summary.prescriptions.length}
            </span>
          </div>
          {summary.prescriptions.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#D4CCB0] bg-[#FAF6E6]/70 px-4 py-8 text-center text-xs text-[#535775]">
              No reports in {yearDisplayLabel}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {summary.prescriptions.map((item) => (
                <div
                  key={item.id}
                  data-testid="prescription-card"
                  className="rounded-2xl border border-[#DCD5B9] bg-[#FAF6E6]/75 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#11163A] leading-snug">{item.title}</p>
                      <p className="text-[11px] text-[#535775] mt-0.5 truncate">
                        {item.date ? formatShortDate(item.date) : 'Date unknown'}
                        {item.doctorName ? ` · ${item.doctorName}` : ''}
                        {!item.doctorName && item.facilityName ? ` · ${item.facilityName}` : ''}
                      </p>
                      {item.filename && (
                        <p className="text-[10.5px] text-[#7A7E96] truncate mt-0.5" title={item.filename}>
                          {item.filename}
                        </p>
                      )}
                    </div>
                    {onOpenDocument && (
                      <button
                        type="button"
                        onClick={() => onOpenDocument(item.id, 1)}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1525A8] px-2.5 py-1.5 text-[11px] font-semibold text-[#F6F2DF] hover:bg-[#101D88] transition-colors"
                      >
                        View PDF
                      </button>
                    )}
                  </div>
                  {item.summary && (
                    <p className="mt-2 text-[11px] text-[#535775] line-clamp-2 leading-relaxed">
                      {item.summary}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ==================== DIVIDER + BOTTOM HALF: 3 YEAR-SYNCED CLINICAL SECTIONS ==================== */}
      {showSummary && (
      <>
      {!isPatientLayout && (
      <div className="relative flex items-center gap-3 pt-1" aria-hidden="true">
        <div className="h-px flex-1 bg-[#DCD5B9]" />
        <span className="rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-[#535775]">
          Clinical Summary · {yearDisplayLabel}
        </span>
        <div className="h-px flex-1 bg-[#DCD5B9]" />
      </div>
      )}

      <div
        data-testid="year-clinical-summary"
        className="grid gap-5 lg:grid-cols-3 min-w-0"
      >
        {/* 1. BODY PARTS AFFECTED */}
        <section
          aria-label="Body Parts Affected"
          data-testid="section-body-parts-affected"
          className="daylight-card p-5 flex flex-col gap-3.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E3CC] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FEF2F2] border border-[#DC2626]/20 text-[#B91C1C]">
                <Activity className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#11163A] leading-tight">
                  Body Parts Affected
                </h3>
                <p className="text-[11px] text-[#535775]">
                  Click any part to highlight on 3D
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#11163A]">
              {summary.affectedBodyParts.length}
            </span>
          </div>

          {summary.affectedBodyParts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#DCD5B9] bg-[#FAF6E6]/60 px-3.5 py-5 text-center text-xs text-[#535775]">
              No affected body parts recorded for {yearDisplayLabel}.
            </p>
          ) : (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {summary.affectedBodyParts.map((group) => {
                const badge = STATUS_BADGE[group.status] || STATUS_BADGE.none
                const isGroupActive = regionHighlightActive && selectedRegionId === group.regionId
                return (
                  <div
                    key={group.regionId}
                    className={`rounded-xl border p-3 space-y-2 transition-colors ${
                      isGroupActive
                        ? 'border-[#1525A8] bg-[#EEF2FF]/60'
                        : 'border-[#E6E0CA] bg-[#FFFDF5]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleHighlightRegionFromBottom(group)}
                      className="w-full flex items-center justify-between gap-2 text-left group"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${badge.dotClass}`} />
                        <span className="text-xs font-bold text-[#11163A] group-hover:text-[#1525A8] transition-colors truncate">
                          {group.label}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </button>

                    {(() => {
                      const grouped = groupFindingsByKind(group.findings)
                      const sections = [
                        { key: 'conditions', label: 'Conditions', items: grouped.conditions },
                        { key: 'procedures', label: 'Procedures & instructions', items: grouped.procedures },
                        { key: 'related', label: 'Related records', items: grouped.related },
                      ].filter((section) => section.items.length > 0)
                      return sections.map((section) => (
                        <div key={section.key} className="space-y-1.5">
                          {sections.length > 1 && (
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#7A7E96]">
                              {section.label}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1.5">
                            {section.items.map((finding) => {
                              const fBadge = STATUS_BADGE[finding.status] || STATUS_BADGE.none
                              const isFindingActive = activeFinding && activeFinding.id === finding.id
                              return (
                                <button
                                  key={finding.id}
                                  type="button"
                                  onClick={() => handleHighlightFindingFromBottom(finding, group)}
                                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium text-left transition-colors ${
                                    isFindingActive
                                      ? 'border-[#1525A8] bg-[#1525A8] text-white'
                                      : 'border-[#DCD5B9] bg-[#FAF6E6] text-[#11163A] hover:border-[#1525A8] hover:bg-white'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                      isFindingActive ? 'bg-white' : fBadge.dotClass
                                    }`}
                                  />
                                  <span className="truncate max-w-[190px]">{finding.name}</span>
                                  {finding.date && (
                                    <span
                                      className={`text-[10px] font-mono ${
                                        isFindingActive ? 'text-white/80' : 'text-[#535775]'
                                      }`}
                                    >
                                      {formatShortDate(finding.date)}
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ))
                    })()}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* 2. TABLETS USED */}
        <section
          aria-label="Tablets Used"
          data-testid="section-tablets-used"
          className="daylight-card p-5 flex flex-col gap-3.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E3CC] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFFBEB] border border-[#D97706]/25 text-[#B45309]">
                <Pill className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#11163A] leading-tight">
                  {isPatientLayout ? 'Medications / Tablets Used' : 'Tablets Used'}
                </h3>
                <p className="text-[11px] text-[#535775]">
                  Prescribed medications in {yearDisplayLabel}
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#11163A]">
              {summary.tabletsUsed.length}
            </span>
          </div>

          {summary.tabletsUsed.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#DCD5B9] bg-[#FAF6E6]/60 px-3.5 py-5 text-center text-xs text-[#535775]">
              No tablets or medications recorded for {yearDisplayLabel}.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {summary.tabletsUsed.map((med) => (
                <div
                  key={med.id}
                  className="rounded-xl border border-[#E6E0CA] bg-[#FFFDF5] px-3.5 py-2.5 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#11163A] leading-snug">
                      {med.name}
                      {(med.dosage || med.unit) && (
                        <span className="ml-1.5 font-mono text-[11px] font-semibold text-[#1525A8]">
                          {formatMedicationDose(med.dosage, med.unit)}
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#535775] mt-0.5">
                      {med.date ? formatShortDate(med.date) : 'Date unknown'}
                      {med.frequency ? ` · ${med.frequency}` : ''}
                    </p>
                    {(med.sourceLabel || med.documentTitle) && (
                      <p className="text-[10.5px] text-[#7A7E96] truncate mt-0.5">
                        {med.sourceLabel || med.documentTitle}
                      </p>
                    )}
                  </div>
                  {med.documentId && onOpenDocument && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDocument(med.documentId, med.pageNumber, med.bbox, med.sourceText)
                      }
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#1525A8]/20 bg-[#1525A8]/8 px-2 py-1 text-[10.5px] font-semibold text-[#1525A8] hover:bg-[#1525A8] hover:text-white transition-colors"
                    >
                      Source <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. PREVIOUS DOCTORS CONSULTED */}
        <section
          aria-label="Previous Doctors Consulted"
          data-testid="section-doctors-consulted"
          className="daylight-card p-5 flex flex-col gap-3.5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E8E3CC] pb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EEF2FF] border border-[#1525A8]/20 text-[#1525A8]">
                <Stethoscope className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#11163A] leading-tight">
                  Previous Doctors Consulted
                </h3>
                <p className="text-[11px] text-[#535775]">
                  Doctors &amp; clinics from reports
                </p>
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-[#DCD5B9] bg-[#FAF6E6] px-2 py-0.5 text-[11px] font-mono font-semibold text-[#11163A]">
              {summary.consultedDoctors.length}
            </span>
          </div>

          {summary.consultedDoctors.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#DCD5B9] bg-[#FAF6E6]/60 px-3.5 py-5 text-center text-xs text-[#535775]">
              No doctor or clinic names recorded in reports for {yearDisplayLabel}.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
              {summary.consultedDoctors.map((entry) => (
                <div
                  key={entry.key}
                  className="rounded-xl border border-[#E6E0CA] bg-[#FFFDF5] px-3.5 py-2.5 flex items-start justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FAF6E6] border border-[#DCD5B9] text-[#1525A8]">
                      {entry.doctorName ? (
                        <Stethoscope className="h-3.5 w-3.5" />
                      ) : (
                        <Building2 className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#11163A] leading-snug truncate">
                        {entry.doctorName || entry.facilityName}
                      </p>
                      {entry.doctorName && entry.facilityName && (
                        <p className="text-[11px] text-[#535775] truncate">
                          {entry.facilityName}
                        </p>
                      )}
                      <p className="text-[10.5px] text-[#7A7E96] mt-0.5">
                        {entry.date ? formatShortDate(entry.date) : 'Date unknown'}
                        {entry.specialty ? ` · ${entry.specialty}` : ''}
                      </p>
                    </div>
                  </div>
                  {entry.documentId && onOpenDocument && (
                    <button
                      type="button"
                      onClick={() => onOpenDocument(entry.documentId, entry.pageNumber || 1)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#1525A8]/20 bg-[#1525A8]/8 px-2 py-1 text-[10.5px] font-semibold text-[#1525A8] hover:bg-[#1525A8] hover:text-white transition-colors"
                    >
                      Source <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      </>
      )}
    </div>
  )
}
