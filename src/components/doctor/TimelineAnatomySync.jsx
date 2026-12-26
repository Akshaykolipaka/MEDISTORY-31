import { useMemo, useState } from 'react'
import { Clock, ExternalLink, FileText, Filter, RotateCcw, Sparkles, Upload } from 'lucide-react'
import { AnatomyExplorer } from './AnatomyExplorer'
import {
  buildTimelinePeriods,
  extractYear,
  normalizeIsoDate,
  filterByPeriodAndRegion,
  formatShortDate,
  getRegionMeta,
} from '../../lib/timelineAnatomy'
import { evaluateAnatomyReadiness } from '../../lib/anatomyGating'
import { ScrollingDateTimeline } from '../timeline/ScrollingDateTimeline'
import {
  describeScrollingSelection,
  isScrollingSelectionActive,
} from '../../lib/scrollingTimeline'
import { matchFactsToRegionStrict } from '../../lib/anatomyModel3D'

/**
 * Interactive Two-Way Timeline <-> 3D Body Time-Travel workspace.
 * - Click any year or visit date on the timeline bar -> 3D body lights up ONLY organs affected
 *   during that period, and shows what happened + exact prescriptions & blood reports.
 * - Click any body part on the 3D model -> timeline filters to dates when that organ was affected.
 */
export function TimelineAnatomySync({
  patient = null,
  facts = [],
  discrepancies = [],
  documents = [],
  onOpenDocument = null,
  onRequestUpload = null,
  onRequestCamera = null,
  lockGenderToProfile = false,
}) {
  const [dateSelection, setDateSelection] = useState({ year: 'all', month: 'all', day: 'all' })
  const [activeRegionFilter, setActiveRegionFilter] = useState(null)

  const overallReadiness = useMemo(
    () => evaluateAnatomyReadiness({ documents, facts }),
    [documents, facts]
  )

  const { years } = useMemo(
    () => buildTimelinePeriods({ facts, documents }),
    [facts, documents]
  )

  // Every dated record (facts + documents) feeds the scrolling rails' activity dots.
  const timelineDates = useMemo(() => {
    const docDateById = new Map()
    for (const doc of Array.isArray(documents) ? documents : []) {
      if (doc?.id) docDateById.set(doc.id, normalizeIsoDate(doc.document_date || doc.created_at))
    }
    const out = []
    for (const f of Array.isArray(facts) ? facts : []) {
      if (!f || f.verification_status === 'rejected') continue
      const d = normalizeIsoDate(f.event_date) || docDateById.get(f.document_id) || extractYear(f.event_date)
      if (d) out.push(d)
    }
    const docsWithFacts = new Set(
      (Array.isArray(facts) ? facts : []).filter((f) => f && f.verification_status !== 'rejected').map((f) => f.document_id)
    )
    for (const doc of Array.isArray(documents) ? documents : []) {
      if (docsWithFacts.has(doc?.id)) continue
      const d = normalizeIsoDate(doc?.document_date || doc?.created_at)
      if (d) out.push(d)
    }
    return out
  }, [facts, documents])

  // Reverse organ filter: dates of records tied to the organ clicked on the 3D body.
  const focusDates = useMemo(() => {
    if (!activeRegionFilter) return null
    const meta = getRegionMeta(activeRegionFilter)
    if (!meta) return null
    const docDateById = new Map()
    for (const doc of Array.isArray(documents) ? documents : []) {
      if (doc?.id) docDateById.set(doc.id, normalizeIsoDate(doc.document_date || doc.created_at))
    }
    const pool = (Array.isArray(facts) ? facts : []).filter((f) => f && f.verification_status !== 'rejected')
    return matchFactsToRegionStrict(pool, meta.keywords)
      .map((f) => normalizeIsoDate(f.event_date) || docDateById.get(f.document_id) || extractYear(f.event_date))
      .filter(Boolean)
  }, [activeRegionFilter, facts, documents])

  const { periodFacts, filteredFacts, filteredDocuments, affectedRegions } = useMemo(
    () =>
      filterByPeriodAndRegion({
        facts,
        documents,
        selection: dateSelection,
        regionId: activeRegionFilter,
      }),
    [facts, documents, dateSelection, activeRegionFilter]
  )

  const periodActive = isScrollingSelectionActive(dateSelection)
  const periodLabel = useMemo(() => describeScrollingSelection(dateSelection), [dateSelection])

  const activeRegionMeta = activeRegionFilter ? getRegionMeta(activeRegionFilter) : null

  const handle3DRegionSelect = (regionId) => {
    setActiveRegionFilter((prev) => (prev === regionId ? regionId : regionId))
  }

  const clearFilters = () => {
    setDateSelection({ year: 'all', month: 'all', day: 'all' })
    setActiveRegionFilter(null)
  }

  const hasActiveFilter = periodActive || Boolean(activeRegionFilter)

  return (
    <div className="space-y-4">
      {/* Dark Studio 3D Anatomy Explorer FIRST, synced to selected period */}
      <AnatomyExplorer
        patient={patient}
        facts={periodFacts}
        discrepancies={discrepancies}
        documents={documents}
        processedCount={overallReadiness.processedCount}
        onOpenDocument={onOpenDocument}
        onRequestUpload={onRequestUpload}
        onRequestCamera={onRequestCamera}
        lockGenderToProfile={lockGenderToProfile}
        selectedRegionId={activeRegionFilter}
        onSelectRegionChange={handle3DRegionSelect}
        periodLabel={periodActive ? periodLabel : null}
      />

      {/* Slim single-bar Timeline ↔ 3D Body Time-Travel date selector, directly under the 3D model */}
      <section
        aria-label="Interactive Medical Timeline Time-Travel"
        data-testid="timeline-time-travel"
        className="daylight-card px-3 py-2.5 sm:px-4 sm:py-3 space-y-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pale-lavender text-secondary-navy">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-xs sm:text-sm font-bold text-primary-navy">
                Timeline ↔ 3D Body Time-Travel
              </h3>
              <p className="hidden sm:block text-[11px] text-muted-slate">
                Pick a year, month or exact date to see affected body parts &amp; reports below — or click any organ on the 3D model.
              </p>
            </div>
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1525A8]/25 bg-[#1525A8]/8 px-3 py-1.5 text-[11px] font-semibold text-[#1525A8] hover:bg-[#1525A8]/15 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Show All History
            </button>
          )}
        </div>

        {years.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4CCB0] bg-[#FAF6E6] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#535775]">
              Upload your first prescription or blood report to unlock the interactive timeline and see which body parts were affected over time.
            </p>
            {onRequestUpload && (
              <button
                type="button"
                onClick={onRequestUpload}
                className="btn-ios-primary px-3.5 py-1.5 min-h-[34px] text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Report
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Scrolling Years -> Months -> Dates rails */}
            <ScrollingDateTimeline
              dates={timelineDates}
              selection={dateSelection}
              onChange={setDateSelection}
              focusDates={focusDates}
              recordNoun="record"
            />

            {/* Active Filter Pill Bar */}
            {hasActiveFilter && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFEAD5] px-2.5 py-1 font-semibold text-[#11163A]">
                  <Filter className="h-3 w-3 text-[#1525A8]" />
                  Filtered by: {activeRegionMeta ? activeRegionMeta.label : 'All Body Systems'} · {periodLabel}
                </span>
                {activeRegionMeta && (
                  <button
                    type="button"
                    onClick={() => setActiveRegionFilter(null)}
                    className="text-[#1525A8] font-semibold hover:underline"
                  >
                    Clear organ filter
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* What Happened in <Period> + Linked Prescriptions & Blood Reports */}
      {overallReadiness.ready && (
        <section
          aria-label="Period clinical summary and documents"
          data-testid="period-clinical-summary"
          className="daylight-card p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-[#1525A8]" />
              <h3 className="font-display text-base font-bold text-primary-navy">
                What Happened in {periodLabel}
                {activeRegionMeta ? ` · ${activeRegionMeta.label}` : ''}
              </h3>
            </div>
            <span className="text-xs font-mono text-muted-slate">
              {filteredFacts.length} finding{filteredFacts.length === 1 ? '' : 's'} · {filteredDocuments.length} report{filteredDocuments.length === 1 ? '' : 's'}
            </span>
          </div>

          {/* Affected Body Parts during this period */}
          {affectedRegions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">
                Affected Body Parts:
              </span>
              {affectedRegions.map((reg) => {
                const isPicked = activeRegionFilter === reg.id
                return (
                  <button
                    key={reg.id}
                    type="button"
                    onClick={() => setActiveRegionFilter(isPicked ? null : reg.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                      isPicked
                        ? 'bg-[#1525A8] text-white border-[#1525A8]'
                        : 'bg-[#FAF6E6] text-[#11163A] border-[#DCD5B9] hover:border-[#1525A8]'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${isPicked ? 'bg-white' : 'bg-[#B91C1C]'}`} />
                    {reg.label} ({reg.count})
                  </button>
                )
              })}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Findings / Prescriptions / Labs */}
            <div className="lg:col-span-7 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">
                Clinical Findings, Medications &amp; Labs
              </p>
              {filteredFacts.length === 0 ? (
                <p className="rounded-xl border border-warm-border bg-warm-canvas px-4 py-3 text-xs text-muted-slate">
                  No recorded findings for this filter. Try selecting another date or click &ldquo;Show All History&rdquo;.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {filteredFacts.slice(0, 12).map((fact, idx) => (
                    <div
                      key={fact.id || idx}
                      className="rounded-xl border border-warm-border bg-[#FFFDF5] px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-primary-navy">{fact.name}</span>
                        {(fact.value || fact.dosage) && (
                          <span className="ml-1.5 font-mono text-ink">
                            {fact.value || fact.dosage} {fact.unit || ''}
                          </span>
                        )}
                        <p className="text-[11px] text-muted-slate mt-0.5 capitalize">
                          {fact.category || 'clinical'} · {fact.event_date ? formatShortDate(fact.event_date) : 'Date unknown'}
                        </p>
                      </div>
                      {fact.document_id && onOpenDocument && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenDocument(fact.document_id, fact.page_number || 1, fact.bbox, fact.raw_text)
                          }
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#1525A8]/20 bg-[#1525A8]/8 px-2.5 py-1 text-[11px] font-semibold text-[#1525A8] hover:bg-[#1525A8] hover:text-white transition-colors"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Uploaded Prescriptions & Blood Reports */}
            <div className="lg:col-span-5 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-slate">
                Prescriptions &amp; Blood Reports ({filteredDocuments.length})
              </p>
              {filteredDocuments.length === 0 ? (
                <p className="rounded-xl border border-warm-border bg-warm-canvas px-4 py-3 text-xs text-muted-slate">
                  No reports directly matched this filter.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {filteredDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl border border-warm-border bg-[#FAF6E6] px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="h-4 w-4 text-[#1525A8] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-primary-navy truncate">{doc.filename}</p>
                          <p className="text-[11px] text-muted-slate truncate">
                            {doc.document_date ? formatShortDate(doc.document_date) : 'Date unknown'}
                            {doc.hospital_name ? ` · ${doc.hospital_name}` : ''}
                          </p>
                        </div>
                      </div>
                      {onOpenDocument && (
                        <button
                          type="button"
                          onClick={() => onOpenDocument(doc.id, 1)}
                          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-[#1525A8] px-2.5 py-1.5 text-[11px] font-semibold text-[#F6F2DF] hover:bg-[#101D88] transition-colors"
                        >
                          View PDF
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
