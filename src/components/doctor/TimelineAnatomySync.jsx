import { useMemo, useState } from 'react'
import { ExternalLink, FileText, Sparkles } from 'lucide-react'
import { AnatomyExplorer } from './AnatomyExplorer'
import {
  filterByPeriodAndRegion,
  formatShortDate,
  getRegionMeta,
} from '../../lib/timelineAnatomy'
import { evaluateAnatomyReadiness } from '../../lib/anatomyGating'

/**
 * 3D Human Anatomy Explorer followed by the affected body parts,
 * clinical findings and related prescriptions / reports for all history.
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
  const [activeRegionFilter, setActiveRegionFilter] = useState(null)

  const overallReadiness = useMemo(
    () => evaluateAnatomyReadiness({ documents, facts }),
    [documents, facts]
  )

  const { periodFacts, filteredFacts, filteredDocuments, affectedRegions } = useMemo(
    () =>
      filterByPeriodAndRegion({
        facts,
        documents,
        selection: { year: 'all', month: 'all', day: 'all' },
        regionId: activeRegionFilter,
      }),
    [facts, documents, activeRegionFilter]
  )

  const activeRegionMeta = activeRegionFilter ? getRegionMeta(activeRegionFilter) : null

  const handle3DRegionSelect = (regionId) => {
    setActiveRegionFilter((prev) => (prev === regionId ? regionId : regionId))
  }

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
                What Happened in All History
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
                  No recorded findings for this filter. Try selecting another body part.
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
