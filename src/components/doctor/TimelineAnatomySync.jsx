import { useMemo, useState } from 'react'
import { Calendar, Clock, ExternalLink, FileText, Filter, RotateCcw, Sparkles, Upload } from 'lucide-react'
import { AnatomyExplorer } from './AnatomyExplorer'
import {
  buildTimelinePeriods,
  filterByPeriodAndRegion,
  formatShortDate,
  getRegionMeta,
} from '../../lib/timelineAnatomy'
import { evaluateAnatomyReadiness } from '../../lib/anatomyGating'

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
  const [selectedPeriod, setSelectedPeriod] = useState('all')
  const [activeRegionFilter, setActiveRegionFilter] = useState(null)

  const overallReadiness = useMemo(
    () => evaluateAnatomyReadiness({ documents, facts }),
    [documents, facts]
  )

  const { years } = useMemo(
    () => buildTimelinePeriods({ facts, documents }),
    [facts, documents]
  )

  const selectedYearObj = useMemo(() => {
    if (selectedPeriod.startsWith('year:')) {
      const y = selectedPeriod.slice(5)
      return years.find((item) => item.year === y) || null
    }
    if (selectedPeriod.startsWith('date:')) {
      const y = selectedPeriod.slice(5, 9)
      return years.find((item) => item.year === y) || null
    }
    return null
  }, [selectedPeriod, years])

  const { periodFacts, filteredFacts, filteredDocuments, affectedRegions } = useMemo(
    () =>
      filterByPeriodAndRegion({
        facts,
        documents,
        periodKey: selectedPeriod,
        regionId: activeRegionFilter,
      }),
    [facts, documents, selectedPeriod, activeRegionFilter]
  )

  const periodLabel = useMemo(() => {
    if (selectedPeriod === 'all') return 'All History'
    if (selectedPeriod.startsWith('year:')) return selectedPeriod.slice(5)
    if (selectedPeriod.startsWith('date:')) return formatShortDate(selectedPeriod.slice(5))
    return 'All History'
  }, [selectedPeriod])

  const activeRegionMeta = activeRegionFilter ? getRegionMeta(activeRegionFilter) : null

  const handle3DRegionSelect = (regionId) => {
    setActiveRegionFilter((prev) => (prev === regionId ? regionId : regionId))
  }

  const clearFilters = () => {
    setSelectedPeriod('all')
    setActiveRegionFilter(null)
  }

  const hasActiveFilter = selectedPeriod !== 'all' || Boolean(activeRegionFilter)

  return (
    <div className="space-y-5">
      {/* Interactive Time-Travel Timeline Scrubber */}
      <section
        aria-label="Interactive Medical Timeline Time-Travel"
        data-testid="timeline-time-travel"
        className="daylight-card p-4 sm:p-5 space-y-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pale-lavender text-secondary-navy">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-primary-navy">
                Timeline ↔ 3D Body Time-Travel
              </h3>
              <p className="text-[11px] text-muted-slate">
                Select any year or visit date to see affected body parts &amp; reports — or click any organ on the 3D model.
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
            {/* Year Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedPeriod('all')}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all border ${
                  selectedPeriod === 'all'
                    ? 'bg-[#1525A8] text-[#F6F2DF] border-[#1525A8] shadow-sm'
                    : 'bg-[#FFFDF5] text-[#11163A] border-[#DCD5B9] hover:border-[#1525A8]/50 hover:text-[#1525A8]'
                }`}
              >
                All History
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                    selectedPeriod === 'all' ? 'bg-white/20 text-white' : 'bg-[#EFEAD5] text-[#535775]'
                  }`}
                >
                  {documents.length}
                </span>
              </button>

              {years.map((yr) => {
                const isSelected =
                  selectedPeriod === yr.key ||
                  (selectedPeriod.startsWith('date:') && selectedPeriod.slice(5, 9) === yr.year)
                const matchesRegion =
                  !activeRegionFilter || yr.affectedRegions.includes(activeRegionFilter)
                return (
                  <button
                    key={yr.key}
                    type="button"
                    onClick={() => setSelectedPeriod(yr.key)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all border ${
                      isSelected
                        ? 'bg-[#1525A8] text-[#F6F2DF] border-[#1525A8] shadow-sm'
                        : matchesRegion
                          ? 'bg-[#FFFDF5] text-[#11163A] border-[#DCD5B9] hover:border-[#1525A8]/50 hover:text-[#1525A8]'
                          : 'bg-[#FAF6E6]/60 text-[#8A8EA6] border-[#E8E3CC] opacity-60 hover:opacity-100'
                    }`}
                  >
                    <Calendar className="h-3 w-3" />
                    {yr.label}
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                        isSelected ? 'bg-white/20 text-white' : 'bg-[#EFEAD5] text-[#535775]'
                      }`}
                    >
                      {yr.factCount}
                    </span>
                    {yr.affectedRegions.length > 0 && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected ? 'bg-[#F6F2DF]' : 'bg-[#B91C1C]'
                        }`}
                        title={`${yr.affectedRegions.length} body system(s) affected`}
                      />
                    )}
                  </button>
                )
              })}
            </div>

            {/* Specific Visit Date Sub-Pills when a Year is selected */}
            {selectedYearObj && selectedYearObj.dates.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pl-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#535775] shrink-0 mr-1">
                  Visits in {selectedYearObj.year}:
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(selectedYearObj.key)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                    selectedPeriod === selectedYearObj.key
                      ? 'bg-[#1525A8]/12 border-[#1525A8] text-[#1525A8]'
                      : 'bg-[#FAF6E6] border-[#DCD5B9] text-[#535775] hover:text-[#1525A8]'
                  }`}
                >
                  All {selectedYearObj.year}
                </button>
                {selectedYearObj.dates.map((dt) => {
                  const activeDate = selectedPeriod === dt.key
                  const matchesRegion =
                    !activeRegionFilter || dt.affectedRegions.includes(activeRegionFilter)
                  return (
                    <button
                      key={dt.key}
                      type="button"
                      onClick={() => setSelectedPeriod(dt.key)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                        activeDate
                          ? 'bg-[#1525A8] border-[#1525A8] text-[#F6F2DF]'
                          : matchesRegion
                            ? 'bg-[#FFFDF5] border-[#DCD5B9] text-[#11163A] hover:border-[#1525A8]/50'
                            : 'bg-[#FAF6E6]/60 border-[#E8E3CC] text-[#8A8EA6] opacity-60 hover:opacity-100'
                      }`}
                    >
                      {dt.label} ({dt.factCount})
                    </button>
                  )
                })}
              </div>
            )}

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

      {/* Dark Studio 3D Anatomy Explorer synced to selected period */}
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
        periodLabel={selectedPeriod !== 'all' ? periodLabel : null}
      />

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
